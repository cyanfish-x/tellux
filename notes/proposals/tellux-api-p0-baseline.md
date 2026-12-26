# Tellux V2 公共 API 升级 · P0 基线摸底报告

> 2026-12-26 · 分支 `dev` · 基线提交 `939bd3b`（含 `c924309` 实体 RTC 修复） · 只读审计产物
> 对应 [V2 设计稿](./tellux-api-design-v2.md#gates) 中的 **P0 基线** 门槛；已确认 D1–D5（含保留 `whenLoaded()`）。

本报告回答两个开工前问题：
1. **现在对外真实暴露了什么**（源码 barrel、清单、构建产物 `.d.ts` 与内部泄漏）。
2. **仓库内到底谁在用旧 API**（`examples/`、`docs/`、`.agents/skills/tellux/`、`README*.md`、`src/test/` 共 340 个文件实测扫描）。

---

## 1. 源码、清单与 `dist/` 产物核对

| 检查项 | 现状 | 核查依据与风险说明 |
| --- | --- | --- |
| `package.json` 导出映射 | 与清单一致 | `package.json:7-26` 暴露 `.`（`dist/index.js` + `dist/index.d.ts`）与 `./assets`（`dist/assets.js` + `dist/assets.d.ts`），与 `src/build/publicApiSurface.ts:1-12` 对齐。 |
| `distApiSurface.test.ts` 门禁 | 4/4 通过 | 实跑 `pnpm vitest run src/test/distApiSurface.test.ts` 通过；但现有消费者测试使用相对路径 `./index` 且开 `skipLibCheck`，P8 需按 L4 补真实包名 + `declaration: true` + `skipLibCheck: false` 消费测试。 |
| `dist/` 产物新鲜度 | **JS 落后 1 个源码提交** | 现有 `dist/` 构建时间 `2026-12-26 14:23:31`，`.d.ts` 与当前公开签名一致，但 `dist/index.js` 尚未包含 `c924309`（`PointGraphic` / `PolylineGraphic` RTC 修复）；发版或 P8 包测试前必须重跑 `pnpm build`。 |
| `653796e..939bd3b` 增量变化 | 无新公开符号 | `package.json:48,67` `3d-tiles-renderer` peer 升至 `^0.5.5`（破坏性，不再兼容 0.4）；`src/types/terrain.ts:34-39` 修正 `enableTileSplitting` 默认值 JSDoc 为 `true`；其余均为内部修复/性能优化/文档。 |

---

## 2. 导出类真实可达面与内部泄漏清单（P7 / P8 必收口）

当前仅 `Globe`、`Terrain`、`SceneTilesetCollection`、`ViewerRenderer`、`ModelManager` 已收口为 `private constructor`。以下类存在明确泄漏或未收口成员：

| 严重度 | 类 / 位置 | 实际暴露问题 | 建议处置 |
| --- | --- | --- | --- |
| **高（实现类泄漏）** | `HismManager`（`src/hism/core/HismManager.ts:30`，`dist/hism/core/HismManager.d.ts:47`） | `get(id: string)` 未标返回类型，产物 `.d.ts` 直接推导出 **`HismLayerImpl \| null`**；且 public 暴露 `rtcUniforms`、`resolveInstanceParts`、`hidePickMarker`、`update`、`dispose` 及 public 构造器。 | P2/P7 收口为 `scene.instances` 门面，消除 `HismLayerImpl` 泄漏与内部方法。 |
| **高（内部回调公开）** | `Camera`（`src/Camera.ts:190`） | `onAllowUndergroundChange?: (value: boolean) => void`（JSDoc 自注“内部使用”）暴露为 public 字段；构造器为 public。 | P6/P7 改为构造注入或 WeakMap 侧表，收口构造器。 |
| **中（实现类进构造器）** | `EntityGraphics`（`dist/entities/EntityGraphics.d.ts:14,39,54,76,93,108`） | `PointGraphics` / `PolylineGraphics` / `PolygonGraphics` / `SymbolGraphics` 等公开类构造器直接暴露内部实现类 `PointGraphic` / `PolylineGraphic` / `PolygonGraphic` / `SymbolGraphic`。 | 收口为 `private constructor` + 包内工厂，与 `Globe` / `Terrain` 一致。 |
| **中（内部生命周期暴露）** | `Entity`（`src/entities/Entity.ts:57`）、`EntityManager`（`src/entities/EntityManager.ts:46`） | 暴露 `update(deltaTime)`、`refreshColors()`、`dispose()`、`root`、`object3D` 及 public 构造器；`Entity.ts:22-26` 同文件导出 `EntityPickGraphics`。 | P2/P7 隔离内部更新与公开句柄边界。 |
| **中（构造器未收口）** | `Scene`、`LayerManager`、`ImageryLayer`、`HighlightManager` | 仍为 public 构造器，参数暴露内部回调/状态类型（`ResolvedSceneOptions`、`AtmosphereStateApplier`、`LayersChangedCallback`、`ImageryLayerOwner`、`HighlightSettings`）；`HighlightManager` 暴露 `dispose()`。 | P7 统一收口为 `private constructor` + 门面工厂。 |
| **低（风格不一致）** | `Viewer`（`src/Viewer.ts:415-429`） | `entities` / `hism` 为 getter，其余门面为 `readonly` 字段；同时存在 `new Viewer()` 与 `Viewer.create()`。 | P7/D5 统一门面访问与 `Viewer.create()` 入口。 |

---

## 3. D4 现状基线：全项目空值（`null` vs `undefined`）与事件订阅

### 3.1 空值分裂清单（待统一为：查无结果/当前为空 = `null`，可选配置 = `undefined`）

| 现状返回 **`undefined`**（P2/P6/P7 须切为 `null`） | 现状已返回 **`null`**（保持） |
| --- | --- |
| `viewer.sampleHeight(...)`（`HeightSampler.ts:124-125`） | `viewer.pick(...)`、`viewer.pickCartographic(...)` |
| `viewer.sampleHeightMostDetailed(...)`（`HeightSampler.ts:136-140`） | `overlays.get(id)`、`tilesets.get(id)`、`models.get(id)`、`hism.get(id)` |
| `viewer.entities.getById(id)`（`EntityManager.ts:108-110`） | `entity.point` / `polyline` / `polygon` / `symbol`、`symbol.icon` / `text` |
| `viewer.terrain.current`（`Terrain.ts:96-98`） | `camera.getCurrentHeight()` |
| `entity.position`（`Entity.ts:251-253`） | `highlighter.get()` / `getHover()` |
| `point.outline` / `polygon.outline` / `text.outline`（`EntityGraphics.ts:44,112,225`） | `hism.pick(...)` |
| `imageryLayer.getName()`（`LayerManager.ts:52-54`） | — |

### 3.2 事件订阅现状（待统一为：`on()`/`once()` 返回 `() => void`、`off()` 返回 `void`、支持 `AbortSignal`）

- 当前 `Viewer`（`src/Viewer.ts:937-950`）、`Clock`（`src/Clock.ts:162-184`）、`Terrain`（`src/Terrain.ts:163-190`）全部返回 **`this`**，均**无 `once()`**、**不支持 `AbortSignal`**。
- 全仓消费者扫描确认：**仅 `src/test/terrainLoadStatus.test.ts:93,123`** 实际使用并断言了 `.on().on()` / `.off().off()` 链式返回 `this`；示例与业务代码中 **0 处**依赖 `.on()` 链式返回值。迁移风险极低。

---

## 4. 全仓消费者调用面与迁移风险分级

扫描范围：`examples/`（219 文件）、`docs/`（27 文件）、`.agents/skills/tellux/`（5 文件）、`README*.md`（2 文件）、`src/test/`（87 文件），共 **340 文件**。

### 4.1 按风险排序的迁移热点

| 优先级 | 迁移维度 | 量化覆盖面 | 关键受影响文件与注意点 |
| --- | --- | --- | --- |
| **P0-高** | **D2 轴向翻转（180°）** | `cartographicToMatrix4` 共 **14f / 21h**（`examples`: 9f/10h）；`getObjectFrame` / `OBJECT_FRAME` 消费者 0 命中 | 必须逐一对照回归的 8 个运行示例：`examples/hism/hism-compare.ts:301`、`examples/instanced-horses.ts:253`、`examples/mixed-height-sampling-horses.ts:275`、`examples/atmosphere-local-meadow.ts:112,114`（显式注释依赖 `+Y` 上、`+Z` 前）、`examples/gaussian-splat-3d-tiles.ts:230`、`examples/rendering-prototypes/{startRenderingPrototype,verifyPipelineLifecycle,verifyPipelineLighting}.ts`；另有 `examples/gaussian-splat-3d-tiles.test.ts:39` 与 5 份文档/skill。 |
| **P0-高** | **D5 创建入口 & 默认导入** | `new (tellux.)Viewer`: **46f / 66h**（29 个示例）；`Viewer.create`: 仅 **3 个示例**；`import tellux`: **34f / 35h**（30 个示例 + Sandcastle runner） | 几乎全部示例仍走 `import tellux` + `new tellux.Viewer(...)`。P8/P9 切换时需批量改写示例、Sandcastle runner 及文档，并处理 `tellux.baseUrl`（`examples/README.md`、`docs/guide/getting-started.md`、`src/test/config.test.ts`）和 `preloadFontMsdfAtlas`（`examples/symbol.ts:57`）。 |
| **P0-高** | **P7 顶层门面迁入 `scene.*` / `effects` / `highlight`** | 10 个门面广泛分布在示例与文档：`postProcess` (13f/69h)、`entities` (12f/60h)、`overlays` (11f/54h)、`globe` (16f/46h)、`highlighter` (11f/43h)、`terrain` (9f/36h)、`tilesets` (16f/35h)、`hism` (8f/22h)、`controls` (7f/16h)、`models` (9f/14h) | `src/test/` 不直接依赖 `viewer.<facade>` 顶层路径，主要工作量在 `examples/`、`docs/`、`.agents/skills/tellux/` 与 `examples/i18n/`。 |
| **P0-中** | **D4 空值契约（`undefined → null`）** | `sampleHeight*`: **14f / 39h**（6 个示例 + `src/test/heightSamplerLifecycle.test.ts`）；`viewer.*.get`: 5f / 9h；`.get(...) === undefined`: **0 命中** | 重点核查 6 个采样示例（`hism-compare`、`hism-forest`、`cinematic-chuanxi`、`instanced-horses`、`mixed-height-sampling-horses`、`threejs-interop`）与 `heightSamplerLifecycle.test.ts`、`terrainLoadStatus.test.ts`（`terrain.current` 的 `toBeUndefined()` 断言）以及 `docs/guide/interaction.md:132`。 |
| **P0-中** | **候选移入 `tellux/three` 的高级导出** | 15 个候选中 **4 个在 `examples/` 实测使用**、**3 个全仓 0 消费** | 实际示例消费：`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`、`createWindSwayLeavesMaterial`（注意 `examples/sandcastle/runner.ts` 直接导入并暴露了 `createWindSwayLeavesMaterial`，迁子入口时必须同步改 Sandcastle 绑定与模块声明）。全仓 0 消费：`hasTelluxPositionPipeline`、`HismPickMarker`、`createWindSwayUniforms`。 |
| **P0-低** | **D3 控件与 `widgets`** | `DebugSettingsPanel` / `SpringControl` / `settingsPanel` 在 `examples/` 均为 **0 命中**；7 个示例仅使用 `widgets.timeline` | 示例中无重复把业务初值写进 `settingsPanel` 的调用点；仅需清理 `src/types/widgets.ts:16`（`DebugSettingsPanelOptions` 内重复业务初值字段）及同步 `docs/api/types.md:347`。 |

---

## 5. P0 门槛结论与下阶段衔接

- **P0 基线已达成**：源码导出面、`.d.ts` 泄漏点、空值/事件现状、全仓 340 文件真实消费者调用点均已量化建档。
- **进入下一阶段前的即时发现**：
  1. **P1 资源隔离**：需覆盖 `tellux.baseUrl`（全局单例 `telluxConfig`）、`dracoDecoderPath`（当前仅在 `ViewerOptions`）与 `preloadFontMsdfAtlas`（`examples/symbol.ts:57`）。
  2. **P2 集合统一**：重点修 `HismManager.get()` 的 `HismLayerImpl` 泄漏、`entities.getById()` → `get()` 返回 `null`、`terrain.current` 返回 `null` 及统一 `whenLoaded()`。
  3. **P3 原型 A（Anchor）**：可直接拿 `examples/atmosphere-local-meadow.ts` 与 `examples/instanced-horses.ts` 作为 D2 轴向 180° 迁移的真实对照靶标。
  4. **P4 原型 B（Pipeline）**：与 P3 互不阻塞，可并行验证。
