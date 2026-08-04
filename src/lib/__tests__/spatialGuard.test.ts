import { describe, expect, it } from "vitest";
import { applySpatialGuard } from "../stages/driftObserve/spatialGuard.ts";

function makePoint(lng, lat, i = 0) {
  return {
    lng,
    lat,
    currentTime: `2026-01-01 ${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00`
  };
}

/** ~10m-scale jitter around a fixed location */
function compactCluster(count = 40) {
  const baseLng = 114.31541;
  const baseLat = 30.406233;
  const points = [];
  for (let i = 0; i < count; i++) {
    // ~1e-4 deg ≈ 10m order
    const jitterLng = ((i % 5) - 2) * 0.00003;
    const jitterLat = ((i % 7) - 3) * 0.00003;
    points.push(makePoint(baseLng + jitterLng, baseLat + jitterLat, i));
  }
  return points;
}

/** Two clusters ~5km apart packed into one index range */
function wideSpanTrack() {
  const points = [];
  for (let i = 0; i < 20; i++) {
    points.push(makePoint(114.31541, 30.406233, i));
  }
  for (let i = 20; i < 40; i++) {
    points.push(makePoint(114.31892, 30.454346, i));
  }
  return points;
}

const defaultConfig = {
  spatialGuardEnabled: true,
  maxStopRadiusMeters: 100,
  maxStopDisplacementMeters: 200
};

describe("applySpatialGuard", () => {
  it("keeps a compact long-duration cluster", () => {
    const gpsPoints = compactCluster(50);
    const intervals = [{ id: 1, startIndex: 0, endIndex: gpsPoints.length - 2 }];
    const { keptIntervals, releasedIntervals, rows } = applySpatialGuard(
      intervals,
      gpsPoints,
      defaultConfig
    );
    expect(keptIntervals).toHaveLength(1);
    expect(releasedIntervals).toHaveLength(0);
    expect(rows[0].kept).toBe(true);
    expect(rows[0].reason).toBe("ok");
    expect(rows[0].radiusP90).toBeLessThanOrEqual(100);
    expect(rows[0].displacement).toBeLessThanOrEqual(200);
  });

  it("releases an oversized multi-kilometer interval", () => {
    const gpsPoints = wideSpanTrack();
    const intervals = [{ id: 1, startIndex: 0, endIndex: gpsPoints.length - 2 }];
    const { keptIntervals, releasedIntervals, rows } = applySpatialGuard(
      intervals,
      gpsPoints,
      defaultConfig
    );
    expect(keptIntervals).toHaveLength(0);
    expect(releasedIntervals).toHaveLength(1);
    expect(rows[0].kept).toBe(false);
    expect(["radius_p90_exceeded", "displacement_exceeded"]).toContain(rows[0].reason);
    expect(rows[0].displacement).toBeGreaterThan(200);
  });

  it("returns intervals unchanged when guard is disabled", () => {
    const gpsPoints = wideSpanTrack();
    const intervals = [{ id: 1, startIndex: 0, endIndex: gpsPoints.length - 2 }];
    const { keptIntervals, releasedIntervals, rows } = applySpatialGuard(intervals, gpsPoints, {
      ...defaultConfig,
      spatialGuardEnabled: false
    });
    expect(keptIntervals).toHaveLength(1);
    expect(releasedIntervals).toHaveLength(0);
    expect(rows[0].reason).toBe("guard_disabled");
  });
});
