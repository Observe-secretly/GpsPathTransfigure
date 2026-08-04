/**
 * 管线阶段与漂移子步骤的「能力登记表」。
 *
 * <p>调试窗和 optimize 编排都读这份表，避免 UI 和算法各猜一套能不能关。
 * capability：
 * - required：关掉也会强制跑（下游离不开）
 * - skippable：关掉就旁路，点数/区间按旁路语义透传
 */

/** 阶段能力：必跑或可跳过 */
export type StageCapability = "required" | "skippable";

/** 主链路阶段 id（与 optimize 调用顺序一致） */
export type PipelineStageId =
  | "normalize"
  | "noise"
  | "prepareContext"
  | "driftObserve"
  | "stopReplace"
  | "finalize";

/** driftObserve 内部子步骤 id（与 observeStopPointDirectionDrift 真实顺序一致） */
export type DriftObserveStepId =
  | "seriesAndThreshold"
  | "directionIntervals"
  | "lowSpeedIntervals"
  | "combineCandidates"
  | "motionReject"
  | "durationSpatialMerge"
  | "densityScore"
  | "spatialGuard"
  | "annotateSeries";

/** 主链路阶段登记项 */
export type StageRegistryEntry = {
  id: PipelineStageId;
  /** 调试窗展示用中文名 */
  labelZh: string;
  capability: StageCapability;
  /** 关掉（或试图关掉）时会发生什么——给人看的说明 */
  bypassNoteZh: string;
};

/** 漂移子步骤登记项 */
export type DriftStepRegistryEntry = {
  id: DriftObserveStepId;
  labelZh: string;
  capability: StageCapability;
  bypassNoteZh: string;
  /**
   * 若存在对应的历史 *Enabled 配置键，生效时要和本步骤开关做 AND。
   * 没有旧键的步骤（如方向候选）只看 stageFlags.driftObserveSteps。
   */
  legacyEnabledKey?: string;
};

/** 主链路默认开关（全开） */
export const DEFAULT_PIPELINE_STAGE_FLAGS: Record<PipelineStageId, boolean> = {
  normalize: true,
  noise: true,
  prepareContext: true,
  driftObserve: true,
  stopReplace: true,
  finalize: true
};

/** 漂移子步骤默认开关（全开） */
export const DEFAULT_DRIFT_OBSERVE_STEPS: Record<DriftObserveStepId, boolean> = {
  seriesAndThreshold: true,
  directionIntervals: true,
  lowSpeedIntervals: true,
  combineCandidates: true,
  motionReject: true,
  durationSpatialMerge: true,
  densityScore: true,
  spatialGuard: true,
  annotateSeries: true
};

/**
 * 完整 stageFlags 默认值。
 *
 * <p>内部调试用：业务方默认不用改；demo 调试窗会动态拧这些开关。
 */
export const DEFAULT_STAGE_FLAGS = {
  ...DEFAULT_PIPELINE_STAGE_FLAGS,
  driftObserveSteps: { ...DEFAULT_DRIFT_OBSERVE_STEPS }
};

const PIPELINE_REGISTRY: StageRegistryEntry[] = [
  {
    id: "normalize",
    labelZh: "归一化（解析 p）",
    capability: "required",
    bypassNoteZh: "必跑：关掉也会强制执行。后面算速度/质量都依赖解析后的字段。"
  },
  {
    id: "noise",
    labelZh: "粗噪点过滤",
    capability: "skippable",
    bypassNoteZh: "可关：不跑飞点过滤，轨迹点数原样往下传。"
  },
  {
    id: "prepareContext",
    labelZh: "准备上下文（Δt / 载荷质量）",
    capability: "required",
    bypassNoteZh: "必跑：关掉也会强制执行。后面漂移观测要靠估计间隔和降级开关。"
  },
  {
    id: "driftObserve",
    labelZh: "漂移观测（停留候选）",
    capability: "skippable",
    bypassNoteZh: "可关：整阶跳过，不产出停留区间；子步骤也会全部不跑。"
  },
  {
    id: "stopReplace",
    labelZh: "停留质心替换",
    capability: "skippable",
    bypassNoteZh: "可关：不把停留段塌成质心，点位原样进入收尾。"
  },
  {
    id: "finalize",
    labelZh: "收尾组装结果",
    capability: "required",
    bypassNoteZh: "必跑：关掉也会强制执行。没有这一步就没有对外的 optimize 结果对象。"
  }
];

const DRIFT_STEP_REGISTRY: DriftStepRegistryEntry[] = [
  {
    id: "seriesAndThreshold",
    labelZh: "转角序列与阈值",
    capability: "required",
    bypassNoteZh: "必跑：没有转角/漂移分数，后面候选识别全没法做。"
  },
  {
    id: "directionIntervals",
    labelZh: "方向漂移候选",
    capability: "skippable",
    bypassNoteZh: "可关：方向候选为空，只剩低速（若还开着）或完全无候选。"
  },
  {
    id: "lowSpeedIntervals",
    labelZh: "低速候选",
    capability: "skippable",
    bypassNoteZh: "可关：不做窗口低速占比候选。还要和旧开关、p 载荷降级一起 AND。",
    legacyEnabledKey: "driftObserveLowSpeedCandidateEnabled"
  },
  {
    id: "combineCandidates",
    labelZh: "候选并集",
    capability: "required",
    bypassNoteZh: "必跑：只是把方向∪低速并起来，关掉语义不清且成本很低。"
  },
  {
    id: "motionReject",
    labelZh: "运动反证释放",
    capability: "skippable",
    bypassNoteZh: "可关：跳过「高质量稳定运动」反证，候选原样进合并。",
    legacyEnabledKey: "driftObserveMotionRejectEnabled"
  },
  {
    id: "durationSpatialMerge",
    labelZh: "时长过滤与空间合并",
    capability: "skippable",
    bypassNoteZh: "可关：跳过时长/空间合并，反证后的候选直接当「已合并」——排查合并过猛很有用。"
  },
  {
    id: "densityScore",
    labelZh: "密度二次判定（DBSCAN）",
    capability: "skippable",
    bypassNoteZh: "可关：不做密度打分，合并后的区间全部保留为停留。",
    legacyEnabledKey: "driftObserveDensityScoreEnabled"
  },
  {
    id: "spatialGuard",
    labelZh: "空间尺度闸门",
    capability: "skippable",
    bypassNoteZh: "可关：不做半径/位移超限释放，密度通过的区间原样留下。",
    legacyEnabledKey: "driftObserveSpatialGuardEnabled"
  },
  {
    id: "annotateSeries",
    labelZh: "序列着色标注",
    capability: "required",
    bypassNoteZh: "必跑：调试图表靠这些颜色字段；关掉图会很难看。"
  }
];

/** 主链路登记表（只读副本） */
export function getStageRegistry(): readonly StageRegistryEntry[] {
  return PIPELINE_REGISTRY;
}

/** 漂移子步骤登记表（只读副本） */
export function getDriftObserveStepRegistry(): readonly DriftStepRegistryEntry[] {
  return DRIFT_STEP_REGISTRY;
}

/**
 * 合并用户传入的 stageFlags（深合并 driftObserveSteps，避免浅合并把子步骤整表冲掉）。
 *
 * @param base 当前配置里的 stageFlags
 * @param incoming 用户 conf 传入的部分 stageFlags
 * @returns 合并后的完整 stageFlags
 */
export function mergeStageFlags(base: unknown, incoming: unknown) {
  const b =
    base && typeof base === "object"
      ? (base as Record<string, unknown>)
      : { ...DEFAULT_STAGE_FLAGS };
  const inc = incoming && typeof incoming === "object" ? (incoming as Record<string, unknown>) : {};

  const mergedSteps = {
    ...DEFAULT_DRIFT_OBSERVE_STEPS,
    ...(b.driftObserveSteps && typeof b.driftObserveSteps === "object"
      ? (b.driftObserveSteps as Record<string, boolean>)
      : {}),
    ...(inc.driftObserveSteps && typeof inc.driftObserveSteps === "object"
      ? (inc.driftObserveSteps as Record<string, boolean>)
      : {})
  };

  return {
    ...DEFAULT_PIPELINE_STAGE_FLAGS,
    ...Object.fromEntries(
      Object.entries(b).filter(([k]) => k !== "driftObserveSteps")
    ),
    ...Object.fromEntries(
      Object.entries(inc).filter(([k]) => k !== "driftObserveSteps")
    ),
    driftObserveSteps: mergedSteps
  };
}

/**
 * 判断主链路某阶段「用户是否想开」。
 * 缺省或非 false 都视为开。
 */
export function isPipelineStageWanted(
  stageFlags: Record<string, unknown> | null | undefined,
  id: PipelineStageId
): boolean {
  if (!stageFlags || typeof stageFlags !== "object") return true;
  return stageFlags[id] !== false;
}

/**
 * 判断漂移子步骤「用户是否想开」。
 */
export function isDriftStepWanted(
  stageFlags: Record<string, unknown> | null | undefined,
  id: DriftObserveStepId
): boolean {
  if (!stageFlags || typeof stageFlags !== "object") return true;
  const steps = stageFlags.driftObserveSteps;
  if (!steps || typeof steps !== "object") return true;
  return (steps as Record<string, unknown>)[id] !== false;
}
