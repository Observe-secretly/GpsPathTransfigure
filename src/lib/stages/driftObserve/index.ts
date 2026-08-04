// @ts-nocheck
/**
 * Stage：方向漂移 / 低速候选 / 密度二次判定 / 运动反证。
 *
 * <p>本目录按 reference 拆为私有步骤；对外仍通过本文件暴露
 * {@link stageDriftObserve} / {@link observeStopPointDirectionDrift}。
 */
import { getConfig } from "../../config/index.js";
import { diag } from "../../types/stage.js";
import { createEmptyDriftObservationResult } from "./emptyResult.js";
import { resolveDriftObservationConfig } from "./config.js";
import { buildAngleAndDriftSeries } from "./series.js";
import { detectDirectionDriftIntervals } from "./directionIntervals.js";
import { buildLowSpeedCandidates } from "./lowSpeedIntervals.js";
import { combineCandidateIntervals, deriveIntervalSourceLabel } from "./mergeCandidates.js";
import {
  applyMotionReject
} from "./motionReject.js";
import {
  buildIntervalSnapshot,
  buildMergedIntervals,
  computeIntervalRawSpeedStats
} from "./postprocessIntervals.js";
import { filterIntervalsByDensity } from "./densityScore.js";
import { annotateTurnAngleSeries } from "./annotateSeries.js";

export { createEmptyDriftObservationResult } from "./emptyResult.js";
export { resolveDriftObservationConfig } from "./config.js";
export { mapIntervalToGps } from "./mapIntervalToGps.js";

/**
 * 观测轨迹方向漂移并产出停留候选区间（诊断 + 主停留参考）。
 *
 * <p>处理顺序（与拆分前一致）：
 * 序列+阈值 → 方向候选 → 低速候选 → 候选并集 → 运动反证 →
 * 时长/空间合并 → 密度二次判定 → 标注序列。
 *
 * @param gpsPoints GPS 轨迹（至少 3 点）
 * @param deltaTSeconds 估计上报间隔（秒），用于动态点数参数
 * @param runtimeOverrides 运行期开关覆写（如 p 降级关闭低速/反证）
 * @returns 转角序列、合并区间、阈值元信息等
 */
export function observeStopPointDirectionDrift(gpsPoints, deltaTSeconds, runtimeOverrides) {
  if (!Array.isArray(gpsPoints) || gpsPoints.length < 3) {
    console.log("角度漂移观测：点位不足3个，无法计算连续向量角度。");
    return createEmptyDriftObservationResult();
  }

  const driftConfig = resolveDriftObservationConfig(deltaTSeconds, runtimeOverrides);

  const {
    vectorAngleFromXAxisSeries,
    turnAngleSeries,
    turnAngles,
    featureSeries,
    driftScoreSeries,
    thresholdMeta
  } = buildAngleAndDriftSeries(gpsPoints, driftConfig);

  const {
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
  } = thresholdMeta;

  const directionDriftIntervals = detectDirectionDriftIntervals(
    driftScoreSeries,
    thresholdMeta,
    driftConfig
  );

  const {
    windowLowSpeedRatioSeries,
    windowRawSpeedMedianSeries,
    lowSpeedDriftIntervals,
    ratioThr
  } = buildLowSpeedCandidates(turnAngles, gpsPoints, driftConfig);

  const driftIntervals = combineCandidateIntervals(
    directionDriftIntervals,
    lowSpeedDriftIntervals,
    driftConfig
  );

  const { motionKeptIntervals, motionRejectedIntervals, motionRejectRows } = applyMotionReject(
    driftIntervals,
    gpsPoints,
    turnAngleSeries,
    driftConfig
  );

  if (driftConfig.motionRejectEnabled) {
    console.log("运动反证区间对照");
    console.table(motionRejectRows);
  }

  const mergedDriftResult = buildMergedIntervals(
    motionKeptIntervals,
    turnAngleSeries,
    gpsPoints,
    driftConfig
  );
  const mergedDriftIntervalsRaw = mergedDriftResult.intervals;

  const {
    densityScoredMergedIntervals,
    mergedDriftIntervals,
    releasedMergedIntervalCount
  } = filterIntervalsByDensity(mergedDriftIntervalsRaw, gpsPoints, driftConfig);

  let withPCount = 0;
  let parseOkCount = 0;
  gpsPoints.forEach((pt) => {
    if (pt && pt.p !== undefined && pt.p !== null && String(pt.p).trim() !== "") withPCount++;
    if (pt && pt.pParseOk) parseOkCount++;
  });

  annotateTurnAngleSeries({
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
  });

  let directionCandidatePoints = 0;
  let lowSpeedCandidatePoints = 0;
  let mergedCandidatePoints = 0;
  let lowSpeedOnlyPoints = 0;
  for (let i = 0; i < turnAngleSeries.length; i++) {
    if (turnAngleSeries[i].isDriftCandidate) directionCandidatePoints++;
    if (turnAngleSeries[i].isLowSpeedCandidate) lowSpeedCandidatePoints++;
    if (turnAngleSeries[i].isDriftMergedCandidate) mergedCandidatePoints++;
    if (turnAngleSeries[i].isLowSpeedCandidate && !turnAngleSeries[i].isDriftCandidate) {
      lowSpeedOnlyPoints++;
    }
  }

  const driftObservationSummary = {
    lowSpeedCandidateEnabled: driftConfig.lowSpeedCandidateEnabled,
    lowSpeedThresholdKmh: driftConfig.lowSpeedThresholdKmh,
    lowSpeedRatioThreshold: driftConfig.lowSpeedRatioThreshold,
    motionRejectEnabled: driftConfig.motionRejectEnabled,
    motionRejectedIntervalCount: motionRejectedIntervals.length,
    withPCount,
    parseOkCount,
    parseSuccessRatio: withPCount ? Number((parseOkCount / withPCount).toFixed(4)) : null,
    directionCandidatePoints,
    lowSpeedCandidatePoints,
    mergedCandidatePoints,
    lowSpeedOnlyPoints,
    motionRejectedPointCount: turnAngleSeries.reduce(
      (c, it) => (it.isMotionRejected ? c + 1 : c),
      0
    )
  };

  const spatialRows = (mergedDriftResult.spatialMergedRanges || []).map((r, idx) => {
    const snap = buildIntervalSnapshot(r, turnAngleSeries, gpsPoints);
    const st = computeIntervalRawSpeedStats(r, gpsPoints, driftConfig);
    return {
      idx: idx + 1,
      source: deriveIntervalSourceLabel(r.sources),
      startIndex: r.startIndex,
      endIndex: r.endIndex,
      startTime: snap?.startTime || null,
      endTime: snap?.endTime || null,
      durationMinutes: snap ? Number((snap.durationMs / 60000).toFixed(2)) : null,
      avgRawSpeed: st.avgRawSpeed != null ? Number(st.avgRawSpeed.toFixed(2)) : null,
      medianRawSpeed: st.medianRawSpeed != null ? Number(st.medianRawSpeed.toFixed(2)) : null,
      intervalLowSpeedRatio:
        st.intervalLowSpeedRatio != null ? Number(st.intervalLowSpeedRatio.toFixed(4)) : null
    };
  });

  console.log("低速候选识别统计", {
    ...driftObservationSummary,
    directionIntervalCount: directionDriftIntervals.length,
    lowSpeedIntervalCount: lowSpeedDriftIntervals.length,
    combinedIntervalCount: driftIntervals.length
  });
  console.log("候选区间来源对照（空间合并后、时长过滤前）");
  console.table(spatialRows);

  console.log("角度漂移观测-向量x轴夹角序列", vectorAngleFromXAxisSeries);
  console.log("角度漂移观测-相邻向量夹角序列", turnAngleSeries);
  console.log("角度漂移观测-阈值模式", {
    thresholdMode,
    useFallback,
    fallbackReason
  });
  console.log("角度漂移观测-退化识别统计", {
    p10,
    p50,
    p90,
    spread,
    band,
    bandRatio,
    highScoreRatio,
    sufficientSamples,
    distributionDegraded,
    highnessGate
  });
  console.log("角度漂移观测-区间阈值", {
    highThreshold,
    lowThreshold,
    quantileHighThreshold,
    quantileLowThreshold
  });
  console.log("角度漂移观测-方向漂移原始识别区间", directionDriftIntervals);
  console.log("角度漂移观测-低速候选识别区间", lowSpeedDriftIntervals);
  console.log("角度漂移观测-合并候选区间（方向∪低速，索引轴）", driftIntervals);
  console.log("角度漂移观测-规则区间后处理统计", {
    rawCount: mergedDriftResult.rawCount,
    mergedCount: mergedDriftResult.mergedCount,
    durationFilteredCount: mergedDriftResult.durationFilteredCount,
    densityFilteredCount: mergedDriftIntervals.length,
    releasedAsNormalCount: releasedMergedIntervalCount
  });
  console.log("角度漂移观测-规则合并过滤区间", mergedDriftIntervals);

  if (getConfig().openDebug) {
    densityScoredMergedIntervals.forEach((item) => {
      console.log("停留区间DBSCAN密度观测", {
        intervalId: item.intervalId,
        startTime: item.interval.startTime || null,
        endTime: item.interval.endTime || null,
        pointCount: item.pointCount,
        sampledPointCount: item.sampledPointCount,
        epsMeters: driftConfig.densityEpsMeters,
        minPts: driftConfig.densityMinPts,
        sampleTriggerCount: driftConfig.densitySampleTriggerCount,
        maxPoints: driftConfig.densityMaxPoints,
        densityScoreThreshold: driftConfig.densityScoreThreshold,
        keepAsStop: item.keepAsStop,
        ...(item.densityMetrics || {})
      });
    });
  }

  return {
    vectorAngleFromXAxisSeries,
    turnAngleSeries,
    driftIntervals,
    mergedDriftIntervals,
    thresholdMeta: {
      thresholdMode,
      useFallback,
      fallbackReason,
      highThreshold,
      lowThreshold,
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
      densityScoreThreshold: driftConfig.densityScoreThreshold,
      densityFilteredCount: mergedDriftIntervals.length,
      releasedAsNormalCount: releasedMergedIntervalCount,
      driftObservationSummary
    }
  };
}

/**
 * 执行 driftObserve 阶段（Stage 契约包装）。
 *
 * @param input {@code ctx.dtEst}/{@code driftRuntimeOverrides} 来自 prepareContext
 * @returns 轨迹不变；artifacts 含区间与 turnAngleSeries
 */
export function stageDriftObserve(input) {
  const { points, config, ctx = {} } = input;
  const deltaTSeconds = ctx.dtEst?.deltaTSeconds;
  const runtimeOverrides = ctx.driftRuntimeOverrides || {};
  const result = observeStopPointDirectionDrift(points, deltaTSeconds, runtimeOverrides);
  const driftCfgPreview = resolveDriftObservationConfig(deltaTSeconds, runtimeOverrides);
  console.log("[Δt动态参数]", {
    useAdaptive: config.driftObserveUseDeltaTAdaptiveParams !== false,
    deltaTSeconds,
    temporalAdaptationMeta: driftCfgPreview.temporalAdaptationMeta,
    runtime: {
      windowSize: driftCfgPreview.windowSize,
      startStreak: driftCfgPreview.startStreak,
      endStreak: driftCfgPreview.endStreak,
      minFallbackSampleSize: driftCfgPreview.minFallbackSampleSize
    }
  });

  const intervalCount = (result.mergedDriftIntervals || []).length;
  return {
    points,
    artifacts: {
      turnAngleSeries: result.turnAngleSeries,
      mergedDriftIntervals: result.mergedDriftIntervals,
      driftObservationMeta: result.thresholdMeta,
      driftCfgPreview
    },
    diagnostics: [
      diag("driftObserve", `mergedIntervals=${intervalCount}`, {
        mergedIntervalCount: intervalCount
      })
    ]
  };
}
