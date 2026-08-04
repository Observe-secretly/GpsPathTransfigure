/**
 * 库运行时配置（扁平结构，与历史 {@code conf()} API 兼容）。
 *
 * <p>漂移观测相关键以 {@code driftObserve*} 为前缀；通过 {@link conf} 合并覆盖。
 * 已删除的旧静止识别键传入时会被忽略。
 */
export type LibraryConfig = {
  /** 异常点占比阈值；超过则认为 IQR 切段不适用 */
  abnormalPointRatio: number;
  /** 里程异常 IQR 倍数 */
  IQRThreshold: number;
  /** 速度异常 IQR 倍数 */
  speedIQRThreshold: number;
  /** 参与均速统计的最大点间速度（km/h） */
  limitSpeed: number;
  /** 是否启用地图路径规划轨迹补偿 */
  smoothness: boolean;
  /** 触发补偿的点距相对均值倍数阈值 */
  smoothnessAvgThreshold: number;
  /** 启用补偿的最高平均速度（km/h） */
  smoothnessLimitAvgSpeed: number;
  /** 高德 JSAPI Key */
  aMapKey: string;
  /** Google 地图 Key */
  gMapKey: string;
  /** 强制地图服务：{@code amap} / {@code gmap} / 空=按语言 */
  defaultMapService: string;
  /** 是否格式化里程/时长文案 */
  format: boolean;
  /** 语言：{@code zh} / {@code en} 等 */
  locale: string;
  /** moment 时间解析格式 */
  timeformat: string;
  /** 地图容器宽（算 zoom） */
  mapWidth: number;
  /** 地图容器高（算 zoom） */
  mapHeight: number;
  /** zoom 回退值 */
  defaultZoom: number;
  /** 是否按速度着色拆分 trajectoryPoints */
  pathColorOptimize: boolean;
  /** 24 级速度色阶 */
  speedColors: string[];
  /** samplePoints 目标长度 */
  samplePointsNum: number;
  /** uni-app 网络请求适配 */
  useUniApp: boolean;
  /** 调试日志 + 返回 {@code trace} */
  openDebug: boolean;

  driftObserveUseDeltaTAdaptiveParams: boolean;
  driftObserveWindowSize: number;
  driftObserveStartStreak: number;
  driftObserveEndStreak: number;
  driftObserveHighQuantile: number;
  driftObserveLowQuantile: number;
  driftObserveBandRatioMin: number;
  driftObserveSpreadMin: number;
  driftObserveAbsHighScore: number;
  driftObserveAbsMedianScoreMin: number;
  driftObserveHighScoreRatioTrigger: number;
  driftObserveMinFallbackSampleSize: number;
  driftObserveAbsAngleHigh: number;
  driftObserveAbsAngleLow: number;
  driftObserveMergeDistanceThresholdMeters: number;
  driftObserveMergeGapMaxMinutes: number;
  driftObserveMinStopDurationMinutes: number;
  driftObserveGpsEndTrim: number;
  driftObserveDensityScoreEnabled: boolean;
  driftObserveDensityEpsMeters: number;
  driftObserveDensityMinPts: number;
  driftObserveDensitySampleTriggerCount: number;
  driftObserveDensityMaxPoints: number;
  driftObserveDensityScoreThreshold: number;
  driftObserveLowSpeedCandidateEnabled: boolean;
  driftObserveLowSpeedThresholdKmh: number;
  driftObserveLowSpeedRatioThreshold: number;
  driftObserveMotionRejectEnabled: boolean;
  driftObserveMotionRejectMedianSpeedKmh: number;
  driftObserveMotionRejectStableSpeedMaxMadKmh: number;
  driftObserveMotionRejectStableDirectionMaxMadDeg: number;
  driftObserveMotionRejectGoodHdopMax: number;
  driftObserveMotionRejectGoodVdopMax: number;
  driftObserveMotionRejectMinSatelliteCount: number;
  driftObserveMotionRejectQualityRatioThreshold: number;
  driftObservePayloadDegradeInvalidRatioThreshold: number;

  [key: string]: unknown;
};

/**
 * {@link conf} 可传入的部分配置。
 */
export type PartialLibraryConfig = Partial<LibraryConfig>;
