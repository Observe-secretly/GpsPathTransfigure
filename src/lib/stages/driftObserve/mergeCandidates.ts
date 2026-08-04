// @ts-nocheck
/**
 * 方向∪低速候选合并。
 */
import { pickDistinctRandomColor } from "./colors.js";

/**
 * 由 sources 数组推导区间来源展示字符串。
 * @param {string[]|undefined} sources
 * @returns {'direction'|'low_speed'|'direction+low_speed'}
 */
export function deriveIntervalSourceLabel(sources) {
  const set = new Set(sources || []);
  const hasD = set.has("direction");
  const hasL = set.has("low_speed");
  if (hasD && hasL) return "direction+low_speed";
  if (hasD) return "direction";
  return "low_speed";
}

/**
 * 合并「方向漂移」与「低速候选」在转角索引轴上的区间（重叠或相邻则合并），并重新着色。
 */
export function mergeDirectionAndLowSpeedCandidateIntervals(
  directionIntervals,
  lowSpeedIntervals,
  colorPicker = pickDistinctRandomColor
) {
  const usedColors = [];
  const labeled = [
    ...(directionIntervals || []).map((iv) => ({
      startIndex: iv.startIndex,
      endIndex: iv.endIndex,
      tag: "direction"
    })),
    ...(lowSpeedIntervals || []).map((iv) => ({
      startIndex: iv.startIndex,
      endIndex: iv.endIndex,
      tag: "low_speed"
    }))
  ];
  if (!labeled.length) return [];

  labeled.sort((a, b) => a.startIndex - b.startIndex);
  const merged = [];
  let cur = { ...labeled[0], tags: new Set([labeled[0].tag]) };
  for (let i = 1; i < labeled.length; i++) {
    const next = labeled[i];
    if (next.startIndex <= cur.endIndex + 1) {
      cur.endIndex = Math.max(cur.endIndex, next.endIndex);
      cur.tags.add(next.tag);
    } else {
      merged.push(cur);
      cur = { ...next, tags: new Set([next.tag]) };
    }
  }
  merged.push(cur);

  return merged.map((range, idx) => {
    const sources = Array.from(range.tags);
    const source = deriveIntervalSourceLabel(sources);
    const color = colorPicker(usedColors);
    usedColors.push(color);
    return {
      id: idx + 1,
      startIndex: range.startIndex,
      endIndex: range.endIndex,
      color,
      source,
      sources
    };
  });
}

/**
 * 按配置合并方向与低速候选；关闭低速时仅标注 direction。
 */
export function combineCandidateIntervals(
  directionDriftIntervals,
  lowSpeedDriftIntervals,
  driftConfig
) {
  if (!driftConfig.lowSpeedCandidateEnabled) {
    return directionDriftIntervals.map((iv) => ({
      id: iv.id,
      startIndex: iv.startIndex,
      endIndex: iv.endIndex,
      color: iv.color,
      source: "direction",
      sources: ["direction"]
    }));
  }
  return mergeDirectionAndLowSpeedCandidateIntervals(
    directionDriftIntervals,
    lowSpeedDriftIntervals,
    pickDistinctRandomColor
  );
}
