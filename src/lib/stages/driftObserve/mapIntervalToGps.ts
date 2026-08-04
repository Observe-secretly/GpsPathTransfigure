// @ts-nocheck
/**
 * turnAngle 索引区间 → GPS 索引（含 {@code driftObserveGpsEndTrim}）。
 */
import { getConfig } from "../../config/index.js";

/**
 * 将停留区间映射到 gpsPoints 起止下标。
 *
 * @param interval 含 startIndex/endIndex 的区间（通常为 turnAngle 轴）
 * @param gpsPointsLength gpsPoints.length
 * @param gpsEndTrim 可选；缺省读全局 config.driftObserveGpsEndTrim
 * @returns {{ gpsStartIndex:number, gpsEndIndex:number }}
 */
export function mapIntervalToGps(interval, gpsPointsLength, gpsEndTrim) {
  const trim =
    gpsEndTrim !== undefined && gpsEndTrim !== null
      ? Math.max(0, Number(gpsEndTrim) || 0)
      : Math.max(0, Number(getConfig().driftObserveGpsEndTrim) || 0);
  const gpsStartIndex = Math.max(0, Math.min(gpsPointsLength - 1, interval.startIndex));
  const gpsEndIndex = Math.max(
    gpsStartIndex,
    Math.min(gpsPointsLength - 1, Math.max(gpsStartIndex, interval.endIndex - trim))
  );
  return { gpsStartIndex, gpsEndIndex };
}
