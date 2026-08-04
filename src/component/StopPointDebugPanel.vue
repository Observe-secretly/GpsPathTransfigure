<template>
  <button
    v-if="!debugVisible"
    class="stoppoint-debug-button"
    type="button"
    @click="toggleDebug"
  >
    数据观测
  </button>

  <div
    v-if="debugVisible"
    class="stoppoint-debug-window"
    :style="{ left: `${debugPos.x}px`, top: `${debugPos.y}px` }"
  >
    <div class="stoppoint-debug-header" @mousedown="startDrag">
      <div class="stoppoint-debug-title">数据观测（漂移 / 速度 / 阈值序列）</div>
      <button class="stoppoint-debug-close" type="button" @click="debugVisible = false">
        ×
      </button>
    </div>

    <div class="stoppoint-debug-body">
      <div class="charts-scroll">
        <div
          v-for="chart in chartCards"
          :key="chart.id"
          class="stoppoint-chart-card"
        >
          <div class="stoppoint-chart-title">{{ chart.title }}</div>
          <div v-if="chart.subtitle" class="stoppoint-chart-subtitle">{{ chart.subtitle }}</div>
          <div v-if="chart.id === 'signalThreshold'" class="stoppoint-chart-legend">
            <div>· <b>折线 Y</b>：本趟实际用于「方向滞回」判定的信号</div>
            <div>· <b>红线 high</b>：超过则开始一段方向候选；<b>蓝线 low</b>：跌破则结束</div>
            <div>· <b>着色</b>：仍是最终停留区间（仅对照）</div>
            <div class="stoppoint-chart-legend-meta">{{ signalModeHint }}</div>
          </div>
          <div class="stoppoint-chart-box">
            <TurnAngleChart
              :data="turnAngleSeries"
              :valueKey="chart.valueKey"
              :colorKey="chart.colorKey"
              :fallbackColorKey="chart.fallbackColorKey"
              :yMin="chart.yMin"
              :yMax="chart.yMax"
              :referenceLines="chart.referenceLines || []"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import TurnAngleChart from './TurnAngleChart.vue';
import { CHART_CATALOG } from './debug/debugViewModel.js';

const props = defineProps({
  turnAngleSeries: { type: Array, default: () => [] },
  driftObservationMeta: { type: Object, default: null }
});

const debugVisible = ref(false);
const debugPos = ref({ x: 12, y: 80 });

let isDragging = false;
let dragOffset = { x: 0, y: 0 };

const useFallbackSignal = computed(() => props.driftObservationMeta?.useFallback === true);

const signalValueKey = computed(() =>
  useFallbackSignal.value ? 'fallbackSignal' : 'driftScore'
);

const signalSubtitle = computed(() => {
  const meta = props.driftObservationMeta;
  if (!meta) return '本图回答：方向候选是用什么信号、按什么阈值切出来的';
  if (useFallbackSignal.value) {
    return '本图回答：方向候选信号与阈值 · 当前为固定角度兜底模式';
  }
  return '本图回答：方向候选信号与阈值 · 当前为分位漂移分模式';
});

const signalModeHint = computed(() => {
  const meta = props.driftObservationMeta;
  if (!meta) return 'mode=--';
  const high = Number.isFinite(meta.highThreshold)
    ? Number(meta.highThreshold).toFixed(3)
    : '--';
  const low = Number.isFinite(meta.lowThreshold)
    ? Number(meta.lowThreshold).toFixed(3)
    : '--';
  if (useFallbackSignal.value) {
    const reason =
      Array.isArray(meta.fallbackReason) && meta.fallbackReason.length
        ? meta.fallbackReason.join(',')
        : '--';
    return `Y=|转角| · mode=fixed_angle_fallback · high=${high} · low=${low} · 原因=${reason}`;
  }
  return `Y=driftScore · mode=quantile_score · high=${high} · low=${low}`;
});

const thresholdReferenceLines = computed(() => {
  const meta = props.driftObservationMeta;
  if (!meta) return [];
  const lines = [];
  if (Number.isFinite(meta.highThreshold)) {
    lines.push({
      value: meta.highThreshold,
      label: `进入阈值 high=${Number(meta.highThreshold).toFixed(3)}`,
      color: 'rgba(220, 38, 38, 0.8)'
    });
  }
  if (Number.isFinite(meta.lowThreshold)) {
    lines.push({
      value: meta.lowThreshold,
      label: `退出阈值 low=${Number(meta.lowThreshold).toFixed(3)}`,
      color: 'rgba(37, 99, 235, 0.8)'
    });
  }
  return lines;
});

const chartCards = computed(() =>
  CHART_CATALOG.map((c) => {
    if (c.id === 'signalThreshold') {
      return {
        ...c,
        valueKey: signalValueKey.value,
        subtitle: signalSubtitle.value,
        referenceLines: thresholdReferenceLines.value
      };
    }
    return { ...c, referenceLines: [] };
  })
);

function toggleDebug() {
  debugVisible.value = !debugVisible.value;
}

function startDrag(e) {
  isDragging = true;
  dragOffset = {
    x: e.clientX - debugPos.value.x,
    y: e.clientY - debugPos.value.y
  };
  e.preventDefault();
}

function onDragMove(e) {
  if (!isDragging) return;
  debugPos.value = {
    x: Math.max(8, e.clientX - dragOffset.x),
    y: Math.max(8, e.clientY - dragOffset.y)
  };
}

function onDragEnd() {
  isDragging = false;
}

onMounted(() => {
  window.addEventListener('mousemove', onDragMove);
  window.addEventListener('mouseup', onDragEnd);
});

onUnmounted(() => {
  window.removeEventListener('mousemove', onDragMove);
  window.removeEventListener('mouseup', onDragEnd);
});
</script>

<style scoped>
.stoppoint-debug-button {
  position: fixed;
  top: 56px;
  right: 16px;
  z-index: 1020;
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 12px;
  padding: 8px 12px;
  background: rgba(255, 255, 255, 0.92);
  color: #1f1f1f;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  user-select: none;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.stoppoint-debug-button:hover {
  background: rgba(255, 255, 255, 0.98);
}

.stoppoint-debug-window {
  position: fixed;
  width: calc(100vw - 120px);
  height: 78vh;
  z-index: 1030;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(10px);
  resize: both;
  min-width: 480px;
  min-height: 320px;
  max-width: calc(100vw - 40px);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.12);
}

.stoppoint-debug-header {
  height: 38px;
  flex-shrink: 0;
  background: rgba(0, 0, 0, 0.72);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  cursor: move;
  user-select: none;
}

.stoppoint-debug-title {
  font-size: 12px;
  font-weight: 600;
}

.stoppoint-debug-close {
  border: none;
  background: transparent;
  color: #fff;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 6px;
}

.stoppoint-debug-body {
  position: relative;
  flex: 1;
  min-height: 0;
  background: rgba(255, 255, 255, 0.15);
}

.charts-scroll {
  height: 100%;
  overflow: auto;
  padding: 10px;
}

.stoppoint-chart-card {
  margin-bottom: 10px;
}

.stoppoint-chart-card:last-child {
  margin-bottom: 0;
}

.stoppoint-chart-title {
  font-size: 12px;
  font-weight: 600;
  color: #2f2f2f;
  margin-bottom: 2px;
}

.stoppoint-chart-subtitle {
  font-size: 10px;
  color: #6b7280;
  margin-bottom: 4px;
  line-height: 1.35;
}

.stoppoint-chart-legend {
  font-size: 10px;
  color: #4b5563;
  line-height: 1.45;
  margin-bottom: 6px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(249, 250, 251, 0.95);
  border: 1px solid rgba(0, 0, 0, 0.05);
}

.stoppoint-chart-legend b {
  font-weight: 700;
  color: #111827;
}

.stoppoint-chart-legend-meta {
  margin-top: 4px;
  color: #6b7280;
  word-break: break-all;
}

.stoppoint-chart-box {
  height: 180px;
  border-radius: 10px;
  overflow: hidden;
}
</style>
