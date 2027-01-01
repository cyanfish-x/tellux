# 坐标系、Anchor 与自定义对象

Tellux V2 将全局空间转换收口至 `viewer.coordinates`，并通过 `viewer.scene.anchors` 提供原生 Three.js `Object3D` 的局部地理参考系绑定。

## 坐标约定（D2）

| 量 | 单位 / 约定 |
| --- | --- |
| 纬度 `latitude` | 度，`-90`（南极）到 `+90`（北极）。 |
| 经度 `longitude` | 度，`-180` 到 `+180`。 |
| 高度 `height` | 米，相对 WGS84 椭球面（海拔）。三维输入**必填**，不会补 `0`。 |
| 局部参考系（零姿态） | 右手系：**`+X` 东、`+Y` 上、`-Z` 北**。 |
| heading / pitch / roll | 度；heading 从正北顺时针为正，pitch 抬头为正，roll 右倾为正。 |
| 世界坐标 | ECEF（米），原点在地心。 |

::: warning 元组顺序是 [经度, 纬度]
元组输入遵循 GeoJSON 习惯，顺序为 `[longitude, latitude]` 或 `[longitude, latitude, height]`。
:::

::: warning V2 局部轴向变更（D2）
相比旧版对象框架（`+X` 西、`+Z` 北），V2 局部参考系绕 `+Y` 轴翻转了 180°。升级既有应用时请核对原生对象朝向与持久化姿态。
:::

## 全局转换：`viewer.coordinates`

```ts
const { coordinates } = viewer

// 地理 → ECEF 世界坐标（米）；支持可选 out 参数复用 THREE.Vector3
const world = coordinates.geoToWorld([121.4737, 31.2304, 50])

// ECEF 世界坐标 → 经纬高
const geo = coordinates.worldToGeo(world)

// 地理 / 世界 → 屏幕 CSS 像素（canvas 左上角为原点；视锥外/相机背后/无视口返回 null）
const screenFromGeo = coordinates.geoToScreen([121.4737, 31.2304, 50])
const screenFromWorld = coordinates.worldToScreen(world)

// 局部到世界（ECEF）变换矩阵（右手系：+X 东、+Y 上、-Z 北）
const matrix = coordinates.getLocalToWorldMatrix(
  { longitude: 121.4737, latitude: 31.2304, height: 50 },
  { heading: 45, pitch: 0, roll: 0 }
)
```

`geoToScreen` 与 `worldToScreen` 默认不做遮挡检测。

## 放置 glTF 模型：`viewer.scene.models`

如果只是加载并托管 glTF / GLB 模型，直接使用 `viewer.scene.models.add`：

```ts
const model = viewer.scene.models.add({
  type: 'gltf',
  url: 'https://example.com/models/wind-turbine.glb',
  position: { longitude: 121.4737, latitude: 31.2304, height: 0 },
  heading: 180,
  scale: 1
})

await model.ready
```

需要贴合地形时，先调用 `viewer.scene.sampleHeight([lon, lat])` 查询高度（无数据返回 `null`，`0` 为有效高度）。

## 绑定原生 Three.js 对象：`viewer.scene.anchors`

已有 `Mesh`、`Group` 或多个对象需要按米级局部坐标组织并绑定到经纬高时，使用 `scene.anchors`：

```ts
import * as THREE from 'three'

const anchor = viewer.scene.anchors.add({
  id: 'factory',
  position: [121.4737, 31.2304, 0],
  heading: 0,
  pitch: 0,
  roll: 0,
  scale: 1,
  lighting: 'local' // 默认 'local'；也可设为 'globe'
})

const box = new THREE.Mesh(
  new THREE.BoxGeometry(10, 10, 10),
  new THREE.MeshBasicMaterial({ color: '#ff5500' })
)
box.position.set(20, 5, 0)

// bind 返回 anchor 本身，支持链式调用；对象已有其他父级时整批抛错
anchor.bind(box)

// 锚点局部 / 世界 / 地理坐标互转
const worldPos = anchor.localToWorld(box.position)
const geoPos = anchor.localToGeo(box.position)
const localPos = anchor.worldToLocal(worldPos)

// 解绑与移除（不释放应用持有的几何体、材质与纹理）
anchor.unbind(box)
anchor.remove()
box.geometry.dispose()
box.material.dispose()
```

### 精度与光照说明

- **精度**：对外 `matrixWorld` 与 `getWorldPosition` 保持 ECEF 米。直接将 ~6.37×10⁶ 米级绝对坐标写入 Float32 会造成显著量化误差；大规模实例化与自定义 Shader 请使用 `tellux/three` 子入口提供的 RTC 工具（`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`、`createRTCPositionPipeline`）。
- **光照**：`Anchor` 默认 `lighting: 'local'`，保留原生材质与前向光照（不被大气管线 `dayLightFactor` 压暗）。WebGPU 后端无 `LightingMaskPass`，在 `post-process` 模式下不承诺与 WebGL 等价的按像素隔离。
- **直接挂载 `scene.raw`**：仅在需要完全自行维护矩阵、精度、拾取和生命周期时才直接向 `viewer.scene.raw` 添加对象。
