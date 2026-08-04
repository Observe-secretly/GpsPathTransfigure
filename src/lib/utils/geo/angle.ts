/**
 * 角度单位换算。
 */

/**
 * 角度转弧度。
 *
 * @param degrees 角度制数值
 * @returns 弧度制数值
 */
export function degreesToRadians(degrees) {
  return degrees * (Math.PI / 180);
}

/**
 * 弧度转角度。
 *
 * @param radians 弧度制数值
 * @returns 角度制数值
 */
export function radiansToDegrees(radians) {
  return radians * (180 / Math.PI);
}
