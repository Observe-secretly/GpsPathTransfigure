import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

const dts = `export type GpsPoint = {
  lng: number;
  lat: number;
  currentTime: string | number;
  p?: string;
  rawIndex?: number;
  [key: string]: unknown;
};

export type DriftObserveStepsFlags = {
  seriesAndThreshold: boolean;
  directionIntervals: boolean;
  lowSpeedIntervals: boolean;
  combineCandidates: boolean;
  motionReject: boolean;
  durationSpatialMerge: boolean;
  densityScore: boolean;
  spatialGuard: boolean;
  annotateSeries: boolean;
};

export type StageFlags = {
  normalize: boolean;
  noise: boolean;
  prepareContext: boolean;
  driftObserve: boolean;
  stopReplace: boolean;
  finalize: boolean;
  driftObserveSteps: DriftObserveStepsFlags;
};

export type LibraryConfig = {
  abnormalPointRatio: number;
  IQRThreshold: number;
  speedIQRThreshold: number;
  limitSpeed: number;
  smoothness: boolean;
  smoothnessAvgThreshold: number;
  smoothnessLimitAvgSpeed: number;
  aMapKey: string;
  gMapKey: string;
  defaultMapService: string;
  format: boolean;
  locale: string;
  timeformat: string;
  mapWidth: number;
  mapHeight: number;
  defaultZoom: number;
  pathColorOptimize: boolean;
  speedColors: string[];
  samplePointsNum: number;
  useUniApp: boolean;
  openDebug: boolean;
  stageFlags: StageFlags;
  driftObserveUseDeltaTAdaptiveParams: boolean;
  driftObserveWindowSize: number;
  driftObserveStartStreak: number;
  driftObserveEndStreak: number;
  driftObserveHighQuantile: number;
  driftObserveLowQuantile: number;
  driftObserveBandRatioMin: number;
  driftObserveSpreadMin: number;
  driftObserveAbsHighScore: number;
  driftObserveAbsMedianScoreMin: number;
  driftObserveHighScoreRatioTrigger: number;
  driftObserveMinFallbackSampleSize: number;
  driftObserveAbsAngleHigh: number;
  driftObserveAbsAngleLow: number;
  driftObserveMergeDistanceThresholdMeters: number;
  driftObserveMergeGapMaxMinutes: number;
  driftObserveMergeBridgeGuardEnabled: boolean;
  driftObserveMergeMaxGapPathMeters: number;
  driftObserveMergeMaxGapExcursionMeters: number;
  driftObserveMinStopDurationMinutes: number;
  driftObserveGpsEndTrim: number;
  driftObserveDensityScoreEnabled: boolean;
  driftObserveDensityEpsMeters: number;
  driftObserveDensityMinPts: number;
  driftObserveDensitySampleTriggerCount: number;
  driftObserveDensityMaxPoints: number;
  driftObserveDensityScoreThreshold: number;
  driftObserveSpatialGuardEnabled: boolean;
  driftObserveMaxStopRadiusMeters: number;
  driftObserveMaxStopDisplacementMeters: number;
  driftObserveLowSpeedCandidateEnabled: boolean;
  driftObserveLowSpeedThresholdKmh: number;
  driftObserveLowSpeedRatioThreshold: number;
  driftObserveMotionRejectEnabled: boolean;
  driftObserveMotionRejectMedianSpeedKmh: number;
  driftObserveMotionRejectStableSpeedMaxMadKmh: number;
  driftObserveMotionRejectStableDirectionMaxMadDeg: number;
  driftObserveMotionRejectGoodHdopMax: number;
  driftObserveMotionRejectGoodVdopMax: number;
  driftObserveMotionRejectMinSatelliteCount: number;
  driftObserveMotionRejectQualityRatioThreshold: number;
  driftObservePayloadDegradeInvalidRatioThreshold: number;
  [key: string]: unknown;
};

export type PartialLibraryConfig = Partial<LibraryConfig>;

export type TraceStageEntry = {
  stage: string;
  summary?: string;
  pointsIn: number;
  pointsOut: number;
  enabled?: boolean;
  skipped?: boolean;
  forced?: boolean;
  skipReason?: string;
  details?: unknown;
  extra?: unknown[];
};

export type OptimizeTrace = {
  stages: TraceStageEntry[];
  context: {
    deltaTSeconds: number | null;
    payloadDegrade: boolean | null;
    mergedIntervalCount: number | null;
    finalPoints: number;
    stopPoints: number;
  };
};

export type OptimizeResult = {
  turnAngleSeries?: unknown;
  driftObservationMeta?: unknown;
  swallowDebug?: unknown;
  finalPoints: GpsPoint[];
  trajectoryPoints: unknown;
  stopPoints: GpsPoint[];
  center: { lat: number; lng: number } | null;
  zoom: number;
  segmentInfo: unknown;
  startPoint: GpsPoint;
  endPoint: GpsPoint;
  samplePoints: GpsPoint[];
  avgSpeed: string | number;
  moveAvgSpeed: string | number;
  totalMileage: number;
  trajectoryMileage: number;
  trace?: OptimizeTrace;
};

export type StageDiagnostics = {
  stage: string;
  summary?: string;
  details?: unknown;
};

export type StageInput<TCfg = Record<string, unknown>> = {
  points: GpsPoint[];
  config: TCfg;
  ctx?: Record<string, unknown>;
};

export type StageOutput<TArt = Record<string, unknown>> = {
  points: GpsPoint[];
  artifacts?: TArt;
  diagnostics?: StageDiagnostics[];
};

export type StageCapability = "required" | "skippable";

export type PipelineStageId =
  | "normalize"
  | "noise"
  | "prepareContext"
  | "driftObserve"
  | "stopReplace"
  | "finalize";

export type DriftObserveStepId =
  | "seriesAndThreshold"
  | "directionIntervals"
  | "lowSpeedIntervals"
  | "combineCandidates"
  | "motionReject"
  | "durationSpatialMerge"
  | "densityScore"
  | "spatialGuard"
  | "annotateSeries";

export type StageRegistryEntry = {
  id: PipelineStageId;
  labelZh: string;
  capability: StageCapability;
  bypassNoteZh: string;
};

export type DriftStepRegistryEntry = {
  id: DriftObserveStepId;
  labelZh: string;
  capability: StageCapability;
  bypassNoteZh: string;
  legacyEnabledKey?: string;
};

export declare function getConfig(): LibraryConfig;
export declare function conf(newConfig?: PartialLibraryConfig): Promise<void>;
export declare function setLanguage(language: string): void;
export declare function optimize(originalGpsPoints: GpsPoint[]): Promise<OptimizeResult>;

export declare const DEFAULT_STAGE_FLAGS: StageFlags;
export declare function getStageRegistry(): readonly StageRegistryEntry[];
export declare function getDriftObserveStepRegistry(): readonly DriftStepRegistryEntry[];
export declare function mergeStageFlags(
  base: unknown,
  incoming: unknown
): StageFlags;

export declare function parseGpsExtraPayload(p: unknown): {
  rawSpeed: number | null;
  rawDirection: number | null;
  hdop: number | null;
  vdop: number | null;
  satelliteCount: number | null;
  pParseOk: boolean;
};
export declare function normalizePayloadHex14(p: unknown): string | null;
export declare function isPayloadSatOnlyPlaceholder(p: unknown): boolean;
export declare function normalizeGpsPointsWithPayload(points: GpsPoint[]): GpsPoint[];
export declare function assessGpsPayloadQuality(
  points: Array<{ p?: unknown }>,
  threshold?: number
): {
  shouldDegrade: boolean;
  threshold: number;
  totalPoints: number;
  missingPCount: number;
  satOnlyPlaceholderCount: number;
  invalidCount: number;
  invalidRatio: number;
};

export declare function calculateDistance(
  point1: { lat: number; lng: number },
  point2: { lat: number; lng: number }
): number;
export declare function degreesToRadians(degrees: number): number;
export declare function radiansToDegrees(radians: number): number;
export declare function calculateMilliseconds(
  time1: string | number,
  time2: string | number,
  timeformat?: string
): number;
export declare function estimateDeltaTSeconds(
  points: Array<{ currentTime?: string | number }>,
  options?: { timeformat?: string }
): Record<string, unknown>;
export declare function calculateCentroid(
  positions: Array<{ lat: number; lng: number }>
): { lat: number; lng: number } | null;
export declare function calculateGeographicalCenter(
  points: GpsPoint[],
  options?: {
    timeformat?: string;
    formatStopDuration?: (ms: number) => string | number;
  }
): Record<string, unknown> | null;

export declare function percentile(sortedNums: number[], p: number): number;
export declare function calculateMedian(values: number[]): number | null;
export declare function calculateMad(values: number[], centerValue?: number): number | null;
export declare function detectMileageOutliers(data: any[], k?: number): number[];
export declare function normalizeHeading360(deg: number): number | null;
export declare function circularMeanDeg(headingsDeg: number[]): number | null;
export declare function circularAbsDiffDeg(aDeg: number, bDeg: number): number | null;
export declare function circularMadDeg(headingsDeg: number[]): number | null;

declare const GpsPathTransfigure: {
  conf: typeof conf;
  optimize: typeof optimize;
  setLanguage: typeof setLanguage;
};

export default GpsPathTransfigure;
`;

if (!fs.existsSync(path.join(dist, "index.js"))) {
  console.error("dist/index.js missing; run tsup first");
  process.exit(1);
}

fs.writeFileSync(path.join(dist, "index.d.ts"), dts);
const assets = path.join(dist, "assets");
if (fs.existsSync(assets) && fs.readdirSync(assets).length === 0) {
  fs.rmdirSync(assets);
}
console.log("wrote dist/index.d.ts");
