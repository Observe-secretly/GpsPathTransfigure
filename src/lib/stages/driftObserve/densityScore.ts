// @ts-nocheck
/**
 * DBSCAN 密度二次判定。
 */
import { runDbscan } from "../../utils/clustering/dbscan.js";
import { samplePointsUniformly } from "../../utils/clustering/sample.js";
import { mapIntervalToGps } from "./mapIntervalToGps.js";

/**
 * 由 DBSCAN 结果计算密度指标（用于候选区间二次过滤）。
 *
 * <p>{@code densityScore = 0.7 * maxClusterRatio + 0.3 * clusteredRatio}。
 */
export function buildDensityScore(points, dbscanResult) {
  const total = points.length || 1;
  const clusterSizes = (dbscanResult.clusters || []).map((cluster) => cluster.length);
  const clusterCount = clusterSizes.length;
  const maxClusterSize = clusterSizes.length ? Math.max(...clusterSizes) : 0;
  const noiseCount = (dbscanResult.noiseIndices || []).length;
  const clusteredRatio = (total - noiseCount) / total;
  const maxClusterRatio = maxClusterSize / total;
  const densityScore = Number((0.7 * maxClusterRatio + 0.3 * clusteredRatio).toFixed(6));
  return {
    clusterCount,
    noiseCount,
    maxClusterSize,
    clusteredRatio: Number(clusteredRatio.toFixed(6)),
    maxClusterRatio: Number(maxClusterRatio.toFixed(6)),
    densityScore
  };
}

/**
 * 对合并后的停留区间做 DBSCAN 密度二次判定。
 *
 * <p>区间点可先均匀抽样；{@code keepAsStop = densityScore >= densityScoreThreshold}。
 */
export function scoreStopIntervalsByDensity(mergedIntervals, gpsPoints, driftConfig) {
  return mergedIntervals.map((interval, index) => {
    const { gpsStartIndex, gpsEndIndex } = mapIntervalToGps(interval, gpsPoints.length);
    const stopSegmentPoints = gpsPoints.slice(gpsStartIndex, gpsEndIndex + 1);
    const sampledPoints = samplePointsUniformly(
      stopSegmentPoints,
      driftConfig.densitySampleTriggerCount,
      driftConfig.densityMaxPoints
    );
    const dbscanResult = runDbscan(
      sampledPoints,
      driftConfig.densityEpsMeters,
      driftConfig.densityMinPts
    );
    const densityMetrics = buildDensityScore(sampledPoints, dbscanResult);
    return {
      intervalId: interval.id || index + 1,
      interval,
      pointCount: stopSegmentPoints.length,
      sampledPointCount: sampledPoints.length,
      densityMetrics,
      keepAsStop: densityMetrics.densityScore >= driftConfig.densityScoreThreshold
    };
  });
}

/**
 * 按密度开关过滤合并区间。
 */
export function filterIntervalsByDensity(mergedDriftIntervalsRaw, gpsPoints, driftConfig) {
  const densityScoredMergedIntervals = driftConfig.densityScoreEnabled
    ? scoreStopIntervalsByDensity(mergedDriftIntervalsRaw, gpsPoints, driftConfig)
    : mergedDriftIntervalsRaw.map((interval, index) => ({
        intervalId: interval.id || index + 1,
        interval,
        pointCount: 0,
        sampledPointCount: 0,
        densityMetrics: null,
        keepAsStop: true
      }));
  const mergedDriftIntervals = densityScoredMergedIntervals
    .filter((item) => item.keepAsStop)
    .map((item) => item.interval);
  const releasedMergedIntervalCount =
    densityScoredMergedIntervals.length - mergedDriftIntervals.length;
  return {
    densityScoredMergedIntervals,
    mergedDriftIntervals,
    releasedMergedIntervalCount
  };
}
