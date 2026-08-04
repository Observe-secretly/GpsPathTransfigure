// @ts-nocheck
/**
 * 方向漂移候选区间检测。
 */
import { detectDriftIntervalsBySignal } from "../../utils/signal/hysteresisIntervals.js";
import { pickDistinctRandomColor } from "./colors.js";

/**
 * @param driftScoreSeries 漂移分
 * @param thresholdMeta buildDriftThresholdMeta 结果
 * @param driftConfig 运行配置
 * @returns 方向候选区间列表
 */
export function detectDirectionDriftIntervals(driftScoreSeries, thresholdMeta, driftConfig) {
  const { useFallback, fallbackSignalSeries, highThreshold, lowThreshold } = thresholdMeta;
  const directionSignalSeries = useFallback ? fallbackSignalSeries : driftScoreSeries;
  return detectDriftIntervalsBySignal(
    directionSignalSeries,
    highThreshold,
    lowThreshold,
    driftConfig.startStreak,
    driftConfig.endStreak,
    pickDistinctRandomColor
  );
}
