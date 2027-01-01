# 迁移到 V2 公共 API

本文档汇总从旧版 0.3/0.4 API 升级到 V2 公共 API 的完整路径对照、行为变更与检查清单。历史版本 0.2 → 0.3 迁移仍保留在 [从 0.2 迁移到 0.3](/guide/migration-0.3)。

## 核心变化速览

1. **统一异步工厂**：托管门面类（含 `Viewer`）均收口为私有构造，使用 `await Viewer.create(container, options?)` 创建。
2. **首帧里程碑 `firstRender`（D1）**：通过 `await viewer.when('firstRender')` 等待首帧合格提交；业务资源通过各自的 `ready` 或 `whenLoaded()` 显式等待。
3. **领域归属收口**：
   - 场景内容、地球/地形、自然环境与高度采样统一归入 `viewer.scene`。
   - 控制器归入 `viewer.camera.controls`。
   - 内置画面效果归入 `viewer.effects`，双后端自定义线性 HDR 阶段扩展独立为 `viewer.pipeline`。
   - 高亮由 `viewer.highlighter` 更名为 `viewer.highlight`。
   - 全局空间转换独立为 `viewer.coordinates`，原生 Three.js 对象局部参考系通过 `viewer.scene.anchors` 管理。
   - 新增只读实例资源快照 `viewer.resources` 与可操作挂件可见性门面 `viewer.widgets`。
4. **局部坐标轴翻转 180°（D2）**：`Anchor`、`Model` 与 `coordinates.getLocalToWorldMatrix` 零姿态统一采用右手系 `+X` 东、`+Y` 上、`-Z` 北，默认光照模式为 `lighting: 'local'`。
5. **统一空值契约与订阅返回值（D4）**：查询无果/当前为空统一返回 `null`（高度 `0` 仍为有效值）；`on` / `once` 返回幂等退订函数 `() => void`，`off` 返回 `void`。
6. **鼠标事件零隐式拾取**：`click` / `mousemove` 仅传递 `screenPosition` 与原始事件，不再自动执行射线求交；拾取请显式调用 `viewer.pick` / `viewer.pickAll` / `viewer.pickPosition`。
7. **裸球瓦片加载配置（#25）**：`scene.globe.tileLoading` 与 `terrain.tileLoading` 同构，可独立控制裸球 LOD 与影像合成分辨率。
8. **`tellux/three` 子入口**：高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质工具迁入 `tellux/three`。

## 路径对照表

| 旧版 API（0.3 / 0.4） | V2 公共 API | 说明 |
| --- | --- | --- |
| `new Viewer(container, options)` | `await Viewer.create(container, options)` | 统一异步工厂，WebGL 与 WebGPU 一致 |
| 无等价全局事件 | `await viewer.when('firstRender')` | 仅承诺首帧合格提交，结果可重放 |
| `viewer.globe` | `viewer.scene.globe` | 新增 `tileLoading`（`errorTarget` / `imageryResolution` / `enableTileSplitting`） |
| `viewer.terrain` | `viewer.scene.globe.terrain` | 单例门面，保持 `set` / `clear` / `whenLoaded` |
| `viewer.overlays` | `viewer.scene.overlays` | 统一集合契约 `size / add / get / has / list / remove / removeAll` |
| `viewer.tilesets` | `viewer.scene.tilesets` | 同上 |
| `viewer.models` | `viewer.scene.models` | 同上；`position` 取代旧别名 `coordinates` |
| `viewer.entities` | `viewer.scene.entities` | 初始实体项位于 `scene.entities.items`，透明模式位于 `scene.entities.transparency` |
| `viewer.hism` | `viewer.scene.instances` | 支持简化 `source: { type: 'gltf', url }` 或高级 `archetypes`（互斥） |
| 无（曾直接 `scene.raw.add`） | `viewer.scene.anchors` | 管理局部地理参考系与原生 `Object3D` 绑定 |
| `viewer.sampleHeight*` | `viewer.scene.sampleHeight*` | 无数据返回值从 `undefined` 改为 `null` |
| `scene.atmosphere` / `scene.clouds` | `scene.environment.{atmosphere,sky,lighting,clouds}` | 太阳/月亮盘显隐归入 `sky`，光源开关与强度归入 `lighting` |
| `viewer.controls` | `viewer.camera.controls` | 与初始化 `options.camera.controls` 同构 |
| `camera.getState()` | `camera.getView()` | 初始化与 `setView` / `flyTo` 均使用平铺 `{ position, heading, pitch, roll }` |
| `viewer.flyToTarget(target, opts)` | `camera.flyTo(target, opts)` | 统一飞行入口，返回 `Promise<boolean>`（正常抵达 `true`，被中断 `false`） |
| `viewer.cartographicToVector3` | `viewer.coordinates.geoToWorld` | 高度必填，支持可选 `out` 参数 |
| `viewer.cartographicToMatrix4` | `viewer.coordinates.getLocalToWorldMatrix` | 零姿态已翻转至 `+X` 东、`+Y` 上、`-Z` 北 |
| `viewer.pickCartographic(p)` | `viewer.pickPosition(p)` | 显式求地表经纬高，未命中返回 `null` |
| `event.position / pick / picks / cartographic` | `event.screenPosition` + 显式 `pick` / `pickPosition` | 鼠标事件不再自动射线求交 |
| `viewer.highlighter` | `viewer.highlight` | `set(null)` 清空选中，`setHover(null)` 仅清悬停 |
| `viewer.postProcess` | `viewer.effects` + `viewer.pipeline` | 内置效果与自定义阶段扩展分离 |
| `postProcess.toneMapping.exposure` | `effects.exposure.value` | 当帧实际曝光为只读 `effects.exposure.current` |
| `postProcess.autoExposure` | `effects.exposure.mode`（`'manual' \| 'auto'`） | 自动曝光区间使用 `min / max / speed` |
| `postProcess.smaa` / `taa` | `effects.antiAliasing.mode`（`'auto' \| 'none' \| 'smaa' \| 'taa'`） | 显式指定当前后端不支持的模式会抛出 `UnsupportedCapabilityError` |
| `renderer.type` | `renderer.backend` | `type` 仅作为过渡兼容别名，建议统一使用 `backend` |
| `tellux.baseUrl` / `dracoDecoderPath` | `options.resources` / `viewer.resources`（只读） | 按 Viewer 实例隔离，运行时不可写 |
| `options.widgets`（无运行时切换） | `viewer.widgets.timeline.show` / `debugPanel.show` | 首次开启按需挂载 |
| `on / once` 返回 `this` | `on / once` 返回 `() => void` | 返回幂等退订函数；`off` 返回 `void` |
| 主入口导出 RTC / HISM 植被工具 | `import { ... } from 'tellux/three'` | 见下方子入口清单 |

## 重点行为变更

### 1. 创建与首帧等待（D1）

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('viewer', {
  scene: {
    environment: { atmosphere: { show: true }, clouds: { show: false } }
  }
})

// 仅承诺首帧合格提交，不代表地形或业务模型已完成加载
await viewer.when('firstRender')
```

手动渲染模式下，`when('firstRender')` 不会擅自启动循环。请先发起等待，再在容器具备非零布局尺寸后调用 `viewer.render()`，避免把首次 `render()` 排在 `await viewer.when('firstRender')` 之后造成死锁。

### 2. 轴向翻转 180° 与默认局部光照（D2）

V2 中 `Anchor`、`Model` 与 `coordinates.getLocalToWorldMatrix` 的零姿态统一采用右手系：

- `+X` 指向东
- `+Y` 指向当地上
- `-Z` 指向北

旧版对象框架为 `+X` 西、`+Z` 北，与 V2 相差绕 `+Y` 轴 180°。升级后请检查所有依赖旧框架朝向的原生 `Object3D`、`heading` 偏移及持久化姿态数据。

`Anchor` 默认 `lighting: 'local'`，保留原生材质与前向光照（不被大气管线压暗）；设为 `'globe'` 时参与地球光照。注意：WebGPU 后端没有 `LightingMaskPass`，`post-process` 模式下不承诺与 WebGL 等价的按像素局部光照隔离。

### 3. 空值契约与订阅返回值（D4）

- 查询无结果、当前为空统一返回 `null`（例如 `scene.sampleHeight`、`scene.entities.get`、`viewer.pick`、`viewer.pickPosition`、`viewer.highlight.get`、`coordinates.worldToScreen`、`coordinates.geoToScreen`）。
- 高度 `0` 是有效数值，务必使用 `height !== null` 判断，不要用 `!height`。
- 可选配置参数和缺省值继续使用 `undefined`。
- `viewer.on`、`viewer.once`、`viewer.clock.on`、`viewer.clock.once`、`terrain.on`、`terrain.once` 均返回幂等退订函数 `() => void`，不再支持链式返回 `this`；`off()` 返回 `void`。

### 4. 鼠标事件零隐式拾取

```ts
const stopHover = viewer.on('mousemove', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.setHover(hit)
})

const stopClick = viewer.on('click', ({ screenPosition }) => {
  const geo = viewer.pickPosition(screenPosition)
  if (geo !== null) console.log(geo.longitude, geo.latitude, geo.height)
})

// 清理
stopHover()
stopClick()
```

### 5. `effects` 初始化开关语义

对于带有 `enabled` 的内置效果（`toneMapping`、`bloom`、`lensFlare`、`dithering`）：

- 省略该字段时使用默认值（`toneMapping`、`lensFlare` 默认开启；`bloom`、`dithering` 默认关闭）。
- 传布尔值显式开关（例如 `bloom: true`）。
- 传参数对象默认视为开启（例如 `bloom: { intensity: 0.5 }` 会开启 Bloom）；如需仅预置参数而保持关闭，必须显式传入 `enabled: false`。
- 运行时修改参数（如 `viewer.effects.bloom.intensity = 0.8`）不会自动修改 `enabled`。

### 6. 裸球瓦片加载参数（#25）

`scene.globe.tileLoading` 与 `scene.globe.terrain.tileLoading` 参数同构：

```ts
const viewer = await Viewer.create('viewer', {
  scene: {
    globe: {
      tileLoading: {
        errorTarget: 1,
        imageryResolution: 512,
        enableTileSplitting: true
      }
    }
  }
})

// 运行时也可直接调整
viewer.scene.globe.tileLoading.errorTarget = 2
```

### 7. `tellux/three` 子入口

以下 14 个高级 Three.js 互操作、RTC 与 HISM 植被/风吹材质值导出已从主入口 `tellux` 移至 `tellux/three`：

- `TelluxGlobeControls`
- `RTCAutoUniforms`
- `applyRTCInstancing` / `setRTCMatrixAt`
- `PositionPipeline` / `createRTCPositionPipeline` / `createRTCPositionStage` / `hasTelluxPositionPipeline`
- `HismCluster` / `HismPickMarker`
- `createInstancedVegetationPipeline` / `createWindSwayLeavesMaterial` / `createWindSwayStage` / `createWindSwayUniforms`

```ts
import {
  applyRTCInstancing,
  createWindSwayLeavesMaterial,
  createWindSwayUniforms
} from 'tellux/three'
```

`TelluxRenderer`、`TelluxWebGLRenderer`、`TelluxWebGPURenderer` 类型在 `tellux` 主入口与 `tellux/three` 均可导入。

## 迁移检查清单

- [ ] 将所有 `new Viewer(...)` 替换为 `await Viewer.create(...)`，移除对 `viewer.ready` 的依赖，改用 `await viewer.when('firstRender')`。
- [ ] 将顶层 `globe / terrain / overlays / tilesets / models / entities / hism` 迁入 `scene.*`（`hism` → `instances`），将 `controls` 迁入 `camera.controls`。
- [ ] 将 `scene.atmosphere` / `scene.clouds` 迁入 `scene.environment.*`。
- [ ] 将 `postProcess` 迁入 `effects`（`exposure` / `toneMapping` / `bloom` / `lensFlare` / `antiAliasing` / `dithering`），必要时检查 `bloom: { ... }` 是否需要补 `enabled: false`。
- [ ] 将 `highlighter` 替换为 `highlight`。
- [ ] 将 `cartographicToVector3` / `cartographicToMatrix4` 替换为 `coordinates.geoToWorld` / `coordinates.getLocalToWorldMatrix`，并核对绕 Y 轴 180° 朝向变化。
- [ ] 将 `on('click' | 'mousemove')` 里的 `event.position / pick / picks / cartographic` 改为 `event.screenPosition` 加显式 `pick` / `pickAll` / `pickPosition`。
- [ ] 将 `on` / `once` 的链式调用改为接收退订函数或独立调用；将 `sampleHeight` 等 `!== undefined` 判空改为 `!== null`。
- [ ] 将 `flyToTarget` 替换为 `camera.flyTo`，将 `camera.getState()` 替换为 `camera.getView()`。
- [ ] 将 RTC、`PositionPipeline`、`HismCluster` 与风摆材质导入改为 `from 'tellux/three'`。
- [ ] 将全局 `tellux.baseUrl` / `dracoDecoderPath` 改为创建期 `options.resources`，运行时通过只读 `viewer.resources` 查询。
