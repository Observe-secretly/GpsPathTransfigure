// @ts-nocheck
/**
 * 轨迹优化管线编排。
 *
 * <p>顺序：normalize → noise → prepareContext → driftObserve → stopReplace → finalize。
 * 各 Stage 遵守 {@link StageInput}/{@link StageOutput} 契约；{@code openDebug} 时挂载 {@code trace}。
 */
import { getConfig } from "../config/index.js";
import { stageNormalize } from "../stages/normalize.js";
import { stageNoise } from "../stages/noise.js";
import { stagePrepareContext } from "../stages/prepareContext.js";
import { stageDriftObserve } from "../stages/driftObserve.js";
import { stageStopReplace } from "../stages/stopReplace.js";
import { stageFinalize } from "../stages/finalize.js";

/**
 * 将阶段 diagnostics 与点数进出合并为 trace 条目。
 *
 * <p>多条 diagnostics 时以第一条为主，其余放入 {@code extra}。
 *
 * @param diagnostics 阶段诊断列表
 * @param pointsIn 进入点数
 * @param pointsOut 离开点数
 * @returns trace 单步对象
 */
function buildStageTraceEntries(diagnostics, pointsIn, pointsOut) {
  const list = Array.isArray(diagnostics) && diagnostics.length
    ? diagnostics
    : [{ stage: "unknown", summary: "" }];
  const [primary, ...rest] = list;
  const entry = {
    stage: primary.stage,
    summary: primary.summary,
    pointsIn,
    pointsOut
  };
  if (primary.details !== undefined) {
    entry.details = primary.details;
  }
  if (rest.length) {
    entry.extra = rest;
  }
  return entry;
}

/**
 * 轨迹优化主入口：串联全部 Stage 并组装对外结果。
 *
 * @param originalGpsPoints 原始 GPS 点数组
 * @returns {@link OptimizeResult}；{@code openDebug} 时含 {@code trace}
 * @throws {Error} finalize 未产出 {@code optimizeResult} 时抛出
 */
export async function optimize(originalGpsPoints) {
  const config = getConfig();
  let points = originalGpsPoints;
  let ctx = {};
  const stageTrace = [];

  /**
   * 执行单个 Stage：合并 artifacts 到 ctx，并记录 trace。
   *
   * @param stageFn Stage 函数
   * @param extraCtx 额外上下文
   * @returns Stage 输出
   */
  const run = async (stageFn, extraCtx = {}) => {
    const pointsIn = Array.isArray(points) ? points.length : 0;
    const input = {
      points,
      config,
      ctx: { ...ctx, ...extraCtx }
    };
    const output = await stageFn(input);
    points = output.points;
    const pointsOut = Array.isArray(points) ? points.length : 0;
    if (output.artifacts) {
      ctx = { ...ctx, ...output.artifacts };
    }
    stageTrace.push(buildStageTraceEntries(output.diagnostics, pointsIn, pointsOut));
    return output;
  };

  await run(stageNormalize);
  await run(stageNoise);
  await run(stagePrepareContext);
  await run(stageDriftObserve);
  await run(stageStopReplace);
  const finalized = await run(stageFinalize);

  const result = finalized.artifacts?.optimizeResult;
  if (!result) {
    throw new Error("stageFinalize did not produce optimizeResult");
  }

  // 仅调试模式挂载管线追踪，避免生产包体膨胀
  if (config.openDebug) {
    result.trace = {
      stages: stageTrace,
      context: {
        deltaTSeconds: ctx.dtEst?.deltaTSeconds ?? null,
        payloadDegrade: ctx.payloadQuality?.shouldDegrade ?? null,
        mergedIntervalCount: Array.isArray(ctx.mergedDriftIntervals)
          ? ctx.mergedDriftIntervals.length
          : null,
        finalPoints: result.finalPoints?.length ?? 0,
        stopPoints: result.stopPoints?.length ?? 0
      }
    };
  }

  return result;
}
