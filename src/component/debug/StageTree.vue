<template>
  <div class="stage-tree">
    <div
      v-for="stage in pipelineStages"
      :key="stage.id"
      class="stage-tree-block"
    >
      <div
        class="stage-tree-row"
        :class="{ active: selectionKey === pipelineKey(stage.id) }"
        @click="selectPipeline(stage.id)"
      >
        <input
          type="checkbox"
          class="stage-tree-check"
          :checked="localFlags[stage.id] !== false"
          :disabled="stage.capability === 'required' || rerunning"
          :title="stage.bypassNoteZh"
          @click.stop
          @change="onPipelineToggle(stage.id, $event.target.checked)"
        />
        <button
          v-if="stage.id === 'driftObserve'"
          type="button"
          class="stage-tree-expand"
          :aria-expanded="driftExpanded"
          @click.stop="driftExpanded = !driftExpanded"
        >
          {{ driftExpanded ? '▾' : '▸' }}
        </button>
        <span v-else class="stage-tree-expand-spacer" />
        <span class="stage-tree-label" :title="stage.bypassNoteZh">
          {{ stage.labelZh }}
          <span v-if="stage.capability === 'required'" class="stage-tree-tag">必跑</span>
        </span>
        <span v-if="badgeText(stage.id)" class="stage-tree-badge" :data-kind="badgeKind(stage.id)">
          {{ badgeText(stage.id) }}
        </span>
      </div>

      <div v-if="stage.id === 'driftObserve' && driftExpanded" class="stage-tree-children">
        <div
          v-for="step in driftSteps"
          :key="step.id"
          class="stage-tree-row child"
          :class="{ active: selectionKey === driftKey(step.id) }"
          @click="selectDrift(step.id)"
        >
          <input
            type="checkbox"
            class="stage-tree-check"
            :checked="localFlags.driftObserveSteps[step.id] !== false"
            :disabled="
              step.capability === 'required' ||
              localFlags.driftObserve === false ||
              rerunning
            "
            :title="step.bypassNoteZh"
            @click.stop
            @change="onDriftToggle(step.id, $event.target.checked)"
          />
          <span class="stage-tree-expand-spacer" />
          <span class="stage-tree-label" :title="step.bypassNoteZh">
            {{ step.labelZh }}
            <span v-if="step.capability === 'required'" class="stage-tree-tag">必跑</span>
          </span>
          <span
            v-if="driftStepBadge(step.id)"
            class="stage-tree-badge"
            :data-kind="driftStepBadgeKind(step.id)"
          >
            {{ driftStepBadge(step.id) }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import {
  getStageRegistry,
  getDriftObserveStepRegistry
} from 'gpspathtransfigure';
import {
  pipelineSelectionKey,
  driftSelectionKey,
  findStageEntry
} from './debugViewModel.js';

const props = defineProps({
  localFlags: { type: Object, required: true },
  selectionKey: { type: String, required: true },
  trace: { type: Object, default: null },
  rerunning: { type: Boolean, default: false }
});

const emit = defineEmits(['select', 'pipelineToggle', 'driftToggle']);

const pipelineStages = getStageRegistry();
const driftSteps = getDriftObserveStepRegistry();
const driftExpanded = ref(true);

const pipelineKey = pipelineSelectionKey;
const driftKey = driftSelectionKey;

const driftEntry = computed(() => findStageEntry(props.trace, 'driftObserve'));

function selectPipeline(id) {
  emit('select', pipelineSelectionKey(id));
}

function selectDrift(id) {
  emit('select', driftSelectionKey(id));
}

function onPipelineToggle(id, checked) {
  emit('pipelineToggle', id, checked);
}

function onDriftToggle(id, checked) {
  emit('driftToggle', id, checked);
}

function badgeKind(stageId) {
  const entry = findStageEntry(props.trace, stageId);
  if (!entry) return 'plain';
  if (entry.skipped) return 'skipped';
  if (entry.forced) return 'forced';
  return 'plain';
}

function badgeText(stageId) {
  const entry = findStageEntry(props.trace, stageId);
  if (!entry) return '';
  if (entry.skipped) return 'skipped';
  if (entry.forced) return 'forced';
  if (Number.isFinite(entry.pointsIn) && Number.isFinite(entry.pointsOut)) {
    return `${entry.pointsIn}→${entry.pointsOut}`;
  }
  return '';
}

function driftStepGate(stepId) {
  const steps = driftEntry.value?.details?.steps;
  if (!Array.isArray(steps)) return null;
  return steps.find((s) => s.id === stepId) || null;
}

function driftStepBadgeKind(stepId) {
  const g = driftStepGate(stepId);
  if (!g) return 'plain';
  if (g.skipped) return 'skipped';
  if (g.forced) return 'forced';
  return 'plain';
}

function driftStepBadge(stepId) {
  const g = driftStepGate(stepId);
  if (!g) return '';
  if (g.skipped) return 'skipped';
  if (g.forced) return 'forced';
  if (g.run) return 'run';
  return '';
}
</script>

<style scoped>
.stage-tree {
  font-size: 11px;
  color: #374151;
  padding: 4px 0;
}

.stage-tree-block + .stage-tree-block {
  margin-top: 2px;
}

.stage-tree-row {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  padding: 4px 6px;
  border-radius: 6px;
  cursor: pointer;
  line-height: 1.35;
}

.stage-tree-row:hover {
  background: rgba(0, 0, 0, 0.04);
}

.stage-tree-row.active {
  background: rgba(17, 24, 39, 0.08);
}

.stage-tree-row.child {
  padding-left: 10px;
}

.stage-tree-check {
  margin-top: 1px;
  flex-shrink: 0;
}

.stage-tree-expand,
.stage-tree-expand-spacer {
  width: 14px;
  flex-shrink: 0;
  border: none;
  background: transparent;
  padding: 0;
  font-size: 10px;
  color: #6b7280;
  cursor: pointer;
  line-height: 1.35;
  text-align: center;
}

.stage-tree-label {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}

.stage-tree-tag {
  display: inline-block;
  margin-left: 3px;
  padding: 0 3px;
  border-radius: 3px;
  background: #e5e7eb;
  color: #4b5563;
  font-size: 9px;
}

.stage-tree-badge {
  flex-shrink: 0;
  font-size: 9px;
  font-weight: 600;
  padding: 0 4px;
  border-radius: 4px;
  background: #f3f4f6;
  color: #6b7280;
  max-width: 72px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage-tree-badge[data-kind='skipped'] {
  background: #fef3c7;
  color: #92400e;
}

.stage-tree-badge[data-kind='forced'] {
  background: #fee2e2;
  color: #991b1b;
}
</style>
