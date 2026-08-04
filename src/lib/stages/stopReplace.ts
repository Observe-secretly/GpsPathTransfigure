// @ts-nocheck
/**
 * Stage：停留区间 → 地理质心替换。
 *
 * <p>将 {@code mergedDriftIntervals} 映射到 GPS 索引（含 {@code gpsEndTrim}），
 * 区间内点替换为球面中心，并产出 {@code swallowDebug}。
 */
import { calculateGeographicalCenter } from "../utils/runtime.js";
import { diag } from "../types/stage.js";
import { mapIntervalToGps } from "./driftObserve/mapIntervalToGps.js";

/**
 * 执行 stopReplace 阶段。
 *
 * @param input {@code ctx.mergedDriftIntervals} 来自 driftObserve
 * @returns {@code finalPoints} 形态轨迹与吞点诊断
 */
export function stageStopReplace(input) {
  const { points: gpsPoints, config, ctx = {} } = input;
  const mergedDriftIntervals = ctx.mergedDriftIntervals || [];

  var finalPoints = [];

  const normalizedDriftIntervals = (mergedDriftIntervals || [])
    .map((interval, index) => {
      const { gpsStartIndex, gpsEndIndex } = mapIntervalToGps(
        interval,
        gpsPoints.length,
        config.driftObserveGpsEndTrim
      );
      return {
        intervalId: interval.id || index + 1,
        startTime: interval.startTime || null,
        endTime: interval.endTime || null,
        gpsStartIndex,
        gpsEndIndex
      };
    })
    .sort((a, b) => a.gpsStartIndex - b.gpsStartIndex);

  const stopReplaceRawIndexSet = new Set();
  const stopReplaceDiag = [];
  const stopTailReplacedPoints = [];

  let cursor = 0;
  for (const interval of normalizedDriftIntervals) {
    if (interval.gpsStartIndex > cursor) {
      finalPoints.push(...gpsPoints.slice(cursor, interval.gpsStartIndex));
    }

    const segmentStart = Math.max(cursor, interval.gpsStartIndex);
    const segmentEnd = interval.gpsEndIndex;
    if (segmentEnd >= segmentStart) {
      const stopSegmentPoints = gpsPoints.slice(segmentStart, segmentEnd + 1);
      if (stopSegmentPoints.length) {
        const centerPoint = calculateGeographicalCenter(stopSegmentPoints);
        centerPoint.__isStopCentroid = true;
        centerPoint.__stopIntervalId = interval.intervalId;
        centerPoint.__stopGpsStartIndex = segmentStart;
        centerPoint.__stopGpsEndIndex = segmentEnd;
        centerPoint.__stopRawIndexStart = stopSegmentPoints[0]?.rawIndex ?? null;
        centerPoint.__stopRawIndexEnd = stopSegmentPoints[stopSegmentPoints.length - 1]?.rawIndex ?? null;

        const rawIndices = [];
        for (const p of stopSegmentPoints) {
          if (p && Number.isFinite(p.rawIndex)) {
            stopReplaceRawIndexSet.add(p.rawIndex);
            rawIndices.push(p.rawIndex);
          }
        }

        const tailN = Math.max(0, Number(config.driftObserveGpsEndTrim) || 0);
        if (tailN > 0) {
          const tail = stopSegmentPoints.slice(Math.max(0, stopSegmentPoints.length - tailN));
          for (const p of tail) {
            if (p && Number.isFinite(p.lng) && Number.isFinite(p.lat) && Number.isFinite(p.rawIndex)) {
              stopTailReplacedPoints.push({
                lng: p.lng,
                lat: p.lat,
                currentTime: p.currentTime,
                rawIndex: p.rawIndex,
                stopIntervalId: interval.intervalId
              });
            }
          }
        }

        stopReplaceDiag.push({
          intervalId: interval.intervalId,
          gpsStartIndex: segmentStart,
          gpsEndIndex: segmentEnd,
          rawIndexStart: rawIndices.length ? Math.min(...rawIndices) : null,
          rawIndexEnd: rawIndices.length ? Math.max(...rawIndices) : null,
          replacedRawIndexCount: rawIndices.length
        });
        finalPoints.push(centerPoint);
      }
      cursor = Math.max(cursor, segmentEnd + 1);
    }
  }

  if (cursor < gpsPoints.length) {
    finalPoints.push(...gpsPoints.slice(cursor));
  }

  const allRawIndex = new Set();
  const presentRawIndex = new Set();
  for (const p of gpsPoints) {
    if (p && Number.isFinite(p.rawIndex)) allRawIndex.add(p.rawIndex);
  }
  for (const p of finalPoints) {
    if (p && Number.isFinite(p.rawIndex)) presentRawIndex.add(p.rawIndex);
  }
  const missingRawIndex = [];
  for (const ri of allRawIndex) {
    if (!presentRawIndex.has(ri)) missingRawIndex.push(ri);
  }
  missingRawIndex.sort((a, b) => a - b);
  const unexpectedMissing = missingRawIndex.filter(ri => !stopReplaceRawIndexSet.has(ri));

  const unexpectedMissingSet = new Set(unexpectedMissing);
  const unexpectedMissingPoints = gpsPoints
    .filter(p => p && Number.isFinite(p.rawIndex) && unexpectedMissingSet.has(p.rawIndex))
    .map(p => ({
      lng: p.lng,
      lat: p.lat,
      currentTime: p.currentTime,
      rawIndex: p.rawIndex
    }));
  const swallowDebug = {
    unexpectedMissingRawIndex: unexpectedMissing,
    unexpectedMissingPoints,
    stopReplaceDiag,
    stopTailReplacedPoints,
    stopTailReplacedCount: stopTailReplacedPoints.length,
    gpsEndTrim: Math.max(0, Number(config.driftObserveGpsEndTrim) || 0)
  };

  if (config.openDebug) {
    console.log("停留段替换诊断", {
      gpsPointsCount: gpsPoints.length,
      finalPointsCount: finalPoints.length,
      stopIntervalCount: normalizedDriftIntervals.length,
      expectedReplacedRawIndexCount: stopReplaceRawIndexSet.size,
      missingRawIndexCount: missingRawIndex.length,
      unexpectedMissingRawIndexCount: unexpectedMissing.length,
      unexpectedMissingRawIndexHead: unexpectedMissing.slice(0, 30)
    });
    console.table(stopReplaceDiag);

    const rawIndexByGpsIndex = gpsPoints.map(p => (p && Number.isFinite(p.rawIndex) ? p.rawIndex : null));
    const tailRows = stopReplaceDiag.map(row => {
      const after = [];
      for (let k = 1; k <= 12; k++) {
        const gi = row.gpsEndIndex + k;
        if (gi >= 0 && gi < rawIndexByGpsIndex.length) {
          const ri = rawIndexByGpsIndex[gi];
          if (ri != null && unexpectedMissingSet.has(ri)) after.push(ri);
        }
      }
      return {
        intervalId: row.intervalId,
        gpsEndIndex: row.gpsEndIndex,
        unexpectedMissingAfterEndCount: after.length,
        unexpectedMissingAfterEnd: after.slice(0, 12)
      };
    }).filter(r => r.unexpectedMissingAfterEndCount > 0);
    if (tailRows.length) {
      console.log("区间尾部额外吞点（end 后 12 点窗口）");
      console.table(tailRows);
    }
  }

  return {
    points: finalPoints,
    artifacts: {
      swallowDebug,
      normalizedDriftIntervals,
      gpsPointsBeforeReplace: gpsPoints
    },
    diagnostics: [
      diag("stopReplace", `finalPoints=${finalPoints.length} stops=${normalizedDriftIntervals.length}`, {
        finalPoints: finalPoints.length,
        stopIntervalCount: normalizedDriftIntervals.length,
        unexpectedMissingCount: unexpectedMissing.length
      })
    ]
  };
}
