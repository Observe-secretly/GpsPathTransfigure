// @ts-nocheck
/**
 * finalize 阶段支撑算法：里程/速度、IQR 切段、地图补偿、着色与抽样。
 *
 * <p>由 {@link stageFinalize} 调用；不单独作为 Stage 入口。
 */
import { calculateDistance } from "../utils/geo/distance.js";
import { getConfig } from "../config/index.js";
import {
  calculateMilliseconds,
  formatMilliseconds,
  formatDistance
} from "../utils/runtime.js";

/**
 * 由总里程（米）与时长（秒）计算平均速度（km/h），保留两位小数。
 *
 * @param totalMileage 总里程（米）
 * @param second 时长（秒）
 * @returns 速度字符串（两位小数）
 */
export function calculateAvgSpeed(totalMileage,second) {
  return Number((totalMileage/second)*3.6).toFixed(2)
}

/**
 * 合并多段轨迹并在段间插入虚线连接点。
 *
 * @param finalPointsSegments 轨迹点二维数组
 * @param trajectoryPointsSegments 着色片段二维数组
 * @returns {@code {finalPoints, trajectoryPoints}}
 */
export function mergeTrajectorySegments(finalPointsSegments, trajectoryPointsSegments) {
  let finalPoints = [];
  let trajectoryPoints = [];
  
  if (finalPointsSegments.length > 1) { // 大于1说明轨迹存在多段
    // 合并finalPoints并添加连接线
    for (let i = 0; i < finalPointsSegments.length; i++) {
      let afterPathSegmentPath = finalPointsSegments[i-1];
      let currentPathSegmentPath = finalPointsSegments[i];
      
      if (i > 0 && i < finalPointsSegments.length - 1) {
        // 构造虚线连接相邻段。要保证currentTime有值。否则卡片信息可能会出现无法计算运动和停留时长的问题
        let driftPath = [
          {
            lng: afterPathSegmentPath[afterPathSegmentPath.length-1].lng,
            lat: afterPathSegmentPath[afterPathSegmentPath.length-1].lat,
            currentTime:afterPathSegmentPath[afterPathSegmentPath.length-1].currentTime
          },
          {
            lng: currentPathSegmentPath[0].lng,
            lat: currentPathSegmentPath[0].lat,
            currentTime:currentPathSegmentPath[0].currentTime
          }
        ];
        finalPoints = finalPoints.concat(driftPath);
      }
      finalPoints = finalPoints.concat(currentPathSegmentPath);
    }

    // 合并trajectoryPoints并添加连接线
    for (let i = 0; i < trajectoryPointsSegments.length; i++) {
      let afterPathSegment = trajectoryPointsSegments[i-1];
      let currentPathSegment = trajectoryPointsSegments[i];
      
      if (i > 0 && i < trajectoryPointsSegments.length) {
        let afterPoints = afterPathSegment[afterPathSegment.length-1];
        let currenPoints = currentPathSegment[0];

        let afterPath = afterPoints.path;
        let currentPath = currenPoints.path;
        
        // 构造虚线连接相邻段
        let driftPath = [
          {
            lng: afterPath[afterPath.length-1].lng,
            lat: afterPath[afterPath.length-1].lat
          },
          {
            lng: currentPath[0].lng,
            lat: currentPath[0].lat
          }
        ];
        
        let driftPathSegment = {
          path: driftPath,
          type: 'drift',
          currentTime:afterPath[afterPath.length-1].currentTime
        };
        
        trajectoryPoints.push(driftPathSegment);
      }
      trajectoryPoints = trajectoryPoints.concat(currentPathSegment);
    }
  } else if (finalPointsSegments.length === 1) {
    // 如果只有一段，直接使用
    finalPoints = finalPointsSegments[0];
    trajectoryPoints = trajectoryPointsSegments[0];
  }
  
  return { finalPoints, trajectoryPoints };
}

/**
 * 按异常点下标将轨迹切成多段（异常点作为段边界保留）。
 *
 * @param points 轨迹点
 * @param outlierIndices 异常点下标（函数内会排序）
 * @returns 切段后的二维数组
 */
export function splitTrajectoryByOutliers(points, outlierIndices) {
  let segments = [];
  
  if (outlierIndices.length > 0) {
    // 按照索引从小到大排序
    outlierIndices.sort((a, b) => a - b);
    
    // 第一段：从开始到第一个异常点
    segments.push(points.slice(0, outlierIndices[0] + 1));
    
    // 中间段：从一个异常点到下一个异常点
    for (let i = 0; i < outlierIndices.length - 1; i++) {
      segments.push(points.slice(outlierIndices[i] + 1, outlierIndices[i + 1] + 1));
    }
    
    // 最后一段：从最后一个异常点到结束
    segments.push(points.slice(outlierIndices[outlierIndices.length - 1] + 1));
  } else {
    // 如果没有异常点，整个轨迹作为一段
    segments.push(points);
  }
  
  // 过滤掉长度小于等于3的轨迹段
  segments = segments.filter(segment => segment.length > 3);
  return segments;
}

/**
 * 按配置选择地图服务商，对轨迹做路径规划补偿（smoothness）。
 *
 * <p>无密钥或未知服务商时原样返回；否则调用高德/谷歌规划替换过长边。
 *
 * @param points GPS 轨迹点
 * @returns 补偿后的点列（可能含 type=add 补点）
 */
export async function smoothness(points){
  let mapService = getConfig().defaultMapService;
  if(mapService){
    switch (mapService) {
      case 'amap':
         mapService = 'amap'
        break;
      case 'gmap':
        mapService = 'gmap'
        break;
      default:
        mapService = ''
        break;
    }
  }
  
  if(!mapService){
    //根据语言进行选择
    if(getConfig().locale == 'zh'){
      mapService = 'amap'
    }else{
      mapService = 'gmap'
    }
  }

  //判定对应的map是否有配置密钥
  if(mapService =='amap'&&!getConfig().aMapKey){
    return points
  }else if(mapService =='gmap'&&!getConfig().gMapKey){
    return points
  }

  return await smoothnessOptimize(points,mapService)
     
}

/**
 * smoothness 核心：剔除距离极值后取平均边长，对超长边调用地图规划替换。
 *
 * @param points 轨迹点
 * @param mapService {@code 'amap'} | {@code 'gmap'}
 * @returns 规划合并后的轨迹
 */
async function smoothnessOptimize(points,mapService){
  // 去掉最大最小值后统计平均边距
  let avgDistance = calculateAverageDistance(points)
  
  // 记录高于平均值的边对应点组
  let optimizePointsIndex = recordIndices(points,avgDistance)

  // optimizePointsIndex 长度≈规划调用次数，上层有次数上限控制
  return await optimizeGetMapPlan(points,optimizePointsIndex,mapService);
}

/**
 * 并发请求地图规划，并将规划折线插回原轨迹（原超长段点标记删除）。
 *
 * @param points 原轨迹（会被打 isDeleted）
 * @param optimizePointsIndex 需规划的点组（含 index）
 * @param mapService 地图服务标识
 * @returns 合并后的新轨迹
 */
async function optimizeGetMapPlan(points,optimizePointsIndex,mapService){
  let planPoints = []
  const promises = optimizePointsIndex.map(async (group) => {
    if (group.length < 2) return;

    const index = group[0].index;

    // 获取新的 GPS 点
    const newPoints = await mapServicePlan(group,mapService);

    //若分组中包含停留点，则根据距离计算出停留点和补点轨迹中那个点最近，直接把对应的补点设置为停留点，其余的删除
    group.map(item=>{
      if(points[item.index].stopTimeSeconds){
        // 计算距离最近的停留点
        let distances =[]
        for(let i=0;i<=newPoints.length;i++){
          let newPoint = newPoints[i]
          if(newPoint){
            distances.push(calculateDistance(
              newPoint,
              points[item.index]
            ))
          }
          
        }
        
        //获取数组中最小的那个值的下标
        const minIndex = distances.reduce((minIdx, currentValue, currentIndex) => 
              currentValue < distances[minIdx] ? currentIndex : minIdx
          , 0);

        //停留点靠到补点上
        newPoints[minIndex].stopTimeSeconds =  points[item.index].stopTimeSeconds
        newPoints[minIndex].endPosition = points[item.index].endPosition
        newPoints[minIndex].startPosition = points[item.index].startPosition
        newPoints[minIndex].startTime = points[item.index].startTime
        newPoints[minIndex].endTime = points[item.index].endTime
        
      }
      
      points[item.index].isDeleted=true
      
    })


    planPoints.push({
      index:index,
      points:newPoints
    })

  });

  // 并发处理所有 mapServicePlan 调用
  await Promise.all(promises);

  let resultPoints = []
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    //把不需要删除的坐标点添加到结果集中
    if(!point.isDeleted){
      resultPoints.push(point)  
    }
    //每添加一次就判定index处是否在planPoints中存在，存在的话，把对应的gps序列追加到resultPoints中
    planPoints.map(item=>{
      if(item.index==index){
        resultPoints.push(...item.points)
      }
    })
  }

  return resultPoints;
}

/**
 * 记录相邻边长超过 {@code averageDistance * smoothnessAvgThreshold} 的连续点组。
 *
 * @param points 轨迹点
 * @param averageDistance 参考平均边长（米）
 * @returns 点组二维数组（含 index/point），供地图规划
 */
function recordIndices(points,averageDistance) {
  let distances = [];

  // 计算所有点之间的距离
  for (let index = 1; index < points.length; index++) {
      const lastPoint = points[index - 1];
      const currentPoint = points[index];
      const distance = calculateDistance(lastPoint, currentPoint);
      distances.push(distance);
  }

  // 阈值
  const threshold = averageDistance * getConfig().smoothnessAvgThreshold;

  let result = [];
  let tempIndices = [];

  for (let i = 0; i < distances.length; i++) {
      if (distances[i] > threshold) {
          if (tempIndices.length === 0) {
              tempIndices.push({
                index:i,
                point:points[i]
              }, {
                index:i+1,
                point:points[i+1]
              });
          } else {
              tempIndices.push({
                index:i+1,
                point:points[i+1]
              });
          }
      } else {
          if (tempIndices.length > 0) {
              result.push([...new Set(tempIndices)]);
              tempIndices = [];
          }
      }
  }

  // 如果循环结束时还有未处理的临时下标
  if (tempIndices.length > 0) {
      result.push([...new Set(tempIndices)]);
  }

  return result;
}


/**
 * 相邻边长去掉 0、最大、最小后求平均（smoothness 参考边长）。
 *
 * @param points 轨迹点（长度 ≥ 3）
 * @returns 平均边长（米）；过滤后为空则 0
 */
function calculateAverageDistance(points) {
  if (points.length < 3) {
    throw new Error('点的数量必须大于等于3');
  }

  let distances = [];

  // 计算所有点之间的距离
  for (let index = 1; index < points.length; index++) {
      const lastPoint = points[index - 1];
      const currentPoint = points[index];
      const distance = calculateDistance(lastPoint, currentPoint);
      if(distance>0){//排除掉等于0的值
        distances.push(distance);
      }
  }

  // 去掉所有的最大值和最小值
  const maxDistance = Math.max(...distances);
  const minDistance = Math.min(...distances);
  distances = distances.filter(distance => distance !== maxDistance && distance !== minDistance);

  // 如果所有的最大值和最小值都被移除后，数组为空，则返回 0
  if (distances.length === 0) {
      return 0;
  }

  // 计算平均值
  const sum = distances.reduce((acc, curr) => parseFloat(acc)  + parseFloat(curr), 0);
  const averageDistance = sum / distances.length;

  return averageDistance;
}

/**
 * 按地图服务商对点组起终点做路径规划补点。
 *
 * @param pointGroup 含 {@code point}/{@code index} 的连续超长边点组
 * @param mapService {@code 'amap'} | {@code 'gmap'}
 * @returns 规划折线点列
 */
async function mapServicePlan(pointGroup,mapService){
  const startPoint = pointGroup[0].point;
  const endPoint = pointGroup[pointGroup.length - 1].point;
  switch (mapService) {
    case 'amap':
      return amapServicePlan(startPoint,endPoint)
      break;
    case 'gmap':
      // return gmapServicePlan(startPoint,endPoint)
      return gmapServicePlan(pointGroup)
      break;
  }

}

/**
 * 高德步行路径规划，将 polyline 转为轨迹点（继承起点时间）。
 *
 * @param startPoint 起点
 * @param endPoint 终点
 * @returns 规划点列；失败时返回空数组或抛错由调用方处理
 */
async function amapServicePlan(startPoint, endPoint) {
  try {
    
    let data = {}
    //适配uniapp的方式进行请求
    if(getConfig().useUniApp){
      data = await amapServicePlanFetch(startPoint, endPoint);
    }else{
      const response = await fetch(`https://restapi.amap.com/v3/direction/walking?key=${getConfig().aMapKey}&origin=${startPoint.lng},${startPoint.lat}&destination=${endPoint.lng},${endPoint.lat}`);
      data = await response.json();
    }

    if (data.status === '1') { // 成功
      const paths = data.route.paths;
      if (paths.length > 0) {
        let resultPoints = [];
        const steps = paths[0].steps;
        steps.forEach(step => {
          resultPoints = resultPoints.concat(convertAmapGPSToObjects(step.polyline,startPoint.currentTime));
        });
        return resultPoints;
      }
    } else {
      throw new Error('Amap service failed');
    }
  } catch (error) {
    console.error('amapServicePlan Error:', error);
    throw error;
  }
}

function amapServicePlanFetch(startPoint, endPoint) {
  return new Promise((resolve, reject) => {
      uni.request({
          url: `https://restapi.amap.com/v3/direction/walking?key=${getConfig().aMapKey}&origin=${startPoint.lng},${startPoint.lat}&destination=${endPoint.lng},${endPoint.lat}`,
          header: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest'
          },
          method: 'GET',
          sslVerify: true,
          success: ({ data, statusCode, header }) => {
              resolve(data)
          },
          fail: (error) => { }
      })

  })

}

/**
 * 将高德 polyline 字符串转为 {@code {lng,lat,currentTime,type:'add'}} 点列。
 *
 * @param gpsString {@code "lng,lat;lng,lat;..."}
 * @param currentTime 继承时间戳
 * @returns 补点数组
 */
function convertAmapGPSToObjects(gpsString,currentTime) {
  // 分割字符串成经纬度对的数组
  const coordsArray = gpsString.split(';');
  
  // 处理每一对经纬度，将其转换成对象格式
  const result = coordsArray.map(coord => {
    const [lng, lat] = coord.split(',').map(Number);
    return { lng:lng, lat:lat ,currentTime:currentTime,type:'add'};
  });

  return result;
}

/**
 * Google Maps 路径规划补点（点组起终点）。
 *
 * @param points 点组（含 point）
 * @returns 规划折线点列
 */
async function gmapServicePlan(points) {
  const startPoint = points[0].point;
  const endPoint = points[points.length - 1].point;

  let path = points.map(item => `${item.point.lat},${item.point.lng}`).join('|');  

  let data = {}
  //适配uniapp的方式进行请求
  if(getConfig().useUniApp){
    data = await gmapServicePlanFetch(path);
  }else{
    const response = await fetch(`https://roads.googleapis.com/v1/snapToRoads?key=${getConfig().gMapKey}&interpolate=true&path=${path}`);
    data = await response.json();
  }

  let resultPoints = [];
  if(data&&data.snappedPoints&&data.snappedPoints.length>0){
    data.snappedPoints.map(item=>{
      let location = item.location;
      location.latitude
      location.longitude
      resultPoints.push(
        { lng: location.longitude, lat: location.latitude, currentTime: startPoint.currentTime, type: 'add' }
      );
    })
  }
  return resultPoints
}

function gmapServicePlanFetch(path) {
  return new Promise((resolve, reject) => {
      uni.request({
          url: `https://roads.googleapis.com/v1/snapToRoads?key=${getConfig().gMapKey}&interpolate=true&path=${path}`,
          header: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest'
          },
          method: 'GET',
          sslVerify: true,
          success: ({ data, statusCode, header }) => {
              resolve(data)
          },
          fail: (error) => { }
      })
  })
}

/**
 * 从轨迹中抽出带 {@code stopTimeSeconds} 的停留点。
 *
 * @param points 轨迹点
 * @returns 停留点数组（引用原对象）
 */
export function dismantleStopPoint(points){
  let stopPoints = []
  points.forEach(item=>{
    if(item.stopTimeSeconds){
      stopPoints.push(item)
    }
  })
  return stopPoints
}



/**
 * 计算点集外包矩形（min/max lat/lng）。
 *
 * @param positions 含 lat/lng 的点数组
 * @returns 边界框；空输入返回 null
 */
export function calculateBoundingBox(positions) {
  if (!positions || positions.length === 0) {
      return null;
  }

  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;

  for (let i = 0; i < positions.length; i++) {
      const lat = positions[i].lat;
      const lng = positions[i].lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
  }

  return { minLat, maxLat, minLng, maxLng };
}

/**
 * 由边界框与地图容器像素尺寸估算缩放级别（Web 墨卡托惯例）。
 *
 * @param boundingBox {@link calculateBoundingBox} 结果
 * @param mapWidth 容器宽（px）
 * @param mapHeight 容器高（px）
 * @returns 缩放级别；边界无效时返回 {@code defaultZoom}
 */
export function calculateZoom(boundingBox, mapWidth, mapHeight) {
  if(!boundingBox){
    //轨迹数据有问题时返回的默认缩放比
    return getConfig().defaultZoom
  }
  const WORLD_DIM = { height: 256, width: 256 };
  const ZOOM_MAX = 21;

  function latRad(lat) {
      const sin = Math.sin(lat * Math.PI / 180);
      const radX2 = Math.log((1 + sin) / (1 - sin)) / 2;
      return Math.max(Math.min(radX2, Math.PI), -Math.PI) / 2;
  }

  function zoom(mapPx, worldPx, fraction) {
      return Math.floor(Math.log(mapPx / worldPx / fraction) / Math.LN2);
  }

  const latFraction = (latRad(boundingBox.maxLat) - latRad(boundingBox.minLat)) / Math.PI;
  const lngDiff = boundingBox.maxLng - boundingBox.minLng;
  const lngFraction = ((lngDiff < 0 ? lngDiff + 360 : lngDiff) / 360);

  const latZoom = zoom(mapHeight, WORLD_DIM.height, latFraction);
  const lngZoom = zoom(mapWidth, WORLD_DIM.width, lngFraction);

  return Math.min(latZoom, lngZoom, ZOOM_MAX);
}

/**
 * 按停留切分生成运动/停留段落信息（距离、时长、均速等，便于 UI 展示）。
 *
 * <p>里程只累计可信边（排除合成点、超速边）；停留结束后到首运动点的边计入下一段运动。
 *
 * @param positions 含停留标记的轨迹
 * @returns 段落描述数组
 */
export function generateSegmentInfo(positions) {
  let result = [];
  let movementStart = null; // 用于记录运动开始的点
  let currentPath = []; // 用于记录当前运动段的路径

  let totalDistance = 0; // 可信行驶距离（米）
  let trustedTimeSeconds = 0; // 可信边时长之和（秒），用于均速
  let pendingStopPoint = null; // 刚结束的停留点，用于把 stop→首运动点 计入下一段运动

  const appendTrustedEdge = (p1, p2) => {
    const metrics = getTrustedEdgeMetrics(p1, p2);
    totalDistance += metrics.distanceMeters;
    trustedTimeSeconds += metrics.durationSeconds;
  };

  const pushMotionSegment = (endPosition) => {
    const duration = calculateMilliseconds(endPosition.currentTime, movementStart.currentTime);
    const avgSpeed = trustedTimeSeconds > 0
      ? (totalDistance / trustedTimeSeconds * 3.6).toFixed(2)
      : '0.00';

    result.push({
      type: "motion",
      path: currentPath,
      startPosition: movementStart,
      endPosition: {
        lat: endPosition.lat,
        lng: endPosition.lng,
      },
      duration: formatMilliseconds(duration),
      durationLong: duration,
      trustedDurationLong: trustedTimeSeconds * 1000,
      startTime: movementStart.currentTime,
      endTime: endPosition.currentTime,
      distance: formatDistance(totalDistance),
      distanceLong: totalDistance,
      averageSpeed: `${avgSpeed} km/h`,
    });

    movementStart = null;
    currentPath = [];
    totalDistance = 0;
    trustedTimeSeconds = 0;
  };

  positions.forEach((position, index) => {
    // 判断是否是停留点
    if (position.startPosition && position.endPosition) {
      // 如果之前有运动点，先把「末运动点→停留点」计入，再收口运动段
      if (movementStart != null) {
        appendTrustedEdge(positions[index - 1], position);
        pushMotionSegment(positions[index - 1]);
      }

      pendingStopPoint = position;

      // 处理停留点
      result.push({
        type: "stopped",
        startPosition: position.startPosition,
        endPosition: position.endPosition,
        duration: position.stopTimeSeconds,
        startTime: position.startTime,
        endTime: position.endTime,
        distance: 0, // 停留时距离为 0
      });
    } else {
      // 如果是运动点
      if (!movementStart) {
        movementStart = {...position};
        currentPath.push(movementStart);
        // 停留结束后的首个运动点：把「停留点→首运动点」计入新运动段
        if (pendingStopPoint) {
          appendTrustedEdge(pendingStopPoint, position);
          pendingStopPoint = null;
        }
      } else {
        appendTrustedEdge(positions[index - 1], position);
        currentPath.push({...position});
      }
    }
  });

  // 处理最后一段运动，如果最后一个点是运动点
  if (movementStart) {
    pushMotionSegment(positions[positions.length - 1]);
  }

  //由于降噪的原因，会导致停留点的开始时间和结束时间与实际不符。
  //需要重新获取停留点的开始时间和结束时间和持续时间
  //计算逻辑是：识别出当前点若是停留点，那么它的开始时间就是上一个点的结束时间，结束时间就是下一个点的开始时间。
  // 如果第一个点就是停留点只用和下个点的开始时间对齐。最后一个点则开始时间和上一个点的结束时间对齐
  result.forEach((item, index) => {
    if (item.type === 'stopped') {
      // 处理startTime和startPosition
      if (index != 0) {
        // 非第一个点，使用上一个点的结束时间
        item.startTime = result[index - 1].endTime;
        // 处理startPosition
        item.startPosition = result[index - 1].endPosition;
      }
      
      // 处理endTime
      if (index != result.length - 1) {
        // 非最后一个点，使用下一个点的开始时间
        item.endTime = result[index + 1].startTime;
        // 处理endPosition
        item.endPosition = result[index + 1].startPosition;
      }
    }

    // 展示时长与 startTime/endTime 保持一致（停留段修正时间后需同步刷新 duration）
    if (item.startTime && item.endTime) {
      const durationMs = calculateMilliseconds(item.startTime, item.endTime);
      item.durationLong = durationMs;
      item.duration = formatMilliseconds(durationMs);
      if (item.type === 'stopped') {
        item.stopTimeSeconds = item.duration;
      }
    }
  });

  if (getConfig().openDebug) {
      console.log(result);
  }

  return result;
}

/**
 * 是否为合成/虚拟轨迹点（补点、虚线连接等），不参与可信行驶里程。
 *
 * @param point 轨迹点
 * @returns true 表示 type 为 add/drift
 */
function isSyntheticEdgePoint(point) {
  return !!(point && (point.type === 'add' || point.type === 'drift'));
}

/**
 * 计算相邻两点的可信行驶边指标（与 totalMileage 口径一致）。
 *
 * <p>合成点、非正距离/时长、或速度 ≥ {@code limitSpeed} 时返回全 0。
 *
 * @param p1 起点
 * @param p2 终点
 * @returns {@code distanceMeters}/{@code durationSeconds}/{@code speedKmh}
 */
function getTrustedEdgeMetrics(p1, p2) {
  const empty = { distanceMeters: 0, durationSeconds: 0, speedKmh: 0 };
  if (!p1 || !p2) return empty;
  if (isSyntheticEdgePoint(p1) || isSyntheticEdgePoint(p2)) return empty;

  const distanceMeters = parseFloat(calculateDistance(p1, p2)) || 0;
  const durationSeconds = calculateMilliseconds(p1.currentTime, p2.currentTime) / 1000;

  if (distanceMeters <= 0 || durationSeconds <= 0) {
    return empty;
  }

  const speedKmh = (distanceMeters / durationSeconds) * 3.6;
  if (speedKmh >= getConfig().limitSpeed) {
    return empty;
  }

  return { distanceMeters, durationSeconds, speedKmh };
}

/**
 * 两点间可信速度（km/h）；不可信边返回 0。
 *
 * @param point1 起点
 * @param point2 终点
 * @returns 速度 km/h
 */
async function calculateSpeed(point1, point2) {
  return getTrustedEdgeMetrics(point1, point2).speedKmh;
}

/**
 * 逐边写入 {@code speed}/{@code mileage}，并返回可信总里程（米）。
 *
 * @param points 轨迹点（会被原地写入速度/边里程）
 * @returns 总里程（米，两位小数）
 */
export async function calculateSpeedAndMileage(points) {
  let totalMileage = 0
  for (let i = 0; i < points.length-1; i++) {
    const metrics = getTrustedEdgeMetrics(points[i], points[i + 1])
    points[i].speed = metrics.speedKmh
    points[i].mileage = metrics.distanceMeters
    totalMileage += metrics.distanceMeters
  }
  return Number((totalMileage).toFixed(2));
}

/**
 * 并行计算多条轨迹可信总里程并求和（米）。
 *
 * @param trajectories 多条轨迹点数组
 * @returns 总里程字符串（两位小数）
 */
export async function calculateMultipleTrajectoryMileage(trajectories) {
  // 记录开始时间
  const startTime = Date.now()
  
  // 使用Promise.all并行处理多条轨迹
  const mileageResults = await Promise.all(
    trajectories.map(async (trajectory) => {
      return await calculateSpeedAndMileage(trajectory)
    })
  )
  
  // 计算所有轨迹的总里程之和
  const totalMileage = mileageResults.reduce((sum, mileage) => sum + parseFloat(mileage), 0)
  
  // 计算耗时并输出日志
  const endTime = Date.now()
  const timeSpent = endTime - startTime
  if(getConfig().openDebug){
    console.debug(`并行计算${trajectories.length}条轨迹的速度和里程完成,总里程${totalMileage}米,共耗时${timeSpent}毫秒`)
  }

  return totalMileage.toFixed(2);
}

/**
 * IQR 过滤速度异常值（阈值倍数取自 {@code speedIQRThreshold}）。
 *
 * @param Speeds 速度数组（km/h）
 * @returns 落在 [Q1−k·IQR, Q3+k·IQR] 内的速度
 */
function speedFilterIQR(Speeds) {
  const sorted = [...Speeds].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  const lower = q1 - getConfig().speedIQRThreshold * iqr;
  const upper = q3 + getConfig().speedIQRThreshold * iqr;
  return Speeds.filter(x => x >= lower && x <= upper);
}

/**
 * 按总里程裁剪色域级数后，由速度分布生成着色分界阈值。
 *
 * @param speeds 速度序列（会被过滤/排序/弹掉最大值）
 * @param totalMileage 总里程（米），用于限制色级数
 * @returns 升序速度分界数组
 */
async function getSpeedRanges(speeds,totalMileage) {
  //根据总里程的长短控制最多显示的颜色级别。避免过短的轨迹由于gps精度问题显示的颜色太跳跃
  let maxColorLevel= getConfig().speedColors.length
  if(totalMileage<10*1000){//10KM内只渲染前30%的色域
    maxColorLevel = Math.ceil(getConfig().speedColors.length*0.3)
  }else if(totalMileage<30*1000){//10~30KM渲染前60%的色域
    maxColorLevel = Math.ceil(getConfig().speedColors.length*0.6)
  }

  // 去掉速度为0的重复值
  speeds = speeds.filter((value, index, self) => value !== 0 || self.indexOf(value) === index);

  // 排序速度数组
  speeds.sort((a, b) => a - b);

  // 去掉最大值
  speeds.pop();

  // 重新获取最小速度和最大速度
  var minSpeed = Math.min(...speeds);
  var maxSpeed = Math.max(...speeds);
  var rangeStep = (maxSpeed - minSpeed) / maxColorLevel;

  var speedRanges = [];
  for (var i = 0; i < maxColorLevel; i++) {
      speedRanges.push(minSpeed + rangeStep * (i + 1));
  }
  return speedRanges;
}

/**
 * 将速度映射到 {@code ranges} 分界的颜色下标。
 *
 * @param speed 当前边速度（km/h）
 * @param ranges 升序分界
 * @returns 颜色索引
 */
function determineSpeedRange(speed, ranges) {
  for (var i = 0; i < ranges.length; i++) {
      if (speed <= ranges[i]) {
          return i;
      }
  }
  return ranges.length - 1;
}

/**
 * 按速度色阶切分轨迹着色片段（受 pathColorOptimize / speedColors 控制）。
 *
 * @param finalPoints 已写入 speed/mileage 的轨迹
 * @returns 着色段数组 {@code {color, path, type}}
 */
export async function processTrajectory(finalPoints) {
  var speeds = [];
  let totalMileage = 0;//总里程 单位米
  for (var i = 0; i < finalPoints.length - 1; i++) {
    totalMileage+=parseFloat(finalPoints[i].mileage)
    speeds.push(finalPoints[i].speed);
  }

  if(getConfig().openDebug){
    console.log("总里程",totalMileage)
  }
  
  var speedRanges = await getSpeedRanges(speeds,totalMileage);

  var result = [];
  var currentSegment = { color: "", path: [], type: "general" };

  for (var i = 0; i < finalPoints.length - 1; i++) {
      var point1 = finalPoints[i];
      var point2 = finalPoints[i + 1];
      var speed = speeds[i];

      var speedIndex = determineSpeedRange(speed, speedRanges);
      var color = getConfig().speedColors[speedIndex];

      // 下个点是add，则开始新的段
      if(currentSegment.type=='add'&&point2.type!='add'){
        if (currentSegment.path.length > 0) {
          currentSegment.path.push(point1);
          result.push(currentSegment);
        }
        // 创建新的段，从上一个段的最后一个点开始
        currentSegment = { color: color, path: [point2],type: "general" };
      }else if (currentSegment.color !== color) {
          if (currentSegment.path.length > 0) {
            currentSegment.path.push(point1);
            result.push(currentSegment);
          }
          // 创建新的段，从上一个段的最后一个点开始
          if(point2.type=='add'){
            currentSegment = { color: "", path: [point1],type: "add" };
          }else{
            currentSegment = { color: color, path: [point1],type: "general" };
          }
          
      }

      // 将当前点添加到当前段中
      currentSegment.path.push(point1);

      // 添加最后一点（为了确保段完整）
      if (i === finalPoints.length - 2) {
          currentSegment.path.push(point2);
          result.push(currentSegment);
      }
  }

  //最后进行颜色平滑过渡处理
  return result
}

/**
 * 均匀抽样轨迹点（数量取 {@code samplePointsNum}），首尾必保留，用于渲染降密。
 *
 * @param finalPoints 轨迹点
 * @returns 抽样后的点列
 */
export function samplePoints(finalPoints) {
  const totalPoints = finalPoints.length;
  let numSamples = getConfig().samplePointsNum

  if (totalPoints <= numSamples) {
      // 如果总点数少于等于所需的样本数量，直接返回所有点
      return finalPoints;
  }

  // 计算步长
  const step = (totalPoints - 1) / (numSamples - 1);
  const sampledPoints = [];

  // 确保包含第一个点
  sampledPoints.push(finalPoints[0]);

  for (let i = 1; i < numSamples - 1; i++) {
      // 计算当前样本的索引
      const index = Math.round(i * step);
      sampledPoints.push(finalPoints[index]);
  }

  // 确保包含最后一个点
  sampledPoints.push(finalPoints[totalPoints - 1]);

  return sampledPoints;
}
