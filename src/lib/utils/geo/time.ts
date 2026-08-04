import moment from "moment";

/**
 * 时间间隔与上报周期估计。
 */

/**
 * 计算两个时间点之间的绝对毫秒差。
 *
 * @param time1 起点时间（字符串或时间戳）
 * @param time2 终点时间
 * @param timeformat moment 解析格式，默认 {@code YYYY-MM-DD HH:mm:ss}
 * @returns 非负毫秒差
 */
export function calculateMilliseconds(time1, time2, timeformat = "YYYY-MM-DD HH:mm:ss") {
  const date1 = moment(time1, timeformat);
  const date2 = moment(time2, timeformat);
  return Math.abs(date2 - date1);
}

/**
 * 从相邻点时间差估计设备主上报间隔 Δt（秒）。
 *
 * <p>算法步骤：
 * <ol>
 *   <li>收集相邻有效间隔（秒），过滤亚秒噪声；</li>
 *   <li>剔除超长断档后做直方图主频（mode）；</li>
 *   <li>在主频邻域内用 MAD 鲁棒过滤 inlier；</li>
 *   <li>取 inlier 中位数并夹紧到 [{@code dtMinSec}, {@code dtMaxSec}]。</li>
 * </ol>
 * 样本不足时返回保底 {@code fallbackDeltaTSec=60}。
 *
 * @param points 已按时间排序的 GPS 点
 * @param options.timeformat 时间解析格式
 * @returns 含 {@code deltaTSeconds}、样本量、fallback 原因等的估计结果
 */
export function estimateDeltaTSeconds(points, options = {}) {
  const timeformat = options.timeformat || "YYYY-MM-DD HH:mm:ss";
  const dtMinSec = 1; // 相邻间隔下限（秒）
  const dtExploreMaxSec = 1800; // 主频探索上限，超过视为断档
  const madK = 3; // MAD 过滤倍数
  const dtMaxSec = 600; // 最终 Δt 上限
  const fallbackDeltaTSec = 60; // 估计失败保底
  const minInlierForEstimate = 3;
  const binWidthSec = 1; // 直方图分箱宽度


  const emptyStats = {
    dtMinSec,
    dtExploreMaxSec,
    dtMaxSec,
    madK,
    modeToleranceSec: null,
    madThresholdSec: null
  };

  const fail = (reason, extra = {}) => ({
    deltaTSeconds: fallbackDeltaTSec,
    dtRaw: null,
    modeDt: null,
    sampleCount: 0,
    inlierCount: 0,
    outlierCount: 0,
    parseFailCount: extra.parseFailCount ?? 0,
    fallbackReason: reason,
    stats: { ...emptyStats, ...extra.stats }
  });

  if (!Array.isArray(points) || points.length < 2) {
    return fail("insufficient_points");
  }

  const dtAll = [];
  let parseFailCount = 0;
  for (let i = 1; i < points.length; i++) {
    const t1 = points[i - 1]?.currentTime;
    const t2 = points[i]?.currentTime;
    if (!t1 || !t2) {
      parseFailCount++;
      continue;
    }
    const ms = calculateMilliseconds(t1, t2, timeformat);
    if (!Number.isFinite(ms) || ms <= 0) {
      parseFailCount++;
      continue;
    }
    const sec = ms / 1000;
    if (sec >= dtMinSec) {
      dtAll.push(sec);
    }
  }

  const sampleCount = dtAll.length;
  if (sampleCount < minInlierForEstimate) {
    return fail("insufficient_intervals", {
      parseFailCount,
      stats: { ...emptyStats, sampleCount, exploreCount: 0 }
    });
  }

  const parseFailRatio = parseFailCount / Math.max(1, points.length - 1);
  const explore = dtAll.filter(d => d <= dtExploreMaxSec);
  const exploreCount = explore.length;

  if (exploreCount < minInlierForEstimate) {
    return fail("insufficient_explore_intervals", {
      parseFailCount,
      stats: { ...emptyStats, sampleCount, exploreCount, parseFailRatio }
    });
  }

  const medianOf = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  };

  const madOf = (arr, med) => {
    const dev = arr.map(v => Math.abs(v - med));
    return medianOf(dev);
  };

  const histogramMode = (values, binW) => {
    const bins = new Map();
    for (const v of values) {
      const key = Math.round(v / binW) * binW;
      bins.set(key, (bins.get(key) || 0) + 1);
    }
    let bestKey = values[0];
    let bestCount = 0;
    for (const [key, count] of bins) {
      if (count > bestCount || (count === bestCount && key < bestKey)) {
        bestCount = count;
        bestKey = key;
      }
    }
    return bestKey;
  };

  const modeDt = histogramMode(explore, binWidthSec);
  const modeToleranceSec = Math.max(2, 0.2 * modeDt);
  const afterMode = explore.filter(
    d => Math.abs(d - modeDt) <= modeToleranceSec
  );

  let inlier = afterMode.length >= minInlierForEstimate ? afterMode : explore;
  const med = medianOf(inlier);
  const mad = madOf(inlier, med);
  const madScale = 1.4826;
  const madThresholdSec = madK * madScale * mad;

  if (mad > 0 && inlier.length >= minInlierForEstimate) {
    inlier = inlier.filter(d => Math.abs(d - med) <= madThresholdSec);
  }

  const inlierCount = inlier.length;
  const outlierCount = sampleCount - inlierCount;

  if (inlierCount < minInlierForEstimate) {
    return fail("insufficient_inliers_after_filter", {
      parseFailCount,
      stats: {
        ...emptyStats,
        sampleCount,
        exploreCount,
        modeDt,
        modeToleranceSec,
        madThresholdSec,
        parseFailRatio
      }
    });
  }

  const dtRaw = medianOf(inlier);
  const deltaTSeconds = Math.min(dtMaxSec, Math.max(dtMinSec, dtRaw));

  return {
    deltaTSeconds,
    dtRaw,
    modeDt,
    sampleCount,
    inlierCount,
    outlierCount,
    parseFailCount,
    fallbackReason: null,
    stats: {
      dtMinSec,
      dtExploreMaxSec,
      dtMaxSec,
      madK,
      modeToleranceSec,
      madThresholdSec,
      exploreCount,
      parseFailRatio: parseFailRatio > 0.1 ? parseFailRatio : undefined
    }
  };
}
