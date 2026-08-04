/**
 * 漂移观测子步骤开关（内部调试用，默认全开）。
 *
 * <p>与旧 {@code driftObserve*Enabled} 做 AND；payload degrade 仍可关掉低速/反证。
 */
export type DriftObserveStepsFlags = {
  seriesAndThreshold: boolean;
  directionIntervals: boolean;
  lowSpeedIntervals: boolean;
  combineCandidates: boolean;
  motionReject: boolean;
  durationSpatialMerge: boolean;
  densityScore: boolean;
  spatialGuard: boolean;
  annotateSeries: boolean;
};

/**
 * 管线阶段调试开关（内部调试用，默认全开）。
 *
 * <p>required 阶段关掉也会强制跑；详见 stageRegistry。
 */
export type StageFlags = {
  normalize: boolean;
  noise: boolean;
  prepareContext: boolean;
  driftObserve: boolean;
  stopReplace: boolean;
  finalize: boolean;
  driftObserveSteps: DriftObserveStepsFlags;
};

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

  /**
   * 内部调试：管线 / 漂移子步骤开关。
   * 正式业务请保持默认全开，勿当生产调参。
   */
  stageFlags: StageFlags;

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
  /** 合并时是否检测中间 gap 桥接（超限禁止合并） */
  driftObserveMergeBridgeGuardEnabled: boolean;
  /** 合并桥接：gap 累计折线路径上限（米） */
  driftObserveMergeMaxGapPathMeters: number;
  /** 合并桥接：gap 内点相对左侧停留中心最大偏离（米） */
  driftObserveMergeMaxGapExcursionMeters: number;
  driftObserveMinStopDurationMinutes: number;
  driftObserveGpsEndTrim: number;
  driftObserveDensityScoreEnabled: boolean;
  driftObserveDensityEpsMeters: number;
  driftObserveDensityMinPts: number;
  driftObserveDensitySampleTriggerCount: number;
  driftObserveDensityMaxPoints: number;
  driftObserveDensityScoreThreshold: number;
  /** 密度之后：空间尺度闸门（超限整段释放） */
  driftObserveSpatialGuardEnabled: boolean;
  /** 空间闸门：点到质心距离 P90 上限（米） */
  driftObserveMaxStopRadiusMeters: number;
  /** 空间闸门：区间首尾直线距离上限（米） */
  driftObserveMaxStopDisplacementMeters: number;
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
