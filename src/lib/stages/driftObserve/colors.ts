// @ts-nocheck
/**
 * 调试着色：为新区分配与已用色足够分离的随机 hsl。
 *
 * @param usedColors 已使用颜色列表
 * @returns hsl 字符串
 */
export function pickDistinctRandomColor(usedColors) {
  const hueFromColor = (color) => Number(color.match(/hsl\((\d+)/)?.[1] || 0);
  for (let attempt = 0; attempt < 20; attempt++) {
    const hue = Math.floor(Math.random() * 360);
    const conflict = usedColors.some((color) => {
      const usedHue = hueFromColor(color);
      const distance = Math.min(Math.abs(hue - usedHue), 360 - Math.abs(hue - usedHue));
      return distance < 35;
    });
    if (!conflict) {
      return `hsl(${hue}, 78%, 46%)`;
    }
  }
  const fallbackHue = (usedColors.length * 67) % 360;
  return `hsl(${fallbackHue}, 78%, 46%)`;
}
