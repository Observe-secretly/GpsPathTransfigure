/**
 * 设备扩展载荷 {@code p} 的解析与点归一化。
 *
 * <p>{@code p} 为 14 位十六进制（7 字节大端）：速度×10、方向×10、hdop、vdop、卫星数。
 */

/**
 * 解析上报点中的 {@code p} 字段。
 *
 * <p>speed、direction 为 ×10 放大存储，解码后除以 10；其余为单字节整数。
 *
 * @param p 原始载荷（可含 {@code 0x} 前缀）
 * @returns 解码字段；失败时各字段为 {@code null} 且 {@code pParseOk=false}
 */
export function parseGpsExtraPayload(p) {
  const empty = {
    rawSpeed: null,
    rawDirection: null,
    hdop: null,
    vdop: null,
    satelliteCount: null,
    pParseOk: false
  };
  if (p === undefined || p === null) return empty;
  let hex = String(p).trim().replace(/^0x/i, "");
  if (!hex.length) return empty;
  // 兼容奇长：左侧补零凑齐偶数位
  if (hex.length % 2 !== 0) hex = `0${hex}`;
  const expectedChars = 14;
  if (hex.length !== expectedChars) return empty;

  try {
    const speedInt = parseInt(hex.slice(0, 4), 16);
    const dirInt = parseInt(hex.slice(4, 8), 16);
    const hdopByte = parseInt(hex.slice(8, 10), 16);
    const vdopByte = parseInt(hex.slice(10, 12), 16);
    const satByte = parseInt(hex.slice(12, 14), 16);

    const rawSpeed = Number.isFinite(speedInt) ? speedInt / 10 : null;
    const rawDirection = Number.isFinite(dirInt) ? dirInt / 10 : null;
    const hdop = Number.isFinite(hdopByte) ? hdopByte : null;
    const vdop = Number.isFinite(vdopByte) ? vdopByte : null;
    const satelliteCount = Number.isFinite(satByte) ? satByte : null;

    return {
      rawSpeed,
      rawDirection,
      hdop,
      vdop,
      satelliteCount,
      pParseOk: Number.isFinite(rawSpeed) || Number.isFinite(rawDirection)
    };
  } catch (_) {
    return empty;
  }
}

/**
 * 「仅卫星占位」hex：速度/方向/hdop/vdop 全 0，仅末字节为卫星数。
 * <p>例：{@code 00000000000015}。不能单靠 {@code pParseOk} 判断——占位解码后 {@code rawSpeed=0} 仍可能为 true。
 */
const PAYLOAD_SAT_ONLY_PLACEHOLDER_REGEX = /^000000000000[0-9A-F]{2}$/;

/**
 * 将点上的 {@code p} 规范为 14 位大写 hex。
 *
 * @param p 原始载荷
 * @returns 规范 hex；无法规范时 {@code null}
 */
export function normalizePayloadHex14(p) {
  if (p === undefined || p === null) return null;
  let hex = String(p).trim().replace(/^0x/i, "");
  if (!hex.length) return null;
  if (hex.length % 2 !== 0) hex = `0${hex}`;
  if (hex.length !== 14) return null;
  return hex.toUpperCase();
}

/**
 * 是否命中「仅卫星占位」模式（{@code 000000000000XX}）。
 *
 * @param p 原始载荷
 * @returns 是否占位
 */
export function isPayloadSatOnlyPlaceholder(p) {
  const hex = normalizePayloadHex14(p);
  return hex !== null && PAYLOAD_SAT_ONLY_PLACEHOLDER_REGEX.test(hex);
}

/**
 * 将 {@code p} 解码字段合并进轨迹点，并补齐 {@code rawIndex}。
 *
 * @param points 原始轨迹
 * @returns 带 {@code rawSpeed}/{@code rawDirection}/质量字段的新数组
 */
export function normalizeGpsPointsWithPayload(points) {
  if (!Array.isArray(points)) return points;
  return points.map((point, rawIndex) => {
    if (!point || typeof point !== "object") return point;
    const decoded = parseGpsExtraPayload(point.p);
    return {
      ...point,
      // 稳定标识：过滤后仍可对照原始下标，便于吞点诊断
      rawIndex: point.rawIndex ?? rawIndex,
      rawSpeed: decoded.rawSpeed,
      rawDirection: decoded.rawDirection,
      hdop: decoded.hdop,
      vdop: decoded.vdop,
      satelliteCount: decoded.satelliteCount,
      pParseOk: decoded.pParseOk
    };
  });
}
