/**
 * Stage：载荷归一化。
 *
 * <p>解析 {@code p} 并写入 {@code rawIndex}/{@code rawSpeed} 等字段。
 */
import { normalizeGpsPointsWithPayload } from "../utils/payload/parse.js";
import { diag } from "../types/stage.js";

/**
 * 执行 normalize 阶段。
 *
 * @param input 标准 Stage 入参
 * @returns 带解码字段的轨迹与诊断
 */
export function stageNormalize(input) {
  const points = normalizeGpsPointsWithPayload(input.points);
  const n = Array.isArray(points) ? points.length : 0;
  return {
    points,
    diagnostics: [diag("normalize", `normalized ${n} points`, { pointCount: n })]
  };
}
