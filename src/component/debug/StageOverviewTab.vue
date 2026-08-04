<template>
  <div class="overview-tab">
    <div v-if="!hasContent" class="overview-empty">当前节点暂无概览数据</div>

    <template v-else>
      <div v-if="entryMeta.length" class="overview-card">
        <div class="overview-title">阶段状态</div>
        <div class="overview-grid">
          <div v-for="row in entryMeta" :key="row.key" class="overview-item">
            <span class="k">{{ row.key }}</span>
            <span class="v">{{ row.value }}</span>
          </div>
        </div>
      </div>

      <div v-if="scalarRows.length" class="overview-card">
        <div class="overview-title">关键字段</div>
        <div class="overview-grid">
          <div v-for="row in scalarRows" :key="row.key" class="overview-item">
            <span class="k">{{ row.key }}</span>
            <span class="v">{{ row.value }}</span>
          </div>
        </div>
      </div>

      <div v-if="showDriftSummary && summary" class="overview-card">
        <div class="overview-title">候选识别摘要（生效值）</div>
        <div class="overview-grid">
          <div class="overview-item">
            <span class="k">低速候选开关</span>
            <span class="v">{{ summary.lowSpeedCandidateEnabled ? '开启' : '关闭' }}</span>
          </div>
          <div class="overview-item">
            <span class="k">速度阈值 km/h</span>
            <span class="v">{{ summary.lowSpeedThresholdKmh }}</span>
          </div>
          <div class="overview-item">
            <span class="k">窗口低速占比阈值</span>
            <span class="v">{{ summary.lowSpeedRatioThreshold }}</span>
          </div>
          <div class="overview-item">
            <span class="k">方向候选点数</span>
            <span class="v">{{ summary.directionCandidatePoints }}</span>
          </div>
          <div class="overview-item">
            <span class="k">低速候选点数</span>
            <span class="v">{{ summary.lowSpeedCandidatePoints }}</span>
          </div>
          <div class="overview-item">
            <span class="k">合并后停留候选点数</span>
            <span class="v">{{ summary.mergedCandidatePoints }}</span>
          </div>
          <div class="overview-item">
            <span class="k">低速新增点数</span>
            <span class="v">{{ summary.lowSpeedOnlyPoints }}</span>
          </div>
          <div class="overview-item">
            <span class="k">带 p / 解析成功</span>
            <span class="v">{{ summary.withPCount }} / {{ summary.parseOkCount }}</span>
          </div>
          <div class="overview-item">
            <span class="k">运动反证释放区间</span>
            <span class="v">{{ summary.motionRejectedIntervalCount }}</span>
          </div>
          <div class="overview-item" v-if="summary.spatialGuardEnabled != null">
            <span class="k">空间闸门</span>
            <span class="v">{{ summary.spatialGuardEnabled ? '开启' : '关闭' }}</span>
          </div>
        </div>
      </div>

      <div v-if="showDriftSummary" class="overview-card">
        <div class="overview-title">区间命运（谁杀 / 谁留）</div>
        <div v-if="!intervalFates.length" class="overview-empty">本趟无区间命运记录</div>
        <template v-else>
          <div class="fate-counts">
            <span>最终保留 {{ fateCounts.kept }}</span>
            <span>运动反证 {{ fateCounts.motion }}</span>
            <span>密度否决 {{ fateCounts.density }}</span>
            <span>空间闸门 {{ fateCounts.spatial }}</span>
          </div>
          <div class="fate-table-wrap">
            <table class="fate-table">
              <thead>
                <tr>
                  <th>命运</th>
                  <th>来源</th>
                  <th>起止时间</th>
                  <th>时长(分)</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, idx) in intervalFates"
                  :key="`${row.fate}-${row.startIndex}-${idx}`"
                >
                  <td>
                    <span class="fate-badge" :data-fate="row.fate">{{ fateLabel(row.fate) }}</span>
                  </td>
                  <td>{{ row.source || '--' }}</td>
                  <td class="fate-time">{{ formatFateTimeRange(row) }}</td>
                  <td>{{ row.durationMinutes != null ? row.durationMinutes : '--' }}</td>
                  <td class="fate-detail">{{ row.detail || '--' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import {
  parseSelectionKey,
  findStageEntry,
  resolveLogDetails,
  flattenScalarEntries
} from './debugViewModel.js';

const props = defineProps({
  selectionKey: { type: String, required: true },
  trace: { type: Object, default: null },
  driftObservationMeta: { type: Object, default: null }
});

const FATE_LABELS = {
  kept_final: '最终保留',
  rejected_by_motion: '运动反证释放',
  rejected_by_density: '密度否决',
  rejected_by_spatial: '空间闸门释放'
};

const parsed = computed(() => parseSelectionKey(props.selectionKey));

const showDriftSummary = computed(() => {
  const p = parsed.value;
  return p && p.kind === 'pipeline' && p.id === 'driftObserve';
});

const summary = computed(() => props.driftObservationMeta?.driftObservationSummary || null);

const intervalFates = computed(() => {
  const list = props.driftObservationMeta?.intervalFates;
  return Array.isArray(list) ? list : [];
});

const fateCounts = computed(() => {
  const counts = { kept: 0, motion: 0, density: 0, spatial: 0 };
  for (const row of intervalFates.value) {
    if (row.fate === 'kept_final') counts.kept += 1;
    else if (row.fate === 'rejected_by_motion') counts.motion += 1;
    else if (row.fate === 'rejected_by_density') counts.density += 1;
    else if (row.fate === 'rejected_by_spatial') counts.spatial += 1;
  }
  return counts;
});

const entry = computed(() => {
  const p = parsed.value;
  if (!p) return null;
  if (p.kind === 'pipeline') return findStageEntry(props.trace, p.id);
  return findStageEntry(props.trace, 'driftObserve');
});

const entryMeta = computed(() => {
  const e = entry.value;
  if (!e) return [];
  const rows = [];
  if (e.summary) rows.push({ key: 'summary', value: e.summary });
  if (e.skipped) rows.push({ key: 'skipped', value: 'true' });
  if (e.forced) rows.push({ key: 'forced', value: 'true' });
  if (e.skipReason) rows.push({ key: 'skipReason', value: e.skipReason });
  if (Number.isFinite(e.pointsIn) && Number.isFinite(e.pointsOut)) {
    rows.push({ key: 'points', value: `${e.pointsIn} → ${e.pointsOut}` });
  }
  const p = parsed.value;
  if (p?.kind === 'drift') {
    const step = e?.details?.steps?.find((s) => s.id === p.id);
    if (step) {
      rows.push({ key: 'step', value: step.labelZh || step.id });
      rows.push({ key: 'run', value: String(!!step.run) });
      if (step.skipReason) rows.push({ key: 'stepSkipReason', value: step.skipReason });
    }
  }
  return rows;
});

const scalarRows = computed(() => {
  const { details } = resolveLogDetails(props.trace, props.selectionKey);
  // 概览只展示顶层标量，避免大表
  if (!details) return [];
  const top = {};
  for (const [k, v] of Object.entries(details)) {
    if (v == null || typeof v !== 'object') top[k] = v;
    else if (!Array.isArray(v) && typeof v === 'object') {
      // 嵌套对象取一层标量前缀
      for (const [ik, iv] of Object.entries(v)) {
        if (iv == null || typeof iv !== 'object') top[`${k}.${ik}`] = iv;
      }
    }
  }
  return flattenScalarEntries(top, 20);
});

const hasContent = computed(
  () =>
    entryMeta.value.length > 0 ||
    scalarRows.value.length > 0 ||
    (showDriftSummary.value && (summary.value || intervalFates.value.length))
);

function fateLabel(fate) {
  return FATE_LABELS[fate] || fate || '--';
}

function formatFateTimeRange(row) {
  return `${row?.startTime || '--'} → ${row?.endTime || '--'}`;
}
</script>

<style scoped>
.overview-tab {
  font-size: 11px;
}

.overview-empty {
  color: #6b7280;
  padding: 8px 0;
}

.overview-card {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(0, 0, 0, 0.06);
}

.overview-title {
  font-size: 12px;
  font-weight: 700;
  color: #1f1f1f;
  margin-bottom: 6px;
}

.overview-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 4px 8px;
}

.overview-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: #374151;
}

.overview-item .k {
  color: #6b7280;
  flex-shrink: 0;
  max-width: 55%;
  word-break: break-all;
}

.overview-item .v {
  font-weight: 600;
  color: #111827;
  text-align: right;
  word-break: break-all;
}

.fate-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-weight: 600;
  color: #374151;
  margin-bottom: 6px;
}

.fate-table-wrap {
  overflow: auto;
  max-height: 200px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 8px;
}

.fate-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}

.fate-table th,
.fate-table td {
  padding: 4px 6px;
  text-align: left;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  vertical-align: top;
}

.fate-table th {
  position: sticky;
  top: 0;
  background: #f3f4f6;
  color: #4b5563;
  font-weight: 600;
  z-index: 1;
}

.fate-time {
  white-space: nowrap;
  color: #4b5563;
}

.fate-detail {
  color: #6b7280;
  word-break: break-all;
}

.fate-badge {
  display: inline-block;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 9px;
  font-weight: 600;
  background: #e5e7eb;
  color: #374151;
  white-space: nowrap;
}

.fate-badge[data-fate='kept_final'] {
  background: #d1fae5;
  color: #065f46;
}

.fate-badge[data-fate='rejected_by_motion'] {
  background: #fee2e2;
  color: #991b1b;
}

.fate-badge[data-fate='rejected_by_density'] {
  background: #ffedd5;
  color: #9a3412;
}

.fate-badge[data-fate='rejected_by_spatial'] {
  background: #e0e7ff;
  color: #3730a3;
}
</style>
