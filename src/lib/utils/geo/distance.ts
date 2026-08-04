/**
 * 大地测量 / 球面几何工具。
 *
 * <p>本模块提供经纬度距离与角度换算，供停留合并、DBSCAN、轨迹补偿等调用。
 */

/**
 * 使用 Haversine 公式计算两点大圆距离。
 *
 * <p>算法假设地球为半径 6371 km 的球体；结果保留两位小数（米）。
 *
 * @param point1 起点，需含 {@code lat}/{@code lng}（度）
 * @param point2 终点
 * @returns 距离，单位：米
 */
export function calculateDistance(point1, point2) {
  // 地球平均半径（米）
  const R = 6371e3;
  const lat1 = point1.lat * Math.PI / 180;
  const lat2 = point2.lat * Math.PI / 180;
  const deltaLat = (point2.lat - point1.lat) * Math.PI / 180;
  const deltaLng = (point2.lng - point1.lng) * Math.PI / 180;

  // a = haversine(Δlat) + cos(lat1)cos(lat2)haversine(Δlng)
  const a = Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
            Math.cos(lat1) * Math.cos(lat2) *
            Math.sin(deltaLng / 2) * Math.sin(deltaLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((R * c).toFixed(2));
}
