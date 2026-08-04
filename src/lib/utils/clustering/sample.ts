// @ts-nocheck
/**
 * 均匀抽样：点数超过触发阈值时，均匀取至多 {@code maxPoints} 个点（压住 DBSCAN 的 O(n²)）。
 */

/**
 * @param points 原序列
 * @param sampleTriggerCount 超过此长度才抽样
 * @param maxPoints 抽样上限
 * @returns 抽样后序列（未触发则原样）
 */
export function samplePointsUniformly(points, sampleTriggerCount, maxPoints) {
  if (!Array.isArray(points)) return [];
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) return points;
  if (!Number.isFinite(sampleTriggerCount) || sampleTriggerCount <= 0) return points;
  if (points.length <= sampleTriggerCount) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const sampled = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.round(i * step);
    sampled.push(points[idx]);
  }
  return sampled;
}
