// @ts-nocheck
/**
 * 时长过滤、空间合并、区间快照。
 */
import { calculateDistance } from "../../utils/geo/distance.js";
import { calculateMilliseconds } from "../../utils/runtime.js";
import { getConfig } from "../../config/index.js";
import { pickDistinctRandomColor } from "./colors.js";
import { deriveIntervalSourceLabel } from "./mergeCandidates.js";
import { mapIntervalToGps } from "./mapIntervalToGps.js";

/**
 * 构建区间时间/中心快照（用于合并与时长过滤）。
 */
export function buildIntervalSnapshot(range, turnAngleSeries, gpsPoints) {
  if (!range) return null;
  const start = Math.max(0, Math.min(turnAngleSeries.length - 1, range.startIndex));
  const end = Math.max(0, Math.min(turnAngleSeries.length - 1, range.endIndex));
  if (end < start) return null;
  const startItem = turnAngleSeries[start];
  const endItem = turnAngleSeries[end];
  const startTime = startItem?.fromTime || startItem?.currentTime;
  const endTime = endItem?.toTime || endItem?.currentTime;
  const gpsStart = Math.max(0, start);
  const trim = Math.max(0, Number(getConfig().driftObserveGpsEndTrim) || 0);
  const gpsEnd = Math.min(gpsPoints.length - 1, Math.max(gpsStart, end - trim));
  let latSum = 0;
  let lngSum = 0;
  let count = 0;
  for (let i = gpsStart; i <= gpsEnd; i++) {
    latSum += gpsPoints[i].lat;
    lngSum += gpsPoints[i].lng;
    count++;
  }
  const durationMs = startTime && endTime ? calculateMilliseconds(startTime, endTime) : 0;
  return {
    startIndex: start,
    endIndex: end,
    startTime,
    endTime,
    durationMs,
    centerLat: count ? latSum / count : 0,
    centerLng: count ? lngSum / count : 0
  };
}

function normalizeIntervalRanges(intervals, maxIndex) {
  return (intervals || [])
    .map((interval) => ({
      startIndex: Math.max(0, Math.min(maxIndex, interval.startIndex)),
      endIndex: Math.max(0, Math.min(maxIndex, interval.endIndex)),
      color: interval.color,
      id: interval.id,
      source: interval.source,
      sources: interval.sources
    }))
    .filter((interval) => interval.endIndex >= interval.startIndex)
    .sort((a, b) => a.startIndex - b.startIndex);
}

/**
 * 测量两候选区间之间的 gap 桥接尺度（路径长 / 相对左中心偏离）。
 *
 * <p>gap 取 turnAngle 索引 {@code (left.end+1)..(right.start-1)}；空 gap 返回 pathLen=0。
 *
 * @returns {{ pathLen:number, excursion:number, gapPointCount:number, empty:boolean }}
 */
export function measureMergeGap(leftRange, rightRange, turnAngleSeries, gpsPoints, leftCenter) {
  const gapStart = (leftRange?.endIndex ?? -1) + 1;
  const gapEnd = (rightRange?.startIndex ?? 0) - 1;
  if (gapEnd < gapStart) {
    return { pathLen: 0, excursion: 0, gapPointCount: 0, empty: true };
  }

  const { gpsStartIndex, gpsEndIndex } = mapIntervalToGps(
    { startIndex: gapStart, endIndex: gapEnd },
    gpsPoints.length,
    0 // gap 不做 gpsEndTrim，避免把桥接点裁掉
  );
  const segment = gpsPoints.slice(gpsStartIndex, gpsEndIndex + 1);
  if (!segment.length) {
    return { pathLen: 0, excursion: 0, gapPointCount: 0, empty: true };
  }

  let pathLen = 0;
  for (let i = 1; i < segment.length; i++) {
    pathLen += calculateDistance(segment[i - 1], segment[i]);
  }

  const center = leftCenter || {
    lat: 0,
    lng: 0
  };
  let excursion = 0;
  if (Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
    for (const p of segment) {
      if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
        excursion = Math.max(excursion, calculateDistance(center, p));
      }
    }
  }

  return {
    pathLen,
    excursion,
    gapPointCount: segment.length,
    empty: false
  };
}

/**
 * 是否因 gap 桥接过大而禁止合并。
 *
 * @returns {{ blocked:boolean, reason:string, metrics:ReturnType<typeof measureMergeGap>|null }}
 */
export function shouldBlockMergeForBridge(
  leftRange,
  rightRange,
  turnAngleSeries,
  gpsPoints,
  leftCenter,
  driftConfig
) {
  if (driftConfig?.mergeBridgeGuardEnabled === false) {
    return { blocked: false, reason: "guard_disabled", metrics: null };
  }

  const metrics = measureMergeGap(
    leftRange,
    rightRange,
    turnAngleSeries,
    gpsPoints,
    leftCenter
  );
  if (metrics.empty) {
    return { blocked: false, reason: "empty_gap", metrics };
  }

  const maxPath = Number(driftConfig.mergeMaxGapPathMeters);
  const maxExcursion = Number(driftConfig.mergeMaxGapExcursionMeters);
  if (Number.isFinite(maxPath) && maxPath >= 0 && metrics.pathLen > maxPath) {
    return { blocked: true, reason: "gap_path_exceeded", metrics };
  }
  if (
    Number.isFinite(maxExcursion) &&
    maxExcursion >= 0 &&
    metrics.excursion > maxExcursion
  ) {
    return { blocked: true, reason: "gap_excursion_exceeded", metrics };
  }
  return { blocked: false, reason: "ok", metrics };
}

/**
 * 两区间是否可合并（中心距 + 时间间隔 + 可选桥接检测）。
 */
export function canMergeIntervals(leftRange, rightRange, turnAngleSeries, gpsPoints, driftConfig) {
  const leftSnapshot = buildIntervalSnapshot(leftRange, turnAngleSeries, gpsPoints);
  const rightSnapshot = buildIntervalSnapshot(rightRange, turnAngleSeries, gpsPoints);
  if (!leftSnapshot || !rightSnapshot) return false;
  const distance = calculateDistance(
    { lat: leftSnapshot.centerLat, lng: leftSnapshot.centerLng },
    { lat: rightSnapshot.centerLat, lng: rightSnapshot.centerLng }
  );
  const gapMinutes =
    leftSnapshot.endTime && rightSnapshot.startTime
      ? calculateMilliseconds(leftSnapshot.endTime, rightSnapshot.startTime) / (1000 * 60)
      : Number.POSITIVE_INFINITY;
  if (
    distance > driftConfig.mergeDistanceThresholdMeters ||
    gapMinutes > driftConfig.mergeGapMaxMinutes
  ) {
    return false;
  }

  const bridge = shouldBlockMergeForBridge(
    leftRange,
    rightRange,
    turnAngleSeries,
    gpsPoints,
    { lat: leftSnapshot.centerLat, lng: leftSnapshot.centerLng },
    driftConfig
  );
  return !bridge.blocked;
}

function unionSourceTags(a, b) {
  const out = new Set([...(a || []), ...(b || [])]);
  return Array.from(out);
}

function mergeIntervalRanges(ranges, turnAngleSeries, gpsPoints, driftConfig) {
  if (!ranges.length) return [];
  let currentRanges = ranges.map((r) => ({
    ...r,
    sources: r.sources || (r.source ? [r.source] : [])
  }));
  let changed = true;
  while (changed) {
    changed = false;
    const nextRanges = [];
    let current = currentRanges[0];
    for (let i = 1; i < currentRanges.length; i++) {
      const candidate = currentRanges[i];
      if (canMergeIntervals(current, candidate, turnAngleSeries, gpsPoints, driftConfig)) {
        current = {
          startIndex: Math.min(current.startIndex, candidate.startIndex),
          endIndex: Math.max(current.endIndex, candidate.endIndex),
          color: current.color,
          id: current.id,
          sources: unionSourceTags(current.sources, candidate.sources)
        };
        changed = true;
      } else {
        nextRanges.push(current);
        current = candidate;
      }
    }
    nextRanges.push(current);
    currentRanges = nextRanges;
  }
  return currentRanges;
}

function filterIntervalsByDuration(ranges, turnAngleSeries, gpsPoints, driftConfig) {
  const minDurationMs = driftConfig.minStopDurationMinutes * 60 * 1000;
  return ranges.filter((range) => {
    const snapshot = buildIntervalSnapshot(range, turnAngleSeries, gpsPoints);
    return snapshot && snapshot.durationMs >= minDurationMs;
  });
}

function toColoredIntervals(ranges, turnAngleSeries, gpsPoints) {
  const usedColors = [];
  return ranges.map((range, index) => {
    const snapshot = buildIntervalSnapshot(range, turnAngleSeries, gpsPoints);
    const color = range.color || pickDistinctRandomColor(usedColors);
    if (!range.color) usedColors.push(color);
    const sources = range.sources || (range.source ? [range.source] : []);
    const source = deriveIntervalSourceLabel(sources);
    return {
      id: index + 1,
      startIndex: range.startIndex,
      endIndex: range.endIndex,
      color,
      source,
      sources,
      startTime: snapshot?.startTime || null,
      endTime: snapshot?.endTime || null,
      durationMs: snapshot?.durationMs || 0,
      center: {
        lat: snapshot?.centerLat || 0,
        lng: snapshot?.centerLng || 0
      }
    };
  });
}

/**
 * 区间原始速度统计（调试表用）。
 */
export function computeIntervalRawSpeedStats(range, gpsPoints, driftConfig) {
  const start = Math.max(0, range.startIndex);
  const end = Math.max(start, range.endIndex);
  const speeds = [];
  for (let ti = start; ti <= end; ti++) {
    const gi = ti + 1;
    if (gi >= 0 && gi < gpsPoints.length) {
      const v = gpsPoints[gi].rawSpeed;
      if (Number.isFinite(v)) speeds.push(v);
    }
  }
  if (!speeds.length) {
    return { avgRawSpeed: null, medianRawSpeed: null, intervalLowSpeedRatio: null };
  }
  const sorted = [...speeds].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianRawSpeed =
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const avgRawSpeed = speeds.reduce((s, v) => s + v, 0) / speeds.length;
  const thr = driftConfig.lowSpeedThresholdKmh;
  const lowN = speeds.filter((s) => s <= thr).length;
  const intervalLowSpeedRatio = lowN / speeds.length;
  return { avgRawSpeed, medianRawSpeed, intervalLowSpeedRatio };
}

/**
 * 归一化 → 空间合并 → 时长过滤 → 着色。
 */
export function buildMergedIntervals(rawIntervals, turnAngleSeries, gpsPoints, driftConfig) {
  const normalizedRanges = normalizeIntervalRanges(rawIntervals, turnAngleSeries.length - 1);
  const mergedRanges = mergeIntervalRanges(
    normalizedRanges,
    turnAngleSeries,
    gpsPoints,
    driftConfig
  );
  const durationFilteredRanges = filterIntervalsByDuration(
    mergedRanges,
    turnAngleSeries,
    gpsPoints,
    driftConfig
  );
  return {
    rawCount: normalizedRanges.length,
    mergedCount: mergedRanges.length,
    durationFilteredCount: durationFilteredRanges.length,
    intervals: toColoredIntervals(durationFilteredRanges, turnAngleSeries, gpsPoints),
    spatialMergedRanges: mergedRanges
  };
}
