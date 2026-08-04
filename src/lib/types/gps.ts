/**
 * GPS 轨迹点（库内通用点模型）。
 *
 * <p>对应设备上报的单点记录。字段允许扩展（索引签名），以便管线各阶段挂载
 * {@code rawSpeed}、停留质心标记等派生属性。
 *
 * @author GpsPathTransfigure
 */
export type GpsPoint = {
  /** 经度（WGS84 / GCJ-02 由业务侧保证一致性） */
  lng: number;
  /** 纬度 */
  lat: number;
  /**
   * 点时间。可为格式化字符串（受 {@code timeformat} 约束）或毫秒时间戳。
   */
  currentTime: string | number;
  /**
   * 可选扩展载荷：14 位十六进制串，编码速度/方向/HDOP/VDOP/卫星数。
   *
   * @see parseGpsExtraPayload
   */
  p?: string;
  /**
   * 原始输入下标。normalize 阶段写入，用于吞点/停留替换诊断。
   */
  rawIndex?: number;
  /** 阶段派生字段（速度、质心标记等） */
  [key: string]: unknown;
};
