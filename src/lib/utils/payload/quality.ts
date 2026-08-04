import { isPayloadSatOnlyPlaceholder } from "./parse.js";

/**
 * 评估轨迹 {@code p} 载荷异常占比，决定是否降级（关闭低速候选 + 运动反证）。
 *
 * <p>主判据：{@code p} 缺失/空，或 hex 为仅卫星占位。不使用 {@code pParseOk}，
 * 避免占位解码后速度为 0 误触发低速候选。
 *
 * @param points 已过 {@link normalizeGpsPointsWithPayload} 的点序列
 * @param threshold 失效占比阈值，默认 0.5，范围 [0,1]
 * @returns 质量评估结果（含 {@code shouldDegrade}）
 */
export function assessGpsPayloadQuality(points, threshold = 0.5) {
  const th = Number.isFinite(threshold) && threshold >= 0 && threshold <= 1
    ? threshold
    : 0.5;

  const totalPoints = Array.isArray(points) ? points.length : 0;
  if (totalPoints === 0) {
    return {
      shouldDegrade: true,
      threshold: th,
      totalPoints: 0,
      missingPCount: 0,
      satOnlyPlaceholderCount: 0,
      invalidCount: 0,
      invalidRatio: 1
    };
  }

  let missingPCount = 0;
  let satOnlyPlaceholderCount = 0;
  for (const point of points) {
    const p = point?.p;
    if (p === undefined || p === null || String(p).trim() === "") {
      missingPCount++;
      continue;
    }
    if (isPayloadSatOnlyPlaceholder(p)) {
      satOnlyPlaceholderCount++;
    }
  }

  const invalidCount = missingPCount + satOnlyPlaceholderCount;
  const invalidRatio = invalidCount / totalPoints;
  const shouldDegrade = invalidRatio >= th;

  return {
    shouldDegrade,
    threshold: th,
    totalPoints,
    missingPCount,
    satOnlyPlaceholderCount,
    invalidCount,
    invalidRatio
  };
}
