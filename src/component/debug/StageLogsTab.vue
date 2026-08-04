<template>
  <div class="logs-tab">
    <div v-if="!trace" class="logs-empty">
      需 openDebug 后可用（勾选管线开关会自动重跑并开启）。
    </div>
    <div v-else-if="!details" class="logs-empty">当前节点无 diagnostics.details</div>
    <template v-else>
      <div class="logs-toolbar">
        <button type="button" class="logs-copy" @click="copyJson">复制 JSON</button>
        <span v-if="copied" class="logs-copied">已复制</span>
      </div>

      <div v-if="partition.scalars.length" class="logs-card">
        <div class="logs-title">标量</div>
        <div class="logs-grid">
          <div v-for="row in partition.scalars" :key="row.key" class="logs-item">
            <span class="k" :title="row.key">{{ fieldLabelZh(row.key) }}</span>
            <span class="v">{{ formatFieldValueZh(row.value) }}</span>
          </div>
        </div>
      </div>

      <div v-for="obj in partition.objects" :key="obj.key" class="logs-card">
        <button type="button" class="logs-fold-head" @click="toggleFold(obj.key)">
          <span>{{ folded[obj.key] === false ? '▾' : '▸' }}</span>
          <span>{{ fieldLabelZh(obj.key) }}</span>
        </button>
        <div v-show="folded[obj.key] === false" class="logs-grid">
          <div
            v-for="row in objectScalarRows(obj.value)"
            :key="`${obj.key}.${row.key}`"
            class="logs-item"
          >
            <span class="k" :title="row.key">{{ fieldLabelZh(row.key) }}</span>
            <span class="v">{{ formatFieldValueZh(row.value) }}</span>
          </div>
          <div v-if="!objectScalarRows(obj.value).length" class="logs-hint">
            无可展示标量（嵌套较深，请用复制 JSON）
          </div>
        </div>
      </div>

      <div v-for="table in partition.tables" :key="table.key" class="logs-card">
        <button type="button" class="logs-fold-head" @click="toggleFold(table.key)">
          <span>{{ folded[table.key] === false ? '▾' : '▸' }}</span>
          <span>{{ fieldLabelZh(table.key) }}（{{ table.rows.length }}）</span>
        </button>
        <div v-show="folded[table.key] === false" class="logs-table-wrap">
          <div v-if="!table.rows.length" class="logs-hint">空表</div>
          <table v-else class="logs-table">
            <thead>
              <tr>
                <th v-for="col in tableColumns(table.rows)" :key="col" :title="col">
                  {{ fieldLabelZh(col) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in table.rows" :key="idx">
                <td v-for="col in tableColumns(table.rows)" :key="col">
                  {{ formatCell(row[col]) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import {
  resolveLogDetails,
  partitionDetails,
  flattenScalarEntries,
  fieldLabelZh,
  formatFieldValueZh
} from './debugViewModel.js';

const props = defineProps({
  selectionKey: { type: String, required: true },
  trace: { type: Object, default: null }
});

const copied = ref(false);
const folded = reactive({});

const resolved = computed(() => resolveLogDetails(props.trace, props.selectionKey));
const details = computed(() => resolved.value.details);
const partition = computed(() => partitionDetails(details.value));

watch(
  details,
  (d) => {
    // 默认：表折叠，小对象展开
    Object.keys(folded).forEach((k) => delete folded[k]);
    if (!d) return;
    const { objects, tables } = partitionDetails(d);
    for (const o of objects) folded[o.key] = false;
    for (const t of tables) folded[t.key] = true;
  },
  { immediate: true }
);

function toggleFold(key) {
  folded[key] = folded[key] === false ? true : false;
}

function objectScalarRows(obj) {
  return flattenScalarEntries(obj, 40);
}

function tableColumns(rows) {
  if (!rows.length) return [];
  const keys = new Set();
  for (const row of rows.slice(0, 30)) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      Object.keys(row).forEach((k) => keys.add(k));
    }
  }
  return Array.from(keys);
}

function formatCell(v) {
  if (v == null) return '--';
  if (typeof v === 'boolean') return formatFieldValueZh(v);
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v);
    } catch {
      return String(v);
    }
  }
  return String(v);
}

async function copyJson() {
  if (!details.value) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(details.value, null, 2));
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 1200);
  } catch {
    /* ignore */
  }
}
</script>

<style scoped>
.logs-tab {
  font-size: 11px;
}

.logs-empty {
  color: #6b7280;
  padding: 8px 0;
  line-height: 1.45;
}

.logs-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.logs-copy {
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 6px;
  padding: 4px 8px;
  background: #fff;
  font-size: 11px;
  cursor: pointer;
}

.logs-copied {
  color: #059669;
  font-size: 10px;
}

.logs-card {
  margin-bottom: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(0, 0, 0, 0.06);
}

.logs-title {
  font-weight: 700;
  margin-bottom: 4px;
  color: #1f1f1f;
}

.logs-fold-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  border: none;
  background: transparent;
  padding: 2px 0;
  font-size: 11px;
  font-weight: 700;
  color: #1f1f1f;
  cursor: pointer;
  text-align: left;
}

.logs-grid {
  display: grid;
  gap: 3px;
  margin-top: 4px;
}

.logs-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.logs-item .k {
  color: #6b7280;
  max-width: 48%;
  word-break: break-all;
}

.logs-item .v {
  font-weight: 600;
  text-align: right;
  word-break: break-all;
}

.logs-hint {
  color: #9ca3af;
  margin-top: 4px;
}

.logs-table-wrap {
  overflow: auto;
  max-height: 240px;
  margin-top: 6px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 6px;
}

.logs-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;
}

.logs-table th,
.logs-table td {
  padding: 3px 5px;
  border-bottom: 1px solid rgba(0, 0, 0, 0.05);
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.logs-table th {
  position: sticky;
  top: 0;
  background: #f3f4f6;
  z-index: 1;
}
</style>
