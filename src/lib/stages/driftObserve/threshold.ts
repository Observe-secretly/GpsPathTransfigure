// @ts-nocheck
/**
 * 漂移阈值模式决策：分位 score vs 固定角度 fallback。
 */

/**
 * 根据 driftScore 序列 + 转角序列，计算“当前应该走哪种阈值策略”。
 *
 * @param {number[]} driftScoreSeries
 * @param {Array} turnAngleSeries
 * @param driftConfig resolveDriftObservationConfig 返回值
 * @param {(values:number[], quantile:number)=>number} percentile
 */
export function buildDriftThresholdMeta(driftScoreSeries, turnAngleSeries, driftConfig, percentile) {
  const quantileHighThreshold = percentile(driftScoreSeries, driftConfig.highQuantile);
  const quantileLowThreshold = percentile(driftScoreSeries, driftConfig.lowQuantile);

  const p10 = percentile(driftScoreSeries, 0.1);
  const p50 = percentile(driftScoreSeries, 0.5);
  const p90 = percentile(driftScoreSeries, 0.9);
  const spread = p90 - p10;
  const band = quantileHighThreshold - quantileLowThreshold;
  const bandRatio = band / Math.max(spread, 1e-6);

  const highScoreCount = driftScoreSeries.reduce(
    (count, score) => (score >= driftConfig.absHighScore ? count + 1 : count),
    0
  );
  const highScoreRatio = driftScoreSeries.length ? highScoreCount / driftScoreSeries.length : 0;

  const sufficientSamples = driftScoreSeries.length >= driftConfig.minFallbackSampleSize;
  const distributionDegraded =
    spread < driftConfig.spreadMin || bandRatio < driftConfig.bandRatioMin;
  const highnessGate =
    p50 >= driftConfig.absMedianScoreMin || highScoreRatio >= driftConfig.highScoreRatioTrigger;
  const useFallback = sufficientSamples && distributionDegraded && highnessGate;

  const fallbackSignalSeries = turnAngleSeries.map((item) => {
    const angleAbs = Math.abs(Number(item.turnAngle));
    return Number.isFinite(angleAbs) ? angleAbs : 0;
  });
  const thresholdMode = useFallback ? "fixed_angle_fallback" : "quantile_score";
  const highThreshold = useFallback ? driftConfig.absAngleHigh : quantileHighThreshold;
  const lowThreshold = useFallback ? driftConfig.absAngleLow : quantileLowThreshold;

  const fallbackReason = [];
  if (useFallback) {
    if (spread < driftConfig.spreadMin) fallbackReason.push("spread_too_small");
    if (bandRatio < driftConfig.bandRatioMin) fallbackReason.push("band_ratio_too_small");
    if (p50 >= driftConfig.absMedianScoreMin) fallbackReason.push("median_score_high");
    if (highScoreRatio >= driftConfig.highScoreRatioTrigger) fallbackReason.push("high_score_ratio_high");
  }

  return {
    quantileHighThreshold,
    quantileLowThreshold,
    p10,
    p50,
    p90,
    spread,
    band,
    bandRatio,
    highScoreRatio,
    sufficientSamples,
    distributionDegraded,
    highnessGate,
    useFallback,
    thresholdMode,
    highThreshold,
    lowThreshold,
    fallbackReason,
    fallbackSignalSeries
  };
}
