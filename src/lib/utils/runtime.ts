// @ts-nocheck
/**
 * 绑定全局 {@link getConfig} 的运行时门面。
 *
 * <p>将纯函数工具（geo/payload）与当前 {@code timeformat}/{@code locale} 等配置粘合，
 * 供 stages 直接调用而无需每次传参。
 */
import { getI18nValue } from "../../../lang/i18n.js";
import {
  calculateMilliseconds as calculateMillisecondsWithFormat,
  estimateDeltaTSeconds as estimateDeltaTSecondsCore
} from "./geo/time.js";
import { calculateGeographicalCenter as calculateGeographicalCenterCore } from "./geo/center.js";
import { assessGpsPayloadQuality as assessGpsPayloadQualityCore } from "./payload/quality.js";
import { getConfig } from "../config/index.js";

/**
 * 使用配置中的降级阈值评估 payload 质量。
 *
 * @param points GPS 点
 * @param threshold 可选显式阈值
 * @returns 质量评估结果
 * @see assessGpsPayloadQualityCore
 */
export function assessGpsPayloadQuality(points, threshold) {
  const cfg = getConfig();
  const configThreshold = Number(cfg.driftObservePayloadDegradeInvalidRatioThreshold);
  const defaultThreshold = Number.isFinite(configThreshold) && configThreshold >= 0 && configThreshold <= 1
    ? configThreshold
    : 0.5;
  const th = Number.isFinite(threshold) && threshold >= 0 && threshold <= 1
    ? threshold
    : defaultThreshold;
  return assessGpsPayloadQualityCore(points, th);
}

/**
 * 使用配置 {@code timeformat} 计算时间差（毫秒）。
 *
 * @param time1 起点
 * @param time2 终点
 * @returns 毫秒差
 */
export function calculateMilliseconds(time1, time2) {
  return calculateMillisecondsWithFormat(time1, time2, getConfig().timeformat);
}

/**
 * 使用配置 {@code timeformat} 估计 Δt。
 *
 * @param points 轨迹点
 * @returns Δt 估计结果
 */
export function estimateDeltaTSeconds(points) {
  return estimateDeltaTSecondsCore(points, { timeformat: getConfig().timeformat });
}

/**
 * 使用配置时间格式与时长格式化回调计算停留地理中心。
 *
 * @param points 停留段点集
 * @returns 质心点对象
 */
export function calculateGeographicalCenter(points) {
  return calculateGeographicalCenterCore(points, {
    timeformat: getConfig().timeformat,
    formatStopDuration: formatMilliseconds
  });
}

/**
 * 按当前语言格式化距离文案。
 *
 * @param meters 米
 * @returns 本地化字符串
 */
export function formatDistance(meters) {
  const oneKilometer = 1000;
  const locale = getConfig().locale;
  if (meters < oneKilometer) {
    return `${meters.toFixed(2)}${getI18nValue(locale, "meter")}`;
  }
  const kilometers = meters / oneKilometer;
  return `${kilometers.toFixed(2)}${getI18nValue(locale, "kilometer")}`;
}

/**
 * 按当前语言将毫秒格式化为自适应时长文案。
 *
 * @param milliseconds 时长毫秒
 * @returns 本地化字符串
 */
export function formatMilliseconds(milliseconds) {
  const locale = getConfig().locale;
  const oneSecond = 1000;
  const oneMinute = 60 * oneSecond;
  const oneHour = 60 * oneMinute;
  const oneDay = 24 * oneHour;

  if (milliseconds < oneMinute) {
    const seconds = Math.floor(milliseconds / oneSecond);
    return `${seconds}${getI18nValue(locale, "seconds")}`;
  }
  if (milliseconds < oneHour) {
    const minutes = Math.floor(milliseconds / oneMinute);
    const seconds = Math.floor((milliseconds % oneMinute) / oneSecond);
    return `${minutes}${getI18nValue(locale, "minutes")} ${seconds}${getI18nValue(locale, "seconds")}`;
  }
  if (milliseconds < oneDay) {
    const hours = Math.floor(milliseconds / oneHour);
    const minutes = Math.floor((milliseconds % oneHour) / oneMinute);
    return `${hours}${getI18nValue(locale, "hours")} ${minutes}${getI18nValue(locale, "minutes")}`;
  }
  const days = Math.floor(milliseconds / oneDay);
  return `${days}${getI18nValue(locale, "days_ago", { count: days })}`;
}
