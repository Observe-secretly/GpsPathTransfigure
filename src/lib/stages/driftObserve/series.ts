// @ts-nocheck
/**
 * 向量角 / 转角 / 窗口特征 / driftScore 序列构建。
 */
import { buildDriftThresholdMeta } from "./threshold.js";

const extractValidNumbers = (values) => values.filter((value) => Number.isFinite(value));

export function percentile(values, quantile) {
  const validValues = extractValidNumbers(values).sort((a, b) => a - b);
  if (!validValues.length) return 0;
  const rank = Math.min(validValues.length - 1, Math.max(0, (validValues.length - 1) * quantile));
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return validValues[low];
  const ratio = rank - low;
  return validValues[low] * (1 - ratio) + validValues[high] * ratio;
}

export function median(values) {
  return percentile(values, 0.5);
}

/** 局部 MAD（与历史 observe 内联实现一致，非 utils/math 的 calculateMad） */
function localMad(values) {
  const validValues = extractValidNumbers(values);
  if (!validValues.length) return 0;
  const med = median(validValues);
  const deviations = validValues.map((value) => Math.abs(value - med));
  return median(deviations);
}

function zScoreSeries(values) {
  const validValues = extractValidNumbers(values);
  if (!validValues.length) {
    return values.map(() => 0);
  }
  const mean = validValues.reduce((sum, value) => sum + value, 0) / validValues.length;
  const variance =
    validValues.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / validValues.length;
  const std = Math.sqrt(variance);
  if (!std) {
    return values.map(() => 0);
  }
  return values.map((value) => (Number.isFinite(value) ? (value - mean) / std : 0));
}

export function getWindowRange(index, length, windowSize) {
  const half = Math.floor(windowSize / 2);
  return {
    start: Math.max(0, index - half),
    end: Math.min(length - 1, index + half)
  };
}

function calculateFlipRate(windowValues) {
  const validValues = extractValidNumbers(windowValues).filter((value) => value !== 0);
  if (validValues.length < 2) return 0;
  let flips = 0;
  for (let i = 1; i < validValues.length; i++) {
    if (Math.sign(validValues[i]) !== Math.sign(validValues[i - 1])) {
      flips++;
    }
  }
  return flips / (validValues.length - 1);
}

function calculateCoherence(windowValues) {
  const validValues = extractValidNumbers(windowValues);
  if (!validValues.length) return 0;
  const signedSum = Math.abs(validValues.reduce((sum, value) => sum + value, 0));
  const absSum = validValues.reduce((sum, value) => sum + Math.abs(value), 0);
  if (!absSum) return 0;
  return signedSum / absSum;
}

/**
 * 从 GPS 构建向量角、转角、特征与漂移分，并决定阈值模式。
 *
 * @param gpsPoints GPS 点
 * @param driftConfig 运行配置
 */
export function buildAngleAndDriftSeries(gpsPoints, driftConfig) {
  const roundAngle = (angle) => Number(angle.toFixed(6));
  const normalizeAngle = (angle) => {
    const normalized = ((angle + 180) % 360 + 360) % 360 - 180;
    return roundAngle(normalized);
  };

  const buildVector = (startPoint, endPoint) => ({
    x: endPoint.lng - startPoint.lng,
    y: endPoint.lat - startPoint.lat
  });

  const isZeroVector = (vector) => vector.x === 0 && vector.y === 0;

  const calculateVectorAngleFromXAxis = (vector) => {
    if (isZeroVector(vector)) {
      return null;
    }
    return roundAngle((Math.atan2(vector.y, vector.x) * 180) / Math.PI);
  };

  const calculateTurnAngle = (firstVector, secondVector) => {
    if (isZeroVector(firstVector) || isZeroVector(secondVector)) {
      return null;
    }
    const firstAngle = (Math.atan2(firstVector.y, firstVector.x) * 180) / Math.PI;
    const secondAngle = (Math.atan2(secondVector.y, secondVector.x) * 180) / Math.PI;
    return normalizeAngle(secondAngle - firstAngle);
  };

  const vectorAngleFromXAxisSeries = [];
  for (let i = 0; i < gpsPoints.length - 1; i++) {
    const currentVector = buildVector(gpsPoints[i], gpsPoints[i + 1]);
    vectorAngleFromXAxisSeries.push({
      fromIndex: i,
      toIndex: i + 1,
      fromTime: gpsPoints[i].currentTime,
      toTime: gpsPoints[i + 1].currentTime,
      vectorAngleFromXAxis: calculateVectorAngleFromXAxis(currentVector)
    });
  }

  const turnAngleSeries = [];
  for (let i = 0; i < gpsPoints.length - 2; i++) {
    const firstVector = buildVector(gpsPoints[i], gpsPoints[i + 1]);
    const secondVector = buildVector(gpsPoints[i + 1], gpsPoints[i + 2]);
    turnAngleSeries.push({
      index: i,
      firstVector: `${i}->${i + 1}`,
      secondVector: `${i + 1}->${i + 2}`,
      fromTime: gpsPoints[i].currentTime,
      middleTime: gpsPoints[i + 1].currentTime,
      toTime: gpsPoints[i + 2].currentTime,
      currentTime: gpsPoints[i + 1].currentTime,
      firstVectorAngleFromXAxis: vectorAngleFromXAxisSeries[i].vectorAngleFromXAxis,
      secondVectorAngleFromXAxis: vectorAngleFromXAxisSeries[i + 1].vectorAngleFromXAxis,
      turnAngle: calculateTurnAngle(firstVector, secondVector)
    });
  }

  const turnAngles = turnAngleSeries.map((item) => item.turnAngle);

  const featureSeries = turnAngles.map((_, index) => {
    const { start, end } = getWindowRange(index, turnAngles.length, driftConfig.windowSize);
    const windowValues = turnAngles.slice(start, end + 1);
    const validValues = extractValidNumbers(windowValues);
    if (validValues.length < 3) {
      return {
        amp: 0,
        mad: 0,
        flipRate: 0,
        coherence: 0
      };
    }
    const absValues = validValues.map((value) => Math.abs(value));
    return {
      amp: median(absValues),
      mad: localMad(validValues),
      flipRate: calculateFlipRate(validValues),
      coherence: calculateCoherence(validValues)
    };
  });
  const ampSeries = featureSeries.map((item) => item.amp);
  const madSeries = featureSeries.map((item) => item.mad);
  const flipRateSeries = featureSeries.map((item) => item.flipRate);
  const zAmpSeries = zScoreSeries(ampSeries);
  const zMadSeries = zScoreSeries(madSeries);
  const zFlipRateSeries = zScoreSeries(flipRateSeries);
  const driftScoreSeries = featureSeries.map(
    (item, index) =>
      zMadSeries[index] + zFlipRateSeries[index] + (1 - item.coherence) + zAmpSeries[index] * 0.5
  );

  const thresholdMeta = buildDriftThresholdMeta(
    driftScoreSeries,
    turnAngleSeries,
    driftConfig,
    percentile
  );

  return {
    vectorAngleFromXAxisSeries,
    turnAngleSeries,
    turnAngles,
    featureSeries,
    driftScoreSeries,
    thresholdMeta
  };
}
