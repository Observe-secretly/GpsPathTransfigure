import { degreesToRadians, radiansToDegrees } from "./angle.js";
import { calculateMilliseconds } from "./time.js";

/**
 * 质心 / 地理中心计算。
 */

/**
 * 计算平面算术质心（纬经度直接平均）。
 *
 * <p>适用于地图视野中心等对球面误差不敏感的场景；停留点请用
 * {@link calculateGeographicalCenter}。
 *
 * @param positions 坐标数组
 * @returns 质心；空数组返回 {@code null}
 */
export function calculateCentroid(positions) {
  if (!positions || positions.length === 0) {
    return null;
  }

  let sumLat = 0;
  let sumLng = 0;

  for (let i = 0; i < positions.length; i++) {
    sumLat += positions[i].lat;
    sumLng += positions[i].lng;
  }

  return {
    lat: sumLat / positions.length,
    lng: sumLng / positions.length
  };
}

/**
 * 计算球面地理中心（单位向量平均后再转回经纬度），用作停留点代表位置。
 *
 * <p>同时写入停留起止点、时长毫秒值，以及可选的格式化停留文案。
 *
 * @param points 停留区间内的 GPS 点（需按时间有序）
 * @param options.timeformat 解析 {@code currentTime} 的格式
 * @param options.formatStopDuration 将毫秒格式化为展示文案的回调
 * @returns 停留质心对象；空输入返回 {@code null}
 */
export function calculateGeographicalCenter(points, options = {}) {
  if (!points || points.length === 0) {
    return null;
  }

  const timeformat = options.timeformat || "YYYY-MM-DD HH:mm:ss";
  const formatStopDuration = options.formatStopDuration;

  // 将每个点转为单位球面上的笛卡尔坐标后求平均，再转回 (lat,lng)
  let xSum = 0;
  let ySum = 0;
  let zSum = 0;

  points.forEach(point => {
    const latRad = degreesToRadians(point.lat);
    const lngRad = degreesToRadians(point.lng);

    xSum += Math.cos(latRad) * Math.cos(lngRad);
    ySum += Math.cos(latRad) * Math.sin(lngRad);
    zSum += Math.sin(latRad);
  });

  const numPoints = points.length;
  const xAvg = xSum / numPoints;
  const yAvg = ySum / numPoints;
  const zAvg = zSum / numPoints;

  const lngAvg = Math.atan2(yAvg, xAvg);
  const hyp = Math.sqrt(xAvg * xAvg + yAvg * yAvg);
  const latAvg = Math.atan2(zAvg, hyp);

  const stopTimeSecondsLong = calculateMilliseconds(
    points[0].currentTime,
    points[points.length - 1].currentTime,
    timeformat
  );

  return {
    lat: radiansToDegrees(latAvg),
    lng: radiansToDegrees(lngAvg),
    currentTime: points[points.length - 1].currentTime,
    startPosition: points[0],
    endPosition: points[points.length - 1],
    startTime: points[0].currentTime,
    endTime: points[points.length - 1].currentTime,
    stopTimeSecondsLong,
    stopTimeSeconds: formatStopDuration
      ? formatStopDuration(stopTimeSecondsLong)
      : stopTimeSecondsLong
  };
}
