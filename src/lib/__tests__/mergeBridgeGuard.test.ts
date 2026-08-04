import { describe, expect, it } from "vitest";
import {
  canMergeIntervals,
  shouldBlockMergeForBridge
} from "../stages/driftObserve/postprocessIntervals.ts";

function pt(lng, lat, i) {
  const h = Math.floor(i / 60);
  const m = i % 60;
  return {
    lng,
    lat,
    currentTime: `2026-01-01 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`
  };
}

/** Minimal turnAngleSeries stubs so buildIntervalSnapshot can read times */
function turnSeriesFromGps(gpsPoints) {
  const n = Math.max(0, gpsPoints.length - 2);
  const series = [];
  for (let i = 0; i < n; i++) {
    series.push({
      index: i,
      fromTime: gpsPoints[i].currentTime,
      currentTime: gpsPoints[i + 1].currentTime,
      toTime: gpsPoints[i + 2].currentTime
    });
  }
  return series;
}

const mergeConfig = {
  mergeDistanceThresholdMeters: 70,
  mergeGapMaxMinutes: 30,
  mergeBridgeGuardEnabled: true,
  mergeMaxGapPathMeters: 200,
  mergeMaxGapExcursionMeters: 100,
  minStopDurationMinutes: 15
};

describe("merge bridge guard", () => {
  it("allows merge when gap is compact near the same place", () => {
    const baseLng = 114.31541;
    const baseLat = 30.406233;
    const gpsPoints = [];
    // left stop: 0..9
    for (let i = 0; i < 10; i++) {
      gpsPoints.push(pt(baseLng + (i % 3) * 0.00001, baseLat, i));
    }
    // gap: 10..19 still near base
    for (let i = 10; i < 20; i++) {
      gpsPoints.push(pt(baseLng + (i % 2) * 0.00001, baseLat, i));
    }
    // right stop: 20..29
    for (let i = 20; i < 30; i++) {
      gpsPoints.push(pt(baseLng, baseLat + (i % 3) * 0.00001, i));
    }

    const turnAngleSeries = turnSeriesFromGps(gpsPoints);
    // right 落在后段原地簇（避免 trim 后中心偏到 gap）
    const left = { startIndex: 0, endIndex: 7 };
    const right = { startIndex: 20, endIndex: 27 };

    expect(canMergeIntervals(left, right, turnAngleSeries, gpsPoints, mergeConfig)).toBe(true);
    const bridge = shouldBlockMergeForBridge(
      left,
      right,
      turnAngleSeries,
      gpsPoints,
      { lat: baseLat, lng: baseLng },
      mergeConfig
    );
    expect(bridge.blocked).toBe(false);
  });

  it("blocks merge when gap goes far away and returns", () => {
    const baseLng = 114.31541;
    const baseLat = 30.406233;
    const farLng = 114.31892;
    const farLat = 30.454346; // ~5km north
    const gpsPoints = [];
    for (let i = 0; i < 10; i++) {
      gpsPoints.push(pt(baseLng, baseLat, i));
    }
    // gap excursion
    for (let i = 10; i < 20; i++) {
      gpsPoints.push(pt(farLng, farLat, i));
    }
    for (let i = 20; i < 30; i++) {
      gpsPoints.push(pt(baseLng, baseLat, i));
    }

    const turnAngleSeries = turnSeriesFromGps(gpsPoints);
    const left = { startIndex: 0, endIndex: 7 };
    const right = { startIndex: 20, endIndex: 27 };

    expect(canMergeIntervals(left, right, turnAngleSeries, gpsPoints, mergeConfig)).toBe(false);
    const bridge = shouldBlockMergeForBridge(
      left,
      right,
      turnAngleSeries,
      gpsPoints,
      { lat: baseLat, lng: baseLng },
      mergeConfig
    );
    expect(bridge.blocked).toBe(true);
    expect(["gap_path_exceeded", "gap_excursion_exceeded"]).toContain(bridge.reason);
  });

  it("does not block when bridge guard is disabled", () => {
    const baseLng = 114.31541;
    const baseLat = 30.406233;
    const farLng = 114.31892;
    const farLat = 30.454346;
    const gpsPoints = [];
    for (let i = 0; i < 10; i++) gpsPoints.push(pt(baseLng, baseLat, i));
    for (let i = 10; i < 20; i++) gpsPoints.push(pt(farLng, farLat, i));
    for (let i = 20; i < 30; i++) gpsPoints.push(pt(baseLng, baseLat, i));

    const turnAngleSeries = turnSeriesFromGps(gpsPoints);
    const left = { startIndex: 0, endIndex: 7 };
    const right = { startIndex: 20, endIndex: 27 };
    const cfg = { ...mergeConfig, mergeBridgeGuardEnabled: false };

    expect(canMergeIntervals(left, right, turnAngleSeries, gpsPoints, cfg)).toBe(true);
    const bridge = shouldBlockMergeForBridge(
      left,
      right,
      turnAngleSeries,
      gpsPoints,
      { lat: baseLat, lng: baseLng },
      cfg
    );
    expect(bridge.blocked).toBe(false);
    expect(bridge.reason).toBe("guard_disabled");
  });
});
