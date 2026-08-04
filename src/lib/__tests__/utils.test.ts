import { describe, expect, it } from "vitest";
import {
  parseGpsExtraPayload,
  isPayloadSatOnlyPlaceholder,
  normalizeGpsPointsWithPayload
} from "../utils/payload/parse.js";
import { assessGpsPayloadQuality } from "../utils/payload/quality.js";
import { calculateDistance } from "../utils/geo/distance.js";
import { calculateMedian, percentile } from "../utils/math/stats.js";
import { circularAbsDiffDeg } from "../utils/math/circular.js";

describe("payload", () => {
  it("decodes README example p=00640DF2020310", () => {
    const decoded = parseGpsExtraPayload("00640DF2020310");
    expect(decoded.pParseOk).toBe(true);
    expect(decoded.rawSpeed).toBe(10);
    expect(decoded.rawDirection).toBe(357);
    expect(decoded.hdop).toBe(2);
    expect(decoded.vdop).toBe(3);
    expect(decoded.satelliteCount).toBe(16);
  });

  it("detects sat-only placeholder", () => {
    expect(isPayloadSatOnlyPlaceholder("00000000000015")).toBe(true);
    expect(isPayloadSatOnlyPlaceholder("00640DF2020310")).toBe(false);
  });

  it("normalizes points with rawIndex and decoded fields", () => {
    const points = normalizeGpsPointsWithPayload([
      { lng: 1, lat: 2, currentTime: "2026-01-01 00:00:00", p: "00640DF2020310" }
    ]);
    expect(points[0].rawIndex).toBe(0);
    expect(points[0].rawSpeed).toBe(10);
  });

  it("degrades when invalid payload ratio is high", () => {
    const points = [
      { p: null },
      { p: "00000000000015" },
      { p: "00640DF2020310" }
    ];
    const q = assessGpsPayloadQuality(points, 0.5);
    expect(q.invalidCount).toBe(2);
    expect(q.shouldDegrade).toBe(true);
  });
});

describe("geo/math", () => {
  it("calculates haversine distance for nearby points", () => {
    const d = calculateDistance(
      { lat: 30.0, lng: 114.0 },
      { lat: 30.0, lng: 114.001 }
    );
    expect(d).toBeGreaterThan(90);
    expect(d).toBeLessThan(120);
  });

  it("calculates median and percentile", () => {
    expect(calculateMedian([1, 3, 2])).toBe(2);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
  });

  it("computes circular absolute difference", () => {
    expect(circularAbsDiffDeg(10, 350)).toBe(20);
    expect(circularAbsDiffDeg(0, 180)).toBe(180);
  });
});
