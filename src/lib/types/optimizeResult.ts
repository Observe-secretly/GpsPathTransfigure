import type { GpsPoint } from "./gps.js";

/**
 * {@code trace.stages} 中单步记录。
 */
export type TraceStageEntry = {
  /** 阶段名 */
  stage: string;
  /** 摘要 */
  summary?: string;
  /** 进入该阶段时的点数 */
  pointsIn: number;
  /** 离开该阶段时的点数 */
  pointsOut: number;
  /**
   * 用户期望是否开启（来自 stageFlags；缺省 true）。
   * 与 skipped/forced 配合：想关但 required 时仍会跑并标 forced。
   */
  enabled?: boolean;
  /** 是否真正跳过未执行算法（skippable 且关掉） */
  skipped?: boolean;
  /** required 阶段被关掉时仍强制执行 */
  forced?: boolean;
  /** 跳过或强制时的简短原因 */
  skipReason?: string;
  /** 结构化细节（driftObserve 可含 details.steps 子步骤摘要） */
  details?: unknown;
  /** 同阶段多余 diagnostics */
  extra?: unknown[];
};

/**
 * {@code openDebug: true} 时挂在 {@link OptimizeResult} 上的管线追踪。
 */
export type OptimizeTrace = {
  /** 按执行顺序的阶段摘要 */
  stages: TraceStageEntry[];
  /** 排障用上下文（不含全量轨迹） */
  context: {
    deltaTSeconds: number | null;
    payloadDegrade: boolean | null;
    mergedIntervalCount: number | null;
    finalPoints: number;
    stopPoints: number;
  };
};

/**
 * {@link optimize} 对外返回值。
 *
 * <p>字段语义保持与历史版本兼容；仅允许追加（如 {@code trace}）。
 */
export type OptimizeResult = {
  /** 转角/漂移诊断序列（调试面板） */
  turnAngleSeries?: unknown;
  /** 漂移阈值与观测元信息 */
  driftObservationMeta?: unknown;
  /** 停留替换吞点诊断 */
  swallowDebug?: unknown;
  /** 优化后主轨迹（停留段已换质心） */
  finalPoints: GpsPoint[];
  /** 按速度着色的渲染片段 */
  trajectoryPoints: unknown;
  /** 停留点集合 */
  stopPoints: GpsPoint[];
  /** 轨迹中心 */
  center: { lat: number; lng: number } | null;
  /** 建议缩放级别 */
  zoom: number;
  /** 运动/停留分段信息 */
  segmentInfo: unknown;
  startPoint: GpsPoint;
  endPoint: GpsPoint;
  /** 固定数量抽样点 */
  samplePoints: GpsPoint[];
  /** 全时段均速（含停留） */
  avgSpeed: string | number;
  /** 仅运动段均速 */
  moveAvgSpeed: string | number;
  /** 总里程（米） */
  totalMileage: number;
  /** 真实轨迹里程（米，不含虚线连接） */
  trajectoryMileage: number;
  /**
   * 管线追踪；仅 {@code openDebug: true} 时存在。
   */
  trace?: OptimizeTrace;
};
