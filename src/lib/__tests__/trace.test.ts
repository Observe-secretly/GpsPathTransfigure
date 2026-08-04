import { describe, expect, it, beforeEach } from "vitest";
import GpsPathTransfigure, {
  DEFAULT_STAGE_FLAGS,
  getStageRegistry,
  getDriftObserveStepRegistry
} from "../index.ts";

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
    await GpsPathTransfigure.conf({
      openDebug: false,
      smoothness: false,
      stageFlags: {
        ...DEFAULT_STAGE_FLAGS,
        driftObserveSteps: { ...DEFAULT_STAGE_FLAGS.driftObserveSteps }
      }
    });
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
    expect(result.trace.stages.map((s) => s.stage)).toEqual(EXPECTED_STAGES);
    for (const step of result.trace.stages) {
      expect(Number.isFinite(step.pointsIn)).toBe(true);
      expect(Number.isFinite(step.pointsOut)).toBe(true);
      expect(typeof step.summary).toBe("string");
      expect(step.skipped).toBe(false);
      expect(step.forced).toBe(false);
      expect(step.enabled).toBe(true);
    }
    expect(result.trace.context).toMatchObject({
      finalPoints: expect.any(Number),
      stopPoints: expect.any(Number)
    });
    expect(Number.isFinite(result.trace.context.deltaTSeconds)).toBe(true);
    expect(typeof result.trace.context.payloadDegrade).toBe("boolean");
  });

  it("skips noise when stageFlags.noise is false", async () => {
    await GpsPathTransfigure.conf({
      openDebug: true,
      stageFlags: { noise: false }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const noiseStep = result.trace.stages.find((s) => s.stage === "noise");
    expect(noiseStep).toBeTruthy();
    expect(noiseStep.skipped).toBe(true);
    expect(noiseStep.enabled).toBe(false);
    expect(noiseStep.pointsIn).toBe(noiseStep.pointsOut);
  });

  it("forces prepareContext when stageFlags turns it off", async () => {
    await GpsPathTransfigure.conf({
      openDebug: true,
      stageFlags: { prepareContext: false }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const step = result.trace.stages.find((s) => s.stage === "prepareContext");
    expect(step.enabled).toBe(false);
    expect(step.forced).toBe(true);
    expect(step.skipped).toBe(false);
    expect(Number.isFinite(result.trace.context.deltaTSeconds)).toBe(true);
  });

  it("skips driftObserve without breaking stopReplace/finalize", async () => {
    await GpsPathTransfigure.conf({
      openDebug: true,
      stageFlags: { driftObserve: false }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    expect(drift.skipped).toBe(true);
    expect(Array.isArray(result.finalPoints)).toBe(true);
    expect(result.finalPoints.length).toBeGreaterThan(0);
    expect(result.trace.context.mergedIntervalCount).toBe(0);
  });

  it("attaches structured diagnostics details for key stages", async () => {
    await GpsPathTransfigure.conf({ openDebug: true });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const byStage = Object.fromEntries(result.trace.stages.map((s) => [s.stage, s]));

    expect(byStage.prepareContext.details).toMatchObject({
      payloadQuality: expect.objectContaining({
        shouldDegrade: expect.any(Boolean),
        invalidRatio: expect.any(Number)
      }),
      configDefault: expect.objectContaining({
        lowSpeedCandidateEnabled: expect.any(Boolean),
        motionRejectEnabled: expect.any(Boolean)
      }),
      runtime: expect.any(Object),
      dtEst: expect.objectContaining({
        deltaTSeconds: expect.any(Number)
      })
    });

    expect(byStage.driftObserve.details).toMatchObject({
      mergedIntervalCount: expect.any(Number),
      adaptiveParams: expect.objectContaining({
        deltaTSeconds: expect.any(Number),
        runtime: expect.any(Object)
      }),
      intervalCounts: expect.objectContaining({
        directionIntervalCount: expect.any(Number),
        combinedIntervalCount: expect.any(Number),
        spatialGuardKeptCount: expect.any(Number)
      }),
      threshold: expect.objectContaining({
        thresholdMode: expect.anything()
      }),
      candidateSummary: expect.any(Object),
      spatialRows: expect.any(Array),
      motionRejectRows: expect.any(Array),
      spatialGuard: expect.objectContaining({
        enabled: expect.any(Boolean),
        rows: expect.any(Array)
      }),
      densityRows: expect.any(Array),
      steps: expect.any(Array)
    });

    expect(Array.isArray(result.driftObservationMeta?.intervalFates)).toBe(true);

    expect(byStage.stopReplace.details).toMatchObject({
      gpsPointsCount: expect.any(Number),
      finalPoints: expect.any(Number),
      stopIntervalCount: expect.any(Number),
      unexpectedMissingCount: expect.any(Number),
      intervalDiag: expect.any(Array)
    });

    expect(byStage.finalize.details).toMatchObject({
      finalPoints: expect.any(Number),
      stopPoints: expect.any(Number),
      abnormalPointRatioExceeded: expect.any(Boolean),
      totalMileage: expect.anything(),
      trajectoryMileage: expect.anything()
    });
  });

  it("attaches drift stepGates in driftObserve details.steps", async () => {
    await GpsPathTransfigure.conf({ openDebug: true });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    expect(Array.isArray(drift.details?.steps)).toBe(true);
    expect(drift.details.steps.length).toBe(getDriftObserveStepRegistry().length);
  });
});

describe("driftObserveSteps stageFlags", () => {
  beforeEach(async () => {
    await GpsPathTransfigure.conf({
      openDebug: true,
      smoothness: false,
      stageFlags: {
        ...DEFAULT_STAGE_FLAGS,
        driftObserveSteps: { ...DEFAULT_STAGE_FLAGS.driftObserveSteps }
      }
    });
  });

  it("registry lists pipeline and drift steps", () => {
    expect(getStageRegistry().map((s) => s.id)).toEqual(EXPECTED_STAGES);
    expect(getDriftObserveStepRegistry().some((s) => s.id === "motionReject")).toBe(true);
  });

  it("disabling directionIntervals still completes optimize", async () => {
    await GpsPathTransfigure.conf({
      stageFlags: {
        driftObserveSteps: { directionIntervals: false }
      }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    const dir = drift.details.steps.find((s) => s.id === "directionIntervals");
    expect(dir.skipped).toBe(true);
    expect(dir.run).toBe(false);
    expect(Array.isArray(result.finalPoints)).toBe(true);
  });

  it("disabling motionReject marks step skipped", async () => {
    await GpsPathTransfigure.conf({
      stageFlags: {
        driftObserveSteps: { motionReject: false }
      }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    const mot = drift.details.steps.find((s) => s.id === "motionReject");
    expect(mot.skipped).toBe(true);
    expect(result.driftObservationMeta?.driftObservationSummary?.motionRejectEnabled).toBe(
      false
    );
  });

  it("disabling densityScore and spatialGuard does not throw", async () => {
    await GpsPathTransfigure.conf({
      stageFlags: {
        driftObserveSteps: {
          densityScore: false,
          spatialGuard: false,
          durationSpatialMerge: false
        }
      }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    const dens = drift.details.steps.find((s) => s.id === "densityScore");
    const spat = drift.details.steps.find((s) => s.id === "spatialGuard");
    const merg = drift.details.steps.find((s) => s.id === "durationSpatialMerge");
    expect(dens.skipped).toBe(true);
    expect(spat.skipped).toBe(true);
    expect(merg.skipped).toBe(true);
    expect(Array.isArray(result.finalPoints)).toBe(true);
  });

  it("required drift step is forced when turned off", async () => {
    await GpsPathTransfigure.conf({
      stageFlags: {
        driftObserveSteps: { seriesAndThreshold: false, annotateSeries: false }
      }
    });
    const result = await GpsPathTransfigure.optimize(tinyPath);
    const drift = result.trace.stages.find((s) => s.stage === "driftObserve");
    const series = drift.details.steps.find((s) => s.id === "seriesAndThreshold");
    const ann = drift.details.steps.find((s) => s.id === "annotateSeries");
    expect(series.forced).toBe(true);
    expect(series.run).toBe(true);
    expect(ann.forced).toBe(true);
    expect(ann.run).toBe(true);
  });
});
