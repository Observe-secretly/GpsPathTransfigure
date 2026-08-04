// @ts-nocheck
/**
 * 轻量 DBSCAN（半径邻域），仅用于停留候选的密度二次打分。
 *
 * <p>距离用 {@link calculateDistance}（米）。{@code labels}：-1 噪声，≥0 簇号。
 */
import { calculateDistance } from "../geo/distance.js";

/**
 * 运行 DBSCAN。
 *
 * @param points 参与聚类的点
 * @param epsMeters 邻域半径（米）
 * @param minPts 核心点最小邻居数（含自身语义以实现为准）
 * @returns {@code labels}/{@code clusters}/{@code noiseIndices}
 */
export function runDbscan(points, epsMeters, minPts) {
  const labels = Array(points.length).fill(undefined); // undefined 未访问；-1 噪声；>=0 簇
  const visited = Array(points.length).fill(false);
  const clusters = [];

  /** @param index 查询点下标 @returns 邻域下标列表 */
  const regionQuery = (index) => {
    const neighbors = [];
    for (let i = 0; i < points.length; i++) {
      if (calculateDistance(points[index], points[i]) <= epsMeters) {
        neighbors.push(i);
      }
    }
    return neighbors;
  };

  const expandCluster = (seedIndex, seedNeighbors, clusterId) => {
    clusters[clusterId] = [];
    labels[seedIndex] = clusterId;
    clusters[clusterId].push(seedIndex);
    const queue = [...seedNeighbors];

    while (queue.length) {
      const current = queue.shift();
      if (!visited[current]) {
        visited[current] = true;
        const currentNeighbors = regionQuery(current);
        if (currentNeighbors.length >= minPts) {
          queue.push(...currentNeighbors);
        }
      }
      if (labels[current] === undefined || labels[current] === -1) {
        labels[current] = clusterId;
        clusters[clusterId].push(current);
      }
    }
  };

  for (let i = 0; i < points.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const neighbors = regionQuery(i);
    if (neighbors.length < minPts) {
      labels[i] = -1;
      continue;
    }
    const clusterId = clusters.length;
    expandCluster(i, neighbors, clusterId);
  }

  const noiseIndices = labels
    .map((label, index) => ({ label, index }))
    .filter((item) => item.label === -1)
    .map((item) => item.index);

  return { labels, clusters, noiseIndices };
}
