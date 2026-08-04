/**
 * gpspathtransfigure 库入口。
 *
 * <p>对外稳定 API：{@link conf}、{@link optimize}、{@link setLanguage}。
 * 同时再导出类型、载荷解析、geo/math 工具，供调试与二次封装。
 *
 * <p>默认导出对象形状与历史 JS 包一致：
 * {@code { conf, optimize, setLanguage }}。
 */
import { conf, setLanguage } from "./config/index.js";
import { optimize } from "./pipeline/optimize.js";

export type { GpsPoint } from "./types/gps.js";
export type { StageInput, StageOutput, StageDiagnostics } from "./types/stage.js";
export type { LibraryConfig, PartialLibraryConfig } from "./types/config.js";
export type { OptimizeResult, OptimizeTrace, TraceStageEntry } from "./types/optimizeResult.js";

export { getConfig, conf, setLanguage } from "./config/index.js";
export { optimize } from "./pipeline/optimize.js";
export {
  getStageRegistry,
  getDriftObserveStepRegistry,
  DEFAULT_STAGE_FLAGS,
  mergeStageFlags
} from "./pipeline/stageRegistry.js";
export type {
  StageCapability,
  PipelineStageId,
  DriftObserveStepId,
  StageRegistryEntry,
  DriftStepRegistryEntry
} from "./pipeline/stageRegistry.js";
export type { StageFlags, DriftObserveStepsFlags } from "./types/config.js";
export {
  parseGpsExtraPayload,
  normalizePayloadHex14,
  isPayloadSatOnlyPlaceholder,
  normalizeGpsPointsWithPayload
} from "./utils/payload/parse.js";
export { assessGpsPayloadQuality } from "./utils/payload/quality.js";
export { calculateDistance } from "./utils/geo/distance.js";
export { degreesToRadians, radiansToDegrees } from "./utils/geo/angle.js";
export { calculateMilliseconds, estimateDeltaTSeconds } from "./utils/geo/time.js";
export { calculateCentroid, calculateGeographicalCenter } from "./utils/geo/center.js";
export {
  percentile,
  calculateMedian,
  calculateMad,
  detectMileageOutliers
} from "./utils/math/stats.js";
export {
  normalizeHeading360,
  circularMeanDeg,
  circularAbsDiffDeg,
  circularMadDeg
} from "./utils/math/circular.js";

/**
 * 默认导出：与 npm 历史用法兼容的门面对象。
 *
 * @property conf 合并运行配置
 * @property optimize 执行完整优化管线
 * @property setLanguage 设置文案语言
 */
const GpsPathTransfigure = {
  conf,
  optimize,
  setLanguage
};

export default GpsPathTransfigure;
