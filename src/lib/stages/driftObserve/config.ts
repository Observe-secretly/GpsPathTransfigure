// @ts-nocheck
/**
 * 漂移观测运行期配置（Δt 自适应 + runtimeOverrides）。
 */
import { getConfig } from "../../config/index.js";

/**
 * 将外部传入的 Δt（秒）规范为可用于点数换算的有效值。
 * @param {number|undefined|null} deltaTSeconds
 * @returns {number} 有效 Δt（秒）
 */
function normalizeDeltaTSeconds(deltaTSeconds) {
  const fallbackSec = 60;
  const n = Number(deltaTSeconds);
  if (!Number.isFinite(n) || n <= 0) {
    return fallbackSec;
  }
  return Math.max(1, n);
}

/**
 * 漂移观测“时间尺度”目标（分钟语义）。
 */
function buildDriftTemporalTargetsMinutes() {
  const referenceDeltaTSec = 30;
  const minutesPerPoint = referenceDeltaTSec / 60;
  return {
    windowMinutes: getConfig().driftObserveWindowSize * minutesPerPoint,
    startStreakMinutes: getConfig().driftObserveStartStreak * minutesPerPoint,
    endStreakMinutes: getConfig().driftObserveEndStreak * minutesPerPoint,
    minFallbackSampleMinutes: getConfig().driftObserveMinFallbackSampleSize * minutesPerPoint,
    referenceDeltaTSec
  };
}

/**
 * 把分钟语义目标换算为点数型运行参数，并做上下限保护。
 */
function deriveDriftTemporalPointParams(deltaTSeconds, targets) {
  const dt = normalizeDeltaTSeconds(deltaTSeconds);
  const minutesToPoints = (minutes) => Math.max(1, Math.round((minutes * 60) / dt));
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  return {
    windowSize: clamp(minutesToPoints(targets.windowMinutes), 3, 60),
    startStreak: clamp(minutesToPoints(targets.startStreakMinutes), 1, 20),
    endStreak: clamp(minutesToPoints(targets.endStreakMinutes), 1, 30),
    minFallbackSampleSize: clamp(minutesToPoints(targets.minFallbackSampleMinutes), 3, 100),
    deltaTSecondsUsed: dt,
    targetsMinutes: targets
  };
}

/**
 * 整理漂移观测运行期配置（参数适配层）。
 *
 * @param deltaTSeconds 估计上报间隔（秒）；开启自适应时用于换算点数参数
 * @param runtimeOverrides 可选：{@code lowSpeedCandidateEnabled}/{@code motionRejectEnabled}
 * @returns 窗口、滞回 streak、分位/绝对阈值、合并与密度参数及 temporalAdaptationMeta
 */
export function resolveDriftObservationConfig(deltaTSeconds, runtimeOverrides) {
  const staticWindowSize = getConfig().driftObserveWindowSize;
  const staticStartStreak = getConfig().driftObserveStartStreak;
  const staticEndStreak = getConfig().driftObserveEndStreak;
  const staticMinFallbackSampleSize = getConfig().driftObserveMinFallbackSampleSize;

  const useAdaptive = getConfig().driftObserveUseDeltaTAdaptiveParams !== false;
  let windowSize = staticWindowSize;
  let startStreak = staticStartStreak;
  let endStreak = staticEndStreak;
  let minFallbackSampleSize = staticMinFallbackSampleSize;

  let temporalAdaptationMeta = {
    enabled: false,
    deltaTSecondsInput: deltaTSeconds ?? null,
    static: {
      windowSize: staticWindowSize,
      startStreak: staticStartStreak,
      endStreak: staticEndStreak,
      minFallbackSampleSize: staticMinFallbackSampleSize
    },
    adapted: null
  };

  if (useAdaptive) {
    const targets = buildDriftTemporalTargetsMinutes();
    const adapted = deriveDriftTemporalPointParams(deltaTSeconds, targets);
    windowSize = adapted.windowSize;
    startStreak = adapted.startStreak;
    endStreak = adapted.endStreak;
    minFallbackSampleSize = adapted.minFallbackSampleSize;
    temporalAdaptationMeta = {
      enabled: true,
      deltaTSecondsInput: deltaTSeconds ?? null,
      deltaTSecondsUsed: adapted.deltaTSecondsUsed,
      targetsMinutes: adapted.targetsMinutes,
      static: temporalAdaptationMeta.static,
      adapted: {
        windowSize: adapted.windowSize,
        startStreak: adapted.startStreak,
        endStreak: adapted.endStreak,
        minFallbackSampleSize: adapted.minFallbackSampleSize
      }
    };
  }

  const lowSpeedCandidateEnabled =
    runtimeOverrides?.lowSpeedCandidateEnabled !== undefined
      ? runtimeOverrides.lowSpeedCandidateEnabled !== false
      : getConfig().driftObserveLowSpeedCandidateEnabled !== false;
  const motionRejectEnabled =
    runtimeOverrides?.motionRejectEnabled !== undefined
      ? runtimeOverrides.motionRejectEnabled !== false
      : getConfig().driftObserveMotionRejectEnabled !== false;

  return {
    windowSize,
    startStreak,
    endStreak,
    highQuantile: getConfig().driftObserveHighQuantile,
    lowQuantile: getConfig().driftObserveLowQuantile,
    bandRatioMin: getConfig().driftObserveBandRatioMin,
    spreadMin: getConfig().driftObserveSpreadMin,
    absHighScore: getConfig().driftObserveAbsHighScore,
    absMedianScoreMin: getConfig().driftObserveAbsMedianScoreMin,
    highScoreRatioTrigger: getConfig().driftObserveHighScoreRatioTrigger,
    minFallbackSampleSize,
    temporalAdaptationMeta,
    absAngleHigh: getConfig().driftObserveAbsAngleHigh,
    absAngleLow: getConfig().driftObserveAbsAngleLow,
    normalColor: "#8a8f98",
    mergeDistanceThresholdMeters: getConfig().driftObserveMergeDistanceThresholdMeters,
    mergeGapMaxMinutes: getConfig().driftObserveMergeGapMaxMinutes,
    mergeBridgeGuardEnabled: getConfig().driftObserveMergeBridgeGuardEnabled !== false,
    mergeMaxGapPathMeters: getConfig().driftObserveMergeMaxGapPathMeters,
    mergeMaxGapExcursionMeters: getConfig().driftObserveMergeMaxGapExcursionMeters,
    minStopDurationMinutes: getConfig().driftObserveMinStopDurationMinutes,
    densityEpsMeters: getConfig().driftObserveDensityEpsMeters,
    densityMinPts: getConfig().driftObserveDensityMinPts,
    densitySampleTriggerCount: getConfig().driftObserveDensitySampleTriggerCount,
    densityMaxPoints: getConfig().driftObserveDensityMaxPoints,
    densityScoreThreshold: getConfig().driftObserveDensityScoreThreshold,
    densityScoreEnabled: getConfig().driftObserveDensityScoreEnabled !== false,
    spatialGuardEnabled: getConfig().driftObserveSpatialGuardEnabled !== false,
    maxStopRadiusMeters: getConfig().driftObserveMaxStopRadiusMeters,
    maxStopDisplacementMeters: getConfig().driftObserveMaxStopDisplacementMeters,
    lowSpeedCandidateEnabled,
    lowSpeedThresholdKmh: getConfig().driftObserveLowSpeedThresholdKmh,
    lowSpeedRatioThreshold: getConfig().driftObserveLowSpeedRatioThreshold,
    motionRejectEnabled,
    payloadRuntimeOverrides: runtimeOverrides ?? null,
    motionRejectMedianSpeedKmh: getConfig().driftObserveMotionRejectMedianSpeedKmh,
    motionRejectStableSpeedMaxMadKmh: getConfig().driftObserveMotionRejectStableSpeedMaxMadKmh,
    motionRejectStableDirectionMaxMadDeg: getConfig().driftObserveMotionRejectStableDirectionMaxMadDeg,
    motionRejectGoodHdopMax: getConfig().driftObserveMotionRejectGoodHdopMax,
    motionRejectGoodVdopMax: getConfig().driftObserveMotionRejectGoodVdopMax,
    motionRejectMinSatelliteCount: getConfig().driftObserveMotionRejectMinSatelliteCount,
    motionRejectQualityRatioThreshold: getConfig().driftObserveMotionRejectQualityRatioThreshold
  };
}
