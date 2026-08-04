// @ts-nocheck
/**
 * Stage：方向漂移 / 低速候选 / 密度二次判定 / 运动反证。
 *
 * <p>本目录按 reference 拆为私有步骤；对外仍通过本文件暴露
 * {@link stageDriftObserve} / {@link observeStopPointDirectionDrift}。
 *
 * <p>内部调试：{@code stageFlags.driftObserveSteps} 可逐个旁路子步骤，
 * 并与旧 {@code driftObserve*Enabled}、payload degrade 做 AND。
 */
import { getConfig } from "../../config/index.js";
import { diag } from "../../types/stage.js";
import {
  getDriftObserveStepRegistry,
  isDriftStepWanted
} from "../../pipeline/stageRegistry.js";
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
import { applySpatialGuard } from "./spatialGuard.js";
import { annotateTurnAngleSeries } from "./annotateSeries.js";

export { createEmptyDriftObservationResult } from "./emptyResult.js";
export { resolveDriftObservationConfig } from "./config.js";
export { mapIntervalToGps } from "./mapIntervalToGps.js";

/**
 * 汇总区间命运表（调试图「谁杀/谁留」）。
 *
 * <p>扁平列表，按 startIndex 排序；不追求完整血缘树。
 */
function buildIntervalFates({
  motionRejectRows,
  densityScoredMergedIntervals,
  spatialGuardRows,
  mergedDriftIntervals,
  turnAngleSeries,
  gpsPoints,
  densityScoreThreshold
}) {
  const fates = [];

  for (const row of motionRejectRows || []) {
    if (!row?.rejected) continue;
    fates.push({
      fate: "rejected_by_motion",
      source: row.source || "",
      startIndex: row.startIndex,
      endIndex: row.endIndex,
      startTime: row.startTime || null,
      endTime: row.endTime || null,
      durationMinutes: row.durationMinutes ?? null,
      detail: `medianRawSpeed=${row.medianRawSpeed ?? "--"} reason=${row.reason || ""}`
    });
  }

  for (const item of densityScoredMergedIntervals || []) {
    if (item?.keepAsStop) continue;
    const interval = item.interval || {};
    const snap = buildIntervalSnapshot(interval, turnAngleSeries, gpsPoints);
    const metrics = item.densityMetrics || {};
    fates.push({
      fate: "rejected_by_density",
      source: deriveIntervalSourceLabel(interval.sources),
      startIndex: interval.startIndex,
      endIndex: interval.endIndex,
      startTime: interval.startTime || snap?.startTime || null,
      endTime: interval.endTime || snap?.endTime || null,
      durationMinutes: snap ? Number((snap.durationMs / 60000).toFixed(2)) : null,
      detail: `densityScore=${metrics.densityScore ?? "--"} thr=${densityScoreThreshold ?? "--"}`
    });
  }

  for (const row of spatialGuardRows || []) {
    if (row?.kept) continue;
    const snap = buildIntervalSnapshot(row, turnAngleSeries, gpsPoints);
    fates.push({
      fate: "rejected_by_spatial",
      source: "",
      startIndex: row.startIndex,
      endIndex: row.endIndex,
      startTime: snap?.startTime || null,
      endTime: snap?.endTime || null,
      durationMinutes: snap ? Number((snap.durationMs / 60000).toFixed(2)) : null,
      detail: `radiusP90=${row.radiusP90 ?? "--"} displacement=${row.displacement ?? "--"} reason=${row.reason || ""}`
    });
  }

  for (const interval of mergedDriftIntervals || []) {
    const snap = buildIntervalSnapshot(interval, turnAngleSeries, gpsPoints);
    fates.push({
      fate: "kept_final",
      source: deriveIntervalSourceLabel(interval.sources),
      startIndex: interval.startIndex,
      endIndex: interval.endIndex,
      startTime: interval.startTime || snap?.startTime || null,
      endTime: interval.endTime || snap?.endTime || null,
      durationMinutes: snap ? Number((snap.durationMs / 60000).toFixed(2)) : null,
      detail: `id=${interval.id ?? "--"}`
    });
  }

  fates.sort((a, b) => {
    const ai = Number.isFinite(a.startIndex) ? a.startIndex : 0;
    const bi = Number.isFinite(b.startIndex) ? b.startIndex : 0;
    if (ai !== bi) return ai - bi;
    return String(a.fate).localeCompare(String(b.fate));
  });
  return fates;
}

/**
 * 解析漂移子步骤的「想开 / 实际开 / 是否强制」状态。
 *
 * <p>规则：steps 开关 ∧ 旧 *Enabled（若有）∧（低速/反证还可被 degrade 关掉，已体现在 driftConfig）。
 *
 * @param stageFlags 完整 stageFlags
 * @param driftConfig resolve 后的运行配置（已含 Enabled / overrides）
 * @returns steps 摘要数组 + 生效布尔表
 */
function resolveDriftStepGates(stageFlags, driftConfig) {
  const registry = getDriftObserveStepRegistry();
  const steps = [];
  const effective = {};

  for (const entry of registry) {
    const wanted = isDriftStepWanted(stageFlags, entry.id);
    let configAllows = true;
    if (entry.id === "lowSpeedIntervals") {
      configAllows = driftConfig.lowSpeedCandidateEnabled !== false;
    } else if (entry.id === "motionReject") {
      configAllows = driftConfig.motionRejectEnabled !== false;
    } else if (entry.id === "densityScore") {
      configAllows = driftConfig.densityScoreEnabled !== false;
    } else if (entry.id === "spatialGuard") {
      configAllows = driftConfig.spatialGuardEnabled !== false;
    }

    const forced = entry.capability === "required" && !wanted;
    // required：即使用户想关也跑；skippable：wanted 且 config 允许才跑
    const run =
      entry.capability === "required"
        ? true
        : wanted && configAllows;
    const skipped = !run;

    let skipReason;
    if (forced) {
      skipReason = `driftObserveSteps.${entry.id}=false but required`;
    } else if (!wanted) {
      skipReason = `driftObserveSteps.${entry.id}=false`;
    } else if (!configAllows) {
      skipReason = `${entry.legacyEnabledKey || "config"}/degrade off`;
    }

    steps.push({
      id: entry.id,
      labelZh: entry.labelZh,
      capability: entry.capability,
      wanted,
      run,
      skipped,
      forced,
      skipReason: skipReason || null
    });
    effective[entry.id] = run;
  }

  return { steps, effective };
}

/**
 * 观测轨迹方向漂移并产出停留候选区间（诊断 + 主停留参考）。
 *
 * <p>处理顺序（与拆分前一致，并追加空间闸门）：
 * 序列+阈值 → 方向候选 → 低速候选 → 候选并集 → 运动反证 →
 * 时长/空间合并 → 密度二次判定 → 空间闸门 → 标注序列。
 *
 * @param gpsPoints GPS 轨迹（至少 3 点）
 * @param deltaTSeconds 估计上报间隔（秒），用于动态点数参数
 * @param runtimeOverrides 运行期开关覆写（如 p 降级关闭低速/反证）
 * @returns 转角序列、合并区间、阈值元信息等（含 stepGates 调试摘要）
 */
export function observeStopPointDirectionDrift(gpsPoints, deltaTSeconds, runtimeOverrides) {
  if (!Array.isArray(gpsPoints) || gpsPoints.length < 3) {
    return {
      ...createEmptyDriftObservationResult(),
      debugDetails: {
        reason: "insufficient_points",
        pointCount: Array.isArray(gpsPoints) ? gpsPoints.length : 0
      }
    };
  }

  const driftConfig = resolveDriftObservationConfig(deltaTSeconds, runtimeOverrides);
  const stageFlags = getConfig().stageFlags;
  const { steps: stepGates, effective } = resolveDriftStepGates(stageFlags, driftConfig);

  // 把子步骤生效结果写回一份运行配置，下游旧 *Enabled 分支不用改两遍
  const effectiveConfig = {
    ...driftConfig,
    lowSpeedCandidateEnabled: effective.lowSpeedIntervals,
    motionRejectEnabled: effective.motionReject,
    densityScoreEnabled: effective.densityScore,
    spatialGuardEnabled: effective.spatialGuard
  };

  // —— 1. 转角序列与阈值（必跑）——
  const {
    vectorAngleFromXAxisSeries,
    turnAngleSeries,
    turnAngles,
    featureSeries,
    driftScoreSeries,
    thresholdMeta
  } = buildAngleAndDriftSeries(gpsPoints, effectiveConfig);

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

  // —— 2. 方向漂移候选（可关 → 空数组）——
  const directionDriftIntervals = effective.directionIntervals
    ? detectDirectionDriftIntervals(driftScoreSeries, thresholdMeta, effectiveConfig)
    : [];

  // —— 3. 低速候选（可关；effectiveConfig 已 AND）——
  const {
    windowLowSpeedRatioSeries,
    windowRawSpeedMedianSeries,
    lowSpeedDriftIntervals,
    ratioThr
  } = buildLowSpeedCandidates(turnAngles, gpsPoints, effectiveConfig);

  // —— 4. 候选并集（必跑）——
  const driftIntervals = combineCandidateIntervals(
    directionDriftIntervals,
    lowSpeedDriftIntervals,
    effectiveConfig
  );

  // —— 5. 运动反证（可关 → 候选原样保留）——
  const { motionKeptIntervals, motionRejectedIntervals, motionRejectRows } = applyMotionReject(
    driftIntervals,
    gpsPoints,
    turnAngleSeries,
    effectiveConfig
  );

  // —— 6. 时长过滤 + 空间合并（可关 → 反证后候选直接当已合并）——
  let mergedDriftResult;
  if (effective.durationSpatialMerge) {
    mergedDriftResult = buildMergedIntervals(
      motionKeptIntervals,
      turnAngleSeries,
      gpsPoints,
      effectiveConfig
    );
  } else {
    // 旁路：不做合并/时长过滤，方便对比「是不是合并把运动段吞了」
    mergedDriftResult = {
      rawCount: motionKeptIntervals.length,
      mergedCount: motionKeptIntervals.length,
      durationFilteredCount: motionKeptIntervals.length,
      intervals: motionKeptIntervals,
      spatialMergedRanges: motionKeptIntervals
    };
  }
  const mergedDriftIntervalsRaw = mergedDriftResult.intervals;

  // —— 7. 密度二次判定（可关）——
  const {
    densityScoredMergedIntervals,
    mergedDriftIntervals: densityKeptIntervals,
    releasedMergedIntervalCount
  } = filterIntervalsByDensity(mergedDriftIntervalsRaw, gpsPoints, effectiveConfig);

  // —— 8. 空间闸门（可关）——
  const {
    keptIntervals: mergedDriftIntervals,
    releasedIntervals: spatialReleasedIntervals,
    rows: spatialGuardRows
  } = applySpatialGuard(densityKeptIntervals, gpsPoints, effectiveConfig);
  const spatialReleasedIntervalCount = spatialReleasedIntervals.length;

  let withPCount = 0;
  let parseOkCount = 0;
  gpsPoints.forEach((pt) => {
    if (pt && pt.p !== undefined && pt.p !== null && String(pt.p).trim() !== "") withPCount++;
    if (pt && pt.pParseOk) parseOkCount++;
  });

  // —— 9. 序列着色（必跑，调试图依赖）——
  annotateTurnAngleSeries({
    turnAngleSeries,
    gpsPoints,
    driftConfig: effectiveConfig,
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
    // 这里展示的是「最终生效」值，和调试窗勾选/旧开关/降级一致，避免看岔
    lowSpeedCandidateEnabled: effectiveConfig.lowSpeedCandidateEnabled,
    lowSpeedThresholdKmh: effectiveConfig.lowSpeedThresholdKmh,
    lowSpeedRatioThreshold: effectiveConfig.lowSpeedRatioThreshold,
    motionRejectEnabled: effectiveConfig.motionRejectEnabled,
    motionRejectedIntervalCount: motionRejectedIntervals.length,
    spatialGuardEnabled: effectiveConfig.spatialGuardEnabled,
    spatialReleasedIntervalCount,
    densityScoreEnabled: effectiveConfig.densityScoreEnabled,
    directionIntervalsEnabled: effective.directionIntervals,
    durationSpatialMergeEnabled: effective.durationSpatialMerge,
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
    const st = computeIntervalRawSpeedStats(r, gpsPoints, effectiveConfig);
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

  const densityRows = densityScoredMergedIntervals.map((item) => ({
    intervalId: item.intervalId,
    startTime: item.interval.startTime || null,
    endTime: item.interval.endTime || null,
    pointCount: item.pointCount,
    sampledPointCount: item.sampledPointCount,
    epsMeters: effectiveConfig.densityEpsMeters,
    minPts: effectiveConfig.densityMinPts,
    sampleTriggerCount: effectiveConfig.densitySampleTriggerCount,
    maxPoints: effectiveConfig.densityMaxPoints,
    densityScoreThreshold: effectiveConfig.densityScoreThreshold,
    keepAsStop: item.keepAsStop,
    ...(item.densityMetrics || {})
  }));

  const debugDetails = {
    candidateSummary: {
      ...driftObservationSummary,
      directionIntervalCount: directionDriftIntervals.length,
      lowSpeedIntervalCount: lowSpeedDriftIntervals.length,
      combinedIntervalCount: driftIntervals.length
    },
    threshold: {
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
      highnessGate
    },
    intervalCounts: {
      directionIntervalCount: directionDriftIntervals.length,
      lowSpeedIntervalCount: lowSpeedDriftIntervals.length,
      combinedIntervalCount: driftIntervals.length,
      rawCount: mergedDriftResult.rawCount,
      mergedCount: mergedDriftResult.mergedCount,
      durationFilteredCount: mergedDriftResult.durationFilteredCount,
      densityFilteredCount: densityKeptIntervals.length,
      releasedAsNormalCount: releasedMergedIntervalCount,
      spatialGuardKeptCount: mergedDriftIntervals.length,
      spatialReleasedIntervalCount
    },
    spatialRows,
    motionRejectRows: effectiveConfig.motionRejectEnabled ? motionRejectRows : [],
    spatialGuard: {
      enabled: effectiveConfig.spatialGuardEnabled,
      maxStopRadiusMeters: effectiveConfig.maxStopRadiusMeters,
      maxStopDisplacementMeters: effectiveConfig.maxStopDisplacementMeters,
      inputCount: densityKeptIntervals.length,
      keptCount: mergedDriftIntervals.length,
      releasedCount: spatialReleasedIntervalCount,
      rows: spatialGuardRows
    },
    densityRows
  };

  const motionRejectRowsForFate = effectiveConfig.motionRejectEnabled ? motionRejectRows : [];
  const intervalFates = buildIntervalFates({
    motionRejectRows: motionRejectRowsForFate,
    densityScoredMergedIntervals,
    spatialGuardRows,
    mergedDriftIntervals,
    turnAngleSeries,
    gpsPoints,
    densityScoreThreshold: effectiveConfig.densityScoreThreshold
  });

  return {
    vectorAngleFromXAxisSeries,
    turnAngleSeries,
    driftIntervals,
    mergedDriftIntervals,
    stepGates,
    debugDetails,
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
      densityScoreThreshold: effectiveConfig.densityScoreThreshold,
      densityFilteredCount: densityKeptIntervals.length,
      releasedAsNormalCount: releasedMergedIntervalCount,
      spatialGuardEnabled: effectiveConfig.spatialGuardEnabled,
      spatialReleasedIntervalCount,
      driftObservationSummary,
      stepGates,
      intervalFates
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
  const adaptiveParams = {
    useAdaptive: config.driftObserveUseDeltaTAdaptiveParams !== false,
    deltaTSeconds,
    temporalAdaptationMeta: driftCfgPreview.temporalAdaptationMeta,
    runtime: {
      windowSize: driftCfgPreview.windowSize,
      startStreak: driftCfgPreview.startStreak,
      endStreak: driftCfgPreview.endStreak,
      minFallbackSampleSize: driftCfgPreview.minFallbackSampleSize
    }
  };

  const intervalCount = (result.mergedDriftIntervals || []).length;
  const insufficient = result.debugDetails?.reason === "insufficient_points";
  const summary = insufficient
    ? `insufficient_points count=${result.debugDetails.pointCount}`
    : `mergedIntervals=${intervalCount}`;

  return {
    points,
    artifacts: {
      turnAngleSeries: result.turnAngleSeries,
      mergedDriftIntervals: result.mergedDriftIntervals,
      driftObservationMeta: result.thresholdMeta,
      driftCfgPreview
    },
    diagnostics: [
      diag("driftObserve", summary, {
        mergedIntervalCount: intervalCount,
        adaptiveParams,
        // 子步骤执行摘要挂在 details.steps，主 trace 仍只有 6 步
        steps: result.stepGates || result.thresholdMeta?.stepGates || [],
        ...(result.debugDetails || {})
      })
    ]
  };
}
