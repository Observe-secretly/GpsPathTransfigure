// @ts-nocheck
/**
 * 低速窗口候选区间。
 */
import { detectDriftIntervalsBySignal } from "../../utils/signal/hysteresisIntervals.js";
import { pickDistinctRandomColor } from "./colors.js";
import { getWindowRange, median } from "./series.js";

/**
 * 构建窗口低速占比序列，并（可选）检测低速候选区间。
 *
 * @param turnAngles 转角值序列（长度决定窗口轴）
 * @param gpsPoints GPS 点
 * @param driftConfig 运行配置
 */
export function buildLowSpeedCandidates(turnAngles, gpsPoints, driftConfig) {
  const windowLowSpeedRatioSeries = [];
  const windowRawSpeedMedianSeries = [];
  const lowThr = driftConfig.lowSpeedThresholdKmh;
  const ratioThr = driftConfig.lowSpeedRatioThreshold;

  for (let wi = 0; wi < turnAngles.length; wi++) {
    const { start: ws, end: we } = getWindowRange(wi, turnAngles.length, driftConfig.windowSize);
    const speeds = [];
    for (let j = ws; j <= we; j++) {
      const gi = j + 1;
      if (gi >= 0 && gi < gpsPoints.length) {
        const rs = gpsPoints[gi].rawSpeed;
        if (Number.isFinite(rs)) speeds.push(rs);
      }
    }
    if (!speeds.length) {
      windowLowSpeedRatioSeries.push(0);
      windowRawSpeedMedianSeries.push(null);
      continue;
    }
    const lowCount = speeds.filter((s) => s <= lowThr).length;
    windowLowSpeedRatioSeries.push(lowCount / speeds.length);
    windowRawSpeedMedianSeries.push(median(speeds));
  }

  const lowSpeedSignalSeries = driftConfig.lowSpeedCandidateEnabled
    ? windowLowSpeedRatioSeries.map((r) => (r >= ratioThr ? 1 : 0))
    : windowLowSpeedRatioSeries.map(() => 0);

  const lowSpeedDriftIntervals = driftConfig.lowSpeedCandidateEnabled
    ? detectDriftIntervalsBySignal(
        lowSpeedSignalSeries,
        1,
        0,
        driftConfig.startStreak,
        driftConfig.endStreak,
        pickDistinctRandomColor
      )
    : [];

  return {
    windowLowSpeedRatioSeries,
    windowRawSpeedMedianSeries,
    lowSpeedDriftIntervals,
    ratioThr
  };
}
