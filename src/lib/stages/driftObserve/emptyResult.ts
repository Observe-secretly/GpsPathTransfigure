// @ts-nocheck
/**
 * 构造空的漂移观测结果（字段齐全，避免调用方判空）。
 *
 * @returns 空观测结构
 */
export function createEmptyDriftObservationResult() {
  return {
    vectorAngleFromXAxisSeries: [],
    turnAngleSeries: [],
    driftIntervals: [],
    mergedDriftIntervals: [],
    stepGates: [],
    debugDetails: null,
    thresholdMeta: {
      intervalFates: []
    }
  };
}
