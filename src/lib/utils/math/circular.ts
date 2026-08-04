import { calculateMedian } from "./stats.js";

/**
 * 航向角（圆周）统计：归一化、环形均值、环形差、环形 MAD。
 *
 * <p>用于运动反证中的方向稳定性判定。
 */

/**
 * 将航向规范到 [0, 360)。
 *
 * @param deg 原始角度
 * @returns 规范角度；非法输入返回 {@code null}
 */
export function normalizeHeading360(deg) {
  const v = Number(deg);
  if (!Number.isFinite(v)) return null;
  const normalized = ((v % 360) + 360) % 360;
  return normalized;
}

/**
 * 圆周均值（度）：对单位圆上 sin/cos 求平均后再 atan2。
 *
 * @param headingsDeg 航向样本（度）
 * @returns 平均航向 [0,360)；无有效样本 {@code null}
 */
export function circularMeanDeg(headingsDeg) {
  const vals = (headingsDeg || []).map(normalizeHeading360).filter(v => v !== null);
  if (!vals.length) return null;
  let sinSum = 0;
  let cosSum = 0;
  vals.forEach(d => {
    const r = (d * Math.PI) / 180;
    sinSum += Math.sin(r);
    cosSum += Math.cos(r);
  });
  const angle = Math.atan2(sinSum / vals.length, cosSum / vals.length);
  const deg = (angle * 180) / Math.PI;
  return normalizeHeading360(deg);
}

/**
 * 两航向的最小圆周角差（0–180）。
 *
 * @param aDeg 航向 A
 * @param bDeg 航向 B
 * @returns 绝对角差；任一侧非法则 {@code null}
 */
export function circularAbsDiffDeg(aDeg, bDeg) {
  const a = normalizeHeading360(aDeg);
  const b = normalizeHeading360(bDeg);
  if (a == null || b == null) return null;
  const diff = Math.abs(a - b);
  return Math.min(diff, 360 - diff);
}

/**
 * 航向序列相对其圆周均值的 MAD（环形）。
 *
 * @param headingsDeg 航向样本
 * @returns 环形 MAD；无法计算时 {@code null}
 */
export function circularMadDeg(headingsDeg) {
  const mean = circularMeanDeg(headingsDeg);
  if (mean == null) return null;
  const diffs = (headingsDeg || [])
    .map(h => circularAbsDiffDeg(h, mean))
    .filter(v => Number.isFinite(v));
  return calculateMedian(diffs);
}
