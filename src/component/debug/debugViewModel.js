/**
 * 调试 Dock 检视器用的纯视图模型：选中键、日志过滤、图表 catalog。
 */

export const DEFAULT_SELECTION_KEY = 'pipeline:driftObserve';

/** @typedef {'overview' | 'logs'} DebugTabId */

/**
 * @param {string} stageId
 * @returns {string}
 */
export function pipelineSelectionKey(stageId) {
  return `pipeline:${stageId}`;
}

/**
 * @param {string} stepId
 * @returns {string}
 */
export function driftSelectionKey(stepId) {
  return `drift:${stepId}`;
}

/**
 * @param {string} key
 * @returns {{ kind: 'pipeline' | 'drift', id: string } | null}
 */
export function parseSelectionKey(key) {
  if (!key || typeof key !== 'string') return null;
  const i = key.indexOf(':');
  if (i <= 0) return null;
  const kind = key.slice(0, i);
  const id = key.slice(i + 1);
  if ((kind !== 'pipeline' && kind !== 'drift') || !id) return null;
  return { kind, id };
}

/**
 * @param {import('../../lib/types/optimizeResult.js').OptimizeTrace | null | undefined} trace
 * @param {string} stageId
 */
export function findStageEntry(trace, stageId) {
  const stages = trace?.stages;
  if (!Array.isArray(stages)) return null;
  return stages.find((s) => s.stage === stageId) || null;
}

/** drift 子步骤 → 日志 details 中要露出的块键 */
const DRIFT_STEP_DETAIL_KEYS = {
  seriesAndThreshold: ['threshold', 'adaptiveParams'],
  directionIntervals: ['candidateSummary', 'intervalCounts', 'spatialRows'],
  lowSpeedIntervals: ['candidateSummary', 'intervalCounts', 'spatialRows'],
  combineCandidates: ['candidateSummary', 'intervalCounts', 'spatialRows'],
  motionReject: ['motionRejectRows'],
  durationSpatialMerge: ['intervalCounts', 'spatialRows'],
  densityScore: ['densityRows'],
  spatialGuard: ['spatialGuard'],
  annotateSeries: ['candidateSummary']
};

/**
 * 按选中节点过滤要展示的 details。
 *
 * @param {object | null | undefined} trace
 * @param {string} selectionKey
 * @returns {{ entry: object | null, details: object | null, filterKeys: string[] | null }}
 */
export function resolveLogDetails(trace, selectionKey) {
  const parsed = parseSelectionKey(selectionKey);
  if (!parsed) {
    return { entry: null, details: null, filterKeys: null };
  }

  if (parsed.kind === 'pipeline') {
    const entry = findStageEntry(trace, parsed.id);
    const details = entry?.details && typeof entry.details === 'object' ? entry.details : null;
    return { entry, details, filterKeys: null };
  }

  const entry = findStageEntry(trace, 'driftObserve');
  const full = entry?.details && typeof entry.details === 'object' ? entry.details : null;
  if (!full) {
    return { entry, details: null, filterKeys: null };
  }

  const keys = DRIFT_STEP_DETAIL_KEYS[parsed.id] || [];
  const filtered = {};
  for (const k of keys) {
    if (full[k] !== undefined) filtered[k] = full[k];
  }
  // 子步骤门控摘要始终附上对应 step（若有）
  if (Array.isArray(full.steps)) {
    const step = full.steps.find((s) => s.id === parsed.id);
    if (step) filtered.stepGate = step;
  }
  return {
    entry,
    details: Object.keys(filtered).length ? filtered : null,
    filterKeys: keys
  };
}

/**
 * 图表 catalog（与历史 6 图一致）。
 * signal 图的 referenceLines / valueKey 由调用方按 meta 补全。
 */
export const CHART_CATALOG = [
  {
    id: 'mergedStop',
    title: '最终停留区间（进 stopReplace）',
    subtitle: '后处理终点（反证 / 合并 / 密度 / 空间闸门之后）',
    valueKey: 'turnAngle',
    colorKey: 'driftMergedColor',
    fallbackColorKey: 'displayColor',
    yMin: -180,
    yMax: 180,
    needsSignalMeta: false
  },
  {
    id: 'directionRaw',
    title: '方向漂移原始候选（仅方向滞回）',
    subtitle: '不含低速并集与后续过滤',
    valueKey: 'turnAngle',
    colorKey: 'displayColor',
    fallbackColorKey: 'displayColor',
    yMin: -180,
    yMax: 180,
    needsSignalMeta: false
  },
  {
    id: 'signalThreshold',
    title: '识别信号与阈值（方向候选的入门判定）',
    subtitle: null,
    valueKey: null,
    colorKey: 'driftMergedColor',
    fallbackColorKey: 'displayColor',
    yMin: null,
    yMax: null,
    needsSignalMeta: true
  },
  {
    id: 'rawSpeed',
    title: '原始速度 rawSpeed（来自 p，km/h）',
    subtitle: null,
    valueKey: 'rawSpeed',
    colorKey: 'driftMergedColor',
    fallbackColorKey: 'displayColor',
    yMin: null,
    yMax: null,
    needsSignalMeta: false
  },
  {
    id: 'lowSpeedRatio',
    title: '窗口低速占比 windowLowSpeedRatio（0~100%）',
    subtitle: null,
    valueKey: 'windowLowSpeedRatioPct',
    colorKey: 'driftMergedColor',
    fallbackColorKey: 'displayColor',
    yMin: 0,
    yMax: 100,
    needsSignalMeta: false
  },
  {
    id: 'motionReject',
    title: '运动反证区间（高质量稳定运动释放）',
    subtitle: null,
    valueKey: 'rawSpeed',
    colorKey: 'motionRejectColor',
    fallbackColorKey: 'driftMergedColor',
    yMin: null,
    yMax: null,
    needsSignalMeta: false
  }
];

/**
 * 进入某节点时推荐的默认 Tab。
 * @param {string} selectionKey
 * @returns {DebugTabId}
 */
export function defaultTabForSelection(selectionKey) {
  const parsed = parseSelectionKey(selectionKey);
  if (!parsed) return 'overview';
  if (parsed.kind === 'pipeline' && (parsed.id === 'stopReplace' || parsed.id === 'finalize')) {
    return 'logs';
  }
  if (parsed.kind === 'pipeline' && parsed.id !== 'driftObserve') {
    return 'logs';
  }
  return 'overview';
}

/**
 * 从 details 抽出适合概览展示的扁平标量。
 * @param {object | null} details
 * @param {number} maxKeys
 * @returns {{ key: string, value: string }[]}
 */
export function flattenScalarEntries(details, maxKeys = 24) {
  if (!details || typeof details !== 'object') return [];
  const rows = [];
  for (const [key, value] of Object.entries(details)) {
    if (rows.length >= maxKeys) break;
    if (value == null) {
      rows.push({ key, value: 'null' });
      continue;
    }
    if (Array.isArray(value) || (typeof value === 'object' && value.constructor === Object)) {
      continue;
    }
    rows.push({ key, value: String(value) });
  }
  return rows;
}

/**
 * 将 details 拆成：标量、对象块、数组表。
 * @param {object | null} details
 */
export function partitionDetails(details) {
  const scalars = [];
  const objects = [];
  const tables = [];
  if (!details || typeof details !== 'object') {
    return { scalars, objects, tables };
  }
  for (const [key, value] of Object.entries(details)) {
    if (value == null || typeof value !== 'object') {
      scalars.push({ key, value });
      continue;
    }
    if (Array.isArray(value)) {
      tables.push({ key, rows: value });
      continue;
    }
    objects.push({ key, value });
  }
  return { scalars, objects, tables };
}

/** 字段键 → 中文名（支持 a.b 嵌套键；未命中则回退英文键） */
const FIELD_LABEL_ZH = {
  summary: '摘要',
  skipped: '已跳过',
  forced: '强制执行',
  skipReason: '跳过/强制原因',
  points: '点数变化',
  step: '子步骤',
  run: '是否执行',
  stepSkipReason: '子步骤跳过原因',
  stepGate: '子步骤门控',

  dtEst: 'Δt 估计',
  'dtEst.deltaTSeconds': '估计上报间隔（秒）',
  'dtEst.sampleCount': '估计用样本数',
  'dtEst.method': '估计方法',
  payloadQuality: 'p 载荷质量',
  'payloadQuality.shouldDegrade': '是否触发载荷降级',
  'payloadQuality.threshold': '降级判定阈值',
  'payloadQuality.totalPoints': '总点数',
  'payloadQuality.missingPCount': '缺 p 点数',
  'payloadQuality.satOnlyPlaceholderCount': '仅卫星占位点',
  'payloadQuality.invalidCount': '无效载荷点数',
  'payloadQuality.invalidRatio': '无效载荷占比',
  'payloadQuality.rule': '降级判定规则',
  configDefault: '配置默认开关',
  'configDefault.lowSpeedCandidateEnabled': '配置·低速候选',
  'configDefault.motionRejectEnabled': '配置·运动反证',
  runtime: '运行时生效开关',
  'runtime.lowSpeedCandidateEnabled': '运行时·低速候选',
  'runtime.motionRejectEnabled': '运行时·运动反证',

  mergedIntervalCount: '最终合并区间数',
  adaptiveParams: 'Δt 动态参数',
  'adaptiveParams.useAdaptive': '启用 Δt 自适应',
  'adaptiveParams.deltaTSeconds': '当前 Δt（秒）',
  'adaptiveParams.temporalAdaptationMeta': '时间自适应元信息',
  candidateSummary: '候选识别摘要',
  threshold: '阈值与退化统计',
  'threshold.thresholdMode': '阈值模式',
  'threshold.useFallback': '使用兜底阈值',
  'threshold.fallbackReason': '兜底原因',
  'threshold.highThreshold': '进入阈值 high',
  'threshold.lowThreshold': '退出阈值 low',
  'threshold.quantileHighThreshold': '分位 high',
  'threshold.quantileLowThreshold': '分位 low',
  'threshold.p10': '分数 P10',
  'threshold.p50': '分数 P50',
  'threshold.p90': '分数 P90',
  'threshold.spread': '分数离散度',
  'threshold.band': '分数带宽',
  'threshold.bandRatio': '带宽比',
  'threshold.highScoreRatio': '高分占比',
  'threshold.sufficientSamples': '样本是否充足',
  'threshold.distributionDegraded': '分布是否退化',
  'threshold.highnessGate': '高分门控',
  intervalCounts: '区间数量流水',
  'intervalCounts.directionIntervalCount': '方向候选区间数',
  'intervalCounts.lowSpeedIntervalCount': '低速候选区间数',
  'intervalCounts.combinedIntervalCount': '并集区间数',
  'intervalCounts.rawCount': '合并前原始数',
  'intervalCounts.mergedCount': '空间合并后',
  'intervalCounts.durationFilteredCount': '时长过滤后',
  'intervalCounts.densityFilteredCount': '密度判定后保留',
  'intervalCounts.releasedAsNormalCount': '密度释放为运动',
  'intervalCounts.spatialGuardKeptCount': '空间闸门保留',
  'intervalCounts.spatialReleasedIntervalCount': '空间闸门释放',
  spatialRows: '候选区间对照表',
  motionRejectRows: '运动反证对照表',
  spatialGuard: '空间闸门',
  'spatialGuard.enabled': '空间闸门开启',
  'spatialGuard.maxStopRadiusMeters': '最大停留半径（米）',
  'spatialGuard.maxStopDisplacementMeters': '最大净位移（米）',
  'spatialGuard.inputCount': '闸门输入区间数',
  'spatialGuard.keptCount': '闸门保留数',
  'spatialGuard.releasedCount': '闸门释放数',
  densityRows: '密度观测表',
  steps: '子步骤执行摘要',

  gpsPointsCount: '进入点数',
  finalPoints: '输出点数',
  stopIntervalCount: '停留区间数',
  expectedReplacedRawIndexCount: '预期替换 rawIndex 数',
  missingRawIndexCount: '缺失 rawIndex 数',
  unexpectedMissingCount: '非预期吞点数',
  unexpectedMissingRawIndexHead: '非预期吞点头几项',
  intervalDiag: '区间替换明细',
  tailExtraSwallow: '尾部额外吞点',

  stopPoints: '停留点数',
  abnormalPointRatioExceeded: '异常点占比超限',
  abnormalPointRatio: '异常点占比',
  abnormalPointRatioThreshold: '异常占比阈值',
  mileageOutlierCount: '里程异常点数',
  totalMileage: '总里程（米）',
  trajectoryMileage: '轨迹里程（米）',
  mileageComputeMs: '分段里程计算耗时（ms）',

  reason: '原因',
  pointCount: '点数',
  insufficient_points: '点数不足'
};

/**
 * @param {string} key 字段键（可含点号）
 * @returns {string}
 */
export function fieldLabelZh(key) {
  if (!key) return '';
  if (FIELD_LABEL_ZH[key]) return FIELD_LABEL_ZH[key];
  const leaf = String(key).split('.').pop();
  if (leaf && FIELD_LABEL_ZH[leaf]) return FIELD_LABEL_ZH[leaf];
  return String(key);
}

/**
 * 格式化概览/日志中的标量展示值。
 * @param {unknown} value
 * @returns {string}
 */
export function formatFieldValueZh(value) {
  if (value === null) return '空';
  if (value === undefined) return '未定义';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (Number.isInteger(value)) return String(value);
    return String(Number(value.toFixed(4)));
  }
  return String(value);
}

