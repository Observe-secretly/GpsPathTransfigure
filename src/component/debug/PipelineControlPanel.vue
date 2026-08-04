<template>
  <button
    v-if="!visible"
    class="pipeline-launch-button"
    type="button"
    @click="visible = true"
  >
    管线控制
  </button>

  <div
    v-if="visible"
    class="pipeline-window"
    :class="{ resizing: isResizing }"
    :style="windowStyle"
  >
    <div class="pipeline-window-header" @mousedown="startDrag">
      <div class="pipeline-window-title">
        管线控制
        <span v-if="rerunning" class="pipeline-busy">重跑中…</span>
      </div>
      <button
        class="pipeline-window-close"
        type="button"
        @mousedown.stop
        @click="visible = false"
      >
        ×
      </button>
    </div>

    <div class="pipeline-window-body">
      <div class="panel-split">
        <div class="panel-tree">
          <StageTree
            :localFlags="localFlags"
            :selectionKey="selectionKey"
            :trace="trace"
            :rerunning="rerunning"
            @select="onSelect"
            @pipelineToggle="onPipelineToggle"
            @driftToggle="onDriftStepToggle"
          />
        </div>
        <div class="panel-detail">
          <div class="debug-tabs">
            <button
              type="button"
              class="debug-tab"
              :class="{ active: activeTab === 'overview' }"
              @click="activeTab = 'overview'"
            >
              概览
            </button>
            <button
              type="button"
              class="debug-tab"
              :class="{ active: activeTab === 'logs' }"
              @click="activeTab = 'logs'"
            >
              日志
            </button>
          </div>
          <div class="debug-tab-panel">
            <StageOverviewTab
              v-if="activeTab === 'overview'"
              :selectionKey="selectionKey"
              :trace="trace"
              :driftObservationMeta="driftObservationMeta"
            />
            <StageLogsTab
              v-else
              :selectionKey="selectionKey"
              :trace="trace"
            />
          </div>
        </div>
      </div>
    </div>

    <div
      class="panel-resize-handle"
      title="拖拽调整大小"
      @mousedown.stop="startResize"
    />
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  DEFAULT_STAGE_FLAGS,
  getConfig
} from 'gpspathtransfigure';
import StageTree from './StageTree.vue';
import StageOverviewTab from './StageOverviewTab.vue';
import StageLogsTab from './StageLogsTab.vue';
import {
  DEFAULT_SELECTION_KEY,
  defaultTabForSelection
} from './debugViewModel.js';

const props = defineProps({
  rerunning: { type: Boolean, default: false },
  trace: { type: Object, default: null },
  driftObservationMeta: { type: Object, default: null }
});

const emit = defineEmits(['stageFlagsChange']);

const STORAGE_KEY = 'gpspath-pipeline-window-geom-v2';
const MIN_W = 400;
const MIN_H = 800;

function defaultSize() {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  return {
    w: Math.min(vw - 16, Math.max(MIN_W, Math.round(vw * 0.5))),
    h: Math.min(vh - 16, Math.max(MIN_H, Math.round(vh * 0.6)))
  };
}

function loadGeom() {
  const fallback = { x: 24, y: 72, ...defaultSize() };
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const g = JSON.parse(raw);
    const sized = defaultSize();
    return {
      x: Number.isFinite(g.x) ? g.x : 24,
      y: Number.isFinite(g.y) ? g.y : 72,
      // 仍尊重用户拖过的尺寸，但钳在最低宽高与视口内
      w: Number.isFinite(g.w)
        ? Math.min(window.innerWidth - 16, Math.max(MIN_W, g.w))
        : sized.w,
      h: Number.isFinite(g.h)
        ? Math.min(window.innerHeight - 16, Math.max(MIN_H, g.h))
        : sized.h
    };
  } catch {
    return fallback;
  }
}

function saveGeom() {
  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        x: pos.value.x,
        y: pos.value.y,
        w: size.value.w,
        h: size.value.h
      })
    );
  } catch {
    /* ignore */
  }
}

function cloneDefaultFlags() {
  const cfg = getConfig()?.stageFlags;
  return {
    ...DEFAULT_STAGE_FLAGS,
    ...(cfg || {}),
    driftObserveSteps: {
      ...DEFAULT_STAGE_FLAGS.driftObserveSteps,
      ...((cfg && cfg.driftObserveSteps) || {})
    }
  };
}

const visible = ref(false);
const localFlags = reactive(cloneDefaultFlags());
const selectionKey = ref(DEFAULT_SELECTION_KEY);
const activeTab = ref('overview');

const initial = loadGeom();
const pos = ref({ x: initial.x, y: initial.y });
const size = ref({ w: initial.w, h: initial.h });
const isResizing = ref(false);

const windowStyle = computed(() => ({
  left: `${pos.value.x}px`,
  top: `${pos.value.y}px`,
  width: `${size.value.w}px`,
  height: `${size.value.h}px`
}));

let dragging = false;
let dragOffset = { x: 0, y: 0 };
let resizeStart = { x: 0, y: 0, w: 0, h: 0 };

function onSelect(key) {
  selectionKey.value = key;
  activeTab.value = defaultTabForSelection(key);
}

function applyFlags() {
  emit('stageFlagsChange', {
    normalize: localFlags.normalize !== false,
    noise: localFlags.noise !== false,
    prepareContext: localFlags.prepareContext !== false,
    driftObserve: localFlags.driftObserve !== false,
    stopReplace: localFlags.stopReplace !== false,
    finalize: localFlags.finalize !== false,
    driftObserveSteps: { ...localFlags.driftObserveSteps }
  });
}

function onPipelineToggle(id, checked) {
  if (props.rerunning) return;
  localFlags[id] = checked;
  applyFlags();
}

function onDriftStepToggle(id, checked) {
  if (props.rerunning) return;
  localFlags.driftObserveSteps[id] = checked;
  applyFlags();
}

function startDrag(e) {
  if (e.button !== 0) return;
  dragging = true;
  dragOffset = {
    x: e.clientX - pos.value.x,
    y: e.clientY - pos.value.y
  };
  e.preventDefault();
}

function startResize(e) {
  if (e.button !== 0) return;
  isResizing.value = true;
  resizeStart = {
    x: e.clientX,
    y: e.clientY,
    w: size.value.w,
    h: size.value.h
  };
  e.preventDefault();
}

function onMove(e) {
  if (dragging) {
    pos.value = {
      x: Math.max(8, Math.min(window.innerWidth - 80, e.clientX - dragOffset.x)),
      y: Math.max(8, Math.min(window.innerHeight - 40, e.clientY - dragOffset.y))
    };
  } else if (isResizing.value) {
    const maxW = Math.max(MIN_W, window.innerWidth - pos.value.x - 8);
    const maxH = Math.max(MIN_H, window.innerHeight - pos.value.y - 8);
    size.value = {
      w: Math.min(maxW, Math.max(MIN_W, resizeStart.w + (e.clientX - resizeStart.x))),
      h: Math.min(maxH, Math.max(MIN_H, resizeStart.h + (e.clientY - resizeStart.y)))
    };
  }
}

function onUp() {
  if (dragging || isResizing.value) {
    dragging = false;
    isResizing.value = false;
    saveGeom();
  }
}

onMounted(() => {
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
});

onUnmounted(() => {
  window.removeEventListener('mousemove', onMove);
  window.removeEventListener('mouseup', onUp);
});

watch(
  () => props.rerunning,
  (v, old) => {
    if (old === true && v === false) {
      const next = cloneDefaultFlags();
      Object.assign(localFlags, next);
      localFlags.driftObserveSteps = { ...next.driftObserveSteps };
    }
  }
);
</script>

<style scoped>
.pipeline-launch-button {
  position: fixed;
  top: 16px;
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

.pipeline-launch-button:hover {
  background: rgba(255, 255, 255, 0.98);
}

.pipeline-window {
  position: fixed;
  z-index: 1040;
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.96);
  border-radius: 12px;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.25);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  overflow: hidden;
  min-width: 400px;
  min-height: min(800px, calc(100vh - 16px));
}

.pipeline-window.resizing {
  user-select: none;
}

.pipeline-window-header {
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

.pipeline-window-title {
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}

.pipeline-busy {
  font-size: 10px;
  font-weight: 600;
  color: #1e3a8a;
  background: #dbeafe;
  border-radius: 999px;
  padding: 1px 7px;
}

.pipeline-window-close {
  border: none;
  background: transparent;
  color: #fff;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 6px;
}

.pipeline-window-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.panel-split {
  display: flex;
  height: 100%;
  min-height: 0;
}

.panel-tree {
  width: 168px;
  flex-shrink: 0;
  overflow: auto;
  border-right: 1px solid rgba(0, 0, 0, 0.06);
  padding: 4px;
  background: rgba(249, 250, 251, 0.9);
}

.panel-detail {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.debug-tabs {
  display: flex;
  gap: 2px;
  padding: 4px 8px 0;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.debug-tab {
  border: none;
  background: transparent;
  padding: 5px 9px;
  font-size: 11px;
  font-weight: 600;
  color: #6b7280;
  cursor: pointer;
  border-bottom: 2px solid transparent;
}

.debug-tab.active {
  color: #111827;
  border-bottom-color: #111827;
}

.debug-tab-panel {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px 8px 10px;
}

.panel-resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  z-index: 6;
  background:
    linear-gradient(
      135deg,
      transparent 0 45%,
      rgba(0, 0, 0, 0.22) 45% 55%,
      transparent 55% 70%,
      rgba(0, 0, 0, 0.22) 70% 80%,
      transparent 80%
    );
}
</style>
