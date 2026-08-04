import { describe, expect, it, beforeEach } from "vitest";
import GpsPathTransfigure from "../index.ts";

const tinyPath = [
  { lng: 114.3, lat: 30.4, currentTime: "2026-01-01 00:00:00" },
  { lng: 114.301, lat: 30.4, currentTime: "2026-01-01 00:01:00" },
  { lng: 114.302, lat: 30.4, currentTime: "2026-01-01 00:02:00" },
  { lng: 114.303, lat: 30.4, currentTime: "2026-01-01 00:03:00" },
  { lng: 114.304, lat: 30.4, currentTime: "2026-01-01 00:04:00" }
];

const EXPECTED_STAGES = [
  "normalize",
  "noise",
  "prepareContext",
  "driftObserve",
  "stopReplace",
  "finalize"
];

describe("optimize trace", () => {
  beforeEach(async () => {
    await GpsPathTransfigure.conf({ openDebug: false, smoothness: false });
  });

  it("omits trace when openDebug is false", async () => {
    await GpsPathTransfigure.conf({ openDebug: false });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    expect(result.trace).toBeUndefined();
    expect(Array.isArray(result.finalPoints)).toBe(true);
  });

  it("attaches trace.stages when openDebug is true", async () => {
    await GpsPathTransfigure.conf({ openDebug: true });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    expect(result.trace).toBeTruthy();
    expect(Array.isArray(result.trace.stages)).toBe(true);
    expect(result.trace.stages.map(s => s.stage)).toEqual(EXPECTED_STAGES);
    for (const step of result.trace.stages) {
      expect(Number.isFinite(step.pointsIn)).toBe(true);
      expect(Number.isFinite(step.pointsOut)).toBe(true);
      expect(typeof step.summary).toBe("string");
    }
    expect(result.trace.context).toMatchObject({
      finalPoints: expect.any(Number),
      stopPoints: expect.any(Number)
    });
    expect(Number.isFinite(result.trace.context.deltaTSeconds)).toBe(true);
    expect(typeof result.trace.context.payloadDegrade).toBe("boolean");
  });
});
