# 能力边界与已知限制

本章集中说明 Tellux 当前版本的能力边界和已知限制，便于在选型与排查时快速判断。

## 渲染后端

### WebGL（默认）

完整支持 Tellux 的视觉能力：大气天空、空气透视、体积云、星空、后处理（Bloom、SMAA、LensFlare、Dithering）、描边高亮、`LightingMaskPass`、贴地实体与瓦片 LOD 淡入淡出。

### WebGPU（实验性）

| 能力 | WebGPU 模式下的状态 |
| --- | --- |
| 体积云 | 不渲染（请设 `clouds: { show: false }`） |
| 星空 | 支持 `sky.stars.show`、`intensity` 与 `pointSize` |
| 抗锯齿 / 抖动 | TAA 支持（默认关闭）；SMAA 与 Dithering 不支持（显式开启会抛出 `UnsupportedCapabilityError`） |
| 泛光 / 镜头光晕 | Bloom 与 LensFlare 支持，固定顺序 Bloom → LensFlare → TAA |
| 高亮 | 3D Tiles 要素叠加高亮支持；描边高亮（`outline`）不可用，对整对象或实例调用高亮会抛错 |
| 局部光照隔离 | 无 `LightingMaskPass`，`post-process` 模式下不承诺与 WebGL 等价的按像素隔离 |
| 瓦片 LOD 淡入淡出 | 不可用，瓦片直接切换 |
| 贴地实体（`clamp: true`） | 不可用，仅 WebGL |
| overlay `dayOpacity` / `nightOpacity` | 无视觉效果 |

WebGPU 模式不会在不支持的环境上自动回退 WebGL；不支持时 `Viewer.create()` 会拒绝 Promise。需要 WebGL2 回退时可显式传入 `renderer: { backend: 'webgpu', forceWebGL: true }`。

## 数据与图层

- **地形**：仅支持 Cesium quantized-mesh（URL / Ion）与天地图 swdx `elv_c`。
- **`scene.globe.opacity < 1`**：地形瓦片仍按不透明排序，`opacity === 0` 仍加载瓦片，不等同于 `globe.show = false`。
- **GeoJSON / MVT**：栅格化为纹理贴到地表，极度放大时会模糊。
- **3D Tiles**：作为独立场景数据加载；Draco 点云必须使用完整 `/draco/` 解码器，不能用 `/draco/gltf/`。

## 交互与采样

- 鼠标事件 `click` / `mousemove` **零隐式拾取**，需显式调用 `viewer.pick` / `viewer.pickAll` / `viewer.pickPosition`。
- 拾取只针对**当前已加载到场景中的内容**，不会请求视角外或未加载瓦片。
- `scene.sampleHeight` 同步、不请求视角外瓦片，无数据返回 `null`（高度 `0` 为有效值）。
- `scene.sampleHeightMostDetailed` 会主动加载瓦片；手动渲染循环（`useDefaultRenderLoop: false`）下调用方必须继续调用 `viewer.render()` 推进采样。

## 坐标系与精度

- 对外 API 统一使用度与米；经纬高元组顺序为 `[longitude, latitude, height]`，三维输入高度必填。
- V2 局部参考系（D2）零姿态采用右手系 **`+X` 东、`+Y` 上、`-Z` 北**，相比旧版对象框架绕 `+Y` 轴翻转了 180°。
- 世界坐标保持 ECEF 米，直接将 6.37×10⁶ 米级坐标写入 Float32 会造成显著误差；大规模实例化与自定义 Shader 请使用 `tellux/three` 子入口提供的 RTC 工具。

## 自定义管线（`viewer.pipeline`）

- 首批仅开放 `'afterScene'` 与 `'beforeToneMapping'` 两个逻辑挂点，以及线性 HDR `'color'` 输入。
- 不承诺 `afterOpaque`、`beforeTransparent`、`afterToneMapping`、通用法线与速度附件。

## 资源与生命周期

- `viewer.resources` 是创建期确定的只读快照，运行时不可改写。
- `viewer.destroy()` 释放引擎持有的资源，不会释放应用绑定到 `scene.anchors` 的几何、材质与纹理。
