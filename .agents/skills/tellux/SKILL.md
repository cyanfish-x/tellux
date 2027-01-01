---
name: tellux
description: How to write application code with Tellux (V2 public API). Use for Viewer.create, scene (globe, terrain, environment, overlays, tilesets, models, entities, instances, anchors), camera and controls, clock, renderer, effects, pipeline, coordinates, highlight, resources, widgets, picking, and tellux/three interop. Do not use as a source for implementing the tellux library itself.
---

# Tellux 应用开发助手

Tellux 是一个基于 Three.js 的 ESM TypeScript 库，用于在网页里构建数字地球、加载 Cesium 地形 / 影像 / 3D Tiles，并集成大气、体积云、画面效果与自定义渲染管线。本 skill 辅助你为**使用 Tellux 的应用**编写正确、可运行的 V2 API 代码。从旧版 0.3/0.4 升级见仓库 `docs/guide/migration-v2.md`。

## 何时使用本 skill

当用户在做以下任何一件事时启用：

- 通过 `await Viewer.create(container, options)` 初始化 Viewer、等待 `when('firstRender')`、配置 `resources` 与 `widgets`
- 加载或切换地形（`scene.globe.terrain`，支持 Cesium Quantized Mesh / 天地图 swdx）、配置裸球瓦片加载参数（`scene.globe.tileLoading`）、管理影像与矢量叠加图层（`scene.overlays`）
- 加载 3D Tiles（`scene.tilesets`，点云支持 Cesium 形 `pointCloudShading`）或 glTF / GLB 模型（`scene.models`）
- 绘制点 / 线 / 面实体及屏幕空间图标与文字标注（`scene.entities`）
- 使用 `scene.instances` 做大规模实例化（森林、岩石场、多 LOD、实例拾取），或从 `tellux/three` 导入 RTC / `PositionPipeline` / 风吹材质工具
- 通过 `scene.anchors` 与 `viewer.coordinates` 把自定义原生 Three.js 对象按经纬高绑定到地球（零姿态 `+X` 东、`+Y` 上、`-Z` 北）
- 配置 `scene.environment`（`atmosphere` / `sky` / `lighting` / `clouds`）、`effects`（`exposure` / `toneMapping` / `bloom` / `lensFlare` / `antiAliasing` / `dithering`）与 `pipeline` 自定义线性 HDR 阶段
- 相机飞行 / 定位（`camera.flyTo` / `setView` / `getView`）、控制器（`camera.controls`）、零隐式拾取鼠标事件、`pick` / `pickAll` / `pickPosition`、高亮（`highlight`）与高度采样（`scene.sampleHeight*`）

## 核心约定（先读这一段）

### 1. 安装与导入

Tellux 的 `three`、`3d-tiles-renderer` 和 `@takram/*` 是 peer dependency，应用侧必须显式安装：

```bash
npm install tellux three 3d-tiles-renderer postprocessing \
  @takram/three-geospatial @takram/three-geospatial-effects \
  @takram/three-atmosphere @takram/three-clouds
# 用 MVT 矢量瓦片时再加（可选）：
npm install @mapbox/vector-tile pbf
```

导入入口共三个：

- `tellux`：主入口，导出 `Viewer`、`Scene`、`Camera`、`Clock` 等托管门面类（不可公开 `new`）与全部公开类型（含 `TelluxRenderer` 系列）。
- `tellux/assets`：内置静态资源清单与 URL 映射。
- `tellux/three`：高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质工具。

```ts
import { Viewer } from 'tellux'
import type { ViewerOptions, ImageryLayerOptions } from 'tellux'
import { createWindSwayLeavesMaterial, applyRTCInstancing } from 'tellux/three'
```

### 2. 单位、坐标轴与输入格式

- **经纬度、heading / pitch / roll 用「度」**，不是弧度。
- **高度、near / far、云层高度用「米」**（WGS84 椭球海拔）。
- 太阳 / 月亮角半径（`sunAngularRadius` 等）是**弧度**。
- **局部参考系（D2）**：右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北，航向角从正北顺时针为正；`Anchor` 默认 `lighting: 'local'`。
- **经纬高元组顺序是 `[经度, 纬度, 高度]`**（GeoJSON 顺序），三维输入高度必填（不会补 `0`）；对象输入为 `{ longitude, latitude, height }`。

### 3. 空值契约与事件退订（D4）

- 查询无果、当前为空统一返回 **`null`**（如 `scene.sampleHeight`、`scene.entities.get`、`pick`、`pickPosition`、`highlight.get`、`coordinates.worldToScreen`）。**高度 `0` 是有效值**，务必使用 `!== null` 判断。
- 可选配置和缺省保持 `undefined`。
- `on` / `once` 返回幂等退订函数 `() => void`（不支持链式返回 `this`），`off` 返回 `void`。
- 鼠标事件 `click` / `mousemove` **零隐式拾取**，仅提供 `type`、`viewer`、`screenPosition`、`originalEvent`；需要命中结果时显式调用 `viewer.pick` / `viewer.pickAll` / `viewer.pickPosition`。

### 4. 容器尺寸、异步创建与销毁

```css
#viewer { width: 100vw; height: 100vh; }
```

所有托管门面均不可 `new`，统一使用 `await Viewer.create(container, options?)`；等待首帧合格提交使用 `await viewer.when('firstRender')`（D1，仅承诺首帧提交，不代表业务资源已加载完）。手动渲染模式下须先发起 `when('firstRender')` 再在非零布局尺寸后调用 `viewer.render()`。

组件卸载 / SPA 路由切换时调用 `viewer.destroy()`（幂等，会停止循环、解绑监听并释放引擎资源；不会释放应用绑定到 `Anchor` 的几何/材质/纹理）。

### 5. WebGPU 边界

使用 `renderer: { backend: 'webgpu' }` 时：

- **体积云、SMAA、抖动（dithering）、描边（outline）高亮与 `LightingMaskPass` 在 WebGPU 下不可用**；星空、Bloom、镜头光晕、TAA（默认关闭）与 3D Tiles 叠加高亮可用。
- 显式请求当前后端不支持的能力（如 WebGPU 下设 `effects.antiAliasing.mode = 'smaa'` 或 `effects.dithering.enabled = true`）会抛出 `UnsupportedCapabilityError`。
- **瓦片 LOD 淡入淡出在 WebGPU 下不可用**。
- WebGPU **不会在不支持的环境自动回退 WebGL**，应用层需自行检测。

## 能力导航

产出代码前按需读取对应的 reference 文件：

| 用户需求 | 读取的 reference |
| --- | --- |
| `Viewer.create`、相机飞行与 `controls`、影像/地形/3D Tiles/模型/实体/`instances`、时钟、`resources`、`widgets` | `references/core-api.md` |
| `scene.environment`（大气/天空/光照/体积云）、`scene.globe`、`effects`、`pipeline` | `references/scene-effects.md` |
| 鼠标事件、显式 `pick` / `pickAll` / `pickPosition`、`highlight`、`scene.sampleHeight*` | `references/interaction.md` |
| `viewer.coordinates`、`scene.anchors` 与原生 Three.js 对象定位 | `references/coordinates.md` |

## 产出代码的规范

- 普通示例按初始镜头所在地选择白天的完整 UTC 日期时间，显式设置 `clock.currentTime`。静态光照设 `shouldAnimate: false`。
- 文档与 skill reference 使用占位 URL（`https://example.com/...`）。
- 严格遵循领域分组与同构路径：`scene.environment.lighting.mode` ↔ `viewer.scene.environment.lighting.mode`。
- 公开 API 查不到时以仓库源码 `src/index.ts`、`src/three.ts`、`src/Viewer.ts`、`src/types/` 及 `docs/api/viewer.md`、`docs/api/types.md` 为准。
