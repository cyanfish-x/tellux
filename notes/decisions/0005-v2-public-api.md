# 0005 · V2 公共 API 架构、子入口与包导出面

**状态：已落地（P8 包导出面与门禁收口完成；版本号 bump 与正式发版待独立审批）**

**日期：2027-01-01**

**前置文档**：[V2 设计评审稿](../proposals/tellux-api-design-v2.md) · [0.3 稳定公开面决策](API稳定版设计决策.md)

## 背景

0.3 稳定公开面（见 [API稳定版设计决策](API稳定版设计决策.md)）确立了领域对象分组、初始化与运行时同构、`terrain` 单例和 `.raw` 逃生舱。但在持续演进过程中暴露出若干结构与契约问题：

- `new Viewer()` 与异步 `Viewer.create()` 并存，半初始化对象与资源泄漏边界不清；
- 场景内容（`overlays` / `tilesets` / `models` / `entities` / `hism`）散落在 `Viewer` 顶层，自然环境与 `clouds` 未收口到统一域；
- 鼠标事件默认自动执行隐式拾取，高亮命名 `highlighter`、空值混用 `undefined` / `null`、事件 `on` 返回 `this` 导致订阅清理与误解成本高；
- 高级 Three.js 互操作、RTC 与 HISM 植被/风吹材质全部平铺在主入口 `tellux` 中，扩大了普通应用开发者的概念面与包导出面。

## 决策内容

### 1. D1–D5 产品取舍定稿

| 编号 | 最终决策 | 关键约束 |
| --- | --- | --- |
| D1 | 首帧里程碑为 `firstRender` | `await viewer.when('firstRender')` 仅承诺首帧合格提交，可重放结果；业务资源通过各自的 `ready` / `whenLoaded()` 显式等待 |
| D2 | `Anchor` 零姿态采用右手系 `+X` 东、`+Y` 上、`-Z` 北，默认 `lighting: 'local'` | `localToWorld`、`getLocalToWorldMatrix` 与 `getWorldPosition` 一致；WebGPU 下无 `LightingMaskPass`，不宣称 `post-process` 按像素隔离等价 |
| D3 | 保留八个核心领域 + 只读 `resources` + 可操作 `widgets` | `resources` 反映创建期确定的实例隔离路径快照；`widgets` 仅承载 `timeline` / `debugPanel` 可见性与 UI 状态 |
| D4 | 全项目统一空值契约、命名 `highlight`、`on`/`once` 返回退订函数 `() => void` | 查询无果/当前为空返回 `null`（高度 `0` 仍为有效值），可选配置/缺省保持 `undefined`；`off()` 返回 `void` |
| D5 | 统一异步工厂 `Viewer.create()` | 推广前完成迁移指南与真实包消费验收；**`package.json` 的 `version` 不在本 ADR 或 P8 阶段自动修改**，发版窗口与版本号由用户单独审批 |

### 2. V2 最终公开 API 结构树

```text
Viewer.create(container, options?) → Promise<Viewer>

viewer
├── container / destroyed / useDefaultRenderLoop
├── scene
│   ├── globe (show / opacity / material / tileLoading / ellipsoid / raw / terrain)
│   ├── environment (atmosphere / sky / lighting / clouds)
│   ├── overlays / tilesets / models / entities / instances / anchors
│   ├── sampleHeight() / sampleHeightMostDetailed()
│   └── raw
├── camera (controls / allowUnderground / isFlying / raw / setView / getView / flyTo / cancelFlight)
├── clock (currentTime / shouldAnimate / multiplier / tick / on / once / off)
├── renderer (backend / resolutionScale / transparent / antialias / samples / raw)
├── effects (exposure / toneMapping / bloom / lensFlare / antiAliasing / dithering)
├── pipeline (stages / supports / inspect)
├── coordinates (geoToWorld / worldToGeo / geoToScreen / worldToScreen / getLocalToWorldMatrix)
├── highlight (outline / overlay / set / get / clear / setHover / getHover)
├── resources (baseUrl / dracoDecoderPath，只读)
├── widgets (timeline / debugPanel)
├── pick() / pickAll() / pickPosition()
├── on() / once() / off() / when()
└── render() / resize() / destroy()
```

### 3. 包导出面与 `tellux/three` 子入口边界

`package.json` 的 `exports` 收口为三个入口：

- `tellux`（`.`）：主入口，导出全部 V2 托管门面类（不可公开 `new`）、`Anchor` / `AnchorManager` / `Coordinates` / `EnvironmentSettings` / `EffectsSettings` / `PipelineManager` / `UnsupportedCapabilityError`、工具函数、资产再导出与全部公开类型（含 `TelluxRenderer` / `TelluxWebGLRenderer` / `TelluxWebGPURenderer`，确保 `viewer.renderer.raw` 类型可达）。
- `tellux/assets`（`./assets`）：内置静态资源清单与 URL 映射（`telluxAssetFileNames` / `telluxAssetUrls` / `TelluxAssetName`）。
- `tellux/three`（`./three`）：高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质子入口，集中导出以下符号：
  - **值导出（14）**：`TelluxGlobeControls`、`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`、`PositionPipeline`、`createRTCPositionPipeline`、`createRTCPositionStage`、`hasTelluxPositionPipeline`、`HismCluster`、`HismPickMarker`、`createInstancedVegetationPipeline`、`createWindSwayLeavesMaterial`、`createWindSwayStage`、`createWindSwayUniforms`
  - **类型导出（10）**：`PositionPipelineApplyOptions`、`PositionPipelineComposeOptions`、`PositionPipelineStage`、`PositionPipelineStageContext`、`PositionPipelineStagePhase`、`TelluxRenderer`、`TelluxWebGLRenderer`、`TelluxWebGPURenderer`、`WindSwayLeavesMaterialOptions`、`WindSwayUniformValues`

同时修复 `collectHismRuntimeStats` 的公开签名，改通过包内 `WeakMap` 侧表读取运行时统计，签名收口为 `Iterable<HismLayer>`，消除 `dist/index.d.ts` 可达路径上的 `HismLayerImpl` 泄漏。

### 4. 相对 0.3（`API稳定版设计决策.md`）替代与覆盖的条款

- 覆盖「顶层挂件与内容集合」：`overlays` / `tilesets` / `models` / `entities` / `instances` / `globe` / `terrain` / `environment` 统一归入 `viewer.scene`；`controls` 归入 `viewer.camera.controls`。
- 覆盖「后处理与高亮命名」：`viewer.postProcess` → `viewer.effects`（内置效果）+ `viewer.pipeline`（逻辑阶段扩展）；`viewer.highlighter` → `viewer.highlight`。
- 覆盖「采样空值与事件返回值」：`sampleHeight*` 无数据返回值由 `undefined` 统一为 `null`；`on` / `once` 由链式返回 `this` 改为返回幂等退订函数 `() => void`。
- 覆盖「构造函数开放与全局配置」：托管门面类（含 `Viewer`）统一 `private constructor`，仅通过 `Viewer.create()` 创建；资源路径按实例隔离并映射为只读 `viewer.resources`。
- 覆盖「单一主入口导出范围」：14 个高级 Three.js/RTC/HISM 互操作值导出从主入口迁入 `tellux/three`；主入口保留 `TelluxRenderer` 系列类型可达性。
- 保留 0.3 已有有效原则：领域对象分组、初始化与运行时同构、`terrain` 单例 `set` / `clear`、`LonLat*` 结构类型、`.raw` 有界互操作出口与显式 `{ source }` 数据源封套。

## 验证门禁（L1–L4）

`src/build/publicApiSurface.ts` 与 `src/test/publicApiSurface.test.ts`、`src/test/distApiSurface.test.ts` 已升级为 L1–L4 门禁：

- **L1（导出快照与泄漏拦截）**：冻结 `src/index.ts`、`src/three.ts`、`dist/index.d.ts`、`dist/assets.d.ts`、`dist/three.d.ts` 的值/类型导出清单；检查 `findBannedApiSurfaceHits` 覆盖 `syncStyleFromSettings`、`syncRuntimeEffects`、`pointGraphicImpl`、`symbolGraphicImpl`、`polylineGraphicImpl`、`onAllowUndergroundChange`、`Settings.apply`、`HismLayerImpl`、`EntityPickGraphics`。
- **L2（契约与不可构造性）**：在 `dist/` 上验证 23 个托管门面类不可公开 `new`，核对 `Viewer.create` 返回 `Promise<Viewer>`、`scene.globe.terrain` / `tileLoading` / `environment` / `anchors` / `instances`、`viewer.effects` / `pipeline` / `coordinates` / `highlight` / `resources` / `widgets`、`on`/`once` 返回 `() => void`、`sampleHeight` 返回 `number | null`。
- **L4（真实包名消费与声明生成）**：在临时 TypeScript 工程中以裸包名 `'tellux'`、`'tellux/assets'`、`'tellux/three'` 解析 `package.json` 的 `exports` 映射，开启 `strict: true` 与 `declaration: true` 生成消费者 `.d.ts`，确保零 TS4023/TS4058 或私有类型泄漏（第三方 `node_modules` 自带类型诊断单独隔离记录）。

## 遗留说明与回退方案

- **`tsconfig.types.json` 产物边界**：当前仍使用 `tsc -p tsconfig.types.json` 逐文件输出 `.d.ts`（未接入 API Extractor 声明打包），因此 `EntityPickGraphics` 与 `HismLayerImpl` 仍存在于非入口的包内侧边声明文件（`dist/entities/Entity.d.ts` 顶层辅助接口、`dist/hism/core/HismLayer.d.ts`、`dist/hism/picking/HismPicker.d.ts`），但已通过门禁验证不再从 `dist/index.d.ts`、`dist/three.d.ts`、`HismRuntimeStats.d.ts`、`HismManager.d.ts` 或 `Entity` 类声明暴露。
- **文档与示例同步**：`examples/`、`docs/`、`.agents/skills/tellux/` 与 `README*.md` 留给 P9 阶段统一同步与回归。
- **发版审批与回退**：本阶段不修改 `package.json` 的 `version`。若正式发版前需回退导出拆分，只需恢复 `src/index.ts` 对 `src/three.ts` 14 个值导出的再导出并同步 `publicApiSurface.ts`，内部模块实现与 `tellux/three` 子入口可独立并存或整体回滚。
