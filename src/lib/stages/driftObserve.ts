// @ts-nocheck
/**
 * 兼容入口：历史路径 {@code stages/driftObserve.js} 转发到目录实现。
 *
 * <p>实现已拆至 {@link ./driftObserve/index.js}；保留本文件以免 Node ESM
 * 无法将 {@code driftObserve.js} 解析为目录 index。
 */
export {
  createEmptyDriftObservationResult,
  resolveDriftObservationConfig,
  observeStopPointDirectionDrift,
  stageDriftObserve,
  mapIntervalToGps
} from "./driftObserve/index.js";
