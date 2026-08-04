---
name: gpspath-refactor
description: >-
  Refactors GpsPathTransfigure into a staged TypeScript pipeline with
  trajectory in/out contracts, shared geo utils, cleaned config, and
  JS(+d.ts)-only npm publish. Use when refactoring index.js, splitting
  stages, migrating to TypeScript, changing optimize/conf API, cleaning
  【删除】 config, adding diagnostics/trace, or preparing library packaging.
---

# GpsPathTransfigure 重构规范

## 目标与非目标

**目标**
- 轨迹处理可按阶段调试：每步都能看到输入/输出轨迹与诊断信息
- 源码 TypeScript；npm 只发编译后的 JS + `.d.ts`（不发 `.ts`）
- 纯计算下沉到工具模块；算法阶段统一契约
- 对外尽量保持 `conf` / `optimize` / `setLanguage` 兼容

**非目标**
- 一次重写全部算法语义
- 借重构「顺便」大改停留识别阈值逻辑（除非用户明确要求）
- 把 Vue demo / Vite 演示站绑进库核心包

## 何时先读本 Skill

用户提到重构、拆模块、Stage 契约、TS 迁移、发包、`index.js` 过大、问题轨迹难定位时，按本 Skill 执行。

细节管线对照见 [reference.md](reference.md)。

## Stage 契约（硬约束）

处理阶段（过滤、漂移观测、停留替换、分段、里程等）统一：

```ts
type GpsPoint = {
  lng: number;
  lat: number;
  currentTime: string;
  p?: string;
  rawIndex?: number;
  [key: string]: unknown;
};

type StageInput<TCfg = unknown> = {
  points: GpsPoint[];
  config: TCfg;
  ctx?: Record<string, unknown>; // deltaT、payloadQuality、runtimeOverrides 等
};

type StageDiagnostics = {
  stage: string;
  summary?: string;
  details?: unknown;
};

type StageOutput<TArt = unknown> = {
  points: GpsPoint[];           // 必须：本阶段输出轨迹
  artifacts?: TArt;             // 区间、分数序列、DBSCAN 等中间产物
  diagnostics?: StageDiagnostics[];
};
```

规则：
1. **算法 Stage 入参必须含 `points`，出参必须含 `points`**。
2. 纯工具（两点距离、MAD、分位数、角度差）**不套** Stage 契约，放 `utils/geo` / `utils/math`。
3. 默认**不原地修改**入参 `points`；需要变更时返回新数组（或文档写明 mutate 并集中在 pipeline）。
4. `openDebug` / `optimizeWithTrace` 时应能串联各 Stage 的 `diagnostics`（及可选完整 `trace`）。

## 目标目录（迁移后）

```text
src/lib/
  types/                 # ≈ model/dto：GpsPoint、Stage*、Config、OptimizeResult
  config/                # 运行配置 getConfig / conf / setLanguage
  utils/                 # ≈ util：无 Stage 契约的纯工具与配置粘合门面
    geo/                 # distance、angle、time、center
    math/                # percentile、IQR、MAD、circular*
    payload/             # parse p、quality、degrade
    runtime.ts           # 绑定 getConfig 的门面（Δt、格式化、质心等）
  stages/                # ≈ service：各处理阶段（StageInput/Output）
  pipeline/              # optimize 编排
  index.ts               # 对外 GpsPathTransfigure
```

Demo（`src/component`、`src/main.js`、Vite）与库源码分离；库构建产物进 `dist/`。

## Config 规则

1. 删除所有标注 `【删除】` 的配置项（旧静止识别、autoOptimize、proximityStop* 等）。
2. 若外部仍传入已删 key：忽略，并在 `openDebug` 时 warn 一次（避免静默困惑）。
3. 漂移相关参数优先收拢为命名空间（如 `driftObserve: { ... }`）；迁移期可扁平兼容读取。
4. 新参数只加在对应命名空间；禁止继续往根 config 堆无分类扁平 key。

## 对外 API 兼容

保持：

```ts
GpsPathTransfigure.conf(partialConfig)
GpsPathTransfigure.optimize(gpsPoints) // async
GpsPathTransfigure.setLanguage(locale)
```

- `optimize` 主返回字段（`finalPoints`、`trajectoryPoints`、`stopPoints`、`segmentInfo` 等）语义不变，除非用户同意 breaking change。
- 新增字段（如 `trace`）只能追加，不破坏既有消费方。

## npm 发布

- 源码：TypeScript
- 发布：`dist/**/*.js` + `dist/**/*.d.ts`（或等价 `types`）
- `package.json`：`main`/`module`/`types`/`exports` 指向 `dist`；`files` 不含 `.ts` 源码与 demo 运行时依赖（文档图片可保留）
- 库构建与 Vite demo 构建脚本分离（如 `build:lib` vs `build`/`dev`）

## 迁移节奏（按序，可分 PR）

复制并勾选：

```text
Refactor progress:
- [ ] 1. 删除 【删除】 config + 兼容 warn
- [ ] 2. 抽 utils/{geo,math,payload} 纯函数 + 单测
- [ ] 3. 为 optimize 划 Stage 边界（可先仍 JS），统一入出参
- [ ] 4. 接入 diagnostics / 可选 trace
- [ ] 5. 迁 TypeScript + 库打包（tsup/unbuild 等）
- [ ] 6. 调整 package exports / files，验证安装消费
```

每步结束应用**同一条问题轨迹 fixture**（如 `src/json/amap.json` 子集）对比关键输出，防止静默行为漂移。

## 禁止事项

- 无 Stage 契约、无 fixture 对比的大爆炸重写
- 在巨型函数内「顺便」改算法阈值
- 把地图密钥请求、Vue 组件逻辑塞进 `utils/geo`/`utils/math`
- 发布包带上未构建的 TS 源或整个 demo `node_modules` 树
- 删除仍被外部文档主推的返回字段而不做 major / 迁移说明

## Agent 执行清单

开始改代码前：
1. 确认当前属于迁移第几步；只做该步范围。
2. 若动 Stage：先写/更新类型与契约，再搬实现。
3. 若动 config：同步 README 中已文档化的项。
4. 若动 `optimize` 输出：列出字段增减，征求用户确认 breaking 部分。

改完后：
1. 用一条真实轨迹跑通 `optimize`（或等价单测）。
2. 简要说明：改了哪一层、是否行为不变、下一步建议。
