# 相机控制

Tellux 的相机采用 Cesium 风格的视角模型，用 **经纬高 + heading / pitch / roll** 描述姿态，并提供统一的飞行定位、瞬时切换、视角读取与控制器门面。

## 视角模型

所有相机视角都由六个参数描述：

| 参数 | 单位 | 说明 |
| --- | --- | --- |
| `position` | 度 / 米 | 经纬高 `LonLatHeightLike`（元组 `[longitude, latitude, height]` 或对象，**高度必填**）。 |
| `heading` | 度 | 航向角，相对当地正北顺时针，`0` 朝北、`90` 朝东。 |
| `pitch` | 度 | 俯仰角，`0` 水平、`-90` 垂直俯视地面、`+90` 仰视天空。 |
| `roll` | 度 | 翻滚角，通常为 `0`。 |

## 初始视角与控制器

在 `ViewerOptions.camera` 中设置初始视角与控制器参数，与运行时 `viewer.camera` 同构：

```ts
const viewer = await Viewer.create(container, {
  camera: {
    position: [121.4737, 31.2304, 1200],
    heading: 0,
    pitch: -25,
    roll: 0,
    allowUnderground: false,
    projection: { fov: 50, near: 10, far: 1_000_000 }, // 仅初始化可配置
    controls: {
      enabled: true,
      enableDamping: true,
      minPitch: -90,
      maxPitch: 60
    }
  }
})
```

## 飞行定位（`camera.flyTo`）

`viewer.camera.flyTo(...)` 统一支持**位置飞行**与**目标句柄飞行**，返回 `Promise<boolean>`：

- 正常抵达返回 `true`。
- 被用户交互、新飞行覆盖、`setView` 或 `cancelFlight()` 中断返回 `false`。
- 外部 `AbortSignal` 取消或 Viewer 销毁时以 `AbortError` 拒绝。

### 飞向指定视角

```ts
const arrived = await viewer.camera.flyTo({
  position: { latitude: 39.9042, longitude: 116.4074, height: 1500 },
  heading: 45,
  pitch: -30,
  roll: 0,
  duration: 2,
  maximumHeight: 5_000_000,
  signal: controller.signal
})

if (arrived) {
  console.log('已抵达目标视角')
}
```

### 飞向已注册场景句柄

可传入本 Viewer 注册的 `model`、`tileset`、`entity` 或 `anchor` 句柄：

```ts
const model = viewer.scene.models.add({
  type: 'gltf',
  url: 'https://example.com/models/building.glb',
  position: [121.4737, 31.2304, 0]
})
await model.ready

const arrived = await viewer.camera.flyTo(model, {
  distance: 500,
  heading: 30,
  pitch: -35,
  duration: 2
})
```

`flyTo(handle, options)` 的常用参数：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `distance` | 按包围体半径估算 | 相机到目标点的距离（米）。 |
| `heading` | `0` | 相机看向目标时的航向角（度）。 |
| `pitch` | `-30` | 相机看向目标时的俯仰角（度）。 |
| `roll` | `0` | 相机看向目标时的翻滚角（度）。 |
| `duration` | 自动估算 | 飞行持续时间（秒）。 |
| `maximumHeight` | — | 弧线飞行的最高高度（米）。 |
| `easing` | 默认缓动 | 控制时间插值的缓动函数。 |
| `signal` | — | 外部取消信号。 |

旧句柄、跨实例句柄、未就绪或无可用包围体的目标会明确拒绝。

## 瞬时切换与取消

```ts
viewer.camera.setView({
  position: [116.4074, 39.9042, 2000],
  heading: 0,
  pitch: -45,
  roll: 0
})

// 取消进行中的飞行（其 Promise 以 false 结算）
viewer.camera.cancelFlight()
```

## 读取当前视角

```ts
const view = viewer.camera.getView()
// { position: { longitude, latitude, height }, heading, pitch, roll }
```

`getView()` 返回完整的 `CameraView`，可直接回传给 `setView`、`flyTo` 或作为 `ViewerOptions.camera` 初始值。

## 控制器（`camera.controls`）

```ts
const { controls } = viewer.camera
controls.enabled = false      // 禁用用户输入（仍允许程序飞行）
controls.enableDamping = true
controls.minDistance = 50
controls.maxDistance = 50_000_000
controls.minPitch = -90
controls.maxPitch = 60
controls.rotationSpeed = 1
controls.zoomSpeed = 1
```

完整底层控制器实例通过 `viewer.camera.controls.raw` 访问；底层 `THREE.PerspectiveCamera` 通过 `viewer.camera.raw` 访问。
