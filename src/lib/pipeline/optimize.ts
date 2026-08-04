// @ts-nocheck
/**
 * 轨迹优化管线编排。
 *
 * <p>顺序：normalize → noise → prepareContext → driftObserve → stopReplace → finalize。
 * 各 Stage 遵守 {@link StageInput}/{@link StageOutput} 契约；{@code openDebug} 时挂载 {@code trace}。
 *
 * <p>内部调试：{@code config.stageFlags} 可关掉 skippable 阶段做对比观测；
 * required 阶段关掉也会强制跑，并在 trace 里标 forced。
 */
import { getConfig } from "../config/index.js";
import { stageNormalize } from "../stages/normalize.js";
import { stageNoise } from "../stages/noise.js";
import { stagePrepareContext } from "../stages/prepareContext.js";
import { stageDriftObserve } from "../stages/driftObserve.js";
import { createEmptyDriftObservationResult } from "../stages/driftObserve/emptyResult.js";
import { stageStopReplace } from "../stages/stopReplace.js";
import { stageFinalize } from "../stages/finalize.js";
import {
  getStageRegistry,
  isPipelineStageWanted
} from "./stageRegistry.js";

/**
 * 将阶段 diagnostics 与点数进出合并为 trace 条目。
 *
 * <p>多条 diagnostics 时以第一条为主，其余放入 {@code extra}。
 *
 * @param diagnostics 阶段诊断列表
 * @param pointsIn 进入点数
 * @param pointsOut 离开点数
 * @param gate 开关结果：enabled / skipped / forced / skipReason
 * @returns trace 单步对象
 */
function buildStageTraceEntries(diagnostics, pointsIn, pointsOut, gate = {}) {
  const list = Array.isArray(diagnostics) && diagnostics.length
    ? diagnostics
    : [{ stage: "unknown", summary: "" }];
  const [primary, ...rest] = list;
  const entry = {
    stage: primary.stage,
    summary: primary.summary,
    pointsIn,
    pointsOut,
    enabled: gate.enabled !== false,
    skipped: gate.skipped === true,
    forced: gate.forced === true
  };
  if (gate.skipReason) {
    entry.skipReason = gate.skipReason;
  }
  if (primary.details !== undefined) {
    entry.details = primary.details;
  }
  if (rest.length) {
    entry.extra = rest;
  }
  return entry;
}

/**
 * skippable 阶段关掉时的旁路输出（点数不变，必要时塞最小 artifacts）。
 *
 * @param stageId 阶段 id
 * @param points 当前轨迹
 * @returns 伪 StageOutput
 */
function buildSkippedStageOutput(stageId, points) {
  if (stageId === "driftObserve") {
    // 整阶跳过：给下游空区间，避免 stopReplace 读到 undefined 崩掉
    const empty = createEmptyDriftObservationResult();
    return {
      points,
      artifacts: {
        turnAngleSeries: empty.turnAngleSeries,
        mergedDriftIntervals: empty.mergedDriftIntervals,
        driftObservationMeta: empty.thresholdMeta,
        driftCfgPreview: null
      },
      diagnostics: [
        {
          stage: stageId,
          summary: "skipped by stageFlags",
          details: { skipped: true, reason: "stageFlags.driftObserve=false" }
        }
      ]
    };
  }
  return {
    points,
    diagnostics: [
      {
        stage: stageId,
        summary: "skipped by stageFlags",
        details: { skipped: true, reason: `stageFlags.${stageId}=false` }
      }
    ]
  };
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
  const stageFlags = config.stageFlags || {};
  let points = originalGpsPoints;
  let ctx = {};
  const stageTrace = [];

  /**
   * 执行单个 Stage：合并 artifacts 到 ctx，并记录 trace。
   *
   * @param stageId 登记表里的阶段 id
   * @param stageFn Stage 函数
   * @param extraCtx 额外上下文
   * @returns Stage 输出
   */
  const run = async (stageId, stageFn, extraCtx = {}) => {
    const pointsIn = Array.isArray(points) ? points.length : 0;
    const registry = getStageRegistry().find((s) => s.id === stageId);
    const capability = registry?.capability || "skippable";
    const wanted = isPipelineStageWanted(stageFlags, stageId);

    let output;
    let gate = {
      enabled: wanted,
      skipped: false,
      forced: false,
      skipReason: undefined
    };

    if (!wanted && capability === "skippable") {
      // 用户关掉了可跳过阶段：真正旁路
      output = buildSkippedStageOutput(stageId, points);
      gate.skipped = true;
      gate.skipReason = `stageFlags.${stageId}=false`;
    } else {
      if (!wanted && capability === "required") {
        // 必跑阶段：关掉也强制执行，避免后面缺 Δt / 缺结果对象
        gate.forced = true;
        gate.skipReason = `stageFlags.${stageId}=false but required`;
        if (config.openDebug) {
          console.warn(
            `[GpsPathTransfigure] stage "${stageId}" is required and will still run (stageFlags 关掉无效)。`
          );
        }
      }
      const input = {
        points,
        config,
        ctx: { ...ctx, ...extraCtx }
      };
      output = await stageFn(input);
    }

    points = output.points;
    const pointsOut = Array.isArray(points) ? points.length : 0;
    if (output.artifacts) {
      ctx = { ...ctx, ...output.artifacts };
    }
    stageTrace.push(
      buildStageTraceEntries(output.diagnostics, pointsIn, pointsOut, gate)
    );
    return output;
  };

  await run("normalize", stageNormalize);
  await run("noise", stageNoise);
  await run("prepareContext", stagePrepareContext);
  await run("driftObserve", stageDriftObserve);
  await run("stopReplace", stageStopReplace);
  const finalized = await run("finalize", stageFinalize);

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
