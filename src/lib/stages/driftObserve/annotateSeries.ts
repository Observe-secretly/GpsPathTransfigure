// @ts-nocheck
/**
 * 给 turnAngleSeries 打候选/颜色/载荷字段标记。
 */

/**
 * 原地标注 turnAngleSeries（与历史 observe 行为一致）。
 */
export function annotateTurnAngleSeries({
  turnAngleSeries,
  gpsPoints,
  driftConfig,
  driftScoreSeries,
  featureSeries,
  thresholdMode,
  fallbackSignalSeries,
  directionDriftIntervals,
  mergedDriftIntervals,
  motionRejectedIntervals,
  windowLowSpeedRatioSeries,
  windowRawSpeedMedianSeries,
  ratioThr
}) {
  const driftColorByIndex = Array(turnAngleSeries.length).fill(driftConfig.normalColor);
  const driftIntervalIdByIndex = Array(turnAngleSeries.length).fill(null);
  directionDriftIntervals.forEach((interval) => {
    for (let i = interval.startIndex; i <= interval.endIndex; i++) {
      if (i >= 0 && i < turnAngleSeries.length) {
        driftColorByIndex[i] = interval.color;
        driftIntervalIdByIndex[i] = interval.id;
      }
    }
  });

  const driftMergedColorByIndex = Array(turnAngleSeries.length).fill(driftConfig.normalColor);
  const driftMergedIntervalIdByIndex = Array(turnAngleSeries.length).fill(null);
  mergedDriftIntervals.forEach((interval) => {
    for (let i = interval.startIndex; i <= interval.endIndex; i++) {
      if (i >= 0 && i < turnAngleSeries.length) {
        driftMergedColorByIndex[i] = interval.color;
        driftMergedIntervalIdByIndex[i] = interval.id;
      }
    }
  });

  for (let i = 0; i < turnAngleSeries.length; i++) {
    turnAngleSeries[i].driftScore = Number(driftScoreSeries[i].toFixed(6));
    turnAngleSeries[i].windowAmp = Number(featureSeries[i].amp.toFixed(6));
    turnAngleSeries[i].windowMad = Number(featureSeries[i].mad.toFixed(6));
    turnAngleSeries[i].flipRate = Number(featureSeries[i].flipRate.toFixed(6));
    turnAngleSeries[i].coherence = Number(featureSeries[i].coherence.toFixed(6));
    turnAngleSeries[i].thresholdMode = thresholdMode;
    turnAngleSeries[i].fallbackSignal = Number(fallbackSignalSeries[i].toFixed(6));
    turnAngleSeries[i].isDriftCandidate = driftIntervalIdByIndex[i] !== null;
    turnAngleSeries[i].driftIntervalId = driftIntervalIdByIndex[i];
    turnAngleSeries[i].displayColor = driftColorByIndex[i];
    turnAngleSeries[i].driftMergedIntervalId = driftMergedIntervalIdByIndex[i];
    turnAngleSeries[i].driftMergedColor = driftMergedColorByIndex[i];
    turnAngleSeries[i].isDriftMergedCandidate = driftMergedIntervalIdByIndex[i] !== null;

    const mid = gpsPoints[i + 1];
    turnAngleSeries[i].rawSpeed = mid && Number.isFinite(mid.rawSpeed) ? mid.rawSpeed : null;
    turnAngleSeries[i].rawDirection =
      mid && Number.isFinite(mid.rawDirection) ? mid.rawDirection : null;
    turnAngleSeries[i].hdop = mid && Number.isFinite(mid.hdop) ? mid.hdop : null;
    turnAngleSeries[i].vdop = mid && Number.isFinite(mid.vdop) ? mid.vdop : null;
    turnAngleSeries[i].satelliteCount =
      mid && Number.isFinite(mid.satelliteCount) ? mid.satelliteCount : null;
    turnAngleSeries[i].windowLowSpeedRatio = Number(windowLowSpeedRatioSeries[i].toFixed(6));
    turnAngleSeries[i].windowLowSpeedRatioPct = Number(
      (windowLowSpeedRatioSeries[i] * 100).toFixed(2)
    );
    turnAngleSeries[i].windowRawSpeedMedian =
      windowRawSpeedMedianSeries[i] != null
        ? Number(windowRawSpeedMedianSeries[i].toFixed(4))
        : null;
    const isLowSpeedCandidate =
      driftConfig.lowSpeedCandidateEnabled && windowLowSpeedRatioSeries[i] >= ratioThr;
    turnAngleSeries[i].isLowSpeedCandidate = isLowSpeedCandidate;
    const isDir = driftIntervalIdByIndex[i] !== null;
    if (isDir && isLowSpeedCandidate) {
      turnAngleSeries[i].candidateReason = "direction+low_speed";
    } else if (isDir) {
      turnAngleSeries[i].candidateReason = "direction";
    } else if (isLowSpeedCandidate) {
      turnAngleSeries[i].candidateReason = "low_speed";
    } else {
      turnAngleSeries[i].candidateReason = "";
    }
  }

  const motionRejectColorByIndex = Array(turnAngleSeries.length).fill(driftConfig.normalColor);
  const motionRejectIntervalIdByIndex = Array(turnAngleSeries.length).fill(null);
  motionRejectedIntervals.forEach((interval) => {
    for (let i = interval.startIndex; i <= interval.endIndex; i++) {
      if (i >= 0 && i < turnAngleSeries.length) {
        motionRejectColorByIndex[i] = interval.color;
        motionRejectIntervalIdByIndex[i] = interval.id;
      }
    }
  });
  for (let i = 0; i < turnAngleSeries.length; i++) {
    turnAngleSeries[i].motionRejectColor = motionRejectColorByIndex[i];
    turnAngleSeries[i].motionRejectIntervalId = motionRejectIntervalIdByIndex[i];
    turnAngleSeries[i].isMotionRejected = motionRejectIntervalIdByIndex[i] !== null;
    if (turnAngleSeries[i].isMotionRejected) {
      turnAngleSeries[i].motionRejectReason = "high_speed_stable_good_quality";
    } else {
      turnAngleSeries[i].motionRejectReason = "";
    }
  }

  return { driftIntervalIdByIndex };
}
