# Tellux 公共 API 最终设计方案（V1 归档）

> **历史提案**。下文的 0.5 定位和冻结用语保留原始讨论语境，未批准为发布计划。后续评审与修订见 [V2](../proposals/tellux-api-design-v2.md)，继续工作请读[交接文档](../proposals/tellux-api-handoff.md)。

**0.5 API 稳定化设计基线** · 2026-12-21

本方案用于 Tellux 公共 API 重构、文档编写和接口冻结。稳定化窗口内允许必要的破坏性调整，收敛后以兼容性扩展为主。

> 本文描述目标 API。示例用于设计评审，部分接口尚未实现，不能直接按当前 0.4.1 版本运行。已确定的领域边界与仍需细化的契约见[设计冻结范围](#freeze)。

**快速查阅**　[完整结构树](#api-tree) · [初始化](#viewer) · [渲染与自定义管线](#rendering) · [完整应用示例](#example) · [迁移对照](#migration) · [API 速览](#quick-reference)

## 目录

- [一、设计理念](#principles)
- [二、最终顶层结构](#overview)
- [三、完整 API 结构树](#api-tree)
- [四、Viewer 初始化](#viewer)
- [五、Scene 场景](#scene)
- [六、Globe 地球与地形](#globe)
- [七、Environment 自然环境](#environment)
- [八、Overlays、Tilesets、Models](#layers)
- [九、Entities 地理实体](#entities)
- [十、Instances 批量实例化](#instances)
- [十一、Anchors 地理锚点](#anchors)
- [十二、Coordinates 坐标体系](#coordinates)
- [十三、Camera 相机系统](#camera)
- [十四、Clock 时间系统](#clock)
- [十五、Renderer、Effects、Pipeline](#rendering)
- [十六、Pick 与 Highlight](#picking)
- [十七、空间高度采样](#sampling)
- [十八、生命周期与统一事件](#lifecycle)
- [十九、原生对象与资源所有权](#ownership)
- [二十、公共包入口与类型设计](#exports)
- [二十一、全库统一规范](#conventions)
- [二十二、完整应用开发体验](#example)
- [二十三、当前版本到目标版本的变更对照](#migration)
- [二十四、API 固化与演进机制](#safeguards)
- [二十五、设计冻结范围](#freeze)
- [最终总结](#quick-reference)

---

<a id="principles"></a>

## 一、设计理念

Tellux 定位为一个基于 Three.js、面向地理空间应用开发者的现代 3D 地球引擎。

重点保证三个层次的开发体验。

| 开发者 | 开发体验 |
|---|---|
| GIS 应用开发者 | 通过声明式配置和领域 API 完成绝大多数业务开发 |
| Three.js 开发者 | 通过 Anchor 接入已有的 Three.js 对象、场景和生态 |
| 图形开发者 | 通过 Pipeline 扩展渲染阶段，自定义视觉效果与渲染逻辑 |

核心原则：

1. **领域驱动**：按照用户理解的功能领域组织 API。
2. **初始化与运行时同构**：相同配置采用相同的访问路径。
3. **开箱即用**：默认配置提供完整可用的地球画面。
4. **渐进式扩展**：普通用户无需理解底层实现，高级用户拥有明确的扩展入口。
5. **单一权威入口**：每项能力只保留一个正式访问路径。
6. **显式空间语义**：坐标空间、单位、资源归属和异步行为清晰明确。
7. **稳定的抽象边界**：内部算法、依赖库与渲染实现可以独立演进。

---

<a id="overview"></a>

## 二、最终顶层结构

Tellux 最终提供八个核心领域对象。

| 领域 | 职责 | 面向用户 |
|---|---|---|
| `scene` | 场景内容、地球与自然环境 | 全部 |
| `camera` | 相机视角与用户操控 | 全部 |
| `clock` | 场景时间与时间推进 | 全部 |
| `renderer` | 渲染器与基础渲染配置 | 全部 |
| `effects` | 内置画面效果 | 全部 |
| `coordinates` | 地理、世界、屏幕坐标转换 | 全部 |
| `highlight` | 对象高亮与视觉反馈 | 全部 |
| `pipeline` | 自定义渲染管线扩展 | 高级开发者 |

```ts
const viewer = await Viewer.create(container)

const {
  scene,
  camera,
  clock,
  renderer,
  effects,
  coordinates,
  highlight,
  pipeline
} = viewer
```

所有领域对象在 Viewer 生命周期内保持稳定引用，允许解构、缓存以及跨业务模块传递。

其中 `pipeline` 和 `coordinates` 仅作为运行时能力提供，不进入初始化配置。

---

<a id="api-tree"></a>

## 三、完整 API 结构树

```text
Viewer
│
├── create(container, options)              异步创建
│
├── container                               容器
├── useDefaultRenderLoop                    默认渲染循环
├── destroyed                               销毁状态
│
├── scene                                   场景
│   │
│   ├── globe                               地球
│   │   ├── show
│   │   ├── opacity
│   │   ├── ellipsoid
│   │   │
│   │   ├── material                        地表材质
│   │   │   ├── roughness
│   │   │   ├── metalness
│   │   │   └── useRoughnessMap
│   │   │
│   │   ├── terrain                         地形
│   │   │   ├── current
│   │   │   ├── isLoading
│   │   │   ├── isLoaded
│   │   │   ├── loadProgress
│   │   │   ├── set()
│   │   │   ├── clear()
│   │   │   ├── whenIdle()
│   │   │   └── on() / once() / off()
│   │   │
│   │   └── raw
│   │
│   ├── environment                         自然环境
│   │   │
│   │   ├── atmosphere                      大气
│   │   │   ├── show
│   │   │   ├── scattering
│   │   │   └── shadow
│   │   │
│   │   ├── sky                             天空
│   │   │   ├── show
│   │   │   ├── sun
│   │   │   ├── moon
│   │   │   └── stars
│   │   │
│   │   ├── lighting                        光照
│   │   │   ├── mode
│   │   │   ├── sun
│   │   │   ├── sky
│   │   │   ├── ambient
│   │   │   ├── night
│   │   │   └── photometric
│   │   │
│   │   ├── clouds                          云
│   │   │   ├── show
│   │   │   ├── quality
│   │   │   ├── coverage
│   │   │   ├── speed
│   │   │   ├── lightShafts
│   │   │   ├── layer
│   │   │   ├── look
│   │   │   └── shadow
│   │   │
│   │   └── fog                             未来扩展
│   │
│   ├── overlays                            影像与矢量叠加集合
│   ├── tilesets                            3D Tiles 集合
│   ├── models                              模型集合
│   ├── entities                            地理实体集合
│   ├── instances                           批量实例集合
│   ├── anchors                             地理锚点集合
│   │
│   ├── sampleHeight()                      同步高度采样
│   ├── sampleHeightMostDetailed()          异步高精度采样
│   │
│   └── raw                                 THREE.Scene
│
├── camera                                  相机
│   │
│   ├── controls                            相机操控
│   │   ├── enabled
│   │   ├── enableDamping
│   │   ├── dampingFactor
│   │   ├── minDistance
│   │   ├── maxDistance
│   │   ├── minPitch
│   │   ├── maxPitch
│   │   ├── rotationSpeed
│   │   ├── zoomSpeed
│   │   └── raw
│   │
│   ├── allowUnderground
│   ├── isFlying
│   ├── setView()
│   ├── getView()
│   ├── flyTo()
│   ├── cancelFlight()
│   └── raw                                 THREE.PerspectiveCamera
│
├── clock                                   时间
│   ├── currentTime
│   ├── shouldAnimate
│   ├── multiplier
│   ├── tick()
│   └── on() / once() / off()
│
├── renderer                                渲染器
│   ├── backend
│   ├── resolutionScale
│   ├── transparent
│   ├── antialias
│   ├── samples
│   └── raw                                 Three.js Renderer
│
├── effects                                 内置画面效果
│   │
│   ├── exposure                            曝光
│   │   ├── mode
│   │   ├── value
│   │   ├── current
│   │   ├── min
│   │   ├── max
│   │   └── speed
│   │
│   ├── toneMapping                         色调映射
│   │   ├── enabled
│   │   └── mode
│   │
│   ├── bloom                               泛光
│   │   ├── enabled
│   │   ├── intensity
│   │   ├── radius
│   │   ├── luminanceThreshold
│   │   └── luminanceSmoothing
│   │
│   ├── lensFlare                           镜头光晕
│   │   ├── enabled
│   │   ├── intensity
│   │   ├── quality
│   │   └── threshold
│   │
│   ├── antiAliasing                        后处理抗锯齿
│   │   └── mode
│   │
│   └── dithering                           抖动
│       └── enabled
│
├── coordinates                             坐标转换
│   ├── geoToWorld()
│   ├── worldToGeo()
│   ├── geoToScreen()
│   ├── worldToScreen()
│   └── getLocalToWorldMatrix()
│
├── highlight                               高亮
│   │
│   ├── outline                             描边
│   │   ├── enabled
│   │   ├── color
│   │   ├── hiddenColor
│   │   ├── edgeStrength
│   │   └── xray
│   │
│   ├── overlay                             叠加高亮
│   │   ├── enabled
│   │   ├── color
│   │   ├── opacity
│   │   ├── hoverColor
│   │   └── hoverOpacity
│   │
│   ├── set()
│   ├── get()
│   ├── clear()
│   ├── setHover()
│   └── getHover()
│
├── pipeline                                高级渲染管线
│   │
│   ├── stages                              自定义阶段集合
│   │   ├── size
│   │   ├── add()
│   │   ├── get()
│   │   ├── has()
│   │   ├── list()
│   │   ├── remove()
│   │   └── removeAll()
│   │
│   └── inspect()                           查看逻辑管线
│
├── pick()                                  拾取最佳命中
├── pickAll()                               拾取全部命中
├── pickPosition()                          拾取地理位置
│
├── on()                                    注册事件
├── once()                                  单次事件
├── off()                                   移除事件
├── when()                                  等待生命周期里程碑
│
├── render()                                手动渲染
├── resize()                                更新尺寸
└── destroy()                               销毁
```

这棵树是目标公开结构。标注为未来扩展的功能暂不纳入首版实现要求。

---

<a id="viewer"></a>

## 四、Viewer 初始化

### 4.1 最小使用方式

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('container')
```

统一异步工厂创建，默认启动渲染循环。

创建成功时，Viewer 已经完成必要初始化，可以安全操作。

```ts
await viewer.when('load')
```

等待首次可用画面绘制完成。

### 4.2 初始化配置结构

```ts
interface ViewerOptions {
  scene?: SceneOptions
  camera?: CameraOptions
  clock?: ClockOptions
  renderer?: RendererOptions
  effects?: EffectsOptions
  highlight?: HighlightOptions

  resources?: ResourceOptions
  widgets?: WidgetOptions

  useDefaultRenderLoop?: boolean
}
```

| 领域 | 初始化 | 运行时 |
|---|:---:|:---:|
| scene | ✓ | ✓ |
| camera | ✓ | ✓ |
| clock | ✓ | ✓ |
| renderer | ✓ | ✓ |
| effects | ✓ | ✓ |
| highlight | ✓ | ✓ |
| coordinates | — | ✓ |
| pipeline | — | ✓ |

资源路径与 Widgets 配置继续作为宿主初始化能力保留，具体运行时入口另行确定。

### 4.3 完整初始化示例

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('container', {
  useDefaultRenderLoop: true,

  resources: {
    baseUrl: '/tellux/',
    dracoDecoderPath: '/draco/'
  },

  scene: {
    globe: {
      show: true,
      opacity: 1,

      terrain: {
        type: 'url',
        url: '/terrain/'
      },

      material: {
        roughness: 1,
        metalness: 0
      }
    },

    environment: {
      atmosphere: {
        show: true,

        scattering: {
          intensity: 1,
          horizonBlend: true
        }
      },

      sky: {
        show: true,

        sun: {
          show: true
        },

        moon: {
          show: true
        },

        stars: {
          show: true,
          intensity: 1
        }
      },

      lighting: {
        mode: 'post-process',

        sun: {
          enabled: true,
          intensity: 1
        },

        night: {
          enabled: true
        }
      },

      clouds: {
        show: true,
        quality: 'high',
        coverage: 0.5,
        speed: 1,

        layer: {
          altitude: 2000,
          height: 3000
        }
      }
    },

    overlays: [
      {
        id: 'satellite',

        source: {
          type: 'xyz',
          url: '/imagery/{z}/{x}/{y}.png'
        }
      }
    ],

    tilesets: [
      {
        id: 'city',

        source: {
          type: 'url',
          url: '/city/tileset.json'
        }
      }
    ],

    models: [
      {
        id: 'building',

        source: {
          type: 'gltf',
          url: '/building.glb'
        },

        position: [116.391, 39.907, 0],
        heading: 30
      }
    ]
  },

  camera: {
    position: [116.391, 39.907, 5000],

    heading: 0,
    pitch: -45,
    roll: 0,

    allowUnderground: false,

    controls: {
      enabled: true,
      enableDamping: true,
      dampingFactor: 0.1,
      minDistance: 10,
      maxDistance: 20000000
    }
  },

  clock: {
    currentTime: new Date(),
    shouldAnimate: true,
    multiplier: 1
  },

  renderer: {
    backend: 'webgl',
    antialias: true,
    resolutionScale: 1
  },

  effects: {
    exposure: {
      mode: 'manual',
      value: 5
    },

    toneMapping: {
      mode: 'agx'
    },

    bloom: {
      intensity: 0.5
    },

    lensFlare: true,

    antiAliasing: {
      mode: 'smaa'
    }
  },

  highlight: {
    outline: {
      enabled: true,
      color: '#00ffff',
      edgeStrength: 3
    },

    overlay: {
      enabled: true,
      color: '#00ffff',
      opacity: 0.5
    }
  }
})
```

初始化无需了解 Pipeline、Stage、Pass、RenderTarget 等高级渲染概念。

---

<a id="scene"></a>

## 五、Scene 场景

### 5.1 场景领域划分

```ts
const { scene } = viewer
```

```text
scene
├── globe                  地球及其表面
├── environment            自然环境
├── overlays               影像、矢量叠加
├── tilesets               瓦片化空间数据
├── models                 独立模型
├── entities               地理实体
├── instances              批量实例
├── anchors                Three.js 地理锚点
├── sampleHeight()
├── sampleHeightMostDetailed()
└── raw
```

不引入额外的 `layers` 或 `objects` 集合。

### 5.2 六个标准集合

所有场景集合遵循统一契约。

```ts
interface Collection<T, TOptions> {
  readonly size: number

  add(options: TOptions): T

  get(id: string): T | null

  has(id: string): boolean

  list(): T[]

  remove(target: string | T): boolean

  removeAll(): void

  [Symbol.iterator](): Iterator<T>
}
```

使用方式：

```ts
scene.overlays.add(options)
scene.tilesets.add(options)
scene.models.add(options)
scene.entities.add(options)
scene.instances.add(options)
scene.anchors.add(options)
```

```ts
const model = scene.models.get('building')

scene.models.has('building')

scene.models.size

scene.models.list()

scene.models.remove('building')

scene.models.removeAll()
```

支持直接遍历。

```ts
for (const model of scene.models) {
  model.show = false
}
```

#### 统一行为契约

- ID 可选，缺省时自动生成。
- 同一集合内禁止重复 ID。
- 查询未命中返回 `null`。
- `list()` 返回集合快照。
- `remove()` 返回是否成功移除。
- 重复删除安全。
- 不允许其他 Viewer 或其他集合的句柄误操作当前资源。
- 已经移除的旧句柄不得影响后来创建的同 ID 对象。

### 5.3 统一资源句柄

```ts
interface ResourceHandle {
  readonly id: string
  readonly removed: boolean

  show: boolean

  remove(): boolean
}
```

异步加载资源额外提供：

```ts
interface Loadable<T> {
  readonly ready: Promise<T>

  readonly status:
    | 'loading'
    | 'ready'
    | 'error'
    | 'removed'

  readonly error: Error | null
}
```

流式资源额外提供：

```ts
interface StreamingResource {
  readonly isLoading: boolean

  whenIdle(options?: {
    signal?: AbortSignal
  }): Promise<void>
}
```

---

<a id="globe"></a>

## 六、Globe 地球与地形

```ts
const { globe } = viewer.scene
```

### 基础控制

```ts
globe.show = true

globe.opacity = 0.5

globe.material.roughness = 0.8
```

### 地形

```ts
const { terrain } = globe
```

```ts
terrain.set({
  type: 'url',
  url: '/terrain/'
})
```

```ts
terrain.set({
  type: 'cesium-ion',
  assetId: 1,
  apiToken: token
})
```

```ts
terrain.set({
  type: 'tianditu',
  apiToken: token
})
```

加载状态：

```ts
terrain.current
terrain.isLoading
terrain.isLoaded
terrain.loadProgress
```

加载事件：

```ts
terrain.on('loadstart', event => {
  console.log(event.loadProgress)
})

terrain.on('loadend', event => {
  console.log('当前视角地形加载完成')
})

terrain.on('loaderror', event => {
  console.error(event.error)
})
```

等待当前视角加载完成：

```ts
await terrain.whenIdle()
```

清除地形：

```ts
terrain.clear()
```

地形属于单例资源，使用 `set()` 和 `clear()`，不引入集合操作。

---

<a id="environment"></a>

## 七、Environment 自然环境

```ts
const { environment } = viewer.scene
```

### 7.1 Atmosphere 大气

```ts
environment.atmosphere.show = true

environment.atmosphere.scattering.intensity = 1.2

environment.atmosphere.scattering.horizonBlend = true
```

### 7.2 Sky 天空

```ts
environment.sky.show = true

environment.sky.sun.show = true

environment.sky.moon.show = true

environment.sky.stars.show = true

environment.sky.stars.intensity = 1.5
```

### 7.3 Lighting 光照

```ts
environment.lighting.mode = 'post-process'

environment.lighting.sun.intensity = 1.2

environment.lighting.sky.intensity = 0.8

environment.lighting.night.enabled = true
```

区分天体显示和天体光照。

```ts
environment.sky.sun.show = false
```

控制太阳是否可见。

```ts
environment.lighting.sun.enabled = false
```

控制太阳是否参与光照。

### 7.4 Clouds 云

```ts
const { clouds } = environment

clouds.show = true

clouds.quality = 'high'

clouds.coverage = 0.6

clouds.speed = 2

clouds.layer.altitude = 2000

clouds.layer.height = 3000

clouds.look.detail = true

clouds.shadow.quality = 'high'
```

---

<a id="layers"></a>

## 八、Overlays、Tilesets、Models

具有独立数据来源的资源采用统一的数据源结构。

```ts
{
  id: 'resource-id',

  show: true,

  source: {
    type: '...'
  }

  // 资源自身配置
}
```

### 8.1 Overlays

```ts
const imagery = scene.overlays.add({
  id: 'satellite',

  source: {
    type: 'xyz',
    url: '/imagery/{z}/{x}/{y}.png'
  }
})
```

```ts
imagery.show = false

imagery.moveTo(0)

imagery.remove()
```

支持 XYZ、WMTS、WMS、GeoJSON、MVT 等数据来源。

### 8.2 Tilesets

```ts
const city = scene.tilesets.add({
  id: 'city',

  source: {
    type: 'url',
    url: '/city/tileset.json'
  },

  tileLoading: {
    errorTarget: 8
  }
})
```

```ts
await city.ready

await camera.flyTo(city)

await city.whenIdle()
```

- `ready` 表示根数据及必要初始化完成。
- `whenIdle()` 表示当前视角的流式加载队列空闲。

### 8.3 Models

```ts
const model = scene.models.add({
  id: 'car',

  source: {
    type: 'gltf',
    url: '/models/car.glb'
  },

  position: [116.391, 39.907, 0],

  heading: 90,
  pitch: 0,
  roll: 0,

  scale: 1,

  materialMode: 'preserve',
  lighting: 'local'
})
```

```ts
await model.ready

model.position = [116.392, 39.908, 0]

model.heading = 180

model.scale = 2

model.show = false
```

动画：

```ts
model.playAnimation(0)

model.pauseAnimation()

model.stopAnimation()
```

Tellux 负责通过 Models 加载的资源、动画、材质适配及生命周期管理。

---

<a id="entities"></a>

## 九、Entities 地理实体

实体系统面向 GIS 业务开发者。

### 9.1 点与标注

```ts
const station = scene.entities.add({
  id: 'station',

  position: [116.391, 39.907, 50],

  point: {
    pixelSize: 12,
    color: '#ff5500',

    outline: {
      color: '#ffffff',
      width: 2
    }
  },

  symbol: {
    text: {
      text: '监测站',
      fontSize: 16,
      color: '#ffffff'
    },

    pixelOffset: [0, -24]
  },

  properties: {
    temperature: 26.5
  }
})
```

```ts
station.position = [116.392, 39.908, 50]

station.point!.color = '#00ff00'

station.symbol!.text!.text = '监测站 A'

station.show = false
```

### 9.2 折线

```ts
const route = scene.entities.add({
  id: 'route',

  polyline: {
    positions: [
      [116.391, 39.907, 0],
      [116.395, 39.910, 0]
    ],

    clamp: true,
    width: 4,
    color: '#00aaff'
  }
})
```

目标能力：

```ts
route.polyline!.color = '#ff5500'
```

### 9.3 多边形

```ts
const area = scene.entities.add({
  id: 'area',

  polygon: {
    positions: [
      [116.391, 39.907, 0],
      [116.395, 39.910, 0],
      [116.400, 39.907, 0]
    ],

    clamp: true,
    color: '#00aaff',
    opacity: 0.5
  }
})
```

实体内部的 `symbol`、高度模式、贴地宽度单位及运行时图形句柄尚需专项确认，本版暂时保留已有字段表达，避免提前引入未经论证的变更。

---

<a id="instances"></a>

## 十、Instances 批量实例化

对外采用 `instances`，HISM 作为内部实现技术。

```ts
const forest = scene.instances.add({
  id: 'forest',

  source: {
    type: 'gltf',
    url: '/models/tree.glb'
  },

  instances: [
    {
      position: [116.391, 39.907, 0],
      heading: 30,
      scale: 1.2
    },
    {
      position: [116.392, 39.908, 0],
      heading: 90,
      scale: 0.8
    }
  ]
})
```

```ts
forest.show = false

forest.instanceCount

forest.visibleInstanceCount
```

统计：

```ts
const stats = scene.instances.getRuntimeStats()
```

保留已有的原型、多部件模型、LOD、空间聚类、逐实例拾取等高级能力。

上面的 glTF 简化入口是目标设计，具体需要与当前 `archetypes` 高级输入契约统一。

---

<a id="anchors"></a>

## 十一、Anchors 地理锚点

Anchor 是 Tellux 面向 Three.js 开发者的重要核心能力。

它负责地理定位、局部坐标系及空间变换，用户继续管理原生 Three.js 对象。

### 11.1 完整结构

```text
Anchor
├── id
├── position
├── heading
├── pitch
├── roll
├── scale
├── show
├── removed
│
├── bind()
├── unbind()
├── unbindAll()
│
├── geoToLocal()
├── localToGeo()
├── worldToLocal()
├── localToWorld()
│
├── remove()
└── raw                       THREE.Group
```

### 11.2 创建锚点

```ts
const factory = scene.anchors.add({
  id: 'factory',

  position: [116.391, 39.907, 0],

  heading: 30,
  pitch: 0,
  roll: 0,

  scale: 1
})
```

### 11.3 绑定 Three.js 对象

```ts
import * as THREE from 'three'

const mesh = new THREE.Mesh(
  new THREE.BoxGeometry(100, 100, 100),
  new THREE.MeshStandardMaterial({
    color: '#ff5500'
  })
)

mesh.position.y = 50

factory.bind(mesh)
```

支持批量绑定：

```ts
factory.bind(buildings, machines, pipelines, lights)
```

支持链式调用：

```ts
const park = scene.anchors
  .add({
    position: [116.391, 39.907, 0]
  })
  .bind(ground, trees, vehicles)
```

### 11.4 保留原生开发体验

```ts
buildings.position.set(100, 0, 50)

machines.rotation.y += 0.1

lights.position.set(0, 100, 0)

mesh.material.color.set('#00ff00')
```

局部对象使用符合 Three.js 习惯的坐标框架，保持 `+Y` 向上、单位为米。

### 11.5 整体地理变换

```ts
factory.position = [121.473, 31.230, 0]

factory.heading = 90

factory.scale = 2

factory.show = false
```

### 11.6 解除绑定

```ts
factory.unbind(mesh)

factory.unbindAll()

factory.remove()
```

### 11.7 资源所有权

| 操作 | 契约 |
|---|---|
| `bind()` | 保留对象局部变换 |
| 重复绑定 | 幂等 |
| 已有其他父节点 | 默认拒绝隐式重新挂载 |
| `unbind()` | 解除空间绑定 |
| `remove()` | 移除锚点及其绑定关系 |
| `viewer.destroy()` | 清理锚点管理的资源 |
| 外部几何、材质、纹理 | 由应用负责释放 |

#### 三种接入方式

| 用户需求 | 推荐 API |
|---|---|
| 加载并管理模型资源 | `scene.models.add()` |
| 将已有 Three.js 对象放到地球上 | `scene.anchors.add().bind()` |
| 操作完全自主的底层场景 | `scene.raw.add()` |

---

<a id="coordinates"></a>

## 十二、Coordinates 坐标体系

采用显式来源与目标空间命名。

### 12.1 四种坐标空间

| 坐标空间 | 简称 | 数据类型 |
|---|---|---|
| 地理坐标 | `geo` | `LonLatHeight` |
| 世界坐标 | `world` | `THREE.Vector3` |
| 局部坐标 | `local` | `THREE.Vector3` |
| 屏幕坐标 | `screen` | `ScreenPosition` |

```text
                      Geographic
                         经纬高
                       ↙   ↕   ↘
                  Local ↔ World → Screen
                  局部     世界     屏幕
```

### 12.2 全局坐标转换

```ts
const { coordinates } = viewer

const position = [116.391, 39.907, 100] as const

const world = coordinates.geoToWorld(position)

const geo = coordinates.worldToGeo(world)

const screen = coordinates.geoToScreen(position)

const screen2 = coordinates.worldToScreen(world)
```

支持普通对象：

```ts
coordinates.geoToWorld({
  longitude: 116.391,
  latitude: 39.907,
  height: 100
})
```

### 12.3 地理变换矩阵

```ts
const matrix = coordinates.getLocalToWorldMatrix(
  [116.391, 39.907, 100],
  {
    heading: 90,
    pitch: 0,
    roll: 0
  }
)
```

### 12.4 高频操作对象复用

```ts
const target = new THREE.Vector3()

coordinates.geoToWorld(position, target)
```

### 12.5 Anchor 局部坐标转换

```ts
const local = factory.geoToLocal(position)

const geo = factory.localToGeo(local)

const world = factory.localToWorld(local)

const result = factory.worldToLocal(world)
```

### 12.6 完整转换对照表

| 来源 | 目标 | API |
|---|---|---|
| Geo | World | `coordinates.geoToWorld()` |
| World | Geo | `coordinates.worldToGeo()` |
| Geo | Screen | `coordinates.geoToScreen()` |
| World | Screen | `coordinates.worldToScreen()` |
| Geo | Local | `anchor.geoToLocal()` |
| Local | Geo | `anchor.localToGeo()` |
| World | Local | `anchor.worldToLocal()` |
| Local | World | `anchor.localToWorld()` |
| Local | Screen | `coordinates.worldToScreen(anchor.localToWorld(p))` |
| Screen | Geo | `viewer.pickPosition()` |
| Screen | Object | `viewer.pick()` |

不同坐标空间使用不同的方法名，同一空间的不同数据表达使用联合类型或重载。

---

<a id="camera"></a>

## 十三、Camera 相机系统

### 13.1 视角配置

```ts
camera.setView({
  position: [116.391, 39.907, 5000],
  heading: 0,
  pitch: -45,
  roll: 0
})
```

保存与恢复：

```ts
const view = camera.getView()

camera.setView(view)
```

### 13.2 飞行

飞向地理位置：

```ts
await camera.flyTo({
  position: [121.473, 31.230, 2000],
  heading: 90,
  pitch: -45,
  duration: 3
})
```

飞向场景对象：

```ts
await camera.flyTo(model)

await camera.flyTo(tileset)

await camera.flyTo(entity)

await camera.flyTo(anchor)
```

指定观察参数：

```ts
await camera.flyTo(building, {
  distance: 500,
  heading: 30,
  pitch: -35,
  duration: 2
})
```

取消与状态：

```ts
camera.cancelFlight()

camera.isFlying
```

### 13.3 Controls

```ts
const { controls } = camera

controls.enabled = true

controls.enableDamping = true
controls.dampingFactor = 0.1

controls.minDistance = 10
controls.maxDistance = 100000

controls.rotationSpeed = 1.5
controls.zoomSpeed = 2
```

相机防穿地：

```ts
camera.allowUnderground = true
```

禁用用户操作，保留程序控制：

```ts
const enabled = camera.controls.enabled

camera.controls.enabled = false

try {
  await camera.flyTo(factory)
} finally {
  camera.controls.enabled = enabled
}
```

---

<a id="clock"></a>

## 十四、Clock 时间系统

```ts
const { clock } = viewer
```

```ts
clock.currentTime = new Date()

clock.shouldAnimate = true

clock.multiplier = 60
```

暂停：

```ts
clock.shouldAnimate = false
```

监听变化：

```ts
clock.on('change', ({ currentTime }) => {
  console.log(currentTime)
})
```

监听时间推进：

```ts
clock.on('tick', ({
  currentTime,
  deltaSeconds,
  simulationDeltaSeconds
}) => {
  updateSimulation(currentTime, simulationDeltaSeconds)
})
```

统一驱动太阳位置、昼夜变化以及依赖场景时间的模拟能力。

帧动画优先使用 Viewer 的 `preUpdate`，避免把不依赖模拟时间的动画绑定到 Clock。

---

<a id="rendering"></a>

## 十五、Renderer、Effects、Pipeline

这是本次方案最后确定的核心设计。

三个领域分别具有独立职责。

| 领域 | 职责 | 初始化配置 | 运行时 |
|---|---|:---:|:---:|
| `renderer` | 基础渲染能力与输出分辨率 | ✓ | ✓ |
| `effects` | 内置画面效果与视觉参数 | ✓ | ✓ |
| `pipeline` | 自定义阶段与高级扩展 | — | ✓ |

```text
Renderer
    提供底层渲染能力

Effects
    提供内置视觉效果配置

Pipeline
    组织渲染阶段与自定义扩展
```

内置可组合效果与自定义效果共享内部阶段调度机制。

普通开发者不需要学习 Pipeline。

---

### 15.1 Renderer 渲染器

初始化：

```ts
const viewer = await Viewer.create(container, {
  renderer: {
    backend: 'webgpu',
    antialias: true,
    resolutionScale: 1.5
  }
})
```

运行时：

```ts
renderer.resolutionScale = 1

const backend = renderer.backend

const raw = renderer.raw
```

创建阶段确定的渲染后端、上下文透明度、硬件抗锯齿参数等，运行时提供只读查询。

---

### 15.2 Effects 内置画面效果

```ts
const { effects } = viewer
```

#### 初始化配置

```ts
const viewer = await Viewer.create(container, {
  effects: {
    exposure: {
      mode: 'manual',
      value: 5
    },

    toneMapping: {
      mode: 'agx'
    },

    bloom: {
      intensity: 0.6,
      radius: 0.8
    },

    lensFlare: false,

    antiAliasing: {
      mode: 'smaa'
    },

    dithering: true
  }
})
```

#### 曝光

```ts
effects.exposure.mode = 'manual'

effects.exposure.value = 1.5
```

自动曝光：

```ts
effects.exposure.mode = 'auto'

effects.exposure.min = 2

effects.exposure.max = 10

effects.exposure.speed = 1.5
```

读取曝光：

```ts
effects.exposure.value     // 手动设定值

effects.exposure.current   // 当前实际生效值
```

自动曝光不覆盖用户之前保存的手动设定值。

#### 色调映射

```ts
effects.toneMapping.enabled = true

effects.toneMapping.mode = 'agx'
```

#### Bloom

```ts
effects.bloom.enabled = true

effects.bloom.intensity = 0.5

effects.bloom.radius = 0.8
```

#### 镜头光晕

```ts
effects.lensFlare.enabled = true

effects.lensFlare.intensity = 0.005

effects.lensFlare.quality = 'high'
```

#### 抗锯齿

```ts
effects.antiAliasing.mode = 'smaa'
```

```ts
effects.antiAliasing.mode = 'taa'
```

```ts
effects.antiAliasing.mode = 'none'
```

硬件 MSAA 继续由 Renderer 负责，后处理抗锯齿由 Effects 负责。

#### 默认行为

以目前源码中的默认画面作为迁移参考基线。

| 配置 | 默认策略 |
|---|---|
| Tone Mapping | 开启，AgX |
| Exposure | 手动，5 |
| Auto Exposure | 关闭 |
| Bloom | 关闭 |
| Lens Flare | 开启 |
| SMAA | WebGL 支持路径默认开启 |
| TAA | 默认关闭 |
| Dithering | 默认关闭 |

不同后端的最终兼容策略需要结合能力验证确定。

#### 配置简写

对于拥有 `enabled` 的可选视觉效果：

| 初始化配置 | 行为 |
|---|---|
| 不传 | 使用引擎默认值 |
| `bloom: true` | 使用默认参数并开启 |
| `bloom: false` | 关闭 |
| `bloom: { intensity: 0.5 }` | 开启并使用指定参数 |
| `bloom: { enabled: false, intensity: 0.5 }` | 预设参数，保持关闭 |

运行时调整参数不会隐式改变 `enabled`。

即使某个效果默认关闭，其配置对象也始终存在。

```ts
effects.bloom.intensity = 0.8
effects.bloom.enabled = true
```

GPU 资源根据启用状态和实际需求管理。

---

### 15.3 Pipeline 自定义渲染管线

Pipeline 只提供运行时 API。

```ts
const { pipeline } = viewer
```

普通用户创建 Viewer 时不需要传入任何管线配置，也无需手动注册默认阶段。

#### 添加自定义效果

```ts
const radar = pipeline.stages.add({
  id: 'radar',

  phase: 'afterScene',

  effect: createRadarEffect({
    center: [116.391, 39.907, 0],
    radius: 3000,
    color: '#00ffff'
  })
})
```

```ts
radar.enabled = false

radar.enabled = true

radar.remove()
```

#### 管理阶段

```ts
pipeline.stages.get('radar')

pipeline.stages.has('radar')

pipeline.stages.list()

pipeline.stages.remove('radar')

pipeline.stages.removeAll()
```

`removeAll()` 只清理用户注册的阶段。

#### 查看渲染管线

```ts
const stages = pipeline.inspect()

console.table(stages)
```

提供逻辑阶段和启用状态，不公开内部资源对象及具体 Pass 实现细节。

#### 阶段注入位置

| 阶段 | 语义 | 规划 |
|---|---|---|
| `afterScene` | 场景合成完成，内置视觉效果之前 | 首批候选 |
| `beforeToneMapping` | HDR 效果完成，色调映射之前 | 首批候选 |
| `afterToneMapping` | 色调映射之后 | 后续 |
| `afterOpaque` | 不透明场景完成 | 高级扩展 |
| `beforeTransparent` | 透明场景合成之前 | 高级扩展 |

采用具名阶段，避免外部依赖内部数字顺序。

#### 自定义渲染资源

```ts
const customEffect = defineEffect({
  name: 'depth-visualization',

  requires: ['depth', 'normal'],

  webgl: {
    // WebGL 实现
  },

  webgpu: {
    // WebGPU 实现
  }
})
```

未来稳定的资源上下文应包括：

```text
EffectContext
├── color
├── depth
├── normal
├── velocity
├── camera
├── coordinates
├── width
├── height
├── pixelRatio
├── time
└── deltaTime
```

其中颜色、深度、法线和运动向量需要明确具体编码、空间、阶段和生命周期。WebGL 与 WebGPU 分别提供适配接口。

#### 管线保护边界

- 引擎管理核心场景提交和最终输出。
- 引擎管理底层深度、透明合成和颜色空间。
- 内置效果提供稳定的具名配置入口。
- 用户可组合、启停和移除自定义阶段。
- 禁止自定义阶段任意删除系统必要阶段。
- 不允许重复执行最终色调映射与输出转换。
- 不支持的后端能力需要明确反馈。
- 未启用的自定义阶段不应产生持续的额外渲染成本。

#### 自定义效果参与首次绘制

```ts
const viewer = await Viewer.create(container, {
  useDefaultRenderLoop: false
})

viewer.pipeline.stages.add({
  id: 'city-scan',
  phase: 'afterScene',
  effect: createCityScanEffect()
})

viewer.useDefaultRenderLoop = true
```

无需额外引入初始化阶段的插件系统。

---

<a id="picking"></a>

## 十六、Pick 与 Highlight

### 16.1 屏幕拾取

```ts
const hit = viewer.pick({
  x: 100,
  y: 200
})
```

```ts
const hits = viewer.pickAll({
  x: 100,
  y: 200
})
```

地理位置拾取：

```ts
const geo = viewer.pickPosition({
  x: 100,
  y: 200
})
```

指定范围：

```ts
const hit = viewer.pick(position, {
  layers: ['entity', 'model', 'instance']
})
```

指定原生对象：

```ts
const hit = viewer.pick(position, {
  root: mesh,
  recursive: true
})
```

### 16.2 统一拾取结果

```ts
type PickResult =
  | EntityPickResult
  | ModelPickResult
  | TilesFeaturePickResult
  | InstancePickResult
  | ObjectPickResult
```

统一基础结构：

```ts
interface BasePickResult<TType, TTarget> {
  type: TType

  target: TTarget

  distance: number

  position: LonLatHeight | null

  worldPosition: Vector3

  screenPosition: ScreenPosition
}
```

使用：

```ts
switch (hit?.type) {
  case 'entity':
    console.log(hit.target.properties)
    break

  case 'model':
    console.log(hit.target.id)
    break

  case 'instance':
    console.log(hit.target.instanceId)
    break

  case 'tilesFeature':
    console.log(hit.target.properties)
    break
}
```

### 16.3 高亮

```ts
const { highlight } = viewer

highlight.set(model)

highlight.set(entity)

highlight.set(hit)

highlight.clear()
```

悬停：

```ts
highlight.setHover(hit)

highlight.setHover(null)
```

样式：

```ts
highlight.outline.enabled = true
highlight.outline.color = '#00ffff'
highlight.outline.edgeStrength = 3

highlight.overlay.enabled = true
highlight.overlay.color = '#ff5500'
highlight.overlay.opacity = 0.5
```

最简交互：

```ts
viewer.on('click', e => highlight.set(e.pick))

viewer.on('mousemove', e => highlight.setHover(e.pick))
```

`set(null)` 等价于 `clear()`。

不额外引入 `interaction` 或 `selection` 领域。业务选择状态由应用管理。

---

<a id="sampling"></a>

## 十七、空间高度采样

高度采样属于 Scene。

```ts
const height = scene.sampleHeight([116, 39])
```

批量：

```ts
const heights = scene.sampleHeight([
  [116, 39],
  [117, 40],
  [118, 41]
])
```

异步高精度：

```ts
const height = await scene.sampleHeightMostDetailed(
  [116, 39]
)
```

支持取消：

```ts
const heights = await scene.sampleHeightMostDetailed(
  positions,
  {
    source: 'terrain',
    signal: controller.signal
  }
)
```

返回值：

```ts
// 单点
number | undefined

// 批量
(number | undefined)[]
```

保持输入顺序和结果一一对应，高度 `0` 是有效结果。

---

<a id="lifecycle"></a>

## 十八、生命周期与统一事件

### 18.1 异步契约

| API | 语义 |
|---|---|
| `await Viewer.create()` | 引擎初始化完成，可以操作 |
| `await viewer.when('load')` | 首次必要资源就绪，并完成有效绘制 |
| `await model.ready` | 模型初始化完成 |
| `await tileset.ready` | Tileset 根数据初始化完成 |
| `await terrain.whenIdle()` | 当前地形加载队列空闲 |
| `await tileset.whenIdle()` | 当前 Tileset 加载队列空闲 |
| `await camera.flyTo()` | 相机飞行完成 |

### 18.2 事件体系

```text
Viewer
├── load
├── click
├── mousemove
├── preUpdate
├── postUpdate
├── preRender
├── postRender
├── error
└── destroy

Streaming Resources
├── loadstart
├── loadend
└── loaderror

Clock
├── change
└── tick
```

### 18.3 事件订阅

推荐返回取消订阅函数。

```ts
const unsubscribe = viewer.on('click', event => {
  console.log(event.pick)
})

unsubscribe()
```

支持显式移除：

```ts
viewer.on('click', handleClick)

viewer.off('click', handleClick)
```

单次监听：

```ts
viewer.once('load', () => {
  hideLoading()
})
```

支持 `AbortSignal`：

```ts
const controller = new AbortController()

viewer.on('click', handleClick, {
  signal: controller.signal
})

viewer.on('mousemove', handleMove, {
  signal: controller.signal
})

controller.abort()
```

### 18.4 帧生命周期

```text
preUpdate
    ↓
Clock / Controls / Animation / Tiles
    ↓
postUpdate
    ↓
preRender
    ↓
Scene Rendering
    ↓
Built-in Effects / Custom Stages
    ↓
Final Composite
    ↓
postRender
```

自定义动画：

```ts
viewer.on('preUpdate', ({ deltaTime }) => {
  mesh.rotation.y += deltaTime
})
```

HTML 标签：

```ts
viewer.on('postRender', () => {
  const screen = coordinates.geoToScreen(position)

  if (screen) {
    updateLabel(screen)
  }
})
```

### 18.5 异常与取消

- 已完成的里程碑再次等待时立即成功。
- 已失败的里程碑再次等待时返回原始错误。
- 普通事件不补发历史通知。
- 主动取消异步任务使用 `AbortError`。
- 切换和清空地形时取消旧资源对应的等待。
- 销毁时拒绝未完成的异步等待。
- 销毁后禁止过期异步回调继续更新场景。
- 重复调用 `destroy()` 安全。

---

<a id="ownership"></a>

## 十九、原生对象与资源所有权

统一通过 `.raw` 接入 Three.js 及相关底层能力。

| Tellux API | 底层对象 |
|---|---|
| `scene.raw` | `THREE.Scene` |
| `scene.globe.raw` | 地球表面的 `TilesRenderer` |
| `camera.raw` | `THREE.PerspectiveCamera` |
| `camera.controls.raw` | 原生地球控制器 |
| `renderer.raw` | WebGL / WebGPU Renderer |
| `anchor.raw` | `THREE.Group` |

统一资源所有权：

| 对象 | 负责释放 |
|---|---|
| Viewer 内部资源 | Tellux |
| 通过 Models 加载的模型 | Tellux |
| Tileset、Overlay、Entity | Tellux |
| Anchor 自身空间节点 | Tellux |
| Anchor 绑定的外部对象 | 应用 |
| 通过 `scene.raw` 添加的对象 | 应用 |
| 自定义 Stage 自己创建的 GPU 资源 | Stage 实现者，通过统一生命周期释放 |
| 引擎向 Stage 借出的场景资源 | Tellux |

---

<a id="exports"></a>

## 二十、公共包入口与类型设计

建议形成三个明确入口。

### `tellux`

普通应用开发。

```ts
import { Viewer, Clock } from 'tellux'
```

```ts
import type {
  ViewerOptions,
  SceneOptions,
  CameraOptions,
  CameraControlsOptions,
  RendererOptions,
  EffectsOptions,
  EnvironmentOptions,
  HighlightOptions,

  Scene,
  Camera,
  Entity,
  Model,
  Tileset,
  Anchor,

  LonLat,
  LonLatHeight,
  ScreenPosition,
  PickResult
} from 'tellux'
```

### `tellux/three`

Three.js 高级互操作、RTC 及渲染扩展。

```ts
import {
  defineEffect,
  applyRTCInstancing,
  setRTCMatrixAt,
  PositionPipeline
} from 'tellux/three'
```

### `tellux/assets`

静态资源接入。

```ts
import {
  telluxAssetUrls,
  telluxAssetFileNames
} from 'tellux/assets'
```

#### 类型边界

- ESM 命名导出作为主要使用方式。
- 用户可复用的配置、资源句柄和事件均提供具名类型。
- 由 Viewer 托管的对象不允许用户误构造。
- 不暴露内部 Manager 的更新和销毁方法。
- 不将内部具体实现类泄漏到公开返回签名。
- 对外 TypeScript API 保持中英双语 JSDoc。
- 支持外部开发者生成自己的 TypeScript 声明文件。

---

<a id="conventions"></a>

## 二十一、全库统一规范

### 21.1 命名规范

| 概念 | 约定 |
|---|---|
| 对象显隐 | `show` |
| 功能开关 | `enabled` |
| 不透明度 | `opacity` |
| 地理位置 | `position` |
| 姿态 | `heading / pitch / roll` |
| 数据源 | `source` |
| 自定义属性 | `properties` |
| 原生对象 | `raw` |
| 查询 | `get()` |
| 判断存在 | `has()` |
| 集合快照 | `list()` |
| 移除集合资源 | `remove()` |
| 清空集合 | `removeAll()` |
| 独立对象销毁 | `destroy()` |
| 单例资源设置 | `set()` |
| 清空状态 | `clear()` |
| 绑定原生对象 | `bind()` |
| 解除绑定 | `unbind()` |
| 一次性资源就绪 | `ready` |
| 流式加载空闲 | `whenIdle()` |

### 21.2 单位规范

| 内容 | 约定 |
|---|---|
| 经纬度 | 度 |
| 姿态角 | 度 |
| 操控角度限制 | 度 |
| 地理高度 | 米 |
| 空间距离 | 米 |
| 屏幕坐标 | CSS 像素 |
| 动画时长 | 秒 |
| 帧间隔 | 秒 |
| 时间戳 | 毫秒 |
| 透明度 | `0~1` |

特殊图形学、物理参数允许使用专属单位，但要求在名称或 JSDoc 中明确说明。

### 21.3 空值规范

| 场景 | 返回值 |
|---|---|
| 集合查询未命中 | `null` |
| 屏幕拾取未命中 | `null` |
| 屏幕投影无有效结果 | `null` |
| 配置缺省 | `undefined` |
| 高度采样未命中 | `undefined` |
| 空列表 | `[]` |
| 删除失败 | `false` |
| 非法输入 | 抛出明确错误 |
| 异步失败 | Promise reject |
| 主动取消 | `AbortError` |

---

<a id="example"></a>

## 二十二、完整应用开发体验

最后，通过一个典型的数字孪生项目展示最终 API。

```ts
import { Viewer } from 'tellux'
import * as THREE from 'three'

const viewer = await Viewer.create('container', {
  scene: {
    globe: {
      terrain: {
        type: 'url',
        url: '/terrain/'
      }
    },

    environment: {
      atmosphere: {
        show: true
      },

      clouds: {
        show: true,
        coverage: 0.5
      }
    }
  },

  camera: {
    position: [116.391, 39.907, 5000],
    pitch: -45
  },

  renderer: {
    backend: 'webgl',
    resolutionScale: 1
  },

  effects: {
    bloom: {
      intensity: 0.3
    },

    toneMapping: {
      mode: 'agx'
    }
  }
})

const {
  scene,
  camera,
  clock,
  effects,
  coordinates,
  highlight
} = viewer

// 基础影像
scene.overlays.add({
  id: 'satellite',

  source: {
    type: 'xyz',
    url: '/imagery/{z}/{x}/{y}.png'
  }
})

// 城市数据
const city = scene.tilesets.add({
  id: 'city',

  source: {
    type: 'url',
    url: '/city/tileset.json'
  }
})

// 建筑模型
const building = scene.models.add({
  id: 'building',

  source: {
    type: 'gltf',
    url: '/building.glb'
  },

  position: [116.391, 39.907, 0]
})

// 监测站
scene.entities.add({
  id: 'station',

  position: [116.392, 39.908, 30],

  point: {
    pixelSize: 12,
    color: '#ff5500'
  },

  properties: {
    temperature: 26.5
  }
})

// Three.js 地理锚点
const factory = scene.anchors.add({
  id: 'factory',
  position: [116.391, 39.907, 0]
})

const device = new THREE.Mesh(
  new THREE.BoxGeometry(10, 10, 10),
  new THREE.MeshStandardMaterial({
    color: '#00aaff'
  })
)

device.position.set(100, 5, 30)

factory.bind(device)

// 时间与环境
clock.currentTime = new Date()

clock.multiplier = 60

scene.environment.clouds.coverage = 0.6

// 画面效果
effects.exposure.value = 3

effects.bloom.intensity = 0.5

// 高亮交互
highlight.outline.color = '#00ffff'

viewer.on('click', ({ pick }) => {
  highlight.set(pick)

  if (pick?.type === 'entity') {
    console.log(pick.target.properties)
  }
})

viewer.on('mousemove', ({ pick }) => {
  highlight.setHover(pick)
})

// Three.js 原生动画
viewer.on('preUpdate', ({ deltaTime }) => {
  device.rotation.y += deltaTime
})

// HTML 标签定位
const world = new THREE.Vector3()

viewer.on('postRender', () => {
  device.getWorldPosition(world)

  const screen = coordinates.worldToScreen(world)

  if (screen) {
    updateDeviceLabel(screen)
  }
})

// 等待业务资源
await Promise.all([
  city.ready,
  building.ready
])

// 飞向建筑
await camera.flyTo(building, {
  distance: 500,
  pitch: -35,
  duration: 2
})

// 首次画面就绪
await viewer.when('load')

hideLoading()

// 页面卸载
function dispose() {
  viewer.destroy()

  device.geometry.dispose()
  device.material.dispose()
}
```

如果需要高级渲染扩展，在这个项目上直接增加：

```ts
const scan = viewer.pipeline.stages.add({
  id: 'city-scan',

  phase: 'afterScene',

  effect: createCityScanEffect({
    color: '#00ffff'
  })
})
```

无需改变原有的 Viewer 创建方式、模型加载逻辑或场景管理代码。

---

<a id="migration"></a>

## 二十三、当前版本到目标版本的变更对照

| 当前 API | 最终目标 API |
|---|---|
| `new Viewer()` | `await Viewer.create()` |
| `viewer.ready` | 由异步创建保证 |
| 无 | `viewer.when('load')` |
| `viewer.globe` | `scene.globe` |
| `viewer.terrain` | `scene.globe.terrain` |
| `viewer.overlays` | `scene.overlays` |
| `viewer.tilesets` | `scene.tilesets` |
| `viewer.models` | `scene.models` |
| `viewer.entities` | `scene.entities` |
| `viewer.hism` | `scene.instances` |
| 无 | `scene.anchors` |
| `scene.atmosphere` | `scene.environment.atmosphere` |
| `scene.atmosphere.sky` | `scene.environment.sky` |
| `scene.atmosphere.lighting` | `scene.environment.lighting` |
| `scene.clouds` | `scene.environment.clouds` |
| `viewer.controls` | `camera.controls` |
| `viewer.postProcess` | `viewer.effects` |
| `postProcess.toneMapping.exposure` | `effects.exposure.value` |
| `postProcess.autoExposure` | `effects.exposure` |
| `postProcess.smaa / taa` | `effects.antiAliasing.mode` |
| 无 | `viewer.pipeline` |
| `viewer.highlighter` | `viewer.highlight` |
| `viewer.cartographicToVector3()` | `coordinates.geoToWorld()` |
| `viewer.cartographicToMatrix4()` | `coordinates.getLocalToWorldMatrix()` |
| `viewer.pickCartographic()` | `viewer.pickPosition()` |
| `viewer.flyToTarget()` | `camera.flyTo()` |
| `camera.getState()` | `camera.getView()` |
| `viewer.sampleHeight()` | `scene.sampleHeight()` |
| `viewer.sampleHeightMostDetailed()` | `scene.sampleHeightMostDetailed()` |
| `entities.getById()` | `entities.get()` |
| `entities.values` | `entities.list()` |
| `entities.contains()` | `entities.has()` |
| `terrain.whenLoaded()` | `terrain.whenIdle()` |

---

<a id="safeguards"></a>

## 二十四、API 固化与演进机制

本次重构完成后，建议正式建立五层 API 回归保护。

| 层级 | 保护范围 |
|---|---|
| L1 导出面 | 包入口、命名导出、类型导出 |
| L2 签名快照 | 方法、参数、返回值、重载、事件和构造权限 |
| L3 行为契约 | 默认值、异步、取消、资源所有权和销毁 |
| L4 外部消费 | 真实打包产物、独立 TypeScript 项目、声明生成 |
| L5 使用承诺 | 文档、README、Skill、示例及 Sandcastle |

后续版本遵循以下规则：

- 新功能优先在已有领域中增加。
- 不随意增加 Viewer 顶层对象。
- 不随意修改已有方法名、参数结构和返回类型。
- 不在原字段下静默改变单位。
- 默认行为变化必须经过兼容性评估。
- 弃用接口必须提供替代路径及迁移说明。
- 新增高级能力不得增加普通用户的必要学习成本。
- 内部实现调整不得要求应用开发者同步修改代码。

---

<a id="freeze"></a>

## 二十五、设计冻结范围

以下领域边界作为接口冻结基线。

| 设计项 | 结论 |
|---|---|
| Viewer 顶层 | 八个核心领域对象 |
| 场景内容 | 统一归入 `scene` |
| 地形 | `scene.globe.terrain` |
| 自然环境 | `scene.environment` |
| 场景集合 | 六个统一集合 |
| HISM | 对外改为 `instances` |
| Three.js 接入 | `scene.anchors` |
| Anchor 操作 | `bind / unbind` |
| Anchor 空间能力 | 支持局部坐标转换 |
| 相机操控 | `camera.controls` |
| 全局坐标转换 | `viewer.coordinates` |
| 坐标转换命名 | 显式 `sourceToTarget` |
| 屏幕拾取 | Viewer 直接提供 |
| 交互抽象 | 不引入 `interaction` |
| 高亮 | `viewer.highlight` |
| 渲染器 | `viewer.renderer` |
| 内置效果 | `viewer.effects` |
| 自定义渲染 | `viewer.pipeline` |
| Pipeline 初始化 | 不进入 `ViewerOptions` |
| 默认效果 | 自动提供，无需手动注册 |
| 内置 Stage | 内部统一机制，外部具名配置 |
| 自定义 Stage | 运行时注册，独立管理 |
| 原生对象 | `.raw` |

### 仍需在实施前细化的部分

以下属于结构之下的具体契约，暂时不视为已经冻结。

1. **实体图形组件**<br>
   `symbol.icon / symbol.text` 是否保留，贴地句柄能力、高度模式及宽度单位如何统一。

2. **实体透明配置归属**<br>
   现有 `scene.entities.transparency` 与新实体集合的配置结构需要协调。

3. **相机与对象姿态**<br>
   `position`、`heading`、`pitch`、`roll` 的最终类型，以及飞向不同对象的包围体与取消契约。

4. **环境专业参数**<br>
   大气、天空、光照之间的具体字段迁移，以及不同渲染后端能力。

5. **Instances 高级配置**<br>
   简化模型来源与现有多原型、LOD、实例缓冲输入的统一。

6. **Pipeline 扩展协议**<br>
   阶段注入点、深度及颜色空间、生命周期、异常恢复、双后端实现。

7. **资源管理与包入口**<br>
   静态资源配置、全局缓存隔离、Widgets、默认导出和高级子入口。

这些问题需要在实现对应模块之前完成进一步设计，尤其 Pipeline 应通过双后端原型和实际效果验证后再冻结公开扩展接口。

---

<a id="quick-reference"></a>

## 最终总结

如果将整套设计压缩到一张 API 速览表，我希望未来 Tellux 给开发者的第一印象是这样的：

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create(container)

const {
  scene,
  camera,
  clock,
  renderer,
  effects,
  coordinates,
  highlight,
  pipeline
} = viewer

// 世界
scene.globe.terrain.set(...)
scene.overlays.add(...)
scene.tilesets.add(...)
scene.models.add(...)
scene.entities.add(...)
scene.instances.add(...)
scene.anchors.add(...).bind(mesh)

// 环境
scene.environment.atmosphere.show = true
scene.environment.clouds.coverage = 0.5
scene.environment.lighting.sun.intensity = 1.2

// 视角
camera.controls.enabled = true
await camera.flyTo(...)

// 时间
clock.currentTime = new Date()

// 渲染
renderer.resolutionScale = 1.5

// 画面效果
effects.bloom.enabled = true
effects.exposure.value = 5

// 空间转换
coordinates.geoToWorld(...)
coordinates.worldToGeo(...)
coordinates.geoToScreen(...)
coordinates.worldToScreen(...)

// 交互
viewer.on('click', e => highlight.set(e.pick))

// 高级渲染扩展
pipeline.stages.add(...)

// 生命周期
await viewer.when('load')
viewer.destroy()
```

**八个核心领域、六个场景集合、四种坐标空间、两条高级扩展路径。**

其中两条高级扩展路径尤其重要：

- **Anchor** 让开发者自由接入 Three.js 的对象与生态。
- **Pipeline** 让开发者自由扩展 Tellux 的渲染效果。

优先冻结领域边界，再逐模块冻结类型签名及行为契约。
