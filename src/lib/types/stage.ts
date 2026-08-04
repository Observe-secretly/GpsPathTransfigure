import type { GpsPoint } from "./gps.js";

/**
 * 单个处理阶段的诊断条目。
 *
 * <p>供管线聚合为 {@code optimize} 返回的 {@code trace.stages}（仅 {@code openDebug} 时）。
 */
export type StageDiagnostics = {
  /** 阶段名，如 {@code normalize}、{@code driftObserve} */
  stage: string;
  /** 人类可读摘要 */
  summary?: string;
  /** 结构化细节（点数、降级标志等） */
  details?: unknown;
};

/**
 * 管线阶段统一入参契约。
 *
 * @typeParam TCfg 配置类型，默认扁平 {@link LibraryConfig} 兼容结构
 */
export type StageInput<TCfg = Record<string, unknown>> = {
  /** 本阶段输入轨迹（默认不原地修改） */
  points: GpsPoint[];
  /** 运行时配置快照 */
  config: TCfg;
  /** 上游 artifacts / 上下文（Δt、区间、payload 质量等） */
  ctx?: Record<string, unknown>;
};

/**
 * 管线阶段统一出参契约。
 *
 * @typeParam TArt 中间产物类型
 */
export type StageOutput<TArt = Record<string, unknown>> = {
  /** 本阶段输出轨迹（必须） */
  points: GpsPoint[];
  /** 供下游使用的中间产物 */
  artifacts?: TArt;
  /** 诊断信息 */
  diagnostics?: StageDiagnostics[];
};

/**
 * 构造一条阶段诊断记录。
 *
 * @param stage 阶段标识
 * @param summary 可选摘要文案
 * @param details 可选结构化细节
 * @returns 诊断对象
 */
export function diag(
  stage: string,
  summary?: string,
  details?: unknown
): StageDiagnostics {
  const d: StageDiagnostics = { stage };
  if (summary != null) d.summary = summary;
  if (details !== undefined) d.details = details;
  return d;
}
