// @ts-nocheck
/**
 * 运动反证：高质量稳定运动区间释放为非停留。
 */
import { calculateMedian, calculateMad } from "../../utils/math/stats.js";
import { circularMadDeg } from "../../utils/math/circular.js";
import { buildIntervalSnapshot } from "./postprocessIntervals.js";
import { deriveIntervalSourceLabel } from "./mergeCandidates.js";

/**
 * 运动反证区间指标计算：速度、方向稳定性 + GPS质量占比 + p解析占比。
 */
export function buildMotionRejectMetrics(range, gpsPoints, driftConfig) {
  const start = Math.max(0, range.startIndex);
  const end = Math.max(start, range.endIndex);
  const speeds = [];
  const headings = [];
  let qualityCount = 0;
  let qualityTotal = 0;
  let parseOk = 0;
  let parseTotal = 0;

  for (let ti = start; ti <= end; ti++) {
    const gi = ti + 1;
    if (gi < 0 || gi >= gpsPoints.length) continue;
    const p = gpsPoints[gi];
    const rs = p?.rawSpeed;
    const rd = p?.rawDirection;
    if (Number.isFinite(rs)) speeds.push(rs);
    if (Number.isFinite(rd)) headings.push(rd);

    if (p && p.p !== undefined && p.p !== null && String(p.p).trim() !== "") parseTotal++;
    if (p && p.pParseOk) parseOk++;

    const hdop = p?.hdop;
    const vdop = p?.vdop;
    const sat = p?.satelliteCount;
    if (Number.isFinite(hdop) && Number.isFinite(vdop) && Number.isFinite(sat)) {
      qualityTotal++;
      if (
        hdop <= driftConfig.motionRejectGoodHdopMax &&
        vdop <= driftConfig.motionRejectGoodVdopMax &&
        sat >= driftConfig.motionRejectMinSatelliteCount
      ) {
        qualityCount++;
      }
    }
  }

  const medianRawSpeed = calculateMedian(speeds);
  const speedMad = calculateMad(speeds, medianRawSpeed);
  const directionMad = circularMadDeg(headings);
  const goodQualityRatio = qualityTotal ? qualityCount / qualityTotal : null;
  const pParseRatio = parseTotal ? parseOk / parseTotal : null;
  return {
    medianRawSpeed,
    speedMad,
    directionMad,
    goodQualityRatio,
    pParseRatio
  };
}

/**
 * 对候选区间做运动反证过滤。
 *
 * @returns {{ motionKeptIntervals, motionRejectedIntervals, motionRejectRows }}
 */
export function applyMotionReject(
  driftIntervals,
  gpsPoints,
  turnAngleSeries,
  driftConfig
) {
  const motionRejectedIntervals = [];
  const motionKeptIntervals = [];
  const motionRejectRows = [];

  if (!driftConfig.motionRejectEnabled) {
    motionKeptIntervals.push(...driftIntervals);
    return { motionKeptIntervals, motionRejectedIntervals, motionRejectRows };
  }

  driftIntervals.forEach((interval, idx) => {
    const metrics = buildMotionRejectMetrics(interval, gpsPoints, driftConfig);
    const pParseRatio = metrics.pParseRatio;
    const goodQualityRatio = metrics.goodQualityRatio;
    const rejected =
      metrics.medianRawSpeed != null &&
      metrics.medianRawSpeed >= driftConfig.motionRejectMedianSpeedKmh &&
      metrics.speedMad != null &&
      metrics.speedMad <= driftConfig.motionRejectStableSpeedMaxMadKmh &&
      metrics.directionMad != null &&
      metrics.directionMad <= driftConfig.motionRejectStableDirectionMaxMadDeg &&
      goodQualityRatio != null &&
      goodQualityRatio >= driftConfig.motionRejectQualityRatioThreshold &&
      (pParseRatio == null || pParseRatio >= 0.5);
    const reason = rejected ? "high_speed_stable_good_quality" : "";
    const keep = !rejected;
    if (keep) {
      motionKeptIntervals.push(interval);
    } else {
      motionRejectedIntervals.push({
        ...interval,
        id: motionRejectedIntervals.length + 1,
        motionRejectReason: reason
      });
    }

    const snap = buildIntervalSnapshot(interval, turnAngleSeries, gpsPoints);
    motionRejectRows.push({
      idx: idx + 1,
      source: deriveIntervalSourceLabel(interval.sources),
      startIndex: interval.startIndex,
      endIndex: interval.endIndex,
      startTime: snap?.startTime || null,
      endTime: snap?.endTime || null,
      durationMinutes: snap ? Number((snap.durationMs / 60000).toFixed(2)) : null,
      medianRawSpeed:
        metrics.medianRawSpeed != null ? Number(metrics.medianRawSpeed.toFixed(2)) : null,
      speedMad: metrics.speedMad != null ? Number(metrics.speedMad.toFixed(2)) : null,
      directionMad:
        metrics.directionMad != null ? Number(metrics.directionMad.toFixed(2)) : null,
      goodQualityRatio:
        goodQualityRatio != null ? Number(goodQualityRatio.toFixed(4)) : null,
      pParseRatio: pParseRatio != null ? Number(pParseRatio.toFixed(4)) : null,
      rejected,
      reason
    });
  });

  return { motionKeptIntervals, motionRejectedIntervals, motionRejectRows };
}
