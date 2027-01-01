# 核心 API：Viewer / 相机 / 图层 / 地形 / 3D Tiles / 模型 / 实体 / 实例

本文件覆盖 Tellux V2 的高频应用用法。示例代码使用占位域名 `example.com`。

## 初始化 Viewer

所有托管门面类均不可公开 `new`，统一使用 `await Viewer.create(container, options?)`。

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('viewer', {
  renderer: { backend: 'webgl', resolutionScale: 1 },
  resources: {
    baseUrl: '/tellux-assets/',
    dracoDecoderPath: '/draco/'
  },
  scene: {
    globe: {
      tileLoading: { errorTarget: 1, imageryResolution: 256, enableTileSplitting: true },
      terrain: {
        type: 'cesium-ion',
        assetId: 1,
        apiToken: import.meta.env.VITE_CESIUM_ION_TOKEN
      }
    },
    environment: {
      atmosphere: { show: true },
      lighting: { mode: 'light-source' },
      clouds: { show: false }
    },
    overlays: [
      {
        id: 'base',
        name: '基础影像',
        source: {
          type: 'xyz',
          url: 'https://example.com/imagery/{z}/{y}/{x}',
          levels: 19
        }
      }
    ]
  },
  camera: {
    position: { longitude: 121.4737, latitude: 31.2304, height: 1200 },
    pitch: -25,
    controls: { enabled: true }
  },
  clock: {
    currentTime: new Date('2026-09-01T04:00:00Z'),
    shouldAnimate: false
  },
  widgets: {
    timeline: false,
    debugPanel: false
  }
})

// 仅承诺首帧合格提交，不代表地形/模型等业务资源已加载完
await viewer.when('firstRender')
```

### WebGPU 初始化

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgpu' },
  scene: {
    environment: {
      atmosphere: { show: true },
      clouds: { show: false } // WebGPU 下不支持体积云
    }
  }
})
```

### 实例结构总览

```ts
viewer.container            // 挂载容器 HTMLElement
viewer.destroyed            // 是否已销毁
viewer.useDefaultRenderLoop // 默认 true；设为 false 接管渲染循环
viewer.scene                // globe / environment / overlays / tilesets / models / entities / instances / anchors / sampleHeight* / raw
viewer.camera               // controls / allowUnderground / isFlying / raw / setView / getView / flyTo / cancelFlight
viewer.clock                // currentTime / shouldAnimate / multiplier / tick / on / once / off
viewer.renderer             // backend / resolutionScale / transparent / antialias / samples / raw
viewer.effects              // exposure / toneMapping / bloom / lensFlare / antiAliasing / dithering
viewer.pipeline             // stages / supports / inspect
viewer.coordinates          // geoToWorld / worldToGeo / geoToScreen / worldToScreen / getLocalToWorldMatrix
viewer.highlight            // outline / overlay / set / get / clear / setHover / getHover
viewer.resources            // 只读快照：baseUrl / dracoDecoderPath
viewer.widgets              // timeline.show / debugPanel.show
```

### 场景时钟与挂件

```ts
const stopTick = viewer.clock.on('tick', ({ currentTime, deltaSeconds, simulationDeltaSeconds }) => {
  // 驱动业务轨迹或时间状态；引擎已在循环内调用 tick，应用勿重复调用
})

viewer.clock.currentTime = new Date('2026-09-01T08:00:00Z')
viewer.clock.shouldAnimate = true
viewer.clock.multiplier = 60

// 动态开关内置挂件（首次设为 true 时按需创建挂载）
viewer.widgets.timeline.show = true
viewer.widgets.debugPanel.show = true

// 退订（幂等）
stopTick()
```

## 相机与控制器

视角使用平铺 `{ position, heading, pitch, roll }`，角度均为度，高度为椭球高（米，三维输入必填）。

```ts
const { camera } = viewer

// 瞬时切换
camera.setView({
  position: [116.4074, 39.9042, 2000],
  heading: 0,
  pitch: -45,
  roll: 0
})

// 读取当前视角
const view = camera.getView()

// 飞行到视角配置：正常抵达返回 true，被用户/新飞行/setView/cancelFlight 中断返回 false
const arrived = await camera.flyTo({
  position: { latitude: 39.9042, longitude: 116.4074, height: 1500 },
  heading: 45,
  pitch: -30,
  roll: 0,
  duration: 2,
  maximumHeight: 5_000_000
})

// 飞行到已注册句柄（model / tileset / entity / anchor）
const model = viewer.scene.models.add({
  type: 'gltf',
  url: 'https://example.com/models/building.glb',
  position: [121.4737, 31.2304, 0]
})
await model.ready
await camera.flyTo(model, { distance: 500, pitch: -35, duration: 2 })

// 取消飞行 / 控制交互
camera.cancelFlight()
camera.controls.enabled = false
camera.controls.minPitch = -90
camera.controls.maxPitch = 45
```

`signal` 取消或销毁时 `flyTo` 以 `AbortError` 拒绝。

## 影像与矢量叠加图层（`scene.overlays`）

所有场景集合遵循统一契约：`size`、`add`、`get(id)`（无则返回 `null`）、`has(id)`、`list()`、`remove(idOrHandle)`、`removeAll()` 以及 `Iterable`。

```ts
const { overlays } = viewer.scene

const base = overlays.add({
  id: 'base',
  name: 'XYZ 底图',
  source: { type: 'xyz', url: 'https://example.com/imagery/{z}/{x}/{y}.png', levels: 19 }
})

overlays.add({
  id: 'districts',
  source: { type: 'geojson', url: 'https://example.com/districts.geojson', resolution: 1024 },
  style: { fill: 'rgba(20,184,166,0.14)', stroke: '#ff0000', strokeWidth: 3 }
})

base.moveTo(0)
base.show = false
base.remove()
```

支持 `xyz`、`wms`、`wmts`、`mvt`、`geojson`、`cesium-ion` 六类数据源。

## 地球与地形（`scene.globe`）

```ts
const { globe } = viewer.scene
globe.show = true
globe.opacity = 1
globe.material.roughness = 0.8
globe.material.metalness = 0
globe.material.useRoughnessMap = false

// 裸球瓦片加载参数（与 terrain.tileLoading 同构）
globe.tileLoading.errorTarget = 1
globe.tileLoading.imageryResolution = 512
globe.tileLoading.enableTileSplitting = true

// 唯一地形源
const { terrain } = globe
terrain.set({ type: 'url', url: 'https://example.com/terrain/layer.json' })
await terrain.whenLoaded()

const stopErr = terrain.on('loaderror', (e) => console.error(e.url, e.error))
stopErr()
terrain.clear()
```

## 3D Tiles（`scene.tilesets`）

```ts
const city = viewer.scene.tilesets.add({
  id: 'city',
  source: { type: 'url', url: 'https://example.com/city/tileset.json' },
  creasedNormals: true,
  tileLoading: { errorTarget: 8, loadSiblings: true }
})

await city.ready
await viewer.camera.flyTo(city, { distance: 1200, pitch: -35 })

// 点云着色
const pc = viewer.scene.tilesets.add({
  source: { type: 'cesium-ion', apiToken, assetId: 43978 },
  pointCloudShading: { attenuation: true, eyeDomeLighting: true, maximumAttenuation: 8 }
})
```

## 模型（`scene.models`）

```ts
const model = viewer.scene.models.add({
  id: 'turbine',
  type: 'gltf',
  url: 'https://example.com/models/wind-turbine.glb',
  position: { longitude: 121.4737, latitude: 31.2304, height: 0 },
  heading: 180,
  scale: 1,
  materialMode: 'preserve',
  lighting: 'local', // preserve 时默认即为 local
  animate: true,
  animationChannel: 0
})

await model.ready
model.playAnimation(1)
model.pauseAnimation()
model.stopAnimation()
model.show = false
model.remove()
```

需要贴合地形时先用 `viewer.scene.sampleHeight([lon, lat])` 查询高度（注意无数据返回 `null`，`0` 为有效高度）。

## 实体（`scene.entities`）

```ts
// 初始化可通过 scene.entities: { transparency: { mode: 'auto' }, items: [...] } 传入
const station = viewer.scene.entities.add({
  id: 'station',
  position: [121.4737, 31.2304, 50],
  point: { pixelSize: 12, color: '#ffd166' },
  symbol: {
    text: { text: '陆家嘴', color: '#ffffff' },
    anchor: 'bottom'
  },
  properties: { kind: 'poi' }
})

if (station.point) station.point.color = '#00ff88'

viewer.scene.entities.add({
  polyline: {
    positions: [[121.46, 31.23], [121.48, 31.24]],
    width: 6,
    color: '#f472b6',
    clamp: true // 贴地仅 WebGL
  }
})
```

## 大规模实例化（`scene.instances`）

`scene.instances.add` 支持简化 glTF 来源（`source: { type: 'gltf', url }`）或高级多原型 `archetypes`（两者互斥）。

```ts
import { createWindSwayLeavesMaterial } from 'tellux/three'

const forest = viewer.scene.instances.add({
  id: 'forest',
  source: { type: 'gltf', url: 'https://example.com/models/tree.glb' },
  instances: [
    { coordinates: [121.47, 31.23, 0], scale: 1.2, archetype: 0 }
  ]
})

await forest.ready
console.log(forest.instanceCount, forest.visibleInstanceCount)
const stats = viewer.scene.instances.getRuntimeStats()
```

## 手动渲染循环

```ts
const viewer = await Viewer.create(container, { useDefaultRenderLoop: false })
const first = viewer.when('firstRender')
viewer.render() // 容器必须已完成非零尺寸布局
await first

function animate(time: number) {
  viewer.render(time)
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
```

需要修改像素比时使用 `viewer.renderer.resolutionScale = 1.5`，不要直接调用 `viewer.renderer.raw.setPixelRatio()`。
