# Viewer 基础

`Viewer` 是 Tellux 的公开 API 组合根，统一通过 `await Viewer.create(container, options?)` 创建。

## 实例结构

```ts
viewer.container            // 挂载容器 HTMLElement
viewer.destroyed            // 是否已销毁
viewer.useDefaultRenderLoop // 是否由 Tellux 接管动画循环
viewer.scene                // globe / environment / overlays / tilesets / models / entities / instances / anchors / sampleHeight* / raw
viewer.camera               // controls / allowUnderground / isFlying / raw / setView / getView / flyTo / cancelFlight
viewer.clock                // currentTime / shouldAnimate / multiplier / tick / on / once / off
viewer.renderer             // backend / resolutionScale / transparent / antialias / samples / raw
viewer.effects              // exposure / toneMapping / bloom / lensFlare / antiAliasing / dithering
viewer.pipeline             // stages / supports / inspect（仅运行时扩展）
viewer.coordinates          // geoToWorld / worldToGeo / geoToScreen / worldToScreen / getLocalToWorldMatrix
viewer.highlight            // outline / overlay / set / get / clear / setHover / getHover
viewer.resources            // 只读快照：baseUrl / dracoDecoderPath
viewer.widgets              // timeline.show / debugPanel.show
```

这些领域引用在 Viewer 存活期内稳定，可安全解构使用。

::: tip 从旧版本升级
从 0.3/0.4 升级到 V2 API 的完整路径对照见 [迁移到 V2 API](./migration-v2.md)；历史 0.2 → 0.3 说明见 [从 0.2 迁移到 0.3](./migration-0.3.md)。
:::

## 创建与首帧里程碑

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl' },
  scene: {
    environment: {
      atmosphere: { show: true },
      lighting: { mode: 'light-source' },
      clouds: { show: false }
    }
  }
})

// 仅承诺首帧合格提交（容器实际宽高 > 0 且完成提交），不等待业务资源加载
await viewer.when('firstRender')
```

`when('firstRender')` 结果可重放，晚到等待会得到同一结果。业务资源请通过各自的 `ready` 或 `whenLoaded()` 显式等待。

## 场景时钟

省略 `clock.currentTime` 时，场景从打开页面时的系统时间开始。要让同一地点在不同日期和时区打开时都有稳定的日照，请指定完整的 UTC 日期和时间。例如上海附近可用 `'2026-03-20T04:00:00Z'`。设置 `shouldAnimate: false` 可停止自动推进。

```ts
const viewer = await Viewer.create(container, {
  clock: {
    currentTime: '2026-09-01T08:00:00Z',
    shouldAnimate: true,
    multiplier: 3600
  },
  widgets: {
    timeline: true
  }
})

viewer.clock.currentTime = new Date()
viewer.clock.shouldAnimate = false

const stop = viewer.clock.on('tick', ({ currentTime, deltaSeconds }) => {
  console.log(currentTime, deltaSeconds)
})

// 幂等退订
stop()
```

Clock 当前自动驱动太阳、月亮、大气方向与时间条控件。负 `multiplier` 表示倒放。Viewer 已在渲染循环中自动调用 `clock.tick()`，应用侧不要重复推进。

## 内置挂件（`widgets`）

初始化传入布尔值仅表达初始可见性；运行时读写 `show` 可随时开关，首次设为 `true` 时按需创建挂载：

```ts
viewer.widgets.timeline.show = true
viewer.widgets.debugPanel.show = true
```

画面、环境、渲染器与时钟初值统一写入对应领域配置（`scene.environment`、`effects`、`renderer`、`clock`），不再重复放入调试面板配置。

## 渲染循环与手动渲染

默认情况下，Tellux 自动接管 `renderer.setAnimationLoop`（`useDefaultRenderLoop = true`）。

接入外部循环时：

```ts
const viewer = await Viewer.create(container, { useDefaultRenderLoop: false })
const first = viewer.when('firstRender')

// 容器已完成非零布局尺寸后手动渲染首帧
viewer.render()
await first

function animate(time: number) {
  viewer.render(time)
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
```

`when('firstRender')` 不会擅自启动循环，请勿将唯一的首次 `render()` 排在 `await viewer.when('firstRender')` 之后。

## Renderer 与 WebGPU 后端

默认使用 Three.js `WebGLRenderer`，也可通过 `renderer.backend: 'webgpu'` 选择实验性的 WebGPU 渲染路径：

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgpu' },
  scene: {
    environment: {
      atmosphere: { show: true },
      lighting: { mode: 'light-source' },
      clouds: { show: false }
    }
  }
})
```

WebGPU 支持目前是实验能力。基础地球、3D Tiles、地形、影像、模型、拾取、大气天空 / 空气透视、星空、Bloom、LensFlare 与 TAA（默认关闭）走 WebGPU 管线；体积云、SMAA、抖动、描边高亮与 `LightingMaskPass` 不可用。显式请求不支持的能力会抛出 `UnsupportedCapabilityError`。

## 事件与显式交互

支持生命周期事件（`preUpdate`、`postUpdate`、`preRender`、`postRender`、`firstRender`、`error`、`destroy`）与零隐式拾取鼠标事件（`click`、`mousemove`）。`on` / `once` 均返回幂等退订函数 `() => void`，`off` 返回 `void`。

```ts
const controller = new AbortController()

viewer.on('click', ({ screenPosition }) => {
  const geo = viewer.pickPosition(screenPosition)
  if (geo !== null) console.log(geo.longitude, geo.latitude, geo.height)
}, { signal: controller.signal })

// 退出时批量取消订阅
controller.abort()
```
