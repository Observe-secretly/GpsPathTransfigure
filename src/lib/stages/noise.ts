// @ts-nocheck
/**
 * Stage：粗噪点过滤。
 *
 * <p>基于 lat/lng 去掉极值后的均值 ±50% 带宽过滤明显飞点。
 */
import { diag } from "../types/stage.js";

/**
 * 过滤经纬度明显偏离主体分布的噪声点。
 *
 * <p>算法：去掉最大/最小 lat、lng 后求均值，保留落在均值 ± 0.5·|mean| 带内的点。
 * 点数 ≤2 时原样返回。
 *
 * @param points 输入轨迹
 * @returns 过滤后轨迹
 */
function noiseRecognitionFilter(points) {
  if (points.length <= 2) {
      return points;
  }

  const latitudes = points.map(point => point.lat);
  const longitudes = points.map(point => point.lng);

  const maxLat = Math.max(...latitudes);
  const minLat = Math.min(...latitudes);
  const maxLng = Math.max(...longitudes);
  const minLng = Math.min(...longitudes);

  // 去掉极值后再平均，减轻单点飞线对阈值的污染
  const avgLat = (latitudes.reduce((sum, lat) => sum + lat, 0) - maxLat - minLat) / (latitudes.length - 2);
  const avgLng = (longitudes.reduce((sum, lng) => sum + lng, 0) - maxLng - minLng) / (longitudes.length - 2);

  const latThreshold = Math.abs(avgLat * 0.5);
  const lngThreshold = Math.abs(avgLng * 0.5);

  const filteredPoints = points.filter(point => {
      const isLatValid = point.lat >= (avgLat - latThreshold) && point.lat <= (avgLat + latThreshold);
      const isLngValid = point.lng >= (avgLng - lngThreshold) && point.lng <= (avgLng + lngThreshold);
      return isLatValid && isLngValid;
  });

  return filteredPoints;
}

/**
 * 执行 noise 阶段。
 *
 * @param input 标准 Stage 入参
 * @returns 过滤后轨迹与剔除统计
 */
export function stageNoise(input) {
  const before = Array.isArray(input.points) ? input.points.length : 0;
  const points = noiseRecognitionFilter(input.points || []);
  const removedCount = Math.max(0, before - points.length);
  return {
    points,
    artifacts: { removedCount },
    diagnostics: [
      diag("noise", `points ${before} -> ${points.length}`, {
        before,
        after: points.length,
        removedCount
      })
    ]
  };
}
