/**
 * 鲁棒统计工具（中位数、MAD、分位数、IQR 异常检测）。
 */

/**
 * 线性插值百分位数。
 *
 * <p>要求 {@code sortedNums} 已升序。{@code p} 取值范围 0–100。
 *
 * @param sortedNums 升序数值数组
 * @param p 百分位（0–100）
 * @returns 分位数值
 */
export function percentile(sortedNums, p) {
  const n = sortedNums.length;
  const rank = (p / 100) * (n - 1);
  const lower = Math.floor(rank);
  const upper = lower + 1;
  const weight = rank - lower;

  if (upper >= n) return sortedNums[lower];
  return sortedNums[lower] * (1 - weight) + sortedNums[upper] * weight;
}

/**
 * 计算有限值序列的中位数。
 *
 * @param values 原始数值（会过滤非有限值）
 * @returns 中位数；无有效样本返回 {@code null}
 */
export function calculateMedian(values) {
  const valid = (values || []).filter(v => Number.isFinite(v)).sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

/**
 * 中位数绝对偏差（MAD）。
 *
 * <p>{@code MAD = median(|x_i - center|)}；若未给 {@code centerValue} 则先取中位数作中心。
 *
 * @param values 样本
 * @param centerValue 可选中心值
 * @returns MAD；无法计算时 {@code null}
 */
export function calculateMad(values, centerValue) {
  const valid = (values || []).filter(v => Number.isFinite(v));
  if (!valid.length) return null;
  const center = Number.isFinite(centerValue) ? centerValue : calculateMedian(valid);
  if (center == null) return null;
  const deviations = valid.map(v => Math.abs(v - center));
  return calculateMedian(deviations);
}

/**
 * 基于里程 IQR 检测异常跳点下标。
 *
 * <p>阈值 = Q3 + k·IQR；停留点（含 {@code stopTimeSecondsLong}）不剔除。
 *
 * @param data 含 {@code mileage} 的点数组
 * @param k IQR 倍数，默认 1.5
 * @returns 异常点下标数组
 */
export function detectMileageOutliers(data, k = 1.5) {
  const mileages = data.map(p => p.mileage).filter(m => m != null);

  if (mileages.length < 4) return [];

  const sorted = [...mileages].sort((a, b) => a - b);

  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  const iqr = q3 - q1;
  const threshold = q3 + k * iqr;

  return data
    .map((point, index) => (point.mileage > threshold && !point.stopTimeSecondsLong ? index : -1))
    .filter(index => index !== -1);
}
