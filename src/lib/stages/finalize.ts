// @ts-nocheck
/**
 * Stage：后处理与结果组装。
 *
 * <p>含停留提取、里程/速度、可选 smoothness、IQR 剔毛刺与切段、着色、
 * {@code segmentInfo}，最终写入 {@code artifacts.optimizeResult}。
 */
import { calculateCentroid } from "../utils/geo/center.js";
import { detectMileageOutliers } from "../utils/math/stats.js";
import { calculateMilliseconds } from "../utils/runtime.js";
import { diag } from "../types/stage.js";
import {
  calculateAvgSpeed,
  calculateSpeedAndMileage,
  calculateMultipleTrajectoryMileage,
  dismantleStopPoint,
  smoothness,
  processTrajectory,
  splitTrajectoryByOutliers,
  mergeTrajectorySegments,
  generateSegmentInfo,
  calculateBoundingBox,
  calculateZoom,
  samplePoints
} from "./finalizeSupport.js";

/**
 * 执行 finalize 阶段。
 *
 * @param input 含 stopReplace 后的 {@code finalPoints} 及上游 artifacts
 * @returns {@code artifacts.optimizeResult} 为对外返回对象
 */
export async function stageFinalize(input) {
  const { config, ctx = {} } = input;
  let finalPoints = input.points;
  const turnAngleSeries = ctx.turnAngleSeries;
  const driftObservationMeta = ctx.driftObservationMeta;
  const swallowDebug = ctx.swallowDebug;

  // 第二阶段：----------------------------------------------初步获取停留点、总里程、平均速度以及参数自动调优过程

  //把停留点从坐标中单独提出来
  let stopPoints = []
  stopPoints = dismantleStopPoint(finalPoints)

  //计算速度和里程
  let totalMileage = await calculateSpeedAndMileage(finalPoints)
  //给轨迹里程赋初值
  let trajectoryMileage = totalMileage
  let mileageComputeMs = null

  let avgSpeed = calculateAvgSpeed(totalMileage,
    calculateMilliseconds(finalPoints[0].currentTime,finalPoints[finalPoints.length-1].currentTime)/1000)
  
  // 第三阶段：----------------------------------------------轨迹补偿。
  // 土豪玩家根据配置的高德key和谷歌key。对点距超过平均值50的点自动进行两轮车路径规划补点。
  // 效果极佳。但是注意两个问题：1、是两轮车路径规划。请根据自己的场景决定要不要启用；2、数据失真。对数据真实性要求高的用户不要启用。

  // 停留点前后点位的轨迹补偿（需要使用API调用地图能力进行，会产生额外的费用）
  if(config.smoothness && finalPoints.length>3){
    //如果平均速度高于15公里（缺省值）每小时，则不进行轨迹补偿过渡。过快的速度在进行轨迹补偿时会和实际轨迹相差巨大
    if(avgSpeed<config.smoothnessLimitAvgSpeed){
      finalPoints = await smoothness(finalPoints)
    }
  }
  
  // 第四阶段：----------------------------------------------使用IQR算法剔除点距异常大的点（剔毛刺）
  //找到里程异常大的点。剔除它。
  //核心的作用是剔除轨迹中的极端偏移毛刺。
  let mileageOutliers = detectMileageOutliers(finalPoints,config.IQRThreshold)
  let abnormalIdentification = false //异常识别是否失效
  let abnormalPointRatio = 0
  //若异常点占比过多。则判定异常点识别功能失效或不适合此轨迹
  //统计异常点mileageOutliers占比是否超过一定比例。超过则判定异常点识别功能失效或不适合此轨迹。第五步将不会再进行处理。
  //第四步是剔除毛刺，删除点并不会改变轨迹的大致形状。故不用取消此步骤
  if(mileageOutliers.length>0 && finalPoints.length>0){
    abnormalPointRatio = mileageOutliers.length/finalPoints.length
    if(abnormalPointRatio>config.abnormalPointRatio){
      abnormalIdentification = true
    }
  }

  //因为剔除了异常点所以要再次计算速度和里程。这个计算同时会计算点和点之间的速度与里程。不可以省略
  totalMileage = await calculateSpeedAndMileage(finalPoints)
  
  // 初始化轨迹渲染点数组
  let trajectoryPoints = []
  // 对轨迹进行颜色渲染。根据轨迹的速度不同，自适应颜色进行渲染
  if(config.pathColorOptimize && finalPoints.length>0){
    trajectoryPoints = await processTrajectory(finalPoints)
  }

  if(!abnormalIdentification){
    // 第五阶段：----------------------------------------------使用IQR算法再次寻找里程极大点。并从异常点处进行切割
    //某些偏移是行经中某一段信号丢失（隧道没信号、设备重启等）导致的点跨越极大的距离导致。这时删除不能解决问题。而是拆分轨迹。进行分别渲染或者虚化渲染
    // 核心的作用是把轨迹中的异常点（信号丢失导致的点跨越极大的距离）从异常点处进行切割。
    // 这样做的好处是：1、可以把异常点处的轨迹片段单独渲染。2、可以把异常点处的轨迹片段虚化渲染。3、可以把异常点处的轨迹片段单独渲染。

    let mileageOutliersCut = detectMileageOutliers(finalPoints,config.IQRThreshold)
    //根据mileageOutliersCut异常点下标把finalPoints切割成一个包含多个轨迹段的二维数组。
    let finalPointsSegments= []
    let trajectoryPointsSegments=[]
    if(mileageOutliersCut.length>0 ){//存在异常点
      finalPointsSegments = splitTrajectoryByOutliers(finalPoints, mileageOutliersCut);
      //分别计算每个轨迹的颜色渲染轨迹
      for (let i = 0; i < finalPointsSegments.length; i++) {
        let trajectoryPointsSegment = await processTrajectory(finalPointsSegments[i])
        trajectoryPointsSegments.push(trajectoryPointsSegment)
      }
    }

    //如果不存在异常点，就把finalPoints作为一个轨迹段
    if(finalPointsSegments.length==0){//若不存在异常点，就把finalPoints作为一个轨迹段
      finalPointsSegments.push(finalPoints)
      trajectoryPointsSegments.push(trajectoryPoints)
    }

    // 第六阶段（最后）：----------------------------------------------轨迹拼接
    // 核心作用：1、得到处理后没有异常点的完整轨迹；2、异常轨迹段落前后的虚拟化处理；3、重新计算更加准确的平均速度和总里程。

    //基于finalPointsSegments和trajectoryPointsSegments把轨迹再次拼接起来刷新finalPoints完整轨迹
    //目的是通过IQR去除异常点后，需要对完整轨迹进行刷新保证后面计算的平均速度和总里程更加准确
    const mergedTrajectories = mergeTrajectorySegments(finalPointsSegments, trajectoryPointsSegments);
    finalPoints = mergedTrajectories.finalPoints;
    trajectoryPoints = mergedTrajectories.trajectoryPoints;

    // 重新计算平均速度和总里程。通过分段计算每个轨迹的平均速度和总里程，最后再进行累加
    // 这样做会让平均速度和总里程更加精准。因为分段轨迹已经去掉了异常点和中途信号丢失的轨迹片段
    if(finalPointsSegments.length>1){
      const mileageComputeStartedAt = Date.now()
      trajectoryMileage = await calculateMultipleTrajectoryMileage(finalPointsSegments)
      mileageComputeMs = Date.now() - mileageComputeStartedAt
      totalMileage = await calculateSpeedAndMileage(finalPoints)
      avgSpeed = calculateAvgSpeed(totalMileage,
        calculateMilliseconds(finalPoints[0].currentTime,finalPoints[finalPoints.length-1].currentTime)/1000)
    }
  }
  

  //此时轨迹处理结束。由于降噪的原因，需要重新获取还存在的停留点。
  stopPoints = dismantleStopPoint(finalPoints)

  //轨迹分段信息
  let segmentInfo = generateSegmentInfo(finalPoints)
  let moveAvgSpeed = 0
  if(segmentInfo){
    let _totalMileage = 0
    let _totalTime = 0
    for(let item of segmentInfo){
      if(item.type=='motion'){
        _totalMileage += item.distanceLong
        _totalTime += item.trustedDurationLong
      }
    }
    moveAvgSpeed = _totalTime > 0 ? calculateAvgSpeed(_totalMileage,_totalTime/1000) : 0
  }

  const optimizeResult = {
    "turnAngleSeries":turnAngleSeries,
    driftObservationMeta,
    swallowDebug,
    "finalPoints": finalPoints,//优化后的轨迹
    "trajectoryPoints":trajectoryPoints,//优化后根据速度进行拆分的轨迹信息
    "stopPoints" : stopPoints,//所有的停留点
    "center":calculateCentroid(finalPoints),//中心点
    'zoom':calculateZoom(calculateBoundingBox(finalPoints), config.mapWidth, config.mapHeight),//缩放比
    "segmentInfo":segmentInfo,//分段信息
    "startPoint":finalPoints[0],//开始点
    "endPoint":finalPoints[finalPoints.length-1],//结束点
    "samplePoints":samplePoints(finalPoints),//轨迹抽样数据（固定数量）
    "avgSpeed":avgSpeed,
    "moveAvgSpeed":moveAvgSpeed,
    "totalMileage":totalMileage,
    "trajectoryMileage":trajectoryMileage
  };

  return {
    points: finalPoints,
    artifacts: { optimizeResult },
    diagnostics: [diag("finalize", `finalPoints=${finalPoints.length} stopPoints=${optimizeResult.stopPoints?.length || 0}`, {
      finalPoints: finalPoints.length,
      stopPoints: optimizeResult.stopPoints?.length || 0,
      abnormalPointRatioExceeded: abnormalIdentification,
      abnormalPointRatio: Number(abnormalPointRatio.toFixed(4)),
      abnormalPointRatioThreshold: config.abnormalPointRatio,
      mileageOutlierCount: mileageOutliers.length,
      totalMileage,
      trajectoryMileage,
      ...(mileageComputeMs != null ? { mileageComputeMs } : {})
    })]
  };
}
