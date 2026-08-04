// @ts-nocheck
/**
 * 空间闸门：密度通过后的停留区间，若空间尺度过大则整段释放。
 *
 * <p>用质心半径 P90 与首尾净位移判定；不看时长，避免误伤全天原地停滞。
 */
import { calculateDistance } from "../../utils/geo/distance.js";
import { calculateGeographicalCenter } from "../../utils/geo/center.js";
import { percentile } from "../../utils/math/stats.js";
import { getConfig } from "../../config/index.js";
import { mapIntervalToGps } from "./mapIntervalToGps.js";

/**
 * 计算单个区间的空间尺度指标。
 *
 * @param interval 含 startIndex/endIndex 的区间
 * @param gpsPoints GPS 点列
 * @returns {{ radiusP90:number, displacement:number, pointCount:number }|null}
 */
export function measureIntervalSpatialExtent(interval, gpsPoints) {
  if (!interval || !Array.isArray(gpsPoints) || gpsPoints.length === 0) {
    return null;
  }
  const { gpsStartIndex, gpsEndIndex } = mapIntervalToGps(interval, gpsPoints.length);
  const segment = gpsPoints.slice(gpsStartIndex, gpsEndIndex + 1);
  if (!segment.length) {
    return null;
  }

  const center = calculateGeographicalCenter(segment);
  if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
    return null;
  }

  const distances = [];
  for (const p of segment) {
    if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
      distances.push(calculateDistance(center, p));
    }
  }
  if (!distances.length) {
    return null;
  }
  distances.sort((a, b) => a - b);
  const radiusP90 = percentile(distances, 90);

  const first = segment[0];
  const last = segment[segment.length - 1];
  const displacement =
    first && last && Number.isFinite(first.lat) && Number.isFinite(last.lat)
      ? calculateDistance(first, last)
      : 0;

  return {
    radiusP90: Number(radiusP90),
    displacement: Number(displacement),
    pointCount: segment.length
  };
}

/**
 * 对密度过滤后的停留区间做空间尺度闸门；超限整段释放。
 *
 * @param intervals 密度通过后的区间列表
 * @param gpsPoints GPS 点列
 * @param driftConfig resolveDriftObservationConfig 返回值
 * @returns {{ keptIntervals, releasedIntervals, rows }}
 */
export function applySpatialGuard(intervals, gpsPoints, driftConfig) {
  const list = Array.isArray(intervals) ? intervals : [];
  if (!driftConfig?.spatialGuardEnabled) {
    return {
      keptIntervals: list.slice(),
      releasedIntervals: [],
      rows: list.map((interval, idx) => ({
        idx: idx + 1,
        intervalId: interval.id ?? idx + 1,
        radiusP90: null,
        displacement: null,
        kept: true,
        reason: "guard_disabled"
      }))
    };
  }

  const maxRadius = Number(driftConfig.maxStopRadiusMeters);
  const maxDisplacement = Number(driftConfig.maxStopDisplacementMeters);
  const keptIntervals = [];
  const releasedIntervals = [];
  const rows = [];

  list.forEach((interval, idx) => {
    const metrics = measureIntervalSpatialExtent(interval, gpsPoints);
    let kept = true;
    let reason = "ok";

    if (!metrics) {
      kept = false;
      reason = "empty_or_invalid_segment";
    } else if (
      Number.isFinite(maxRadius) &&
      maxRadius >= 0 &&
      metrics.radiusP90 > maxRadius
    ) {
      kept = false;
      reason = "radius_p90_exceeded";
    } else if (
      Number.isFinite(maxDisplacement) &&
      maxDisplacement >= 0 &&
      metrics.displacement > maxDisplacement
    ) {
      kept = false;
      reason = "displacement_exceeded";
    }

    const row = {
      idx: idx + 1,
      intervalId: interval.id ?? idx + 1,
      startIndex: interval.startIndex,
      endIndex: interval.endIndex,
      radiusP90: metrics ? Number(metrics.radiusP90.toFixed(2)) : null,
      displacement: metrics ? Number(metrics.displacement.toFixed(2)) : null,
      pointCount: metrics?.pointCount ?? 0,
      kept,
      reason
    };
    rows.push(row);

    if (kept) {
      keptIntervals.push(interval);
    } else {
      releasedIntervals.push({ ...interval, spatialReleaseReason: reason });
    }
  });

  if (getConfig().openDebug) {
    console.log("空间闸门区间对照", {
      enabled: true,
      maxStopRadiusMeters: maxRadius,
      maxStopDisplacementMeters: maxDisplacement,
      inputCount: list.length,
      keptCount: keptIntervals.length,
      releasedCount: releasedIntervals.length
    });
    console.table(rows);
  }

  return { keptIntervals, releasedIntervals, rows };
}
