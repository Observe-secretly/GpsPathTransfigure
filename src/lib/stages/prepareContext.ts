// @ts-nocheck
/**
 * Stage：上下文准备（不改轨迹点）。
 *
 * <p>估计 Δt、评估 p 载荷质量，并生成低速/运动反证的运行期覆写开关。
 */
import {
  assessGpsPayloadQuality,
  estimateDeltaTSeconds
} from "../utils/runtime.js";
import { diag } from "../types/stage.js";

/**
 * 执行 prepareContext 阶段。
 *
 * @param input 标准 Stage 入参
 * @returns 原轨迹 + {@code dtEst}/{@code payloadQuality}/{@code driftRuntimeOverrides}
 */
export function stagePrepareContext(input) {
  const { points, config } = input;
  const dtEst = estimateDeltaTSeconds(points);

  const payloadQuality = assessGpsPayloadQuality(points);
  const payloadQualityDetails = {
    shouldDegrade: payloadQuality.shouldDegrade,
    threshold: payloadQuality.threshold,
    totalPoints: payloadQuality.totalPoints,
    missingPCount: payloadQuality.missingPCount,
    satOnlyPlaceholderCount: payloadQuality.satOnlyPlaceholderCount,
    invalidCount: payloadQuality.invalidCount,
    invalidRatio: Number(payloadQuality.invalidRatio.toFixed(4)),
    rule: "missing_p_or_sat_only_placeholder"
  };

  const configLowSpeedEnabled = config.driftObserveLowSpeedCandidateEnabled !== false;
  const configMotionRejectEnabled = config.driftObserveMotionRejectEnabled !== false;
  const configDefault = {
    lowSpeedCandidateEnabled: configLowSpeedEnabled,
    motionRejectEnabled: configMotionRejectEnabled
  };
  const driftRuntimeOverrides = {
    lowSpeedCandidateEnabled: payloadQuality.shouldDegrade ? false : configLowSpeedEnabled,
    motionRejectEnabled: payloadQuality.shouldDegrade ? false : configMotionRejectEnabled
  };

  return {
    points,
    artifacts: {
      dtEst,
      payloadQuality,
      driftRuntimeOverrides
    },
    diagnostics: [
      diag("prepareContext", `deltaT=${dtEst.deltaTSeconds}s degrade=${payloadQuality.shouldDegrade}`, {
        dtEst,
        payloadQuality: payloadQualityDetails,
        configDefault,
        runtime: driftRuntimeOverrides
      })
    ]
  };
}
