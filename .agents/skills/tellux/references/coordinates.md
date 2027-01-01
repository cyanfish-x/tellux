# 坐标系、Anchor 与原生 Three.js 对象

使用 `viewer.coordinates` 进行全局坐标转换，使用 `viewer.scene.anchors` 定位原生 Three.js `Object3D` 子树。

## 坐标约定（D2）

| 项目 | 约定 |
| --- | --- |
| 经纬度 | 度（元组顺序 `[longitude, latitude]` 或 `[longitude, latitude, height]`） |
| 高度 | WGS84 椭球高（米），三维输入**必填**（不会补 `0`） |
| 世界坐标 | ECEF（米），原点在地心 |
| 局部参考系（零姿态） | 右手系：**`+X` 东、`+Y` 上、`-Z` 北** |
| heading / pitch / roll | 度；heading 从正北顺时针为正，pitch 抬头为正，roll 右倾为正 |
| `Anchor` 默认光照 | `lighting: 'local'`（保留原生材质与前向光照） |

> 相比旧版对象框架（`+X` 西、`+Z` 北），V2 局部参考系绕 `+Y` 轴翻转了 180°。迁移既有资产和朝向偏移时请核对这一差异。

## `viewer.coordinates`

```ts
const { coordinates } = viewer

// 地理 → ECEF 世界（支持可选 out 参数复用 Vector3）
const world = coordinates.geoToWorld([121.4737, 31.2304, 50])

// ECEF 世界 → 地理
const geo = coordinates.worldToGeo(world)

// 地理 / 世界 → 屏幕 CSS 像素（canvas 左上角为原点；相机背后/视锥外/无视口返回 null）
const sp1 = coordinates.geoToScreen([121.4737, 31.2304, 50])
const sp2 = coordinates.worldToScreen(world)

// 局部到世界变换矩阵（+X 东、+Y 上、-Z 北；支持可选 out 参数复用 Matrix4）
const matrix = coordinates.getLocalToWorldMatrix(
  { longitude: 121.4737, latitude: 31.2304, height: 50 },
  { heading: 45, pitch: 0, roll: 0 }
)
```

`geoToScreen` / `worldToScreen` 默认不做地球或建筑遮挡检测。

## `viewer.scene.anchors` —— 绑定原生 Three.js 对象

`scene.anchors` 管理局部地理参考系；Tellux 负责定位与局部光照层备份/恢复，应用负责自行释放几何体、材质与纹理。

```ts
import * as THREE from 'three'

const anchor = viewer.scene.anchors.add({
  id: 'factory',
  position: [121.4737, 31.2304, 0],
  heading: 0,
  pitch: 0,
  roll: 0,
  scale: 1,
  lighting: 'local' // 默认 'local'；也可显式设为 'globe'
})

const box = new THREE.Mesh(
  new THREE.BoxGeometry(10, 10, 10),
  new THREE.MeshBasicMaterial({ color: '#ff5500' })
)
box.position.set(20, 5, 0)

// bind 返回 Anchor 本身，支持链式调用；对象已有其他父级时整批抛错
anchor.bind(box)

// 局部 / 世界 / 地理互转（嵌套子对象请先 getWorldPosition）
const worldPos = anchor.localToWorld(box.position)
const geoPos = anchor.localToGeo(box.position)
const localPos = anchor.worldToLocal(worldPos)

// 解绑与移除（不释放应用持有的 geometry / material / texture）
anchor.unbind(box)
anchor.remove()
box.geometry.dispose()
box.material.dispose()
```

### 精度与光照边界

- 对外 `matrixWorld` 与 `getWorldPosition` 保持 ECEF 米。直接将 6.37e6 米级坐标写入 Float32 会损失约 0.12 米以上精度；大规模实例化或自定义 Shader 请使用 `tellux/three` 提供的 RTC 工具（`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`、`createRTCPositionPipeline`）。
- WebGPU 后端无 `LightingMaskPass`，在 `post-process` 光照模式下不承诺与 WebGL 等价的按像素局部光照隔离。

## 高级互操作子入口 `tellux/three`

以下工具从 `tellux/three` 导入：

- 控制器：`TelluxGlobeControls`
- RTC：`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`
- 位置管线：`PositionPipeline`、`createRTCPositionPipeline`、`createRTCPositionStage`、`hasTelluxPositionPipeline`
- HISM 与风摆材质：`HismCluster`、`HismPickMarker`、`createInstancedVegetationPipeline`、`createWindSwayLeavesMaterial`、`createWindSwayStage`、`createWindSwayUniforms`
