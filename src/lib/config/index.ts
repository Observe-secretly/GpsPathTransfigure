// @ts-nocheck
/**
 * 运行时配置中心。
 *
 * <p>维护默认可变配置、废弃键黑名单，以及 {@link getConfig}/{@link conf}/{@link setLanguage}。
 */
import {
  DEFAULT_STAGE_FLAGS,
  mergeStageFlags
} from "../pipeline/stageRegistry.js";

/** 已移除的旧版静止识别等配置键；{@code conf} 传入时忽略 */
const REMOVED_CONFIG_KEYS = new Set([
  "minComparisonPoints",
  "distanceThresholdPercentage",
  "distanceThreshold",
  "stationaryEndPoints",
  "limitStopPointTime",
  "autoOptimize",
  "autoOptimizeMaxCount",
  "proximityStopThreshold",
  "proximityStopTimeInterval",
  "proximityStopMerge"
]);
const warnedRemovedConfigKeys = new Set();

let config ={
    abnormalPointRatio:0.05,//异常点占比阈值。若异常点占比超过此值，则会被认为是异常点识别功能失效或不适合此轨迹
    IQRThreshold:2.5,// 异常值检测阈值。此值通常要大于等于1.5

    speedIQRThreshold:0.75,// 速度异常值检测阈值

    limitSpeed:150,// 最大速度。单位：千米/小时。两点之间的速度超过此值的gps点不参与计算平均速度
    
    smoothness:false,//是否开启停留点前后点位的轨迹补偿。你必须配置对应的地图密钥。否则无效。开启此项会额外消耗移动端流量，并且轨迹渲染速度也会降低
    smoothnessAvgThreshold:1.6,//轨迹补偿距离倍数阈值。点之间的距离超过平均值的这个倍数后，才会被捕捉到进行轨迹补偿
    smoothnessLimitAvgSpeed:40,//开启轨迹补偿的最高平均速度。轨迹平均速度必须低于此值才会启用轨迹补偿
    aMapKey:'',// 配置高德地图可以调用jsapi路线规划的密钥
    gMapKey:'',// 配置google地图密钥
    defaultMapService:'',// 默认地图服务。枚举值【amap】【gmap】。不配置则默认语言是zh时使用amap。其它语言都适用googleMap
    
    format : true,//是否格式化数据内容。如里程、时间信息。若开启则根据locale配置输出对应国家语言的信息的内容
    locale : 'zh',//设置语言
    timeformat:'YYYY-MM-DD HH:mm:ss',//指定时间格式化方式
    mapWidth:1024,//地图容器的宽度
    mapHeight:768,//地图容器的高度
    defaultZoom:16,//默认地图缩放比。如果无法根据轨迹计算出缩放比，则使用次值
    pathColorOptimize:true,//是否开启轨迹颜色美化
    speedColors : [
      "#3366FF", "#3369FF", "#336CFF", "#336FFF", "#3372FF", "#3375FF",
      "#3399FF", "#33A3FF", "#33ADFF", "#33B7FF", "#33C1FF", "#33CCFF", 
      "#66FF00", "#7FFF00", "#99FF00", "#B2FF00", "#CCFF00", "#E6FF00", 
      "#FFCC00", "#FF9933", "#FF9966", "#FF6633", "#FF3300", "#FF0000"
    ]
    ,//速度由慢到快的24级颜色代码。
    samplePointsNum:200,//轨迹采样数。用于控制返回值samplePoints的长度。samplePoints用于渲染轨迹使用

    useUniApp:false,//此处如果为true，则代表使用uniapp环境，一些网络请求会以uniapp的方式进行调用
    openDebug:false,//开启调试后挂载 result.trace（各阶段 diagnostics）

    // 内部调试用：管线阶段 + drift 子步骤开关（默认全开）。demo 调试窗会动态改这里。
    // required 阶段关掉也会强制跑；skippable 关掉才真正旁路。正式业务别当生产调参。
    stageFlags: {
      ...DEFAULT_STAGE_FLAGS,
      driftObserveSteps: { ...DEFAULT_STAGE_FLAGS.driftObserveSteps }
    },

    // ------------------------ 漂移观测（observeStopPointDirectionDrift）参数区 ------------------------
    // 这块是“角度漂移观测”的统一配置。你以后调参，优先改这里，不用进函数里找常量。
    driftObserveUseDeltaTAdaptiveParams:false,//是否按估计 Δt 动态换算 windowSize/startStreak/endStreak/minFallbackSampleSize（关闭则始终用下方静态点数）
    driftObserveWindowSize:30,//窗口大小（滑动窗口）。越大越稳，越小越灵敏
    driftObserveStartStreak:5,//进入区间前，需要连续命中高阈值的点数（原来过大容易一个区间都进不去）
    driftObserveEndStreak:10,//退出区间前，需要连续命中低阈值的点数
    driftObserveHighQuantile:0.80,//分位模式下的高阈值分位点
    driftObserveLowQuantile:0.30,//分位模式下的低阈值分位点（建议小于高阈值分位）

    driftObserveBandRatioMin:0.35,//分布退化判据1：bandRatio 最小值
    driftObserveSpreadMin:0.35,//分布退化判据2：spread 最小值
    driftObserveAbsHighScore:1.2,//高分占比统计的绝对分数线
    driftObserveAbsMedianScoreMin:0.7,//高分门控：中位数最低要求
    driftObserveHighScoreRatioTrigger:0.4,//高分门控：高分占比最低要求
    driftObserveMinFallbackSampleSize:30,//最小样本保护：低于此值不切 fallback

    driftObserveAbsAngleHigh:60,//fallback（固定角度模式）进入阈值（漂移抖动场景适当降低，避免“rawCount=0”）
    driftObserveAbsAngleLow:35,//fallback（固定角度模式）退出阈值（保持滞回，避免频繁抖动开关）

    driftObserveMergeDistanceThresholdMeters:70,//区间合并：中心点距离阈值（米）
    driftObserveMergeGapMaxMinutes:30,//区间合并：区间间隔阈值（分钟）
    driftObserveMergeBridgeGuardEnabled:true,//合并时是否检测中间 gap 桥接（超限禁止合并，避免吞运动段）
    driftObserveMergeMaxGapPathMeters:200,//两区间 gap 累计折线路径上限（米）
    driftObserveMergeMaxGapExcursionMeters:100,//gap 内点相对左侧停留中心的最大偏离上限（米）
    driftObserveMinStopDurationMinutes:15,//区间保留：最短时长阈值（分钟）

    // turnAngle 索引区间映射回 gpsPoints 时的边界微调（用于修复“区间尾部吞正常点”）
    // 表示在映射后的 gpsEndIndex 上额外向前裁剪 N 个点（默认 5：与你目前观察到的固定吞点数量一致）。
    driftObserveGpsEndTrim:10,
    
    driftObserveDensityScoreEnabled:true,//是否开启DBSCAN密度二次判定（关闭后所有时长过滤后的合并区间都直接保留为停留点）
    driftObserveDensityEpsMeters:15,//DBSCAN密度半径（米）
    driftObserveDensityMinPts:8,//DBSCAN最小核心点邻居数
    driftObserveDensitySampleTriggerCount:200,//DBSCAN性能保护：点数超过该值时触发采样
    driftObserveDensityMaxPoints:300,//DBSCAN性能保护：参与聚类的点数上限（超过就采样到最多100个点）
    driftObserveDensityScoreThreshold:0.6,//二次判定阈值：densityScore低于此值就释放为普通点

    // ------------------------ 空间闸门（密度之后，防止大跨度伪停留被质心塌缩） ------------------------
    driftObserveSpatialGuardEnabled:true,//是否启用空间尺度闸门（超限整段释放，不拆分）
    driftObserveMaxStopRadiusMeters:100,//区间内点到地理质心距离的 P90 上限（米）
    driftObserveMaxStopDisplacementMeters:200,//区间 GPS 映射段首尾点直线距离上限（米）

    // ------------------------ 低速候选（第一层，与方向漂移并列） ------------------------
    driftObserveLowSpeedCandidateEnabled:true,//是否把「窗口内低速占比」作为候选区间来源（默认开；关闭则与旧版行为一致，仅方向漂移）
    driftObserveLowSpeedThresholdKmh:5,//原始速度低于等于该值（km/h，来自 p 解析）视为低速采样点
    driftObserveLowSpeedRatioThreshold:0.65,//窗口内低速点占比达到该值则该转角索引命中低速候选

    // ------------------------ 运动反证（第二层） ------------------------
    driftObserveMotionRejectEnabled:true,//是否启用“高质量稳定运动反证”，命中则释放停留候选区间
    driftObserveMotionRejectMedianSpeedKmh:8,//区间原始速度中位数 >= 该值时，才可能触发运动反证
    driftObserveMotionRejectStableSpeedMaxMadKmh:2,//速度稳定性：区间速度 MAD <= 该值
    driftObserveMotionRejectStableDirectionMaxMadDeg:20,//方向稳定性：区间方向“环形 MAD” <= 该值
    driftObserveMotionRejectGoodHdopMax:3,//质量门控：hdop <= 该值视为好
    driftObserveMotionRejectGoodVdopMax:5,//质量门控：vdop <= 该值视为好
    driftObserveMotionRejectMinSatelliteCount:6,//质量门控：卫星数 >= 该值视为好
    driftObserveMotionRejectQualityRatioThreshold:0.7,//好质量点占比 >= 该值才允许触发反证

    // ------------------------ p 载荷异常降级 ------------------------
    driftObservePayloadDegradeInvalidRatioThreshold:0.5,// p 缺失或「仅卫星占位」占比 >= 该值时，本次运行关闭低速候选与运动反证
}

/**
 * 获取当前运行时配置引用。
 *
 * @returns 可变配置对象（调用方勿随意替换整个引用）
 */
export function getConfig() {
  return config;
}

/**
 * 设置国际化语言（写入 {@code config.locale}）。
 *
 * @param language 语言代码，如 {@code zh}/{@code en}
 */
export function setLanguage(language) {
  config.locale = language;
}

/**
 * 合并用户配置。
 *
 * <p>已删除键会被剔除；{@code openDebug} 时对每个废弃键仅 warn 一次。
 *
 * @param newConfig 部分配置
 * @returns Promise，与历史 async API 兼容
 */
export async function conf(newConfig) {
  const incoming = newConfig && typeof newConfig === "object" ? newConfig : {};
  const cleaned = {};
  const hitRemoved = [];
  for (const [key, value] of Object.entries(incoming)) {
    if (REMOVED_CONFIG_KEYS.has(key)) {
      hitRemoved.push(key);
      continue;
    }
    cleaned[key] = value;
  }
  // stageFlags 要深合并子步骤表，否则 conf({ stageFlags: { noise: false } }) 会把其它开关冲掉
  const nextStageFlags =
    cleaned.stageFlags !== undefined
      ? mergeStageFlags(config.stageFlags, cleaned.stageFlags)
      : config.stageFlags;
  const { stageFlags: _ignored, ...restCleaned } = cleaned;
  config = { ...config, ...restCleaned, stageFlags: nextStageFlags };
  if (config.openDebug && hitRemoved.length) {
    for (const key of hitRemoved) {
      if (warnedRemovedConfigKeys.has(key)) continue;
      warnedRemovedConfigKeys.add(key);
      console.warn(
        `[GpsPathTransfigure] config key "${key}" has been removed and will be ignored.`
      );
    }
  }
}
