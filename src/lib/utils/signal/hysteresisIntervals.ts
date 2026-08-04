// @ts-nocheck
/**
 * 滞回状态机：用统一信号与高低阈值切分候选区间。
 *
 * <p>未进入区间时累计连续 ≥ high 的点数达到 {@code startStreak} 则进入；
 * 进入后累计连续 ≤ low 达到 {@code endStreak} 则退出。高低阈值形成滞回，抑制抖动开关。
 */

/**
 * @param signalSeries 逐点信号（分数或 0/1）
 * @param highThreshold 进入阈值
 * @param lowThreshold 退出阈值（应 ≤ high）
 * @param startStreak 进入所需连续命中数
 * @param endStreak 退出所需连续命中数
 * @param pickDistinctRandomColor 为新区分配调试色
 * @returns 区间列表 {@code {id,startIndex,endIndex,color}}
 */
export function detectDriftIntervalsBySignal(
  signalSeries,
  highThreshold,
  lowThreshold,
  startStreak,
  endStreak,
  pickDistinctRandomColor
) {
  const driftIntervals = [];
  const usedDriftColors = [];
  let inInterval = false;
  let startCounter = 0;
  let endCounter = 0;
  let intervalStartIndex = -1;

  // 进入/退出分计，避免阈值边缘抖动
  for (let i = 0; i < signalSeries.length; i++) {
    const score = signalSeries[i];
    if (!inInterval) {
      if (score >= highThreshold) {
        startCounter++;
      } else {
        startCounter = 0;
      }
      if (startCounter >= startStreak) {
        inInterval = true;
        // 这里“进入区间”的连续命中点，只用来确认，不算进停留区间本体。
        // 所以起点直接落在“连续命中窗口”之后的下一点。
        intervalStartIndex = i + 1;
        startCounter = 0;
        endCounter = 0;
      }
    } else {
      if (score <= lowThreshold) {
        endCounter++;
      } else {
        endCounter = 0;
      }
      if (endCounter >= endStreak) {
        // 同理，“退出区间”的连续命中点只用来确认，不算进停留区间本体。
        // 所以终点落在“连续命中窗口”之前的上一点。
        const intervalEndIndex = i - endStreak;
        const displayColor = pickDistinctRandomColor(usedDriftColors);
        usedDriftColors.push(displayColor);
        if (intervalStartIndex >= 0 && intervalStartIndex <= intervalEndIndex) {
          driftIntervals.push({
            id: driftIntervals.length + 1,
            startIndex: intervalStartIndex,
            endIndex: intervalEndIndex,
            color: displayColor
          });
        }
        inInterval = false;
        intervalStartIndex = -1;
        endCounter = 0;
      }
    }
  }

  // 如果扫完整段还在区间内，补一个“收尾区间”。
  if (inInterval && intervalStartIndex >= 0) {
    const displayColor = pickDistinctRandomColor(usedDriftColors);
    usedDriftColors.push(displayColor);
    // 这里没有触发“退出确认窗口”，所以不做 endStreak 的回退。
    if (intervalStartIndex <= signalSeries.length - 1) {
      driftIntervals.push({
        id: driftIntervals.length + 1,
        startIndex: intervalStartIndex,
        endIndex: signalSeries.length - 1,
        color: displayColor
      });
    }
  }

  return driftIntervals;
}
