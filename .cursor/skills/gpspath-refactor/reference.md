# 当前 optimize 管线对照（迁移参考）

从现有 `index.js` 抽出的阶段边界。迁移时应变成独立 Stage，而不是继续堆在单文件里。

## 主链路（`optimize`）

| 顺序 | 现状函数/块 | 建议模块 | 入出轨迹 | 典型 artifacts |
|------|-------------|----------|----------|----------------|
| 0 | `normalizeGpsPointsWithPayload` | `utils/payload` + `stages/normalize` | 原始 → 带 rawSpeed 等 | parse 失败计数 |
| 1 | `noiseRecognitionFilter` | `stages/noise` | 过滤后 points | 剔除索引 |
| 2 | `estimateDeltaTSeconds` | `utils/geo` / `utils/runtime` + `stages/prepareContext` | 不变 | `{ deltaTSeconds, … }` |
| 3 | `assessGpsPayloadQuality` + runtime overrides | `utils/payload` / `utils/runtime` + `stages/prepareContext` | 不变 | degrade 开关 |
| 4 | `observeStopPointDirectionDrift` | `stages/driftObserve` | 通常不变 points；产出区间 | turnAngle、mergedIntervals、thresholdMeta |
| 5 | 区间 → 质心替换构建 `finalPoints` | `stages/stopReplace` | gpsPoints → finalPoints | swallowDebug、stopReplaceDiag |
| 6 | 异常/里程相关切段与合并 | `stages/finalize` | 分段轨迹 | outlierIndices、segments |
| 7 | 可选 `smoothness*` | `stages/finalizeSupport` | 补偿后 points | 规划替换段 |
| 8 | `calculateSpeedAndMileage` / `processTrajectory` / `samplePoints` | `stages/finalize` + `utils/runtime` | 标注速度颜色的点 | segmentInfo、samplePoints |

## 漂移观测内部（`observeStopPointDirectionDrift`）

可继续拆成子 Stage 或同一 Stage 内私有步骤（对外仍一个 Stage）：

1. 向量 / 转角序列
2. 方向漂移候选区间
3. 低速候选区间（可被 payload degrade 关闭）
4. 候选合并
5. 时长过滤、空间合并
6. 密度 DBSCAN 二次判定
7. 运动反证释放（可被 degrade 关闭）
8. 索引映射与 `gpsEndTrim`

## 应下沉为工具（非 Stage）

- `calculateDistance`、`calculateGeographicalCenter`、`calculateCentroid`
- `calculateMilliseconds`、`formatMilliseconds`、`formatDistance`
- `percentile`、IQR、`calculateMedian`、`calculateMad`、circular heading 系列
- `parseGpsExtraPayload`、`normalizePayloadHex14`、`isPayloadSatOnlyPlaceholder`
- `runDbscan`、`samplePointsUniformly`（若多处复用）

## 已标注待删 Config（迁移第 1 步）

`minComparisonPoints`、`distanceThresholdPercentage`、`distanceThreshold`、`stationaryEndPoints`、`limitStopPointTime`、`autoOptimize`、`autoOptimizeMaxCount`、`proximityStopThreshold`、`proximityStopTimeInterval`、`proximityStopMerge`

删除前确认无外部文档/调用强依赖；保留 ignore+warn 一个小版本周期可选。

## Fixture 建议

- 主回归：`src/json/amap.json`（或截取连续片段）
- 对比字段：`stopPoints` 数量与时间窗、`finalPoints.length`、关键 interval 的 gpsStart/End、`segmentInfo` 摘要
- `openDebug: true` 时优先看 swallow / drift / payload degrade 日志是否变为结构化 `diagnostics`
