# Tellux 下一代公共 API 设计 · V2

2026-12-21 · 设计评审稿 · 对照基线为 `dev@653796e`（`package.json` 标记为 0.4.1）

**建议先锁定领域归属，按模块验证行为，再决定发布窗口。** 应用开发者用 `scene` 管理地理内容，用 `camera` 控制视角，用 `effects` 调整画面。已有 Three.js 对象通过 `scene.anchors` 定位。只有需要编排自定义渲染效果时才接触 `pipeline`。

本稿汇总 [V1 设计](../archive/tellux-api-design-v1.md) 和外部评审后的修订。所有代码展示目标用法，当前安装包不能直接运行这些示例。V2 不指定版本号，不改变现有稳定承诺，也不授权删除旧入口。下文用三种状态区分决策成熟度。

| 状态 | 含义 |
|---|---|
| **结构共识** | 已确定的领域边界，继续沿用。具体签名、默认值和后端支持仍须通过验收 |
| **建议** | V2 为了让示例与契约自洽而选用的方案，尚待确认。未经标注的具体签名按此处理 |
| **待实测** | 实验候选。验证失败时缩小该模块的承诺，不能靠文档宣称支持 |

[换机交接](./tellux-api-handoff.md) · [决策摘要](#decisions) · [结构树](#tree) · [创建与首帧](#lifecycle) · [场景与集合](#scene) · [坐标与 Anchor](#space) · [相机与交互](#interaction) · [渲染与环境](#render) · [完整示例](#example) · [迁移](#migration) · [评审闭环](#review) · [实施验收](#gates) · [导出清单](#exports)

<a id="decisions"></a>

## 1. 先看哪些事已经确定

**结构共识**

- `scene.globe.terrain` 管理唯一的地形源。影像、三维瓦片、模型、地理实体、批量实例和锚点各有独立集合。自然环境统一在 `scene.environment` 下。
- `scene.models` 管理引擎加载的模型。`scene.anchors.add(...).bind(object)` 定位应用已有的原生对象。无需再创建 `objects` 集合。
- `viewer.coordinates` 负责全局空间转换，锚点负责自身局部空间。使用显式的 `sourceToTarget` 方法名。屏幕拾取保留在 Viewer。
- 控制器使用 `camera.controls`。高亮操作与样式集中于 Viewer 下的同一对象。不再增加 `interaction` 或 `selection` 层。
- `renderer` 管理基础渲染，`effects` 管理内置效果，`pipeline` 管理高级扩展。内置效果自动提供，`pipeline` 不进入构造配置。

**V2 建议采纳的行为修订**

集合按句柄身份删除，加载失败保留错误句柄。鼠标事件只传坐标与原始事件。正常飞行中断返回 `false`。资源路径按实例隔离。对不支持的显式功能请求给出错误。投影不隐式做场景射线检测。以上行为均有对应的验收条件。

**需要确认的产品取舍**（按影响排序）

| 编号 | 本稿采用的建议 | 另一种选择与代价 | 何时改变建议 |
|---|---|---|---|
| D1 | **已确认（2026-12-26）**：用 `firstRender` 表示首帧提交，业务资源自行等待 | 保留 `load` 更熟悉，但容易被理解为整场加载结束 | 有明确、可枚举的业务就绪资源集合时，另设计聚合能力 |
| D2 | **已确认（2026-12-26）**：Anchor 零姿态取 `+X` 东、`+Y` 上、`-Z` 北（东、上、南右手系），默认 `local` 光照 | 沿用当前对象框架的西、上、北，既有资产无需旋转 | 实施原型验证发现不可接受的阻塞时再复核；glTF 资产自身前向（`+Z`）单独处理，WebGPU 下注明无 `LightingMaskPass` |
| D3 | **已确认（2026-12-26）**：保留八个核心领域，另给只读 `resources`、可操作 `widgets` 两个辅助入口 | 只保留初始化字段更精简，运行时无法查询最终路径和操作挂件 | 与 Mapbox 等提供生效配置查询的思路一致，且保持初始化与运行时同构 |
| D4 | **已确认（2026-12-26）**：全项目空值契约（查询无果/当前为空统一 `null`，可选配置/缺省保留 `undefined`），目标名用 `highlight`，`on` 返回退订函数 `() => void` | 保留 `undefined`、`highlighter` 和链式订阅可降低迁移成本 | 迁移指南重点标注 `sampleHeight` 等 `undefined → null` 与 `on()` 返回值变更（高度 `0` 仍为有效值） |
| D5 | **已确认（2026-12-26）**：统一异步工厂 `Viewer.create`，推广前一次切换（附详实迁移指南） | 渐进过渡能分散升级成本，但需长期并存两套 API | 发布版本号与切换窗口在原型验收通过、准备正式发版时独立审批 |

**D1–D5（含流式等待方法保留 `whenLoaded()`）已于 2026-12-26 全部确认**，可进入 P0 发布面核对与原型验证阶段。

<a id="tree"></a>

## 2. 目标 API 结构树

`Viewer.create` 是静态入口。下列树从实例展开，`?` 标明待确认的辅助入口，`*` 标明必须先完成原型的扩展。领域引用在实例存活期内稳定，可安全解构。集合成员和选择结果可随生命周期失效。

```text
Viewer.create(container, options?) → Promise<Viewer>

viewer
├── container / destroyed / useDefaultRenderLoop
├── scene
│   ├── globe
│   │   ├── show / opacity / ellipsoid / raw
│   │   ├── material            roughness / metalness / useRoughnessMap
│   │   └── terrain             current / isLoading / isLoaded / loadProgress
│   │                           set / clear / whenLoaded / on / once / off
│   ├── environment
│   │   ├── atmosphere          show / scattering / shadow
│   │   ├── sky                 show / sun / moon / stars
│   │   ├── lighting            mode / sun / sky / ambient / night / photometric
│   │   └── clouds              show / active* / quality / coverage / speed
│   │                           layer / look / shadow / lightShafts
│   ├── overlays                数据源 / 叠加顺序
│   ├── tilesets                根数据 / 流式加载
│   ├── models                  模型 / 姿态 / 动画
│   ├── entities                点线面 / 标注 / transparency
│   ├── instances               批量实例 / getRuntimeStats()
│   ├── anchors                 bind / unbind / unbindAll / 局部空间转换
│   ├── sampleHeight() / sampleHeightMostDetailed()
│   └── raw                     THREE.Scene
├── camera
│   ├── controls                enabled / enableDamping / dampingFactor
│   │                           minDistance / maxDistance / minPitch / maxPitch
│   │                           rotationSpeed / zoomSpeed / raw
│   ├── allowUnderground / isFlying / raw
│   └── setView() / getView() / flyTo() / cancelFlight()
├── clock                       currentTime / shouldAnimate / multiplier
│                               tick() / on() / once() / off()
├── renderer                    backend / resolutionScale / transparent
│                               antialias / samples / raw
├── effects
│   ├── exposure                mode / value / current / min / max / speed
│   ├── toneMapping             enabled / mode
│   ├── bloom                   enabled / intensity / radius / luminanceThreshold / luminanceSmoothing
│   ├── lensFlare               enabled / intensity / quality / threshold
│   ├── antiAliasing            mode
│   └── dithering               enabled
├── pipeline*
│   ├── stages                  size / add / get / has / list / remove / removeAll
│   └── supports() / inspect()
├── coordinates                 geoToWorld / worldToGeo / geoToScreen / worldToScreen
│                               getLocalToWorldMatrix
├── highlight
│   ├── outline                 enabled / color / hiddenColor / edgeStrength / xray
│   ├── overlay                 enabled / color / opacity / hoverColor / hoverOpacity
│   └── set() / get() / clear() / setHover() / getHover()
├── resources?                  baseUrl / dracoDecoderPath（只读）
├── widgets?                    timeline / debugPanel
├── pick() / pickAll() / pickPosition()
├── on() / once() / off() / when()
└── render() / resize() / destroy()
```

只允许声明式初值进入 `ViewerOptions`。`coordinates`、`pipeline`、原生对象和事件监听器走运行时。`scene`、`camera`、`clock`、`renderer`、`effects`、`highlight`、`resources`、`widgets` 与同名运行时领域对应。持久参数在两侧使用相同路径。初始内容列表表示对相应集合逐项调用 `add`，地形初值对应 `terrain.set`。

<a id="lifecycle"></a>

## 3. 创建、事件与销毁

### 3.1 三种不同的等待

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('container')
await viewer.when('firstRender')
```

| 等待 | 成功边界 | 失败与晚到等待 |
|---|---|---|
| `Viewer.create` | 参数与初始 ID 校验通过，渲染器及必需子系统初始化成功，可安全调用门面 | 同步配置错误、必要能力缺失、初始化失败使工厂拒绝，撤销已建 DOM、监听器和资源 |
| `when('firstRender')` | 容器实际宽高均大于零，完成全部渲染步骤并成功提交第一帧 | 首次提交前的致命渲染故障记住原错误。成功或失败后再次等待都重放同一结果 |
| `handle.ready` | 该模型、实例层或根数据初始化完成 | 保留原始错误。单一模型 404 不影响 Viewer 成功创建或其他资源 |
| `whenLoaded()` | 已经过本资源当前加载周期的更新，当前视角请求、解析与待提交队列均空闲 | 替换、清空或销毁拒绝旧等待。失败周期不伪装成成功，新周期独立记录 |

首帧不等待相机停止、地形空闲、影像齐全、可选大气纹理或用户业务资源。空场景只要成功提交就满足条件。零尺寸容器内部使用的 `1×1` 占位不算，真实布局为 `1×1` 则算。该里程碑不保证 GPU 已执行完或浏览器已经呈现。需要等待真实业务内容时，显式组合对应的 `ready` 和后续帧。

### 3.2 手动渲染

```ts
const viewer = await Viewer.create(container, { useDefaultRenderLoop: false })
const first = viewer.when('firstRender', { signal: controller.signal })
// 可在这里注册自定义阶段。容器应已完成布局。
viewer.render()
await first
```

`when` 只观察状态，不擅自启动循环。容器仍为零尺寸时，布局完成后须再次 `resize()` 和 `render()`。流式资源需要连续更新，等待期间应保持外部帧循环或恢复 `viewer.useDefaultRenderLoop = true`。禁止把唯一的首次 `render()` 排在等待首帧的语句之后。

### 3.3 事件语义

```text
preUpdate → Clock / Controls / Animation / Tiles → postUpdate
          → preRender → 场景合成 → 画面效果 → 最终输出及标注 → postRender
          → firstRender（仅首次合格帧）
```

- `on`、`once` 返回幂等退订函数，`off(type, listener)` 返回 `void`。Viewer、Clock 和流式资源一致。`signal` 取消该订阅或该次等待，不取消共享里程碑。
- `on` 和 `once` 不补发历史事件。依赖一次性状态的代码使用 `when`。普通鼠标事件为 `click` 与 `mousemove`。
- `error` 携带原始错误、阶段、所属资源和是否致命。初始资源可能在监听器注册前失败，句柄仍可查询和等待。用户监听器抛错不追溯改变已成功提交的帧。
- `clock.currentTime`、`shouldAnimate`、`multiplier` 驱动模拟时间。`change` 表示时间设置变化，`tick` 提供 `currentTime`、`deltaSeconds`、`simulationDeltaSeconds`。逐帧动画用 `preUpdate.deltaTime`（秒）。引擎逐帧推进时，应用不再重复调用 `clock.tick()`。
- `destroy()` 幂等。停止循环，终止飞行和未完成的等待，解绑输入、阶段与图形，释放引擎持有的资源。`destroy` 只发一次。销毁后的新异步操作拒绝，旧回调不得复活资源。通过 `destroyed` 查询终态。

<a id="scene"></a>

## 4. 场景集合、地形与资源所有权

### 4.1 六个集合共用的最小契约

```ts
interface ResourceHandle {
  readonly id: string
  readonly removed: boolean
  show: boolean
  remove(): boolean
}

interface Collection<T extends ResourceHandle, O> extends Iterable<T> {
  readonly size: number
  add(options: O): T
  get(id: string): T | null
  has(id: string): boolean
  list(): T[]
  remove(target: string | T): boolean
  removeAll(): void
}

interface Loadable<T> {
  readonly ready: Promise<T>
  readonly status: 'loading' | 'ready' | 'error' | 'removed'
  readonly error: Error | null
}

interface StreamingResource {
  readonly isLoading: boolean
  whenLoaded(options?: { signal?: AbortSignal }): Promise<void>
}
```

| 集合 | 一次添加的单位 | 特有操作与就绪条件 |
|---|---|---|
| `overlays` | 一个叠加源 | `moveTo(index)` 调整顺序。XYZ、WMTS、WMS、MVT、GeoJSON 保留各自配置。需要异步初始化的源提供 `ready`，持续请求的源提供 `whenLoaded` |
| `tilesets` | 一套 3D Tiles | `ready` 等根数据，`whenLoaded` 等当前加载周期。子瓦片失败不把已就绪根数据改成未初始化 |
| `models` | 一个引擎托管模型 | `ready` 后可用 `playAnimation(index)`、`pauseAnimation()`、`stopAnimation()`。`position`、姿态、`scale` 与显隐在加载期间可预设 |
| `entities` | 一个地理业务实体 | 同步获得图形门面。`point`、`polyline`、`polygon`、`symbol.icon`、`symbol.text` 及 `properties` 按配置提供 |
| `instances` | 一组实例 | `ready` 等原型和实例缓冲完成初始化。保留多原型、多部件、LOD、聚类、拾取和统计能力 |
| `anchors` | 一个局部参考系 | 同步创建。`bind` 接入应用对象，`unbind` 或 `unbindAll` 解除关系 |

**身份与移除。** 缺省 ID 自动生成，只要求在本集合内唯一。重复 ID 在产生副作用前拒绝。`list()` 是有序快照，元素仍为原句柄。按 ID 删除当前项，按句柄删除必须满足所属集合相同且 `get(handle.id) === handle`。跨 Viewer、跨集合、重复删除、旧句柄删除同 ID 新对象都返回 `false`。内部异步回调也要验证身份。移除后读取标识和终态安全，改变资源的调用不得作用于新对象。

**加载与失败。** `add` 同步返回句柄。异步初始化从 `loading` 进入 `ready` 或 `error`，三种状态均可进入终态 `removed`。失败项保持可查询、占 ID、计入 `size`，不绘制。重试先移除再添加。加载中移除使未完成的 `ready` 以 `AbortError` 拒绝，已结算的 Promise 不改变。引擎观察原 Promise 并报告错误，用户仍能从原 `ready` 捕获真实失败，不因未读取某个初始句柄产生未处理拒绝。

**初始化列表。** `overlays`、`tilesets`、`models`、`instances`、`anchors` 接受初始数组。为保留已有 `scene.entities.transparency`，建议实体初始化使用 `entities: { transparency, items }`，运行时直接 `scene.entities.add(...)` 与 `scene.entities.transparency.mode`。`items` 只作为初始化种子，不另存可变列表。先校验全部列表，再创建资源。同步错误整批回滚，异步错误按句柄隔离。

### 4.2 添加与更新

```ts
const { scene } = viewer
const imagery = scene.overlays.add({
  id: 'satellite', source: { type: 'xyz', url: '/imagery/{z}/{x}/{y}.png' }
})
imagery.moveTo(0)

const city = scene.tilesets.add({
  id: 'city', source: { type: 'url', url: '/city/tileset.json' },
  tileLoading: { errorTarget: 8 }
})

const model = scene.models.add({
  id: 'pump', source: { type: 'gltf', url: '/models/pump.glb' },
  position: [116.391, 39.907, 0], heading: 90, materialMode: 'preserve'
})
await model.ready
model.heading = 120

const station = scene.entities.add({
  id: 'station', position: [116.391, 39.907, 50],
  point: { pixelSize: 12, color: '#ff5500' },
  symbol: { text: { text: '监测站', fontSize: 16 } },
  properties: { temperature: 26.5 }
})
if (station.point) station.point.color = '#00ff00'

const route = scene.entities.add({
  polyline: {
    positions: [[116.391, 39.907, 0], [116.395, 39.910, 0]],
    clamp: true, width: 4, color: '#00aaff'
  }
})
if (route.polyline) route.polyline.color = '#ff5500'

const forest = scene.instances.add({
  source: { type: 'gltf', url: '/models/tree.glb' },
  instances: [{ position: [116.392, 39.908, 0], scale: 1.2 }]
})
await forest.ready
```

贴地折线与贴地多边形必须返回对应图形门面。仅当根本没有配置该种图形时才返回 `null`。上例中的条件分支用于 TypeScript 收窄，验收必须断言已配置的句柄存在，不能靠判空掩盖实现缺失。颜色等共享属性应驱动两套绘制实现，宽度单位、贴地专属属性和受限后端须逐项确认。

`instanceCount` 表示已接受的逻辑实例数量，加载时即可读取。`visibleInstanceCount` 为最近一次完成可见性计算的计数，首次计算前为 0。它不保证对应屏幕实际可见像素。简化 glTF 来源和高级 `archetypes` 输入分别判别，禁止同时给出两套来源。

### 4.3 地球和地形

```ts
const { globe } = viewer.scene
globe.show = true
globe.opacity = 1
globe.material.roughness = 0.8

const { terrain } = globe
terrain.set({ type: 'url', url: '/terrain/' })
await terrain.whenLoaded({ signal: controller.signal })
terrain.clear()
```

`terrain` 门面不随换源而更换。`current` 表示当前源，缺省为 `null`。支持 URL、Cesium ion 和天地图等已有来源。`set` 创建新的资源代次，`clear` 取消旧代次。无地形时 `whenLoaded` 立即成功。刚设置新源还没发生首轮更新时不能因队列暂空而提前完成。

`isLoading`、`isLoaded`、`loadProgress` 和 `loadstart / loadend / loaderror` 均描述当前视角加载周期。失败周期在队列收敛后以明确错误结束，晚到等待得到该周期的结果。新周期可以重试。持续移动时允许长期不空闲，调用方可用 `signal` 退出。没有“全球资源全部加载”的承诺。

### 4.4 多 Viewer 隔离与宿主辅助入口

```ts
const viewer = await Viewer.create(container, {
  resources: { baseUrl: '/project-a/assets/', dracoDecoderPath: '/draco/' },
  widgets: { timeline: true, debugPanel: false }
})
console.log(viewer.resources.baseUrl)
viewer.widgets.debugPanel.show = true
```

资源解析器在创建时确定路径。空路径使用内置资源映射，延迟开的云层、星空、字体与解码器都沿用所属实例配置。不得在异步回调重新读取可变全局路径。`resources` 只读路径是 D3 建议，实例隔离不依赖是否开放该查询入口。

| 所有者 | 负责什么 | 释放边界 |
|---|---|---|
| Viewer / Renderer | 加载器、模型、内部纹理、字形图集、缓存监听器、阶段资源、挂件 | 删除相应资源或销毁实例，不影响其他 Viewer |
| 应用 | Anchor 绑定的几何、材质、纹理、灯光及 `scene.raw` 自建对象 | 应用自行释放，Tellux 只解除托管关系 |
| 可共享缓存 | 不可变字节或解析数据 | 缓存键包含来源和参数。共享时按引用生命周期回收，GPU 资源单独管理 |

`timeline` 与 `debugPanel` 的布尔值仅表达初始可见性，首次开启可按需创建。挂件保存 UI 状态。画面与时钟初值仍只写入 `scene.environment`、`effects`、`renderer`、`clock`。迁移时删除调试面板中重复的业务配置来源。字体注册和释放要先完成实例隔离，再确定是否增加 `resources.fonts`。

<a id="space"></a>

## 5. 坐标、原生对象与 Anchor

### 5.1 输入、输出和空值

```ts
interface LonLat { readonly longitude: number; readonly latitude: number }
interface LonLatHeight extends LonLat { readonly height: number }
type LonLatLike = LonLat | readonly [number, number]
type LonLatHeightLike = LonLatHeight | readonly [number, number, number]

interface Coordinates {
  geoToWorld(p: LonLatHeightLike, out?: THREE.Vector3): THREE.Vector3
  worldToGeo(p: THREE.Vector3): LonLatHeight
  geoToScreen(p: LonLatHeightLike): ScreenPosition | null
  worldToScreen(p: THREE.Vector3): ScreenPosition | null
  getLocalToWorldMatrix(p: LonLatHeightLike, frame?: FrameOptions, out?: THREE.Matrix4): THREE.Matrix4
}
```

经度在前、纬度在后，角度用度，高度为椭球高（米）。三维输入必须给高度。元组和对象都在运行时校验，不能把漏传高度当作 0。世界坐标是 ECEF 米，局部坐标是锚点变换前的 Three.js 坐标。地理输出为确定对象。提供 `out` 时写入并返回同一个对象。

| 来源 | 目标 | 调用 |
|---|---|---|
| 地理 | 世界 / 屏幕 | `coordinates.geoToWorld(p)` / `coordinates.geoToScreen(p)` |
| 世界 | 地理 / 屏幕 | `coordinates.worldToGeo(p)` / `coordinates.worldToScreen(p)` |
| 地理 / 世界 | 锚点局部 | `anchor.geoToLocal(p)` / `anchor.worldToLocal(p)` |
| 锚点局部 | 地理 / 世界 | `anchor.localToGeo(p)` / `anchor.localToWorld(p)` |
| 锚点局部 | 屏幕 | `coordinates.worldToScreen(anchor.localToWorld(p))` |
| 屏幕 | 地理 / 对象 | `viewer.pickPosition(p)` / `viewer.pick(p)` |

屏幕原点为 canvas 左上角，单位为 CSS 像素。无有效视口、相机背后或超出视锥时投影返回 `null`。视锥内的点即使被地球或建筑遮挡也可以投影成功。默认不执行遮挡检测。椭球遮挡选项可独立扩展，未列入首批签名。

```ts
const height = viewer.scene.sampleHeight([116, 39])
if (height !== null) console.log(height) // 0 是有效高度

const heights = await viewer.scene.sampleHeightMostDetailed(
  [[116, 39], [117, 40]],
  { source: 'terrain', signal: controller.signal }
)
```

采样输入用 `LonLatLike`。建议同步单点返回 `number | null`，批量按输入顺序返回 `(number | null)[]`。高精度接口返回对应 Promise。无数据、数据源错误、主动取消分别为 `null`、原始错误、`AbortError`。外部信号只取消该调用，不能连带中止其他采样。已有 `undefined` 迁移见 D4。

### 5.2 三种接入方式

| 需求 | 入口 | 典型边界 |
|---|---|---|
| 给 URL，交由引擎管理加载、动画、移除 | `scene.models.add(...)` | 资源由引擎托管 |
| 复用现有 Mesh、Group 或多个对象，按米进行局部编辑 | `scene.anchors.add(...).bind(...)` | Tellux 管定位，应用管对象 |
| 自主维护 ECEF 矩阵和底层场景关系 | `scene.raw.add(...)` | 应用承担精度、拾取、生命周期与渲染兼容性 |

```ts
const factory = viewer.scene.anchors.add({
  id: 'factory', position: [116.391, 39.907, 0],
  heading: 0, pitch: 0, roll: 0, scale: 1
})
const box = new THREE.Mesh(
  new THREE.BoxGeometry(10, 10, 10),
  new THREE.MeshBasicMaterial({ color: '#ff5500' })
)
box.position.y = 5
factory.bind(box)
const world = factory.localToWorld(box.position) // box 是直接子节点
const geo = viewer.coordinates.worldToGeo(world)
factory.unbind(box)
factory.remove()
box.geometry.dispose()
box.material.dispose()
```

`bind(...objects)` 返回锚点，支持链式调用。保留对象局部变换。重复绑定到同一锚点幂等，已有其他父级则拒绝隐式搬移。批量操作先校验所有对象，失败不部分挂载。`unbind`、`unbindAll`、`remove` 和销毁均恢复 Tellux 修改的受管状态，不释放应用资产。`raw` 是 `THREE.Group`，直接绕过门面更改受管变换不保证同步。

### 5.3 三项待实测契约

1. **轴向（D2 已确认，待原型验收）。** 右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北，`scale = 1` 时一单位一米。航向从北顺时针为正。当前 `OBJECT_FRAME` 的 `+X` 西、`+Z` 北，迁移时相差绕 Y 轴半圈。`getLocalToWorldMatrix`、Anchor 和 Model 地理框架必须一致，资产固有前向（如 glTF `+Z`）单独处理。世界与局部互转计入完整姿态和缩放，拒绝不可逆缩放。嵌套对象使用 `getWorldPosition`，不能把子节点的 `position` 当成锚点局部坐标。
2. **精度。** 对外 `matrixWorld` 与 `getWorldPosition` 保持 ECEF。当地球半径约为 6,378,137 米时，直接把绝对坐标转成 Float32 会丢掉 0.12 米偏移。CPU 先相减再转换仍能保留约 0.12 米。普通投影、GPU 世界空间着色、实例和阴影应分别测试。现有 RTC 实例工具不能自动覆盖任意 Mesh 或自定义 Shader。
3. **光照（D2 已确认，待原型验收）。** 默认 `lighting: 'local'`，保留原生材质与前向光照（不被大气管线 `dayLightFactor` 压暗）；显式设为 `'globe'` 时参与地表光照。局部光照标记只解决重复着色，灯光挂到 Group 下不会自动限制照射对象。模型和锚点共同统计光照需求，解绑一个来源不能关闭其他来源。覆盖嵌套与动态新增子节点，恢复原有 Layers。WebGPU 当前无 `LightingMaskPass`，文档需明确边界：不宣称 `post-process` 模式下跨后端按像素隔离等价。

若新轴向或局部光照未通过对照，保留已验证的对象框架或限制支持模式，撤下未验证示例。原生绑定和空间转换可以独立推进。

<a id="interaction"></a>

## 6. 相机、拾取与高亮

### 6.1 统一飞行入口

```ts
const { camera } = viewer
camera.setView({ position: [116.391, 39.907, 2000], heading: 0, pitch: -45, roll: 0 })
const view = camera.getView()

await camera.flyTo({ ...view, pitch: -60, duration: 2 })
const arrived = await camera.flyTo(building, { distance: 500, pitch: -35, duration: 2 })
if (arrived) showBuildingInfo(building)
```

- `flyTo(target, options?)` 优先识别本 Viewer 注册的 Model、Tileset、Entity 或 Anchor 句柄，按包围体取景。位置配置 `flyTo(view)` 中的 `position` 才是相机位置。类型重载把句柄放在前面，运行时用内部品牌和注册关系判别，不能仅测试是否有 `position`。
- 旧句柄、跨实例目标、未就绪或无可用包围体的目标明确拒绝，不把目标原点当成相机位置。调用方可先等待 `ready`。空锚点在未定义取景范围前不自动推断距离。
- `Promise<boolean>` 正常抵达为 `true`，用户输入、后续飞行覆盖、`setView` 或 `cancelFlight()` 中断为 `false`。外部信号取消和销毁以 `AbortError` 拒绝。只结算一次，旧回调不能改写新飞行。
- `controls.enabled = false` 禁止用户输入改变相机或取消程序飞行，仍允许程序控制。只关闭控制器不能关闭普通业务点击事件。临时禁用时在 `finally` 恢复先前值。
- `pitch` 用度，垂直向下为 −90°，水平为 0°，向上为正。`minPitch / maxPitch` 限制用户控制。校验有序范围。以 `(pitch + 90) × π / 180` 为底层换算起点，按真实支点与法向校核。防拖拽失稳的保护与可停留角度分开，设置上限 60° 后不能松手弹回固定 10°。

### 6.2 让调用方明确决定何时拾取

```ts
const stop = viewer.on('mousemove', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.setHover(hit)
})
viewer.on('click', ({ screenPosition }) => {
  const geo = viewer.pickPosition(screenPosition)
  if (geo) console.log(geo)
})
stop() // 仅移除上面的悬停监听
```

鼠标事件提供 `viewer`、`screenPosition`、`originalEvent` 和事件类型。移动事件按动画帧合并。无拾取调用时执行零次射线检测。不要通过 getter、解构或地理位置回填隐式执行第二次拾取。

| 入口 | 目标行为 |
|---|---|
| `pick(p, options?)` | 最近命中或 `null`。默认范围从现有实体、实例、瓦片要素开始。模型纳入默认范围前必须通过正确性与成本验证 |
| `pickAll(p, options?)` | 按距离从近到远返回，未命中为 `[]`。同一图形避免因多条渲染路径重复返回 |
| `pickPosition(p)` | 显式求地理位置，未命中为 `null`。与目标拾取分开，不把投影当作可逆运算 |
| `pick(p, { root: factory.raw, recursive: true })` | 只在指定原生对象子树内测试。命中返回实际对象，可附带所属 `anchor`，不默认把整个工厂变成选中目标 |

`PickResult` 采用 `type` 判别，目标类别为 `entity / model / tilesFeature / instance / object`。共享 `target`、`distance`、`screenPosition`。只有能从本次命中得到精确交点时才填充 `worldPosition` 和地理 `position`，其余为 `null`。模型需要子网格到模型句柄的归属映射，实例须保留实例 ID。`root` 与冲突的非对象 `layers` 组合直接拒绝。

**高亮能力按目标与后端分别验收。** `set(null)` 等价于 `clear()`，`setHover(null)` 只清悬停。`set(model)`、`set(entity)` 和 `set(hit)` 共用解析器。无效目标或不支持的样式在改变状态前报错，保留原选择。目标移除后同步清理失效引用。选择优先于同目标的悬停。`get()` 和 `getHover()` 查询视觉状态，业务选择由应用保存。

当前实体可以拾取但高亮解析会拒绝，模型没有独立默认拾取层，WebGPU 未创建 OutlineEffect。首批示例只组合验证过的目标和具体样式。整组 Anchor 高亮、贴地轮廓、标注和模型子网格需分别验证。静态依据见 [ScenePicker](../../src/sampling/ScenePicker.ts#L13)、[HighlightManager](../../src/highlight/HighlightManager.ts#L79) 与 [OutlineHighlighter](../../src/highlight/OutlineHighlighter.ts#L36)。

<a id="render"></a>

## 7. 自然环境与渲染

### 7.1 Environment 保持平级，明确运行依赖

```ts
const { environment } = viewer.scene
environment.atmosphere.show = true
environment.sky.sun.show = false
environment.lighting.sun.enabled = true
environment.clouds.speed = 0.001 // 当前 WebGL 速度量级
```

太阳盘是否可见与太阳是否参与光照分别设置。天空、星空和云层从属于同一环境，但目前的绘制能力存在后端差异。

| 设置 | 现状与 V2 边界 |
|---|---|
| `atmosphere.show` | 现有大气合成参与天空绘制。首版不承诺关闭大气后仍可独立保留天空。切换时需验证 WebGL 星点残留与 WebGPU 合成器移除 |
| `sky.show` | 目标为统一控制天空背景、太阳盘、月亮盘与星空。独立于大气的组合须先实测。不能只改布尔值却保持原画面 |
| `clouds.show` | 存储用户意图。后端有能力但临时缺少大气、纹理或高度条件时，建议 `active` 反映本帧实际状态。恢复条件后自动恢复，不重写 `show` |
| `lighting.mode` | `post-process` 计算地表光照，`light-source` 使用场景光源。前者仍可能为保留材质的对象启用真实光源。冻结前明确 `sun.intensity` 与 `sky.intensity` 的作用域 |
| `clouds.speed` | 保留原速度参数。示例改用 `0.001` 和 `0.002`。若另需倍率，单独设计，不能把原字段的 1 解释成一倍速 |

后端根本没有实现与由于依赖暂时停用应分别处理。前者在显式启用时反馈不支持，后者保留用户意图。参见 [WebGL 光照条件](../../src/rendering/AtmosphereManager.ts#L477) 和 [WebGPU 云层与合成器](../../src/rendering/WebGPUAtmosphereManager.ts#L176)。

### 7.2 Renderer 管设备，Effects 管普通画面配置

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl', resolutionScale: 1 },
  effects: {
    toneMapping: { mode: 'agx' },
    exposure: { mode: 'manual', value: 5 },
    bloom: { intensity: 0.5 },
    antiAliasing: { mode: 'auto' }
  }
})
viewer.effects.bloom.enabled = false
viewer.effects.bloom.intensity = 0.8 // 只预设参数
viewer.effects.bloom.enabled = true
```

- `renderer.backend`、`transparent`、`antialias` 和 `samples` 为创建期设置，运行时只读。`resolutionScale` 可写，需联动视口、屏幕空间图形和相关渲染目标。`raw` 仅作为互操作出口。
- 无配置时对照现有画面。AgX 开启，手动曝光 5，自动曝光、Bloom、TAA 和 Dithering 默认关闭，Lens Flare 默认开启。抗锯齿 `auto` 在 WebGL 使用现有 SMAA 默认，在 WebGPU 保留默认关闭 TAA 的行为。`none` 仅禁用后处理抗锯齿。
- `effects.exposure.value` 是手动预设，`current` 是当帧实际值。自动模式不覆盖手动预设，切回手动后恢复。`min / max / speed` 只在自动模式生效。
- 对具有 `enabled` 的可选效果，初始化省略使用默认值，布尔值显式开关，参数对象默认开启，显式 `enabled: false` 优先。运行时写参数不自动开启。关闭效果仍保留配置门面，不要求应用先注册 Stage。

| 能力 | 当前 WebGL 路径 | 当前 WebGPU 路径 | V2 建议 |
|---|---|---|---|
| Bloom / Lens Flare | 有 | 有 | 保留具名配置，分别校验默认画面 |
| SMAA / TAA | SMAA | TAA | `mode: 'auto' / 'none' / 'smaa' / 'taa'`，显式指定不支持项时报错 |
| Dithering / Outline | 有 | 当前无对应实现 | 不静默开启，不宣称后端等价 |
| 硬件抗锯齿 | 创建参数 `antialias` | 创建参数 `antialias / samples` | 不能由 Canvas 参数推断离屏链的实际采样数 |
| 云 | 依赖大气等条件 | 当前为空实现 | 支持条件与显示意图分离 |
| 法线 / 速度 | 法线按条件生成，无通用速度附件 | MRT 按需申请 | 首版不进入公共资源承诺 |

能力检查以实际运行路径为准，包括强制使用 WebGL 的情况。默认配置选择可用路径，显式要求不支持的功能时，创建阶段拒绝，运行时操作失败且原状态不变。错误需标出能力、后端和可选路径。只提供关闭或禁用值不应使初始化失败。

### 7.3 Pipeline 仅开放经过验证的逻辑阶段

普通开发无需了解此节。`pipeline` 不进入 `ViewerOptions`。内置效果和自定义阶段共享逻辑顺序与生命周期约定，WebGL 使用自身的 Pass 链，WebGPU 使用自身的节点图。用户阶段集合只含用户注册项。

```ts
// grayscale 是应用提供的候选效果，必须具备所选后端的实现。
const viewer = await Viewer.create(container, { useDefaultRenderLoop: false })
const { pipeline } = viewer
if (pipeline.supports({ phase: 'afterScene', requires: ['color'] })) {
  const stage = pipeline.stages.add({
    id: 'grayscale', phase: 'afterScene', effect: grayscale
  })
  stage.enabled = true
}
viewer.useDefaultRenderLoop = true
```

| 首批候选 | 精确插入位置 | 验证失败后的处理 |
|---|---|---|
| `afterScene` | 场景与环境、透明内容合成之后，Bloom 等画面效果之前。最终叠加的屏幕标注不在输入中 | 无法保证同一含义时暂缓开放 |
| `beforeToneMapping` | HDR 效果链结束后，引擎最终输出变换前。关闭色调映射时仍位于输出颜色转换前 | 若与前者无可验证差异，首批只开放一个挂点 |

**初版只验证线性 HDR 颜色输入。** 每个阶段读取上游颜色，产生同空间的下游颜色。引擎拥有输入、目标切换、裁剪、深度、最终输出及颜色空间转换。自定义阶段不持有跨帧借用纹理，不直接改写系统渲染状态。`afterOpaque`、`beforeTransparent`、`afterToneMapping`、通用法线和速度附件不纳入本轮冻结。深度必须先定义可见层、编码、反转深度、分辨率和有效期，依赖深度的扫描效果不能充当首版最小示例。

- `supports` 只查询挂点与资源组合。`add` 还要检查 ID、当前后端实现与资源需求。相同阶段按注册顺序执行。失败时保持上一条可用管线。
- `enabled = false` 后停掉该段绘制和专属附件需求。移除、重建或销毁时，阶段私有资源恰好释放一次。`removeAll()` 不得移除系统合成、内置效果或最终输出。
- `inspect()` 只返回逻辑阶段、顺序和启用状态的只读快照。执行中出错时恢复渲染状态，报告具体阶段，下一帧仍可恢复。后端回调类型、编译失败恢复和资源释放协议必须先通过原型。
- 当前 WebGL 的插入依据见 [Pass 顺序](../../src/rendering/PostProcessingManager.ts#L246)，WebGPU 见 [节点组合](../../src/rendering/WebGPUPostProcessingManager.ts#L161)。内部存在对应位置不等于已经提供公共扩展点。

<a id="example"></a>

## 8. 贯穿示例 · 地图、模型、原生设备与交互

以下示例面向目标 WebGL 路径。宿主提供容器、标签元素和示例资源。首帧只关闭引擎启动提示，建筑资源单独决定是否飞行。鼠标移动仅拾取需要的瓦片要素。退出时先停止订阅，销毁 Viewer 解除绑定，再释放应用自有资产。

```ts
import { Viewer } from 'tellux'
import * as THREE from 'three'

async function mountPark(container: HTMLElement, label: HTMLElement, loading: HTMLElement) {
  const viewer = await Viewer.create(container, {
    renderer: { backend: 'webgl' },
    scene: {
      globe: { terrain: { type: 'url', url: '/terrain/' } },
      environment: { atmosphere: { show: true } },
      overlays: [{ id: 'base', source: { type: 'xyz', url: '/map/{z}/{x}/{y}.png' } }],
      tilesets: [{ id: 'city', source: { type: 'url', url: '/city/tileset.json' } }]
    },
    camera: { controls: { enabled: true } },
    effects: { bloom: { enabled: false, intensity: 0.5 } }
  })
  const { scene, coordinates, camera, highlight } = viewer
  const listeners = new AbortController()
  const { signal } = listeners
  const position = [116.391, 39.907, 20] as const
  const device = new THREE.Mesh(
    new THREE.BoxGeometry(10, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#ff5500' })
  )
  const world = new THREE.Vector3()
  const shutdown = () => {
    if (signal.aborted) return
    listeners.abort()
    viewer.destroy() // 同时解除 Anchor 的绑定
    device.geometry.dispose()
    device.material.dispose()
    label.hidden = true
    loading.hidden = true
  }

  try {
    viewer.on('error', event => console.error(event), { signal })
    const building = scene.models.add({
      id: 'building', position,
      source: { type: 'gltf', url: '/models/building.glb' }
    })
    device.position.set(20, 5, 0)
    scene.anchors.add({ id: 'factory', position }).bind(device)

    viewer.on('preUpdate', ({ deltaTime }) => {
      device.rotation.y += deltaTime
    }, { signal })
    viewer.on('postRender', () => {
      const p = coordinates.worldToScreen(device.getWorldPosition(world))
      label.hidden = p === null
      if (p) label.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)'
    }, { signal })
    viewer.on('mousemove', ({ screenPosition }) => {
      highlight.setHover(viewer.pick(screenPosition, { layers: ['tilesFeature'] }))
    }, { signal })
    viewer.on('click', ({ screenPosition }) => {
      const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
      highlight.set(hit)
    }, { signal })

    void viewer.when('firstRender', { signal }).then(() => {
      loading.hidden = true
    }).catch(error => {
      if (!signal.aborted) {
        console.error(error)
        shutdown()
      }
    })
    void building.ready.then(async () => {
      if (!signal.aborted && !building.removed) {
        await camera.flyTo(building, { distance: 500, pitch: -35, duration: 2 })
      }
    }).catch(error => {
      if (!signal.aborted) console.error('建筑加载或取景失败', error)
    })
    return shutdown
  } catch (error) {
    shutdown()
    throw error
  }
}
```

标签定位假定其容器与画布左上角对齐。需要地平线遮挡时还须额外做可见性判断。挂载函数在资源完成前返回清理函数，宿主卸载时即可调用。初始 URL、后端能力和样式应由实际示例工程验证。

<a id="migration"></a>

## 9. 现有 API 到目标 API 的迁移

现行约束以 [已采纳的 API 决策](../decisions/API稳定版设计决策.md#L13) 为准。V2 延续独立集合、地形单例、原生 `raw`、输出效果独立于场景和高亮样式集中管理。把集合放到 Scene 是为了集中内容归属。引入异步工厂是为了减少半初始化对象。仅命名收益的调整可在发布决策时放弃。

### 9.1 路径和行为必须一起核对

| 当前公开面 | V2 目标或建议 | 迁移风险 |
|---|---|---|
| `new Viewer`、`viewer.ready`、已有 `Viewer.create` | 统一 `await Viewer.create(...)` | 现有工厂已存在。收回公开构造权另行决策，不能直接删构造函数 |
| 无等价全局加载事件 | `when('firstRender')` | 替换 V1 设想的 `load`，不能替代业务就绪 |
| `viewer.globe / terrain` | `scene.globe / scene.globe.terrain` | 保留 `whenLoaded`（与 `isLoaded` / `loadend` 一致），明确新周期、失败和晚到等待 |
| `viewer.overlays / tilesets / models` | `scene.overlays / tilesets / models` | 数据源统一放到 `source`。检查初始列表、排序、模型失败留存 |
| `viewer.entities`、原 `scene.entities.transparency` | `scene.entities` 集合及其 `transparency` | `getById → get`、`values → list()`、`contains → has`，初始项放 `items`，查空转 `null` |
| `viewer.hism` | `scene.instances` | 审查原型、统计、单实例拾取及声明可达性。`scene.anchors` 为新增空间入口 |
| `scene.atmosphere`、其 `sky / lighting`、`scene.clouds` | `scene.environment.{atmosphere,sky,lighting,clouds}` | 检查强度、可见性、速度单位和依赖 |
| `viewer.controls`、`camera.getState`、`viewer.flyToTarget` | `camera.controls`、`camera.getView`、`camera.flyTo` | 视角对象形状、角度范围和异步返回均变动 |
| `cartographicToVector3 / cartographicToMatrix4` | `coordinates.geoToWorld / getLocalToWorldMatrix` | D2 可能旋转现有模型朝向。原生资产、局部偏移和持久化姿态一起迁移 |
| `viewer.pickCartographic`、事件 `position / pick / picks / cartographic` | `viewer.pickPosition`、事件 `screenPosition` 加显式拾取 | 旧事件自动求值移除。检查结果类别和空值 |
| `viewer.highlighter` | `viewer.highlight` | D4 可保留原名。识别不支持的目标时禁止隐式清空 |
| `viewer.postProcess` | `viewer.effects` | `toneMapping.exposure → exposure.value`，`autoExposure → exposure.mode`，`smaa / taa → antiAliasing.mode` |
| `bloom: { intensity: 0.5 }` | 初始化时开启 | 如需保持关闭，迁移时补 `enabled: false`。运行时赋值仍只改参数 |
| Viewer / Clock 的 `on / off` 返回 `this` | `on / once` 返回退订函数，`off` 返回 `void` | 改写链式订阅，核对解除与取消 |
| `viewer.sampleHeight*` | `scene.sampleHeight*` | 单点及批量 `undefined → null`，高度 0 仍有效，异步可传 `signal` |
| `tellux.baseUrl`、`dracoDecoderPath` | `resources.baseUrl / dracoDecoderPath` | 多 Viewer 场景移除共享写入，旧默认设置如保留只在创建时取快照 |
| 调试面板的画面初值 | 对应领域自身初值 | 去掉面板重复持有的配置，保留 UI 设置 |
| `tellux`、`tellux/assets` | 保留主入口与资产入口，候选新增 `tellux/three` | 子入口须完成构建映射、类型与真实包消费验证 |

### 9.2 发布前必须独立批准的变更

建议先在独立预览版本验证迁移，再决定切换版本与支持周期。若采用过渡期，只为无歧义的旧路径提供共享同一状态的薄别名。对同名不同返回值、隐式开启、坐标轴翻转等行为，明确按版本切换并提供脚本或人工检查项。无法从调用推断用户意图时，不做静默转换。

允许一次切换的前提是完整映射、代表性旧应用迁移和回退演练通过。否则保留现有稳定入口，新能力独立试用。审议新的 ADR 时列出覆盖的历史条款、迁移窗口、发版说明与撤销方式。未批准前，保持现有 `package.json`、公开声明、文档与 Skill 不变。

<a id="review"></a>

## 10. 外部评审逐项处理记录

“已纳入”仅指设计文本已有处理方式。最后一列是进入冻结前必须满足的条件。P 编号对应下一节。

| 编号 | 答辩立场 | V2 处理 | 验收或剩余决策 |
|---|---|---|---|
| F-01 | Trade-off | 共享逻辑阶段，后端分别执行，只验证两个 HDR 挂点 | P4 两端同一颜色效果，输出只转换一次 |
| F-02 | Accept | 首帧与业务解耦，手动模式明确驱动方。原示例曾恢复循环，不是所有手动场景都会死锁 | D1、P5 覆盖空场景、隐藏容器、404、取消与晚到等待 |
| F-03 | Accept | 明确 CPU ECEF、局部轴向和光照域。精度风险按实际计算路径区分 | D2、P3 测试普通网格、阴影、灯光及世界空间着色 |
| F-04 | Trade-off | 保留从零设计前提，发布版本与旧 ADR 替代单独审批 | D4、D5、P0/P8 逐符号核对与迁移演练 |
| F-05 | Accept | 句柄身份优先识别、禁用输入生效、飞行结果区分正常中断和失败 | P6 交叉验证覆盖、取消、销毁和无未处理拒绝 |
| F-06 | Accept | 移除隐式拾取，分开声明命中和高亮能力 | P6 检查调用次数、失效目标与各后端样式 |
| F-07 | Accept | 环境分组保留，区分配置、依赖及实际生效范围 | P4 覆盖大气、天空、云和局部光源组合 |
| F-08 | Accept | 路径、字体与 GPU 生命周期按实例隔离。未断言当前任意销毁必然波及其他实例 | P1 双实例延迟加载和交错销毁 |
| F-09 | Accept | 统一角度，拆开拖拽保护和回弹上限 | P6 验证水平线、60° 仰视及松手行为 |
| F-10 | Accept | 失败留存、身份隔离、贴地图形、异步实例和初始化回滚 | P2 六集合复用同一组行为用例并补各自特例 |
| F-11 | Accept | 写明 AA 选择、硬件采样边界和云速量级 | P4 默认画面对照与不支持项校验 |
| F-12 | Accept | 保留 `*Like`、高度必填、投影裁剪和采样取消 | P3/P6 坐标往返、遮挡边界、取消互不影响 |
| F-13 | Accept | 扩展已有门禁，细分原型、迁移和回滚 | P0–P9 各自可验收 |
| Q-01 | 建议 | 资源只读查询、挂件可控、业务配置单一来源 | D3、P1/P7 |
| Q-02 | 建议 | 采样未命中采用 `null` | D4、P2/P8 覆盖批量与零高 |

<a id="gates"></a>

## 11. 实施顺序与冻结门槛

每阶段独立提交和验收。P1–P6 可先在旧门面背后试验，P3、P4 互不阻塞。阻塞项未通过时维持当前公开面，不以提前改名作为完成标志。

| 阶段 | 可交付结果 | 最小验收与失败退出 |
|---|---|---|
| P0 基线 | 对照值、类型、行为、默认参数和真实调用点 | 核实源码、发布包与消费者的差异，保留旧样例及默认画面对照。缺失映射继续使用旧清单 |
| P1 资源隔离 | 实例级资源解析、字体与 GPU 生命周期 | A/B 不同路径和同名字体，延迟开云，交错销毁，B 不再发往 A 的请求且文字保持正常。异常时暂不开放实例配置 |
| P2 集合 | 通用集合、加载状态和等待约定 | 同 ID 重建、跨 Viewer 删除、旧请求晚到、重复 ID 回滚、404 留存、贴地读写、实例计数、资源换代。按集合回退 |
| P3 Anchor | 地理框架、原生绑定与光照验证记录 | 见下方原型 A。未通过的轴向或材质路径不冻结 |
| P4 渲染 | 双后端阶段与环境能力矩阵 | 见下方原型 B。必要时仅开放内置效果 |
| P5 生命周期 | 可重放首帧、事件及取消测试 | 自动与手动、布局从零恢复、空场景、业务失败、致命错误、重复销毁。未通过时不发布新里程碑 |
| P6 交互 | 相机、拾取、高亮契约 | 同结构视角与目标、禁用输入、飞行覆盖、屏幕边缘、无监听与纯坐标监听零拾取、显式拾取无额外求交、错误不清空状态 |
| P7 门面 | 目标树、同构配置及调用样例 | 在各模块验收后切换路径。确认无双份状态，旧门面仍可独立回退 |
| P8 包与迁移 | 逐符号迁移表、发布 ADR、真实包消费用例 | 安装打包产物，分别从主入口、资产与新增子入口导入、运行并生成消费者声明。失败则不切包入口 |
| P9 推广前回归 | 公开文档、双语 JSDoc、README、Skill、独立示例与 Sandcastle 同步 | 运行类型检查、单测、发布构建、双后端页面及迁移场景，保留结果。未满足发布条件不推广新契约 |

P7 待验收项 [#25](https://github.com/cyanfish-x/tellux/issues/25) 关注裸球加载参数。候选路径为初始化与运行时同构的 `scene.globe.tileLoading`。验证裸球的 `errorTarget`、`imageryResolution`、`enableTileSplitting` 是否分别作用于瓦片选择、影像合成和虚拟细分。切换到地形时使用地形自身配置，关闭地形、替换主影像和重建裸球后恢复用户配置。双后端分别检查默认值与运行时修改。哪些参数保留待[影像实验](../research/天地图双层影像实验.md)收敛后决定。

### 原型 A · 同一台设备的三个位置来源

赤道零经度、中纬度、近极区分别建立锚点。使用一根向东 100 米的轴、一根向北 50 米的轴和相距 0.12 米的两个标记。先零姿态，再换航向和非单位缩放。对照 `localToWorld`、`getLocalToWorldMatrix` 和 `getWorldPosition` 的 ECEF 结果，校核逆变换和屏幕位置。记录现有 OBJECT_FRAME 与候选轴向的差别。近极区用确定的经线参考，不能靠目测判断东西。

固定相机后缓慢移动，依次测试无光材质、标准材质加点光源、阴影、世界坐标 Shader、实例矩阵。分别记录 CPU 往返误差、像素抖动、光照重复及解绑后状态。对照旧模型路径和相机相对参考场景。先约定目标设备、视距和像素容差，再根据数据判定。不能用单次 CPU 精度演算替代 GPU 画面验收。

### 原型 B · 同一颜色变换的两个挂点

固定时间、相机、曝光、输出尺寸和输入场景，加入高亮度物体、半透明面、Bloom 和屏幕标注。双后端分别运行无扩展、恒等效果、颜色增益三个用例。在 Bloom 阈值附近检查两个挂点的输出差异，检查标注不被二次调色，关闭阶段恢复基准图。复测 AA、色调映射开关、重设尺寸、重复启停、编译故障与销毁。

记录当前后端、颜色空间、效果顺序、额外帧耗时与附件分配。禁用后无持续额外绘制，移除后无残留资源。再组合大气开关、天空和星空、云层、局部材质与光照强度。若某一组合无法兑现，改为显式不支持，不能把空实现写入稳定能力表。

### 现有门禁如何扩展

[构建脚本](../../package.json#L28) 已运行 [产物 API 测试](../../src/test/distApiSurface.test.ts#L20)。现有测试校验包映射、导出、内部成员泄漏、部分签名和构造权限。消费者样例通过相对路径引入 `./index`，并启用 `noEmit` 和 `skipLibCheck`，不足以证明真实应用能从 npm 包生成声明。

1. **L1** 保留导出快照，新增子入口的运行时值和类型分别核对。
2. **L2** 补齐重载、可写性、事件返回值、不可构造性和不应通过的调用。
3. **L3** 加入本节资源、取消、错误、默认值及跨 Viewer 行为用例。
4. **L4** 对真实打包产物建立独立 TypeScript 消费者。使用包名解析，开启声明生成并关闭 `skipLibCheck`。对外导出持有模型、实例统计和相机状态的函数，排查实现类泄漏。
5. **L5** 同一调用贯穿 README、文档、Skill、示例及 Sandcastle。实际跑通主路径、失败恢复与销毁。构建后才判断产物门禁结果。

<a id="exports"></a>

## 附录 · 现有导出逐符号去向

依据 [publicApiSurface.ts](../../src/build/publicApiSurface.ts#L14) 的源码基线分组列出 **51 个值导出和 167 个类型导出**。每个原名在对应类别仅列一次。下表是建议去向，未对发布 tarball 作一致性认证。原名留在主入口也需要单独检查签名和行为。`tellux/three` 是目标子入口，当前只有 `tellux` 与 `tellux/assets`。

### A. 值导出

| 处置分组 | 现有符号 | 目标与核查事项 |
|---|---|---|
| 主入口保留（5） | `Viewer`、`Clock`、`AtmosphereLightingMode`、`DEFAULT_POINT_CLOUD_SHADING`、`resolvePointCloudShading` | 保留当前用途，Viewer 构造权限单独确认 |
| 主入口保留值（7） | `Entity`、`IconGraphics`、`PointGraphics`、`PolygonGraphics`、`PolylineGraphics`、`SymbolGraphics`、`TextGraphics` | 不要因示例使用 import type 就删除运行时值，验证 instanceof 和构造权限 |
| 主入口保留门面（6） | `Camera`、`Globe`、`Scene`、`Terrain`、`ViewerRenderer`、`ImageryLayer` | 原生实现走 .raw，保留必要的运行时身份 |
| 按领域迁移（6） | `EntityManager`、`HismManager`、`LayerManager`、`ModelManager`、`SceneTilesetCollection`、`HighlightManager` | 依次映射 entities、instances、overlays、models、tilesets、highlight。先核查值引用，再决定是否仅导出门面类型 |
| 控件保留（3） | `DebugSettingsPanel`、`Timeline`、`SpringControl` | 前两项接入 widgets，独立控件仍保留原有调用能力 |
| 候选移入 tellux/three（8） | `TelluxGlobeControls`、`RTCAutoUniforms`、`applyRTCInstancing`、`setRTCMatrixAt`、`PositionPipeline`、`createRTCPositionPipeline`、`createRTCPositionStage`、`hasTelluxPositionPipeline` | 高级原生互操作，保留相应具名类型 |
| 候选移入 tellux/three（6） | `HismCluster`、`HismPickMarker`、`createInstancedVegetationPipeline`、`createWindSwayLeavesMaterial`、`createWindSwayStage`、`createWindSwayUniforms` | 高级实例、植被和材质。核查实际依赖与独立 tree shaking |
| 统计迁移（1） | `collectHismRuntimeStats` | 常用查询并入 scene.instances.getRuntimeStats，先保留独立工具的外部消费测试 |
| 字体工具保留（2） | `loadMsdfAtlas`、`disposeMsdfAtlas` | 独立加载与调用方自行管理的图集 |
| 实例化后迁移（3） | `preloadFontMsdfAtlas`、`setMsdfAtlasForFont`、`disposeGlyphAtlases` | 待定义实例级注册与释放。禁止用全局清空代替单实例销毁 |
| 资产入口保留（2） | `telluxAssetFileNames`、`telluxAssetUrls` | 保留 tellux/assets 和现有根入口再导出，按包体评估是否收敛 |
| 待发布决策（2） | `default`、`tellux` | 主推命名导入。迁移 baseUrl 前不直接删除默认对象和同名具名对象 |

### B. 类型导出

| 处置分组 | 现有符号 | 目标与核查事项 |
|---|---|---|
| 坐标与采样（9） | `CartographicFrameOptions`、`HeightSamplingSource`、`LonLat`、`LonLatHeight`、`LonLatHeightLike`、`LonLatLike`、`SampleHeightMostDetailedOptions`、`SampleHeightOptions`、`ScreenPosition` | 保留四个坐标类型、输入宽化和屏幕位置，更新采样取消与框架配置 |
| 相机与飞行（13） | `CameraDestination`、`CameraEllipsoid`、`CameraEllipsoidProvider`、`CameraFlightEasingFunction`、`CameraFlyToOptions`、`CameraOrientation`、`CameraProjectionOptions`、`CameraSetViewOptions`、`CameraState`、`FlyToTargetOffset`、`FlyToTargetOptions`、`FlyToTargetTarget`、`ViewerControls` | 归入 Camera 和 Controls。CameraState 对应 getView，合并取景目标与飞行选项 |
| 时间（7） | `ClockChangeEvent`、`ClockChangeReason`、`ClockEventListener`、`ClockEventMap`、`ClockOptions`、`ClockTickEvent`、`DateTimeInput` | 根入口保留，验证事件及返回值 |
| 影像和矢量（20） | `CesiumIonImagerySourceOptions`、`GeoJSONData`、`GeoJSONFeature`、`GeoJSONFeatureCollection`、`GeoJSONFeatureProperties`、`GeoJSONFeatureStyle`、`GeoJSONGeometry`、`GeoJSONGetStyleCallback`、`GeoJSONImagerySourceOptions`、`ImageryLayerOptions`、`ImageryLayerSourceOptions`、`ImageryLayerStyleOptions`、`MVTFeatureProperties`、`MVTFeatureStyle`、`MVTGetStyleCallback`、`MVTImagerySourceOptions`、`WMSImagerySourceOptions`、`WMTSImagerySourceOptions`、`WMTSTileMatrix`、`XYZImagerySourceOptions` | 根入口保留数据源类型，图层选项适配 overlays 的 source |
| 地形（10） | `CesiumIonTerrainOptions`、`TerrainEventListener`、`TerrainEventMap`、`TerrainLoadErrorEvent`、`TerrainLoadEvent`、`TerrainOptions`、`TerrainRenderOptions`、`TerrainTileLoadingOptions`、`TiandituTerrainOptions`、`UrlTerrainOptions` | 根入口保留，按资源代次与等待语义调整事件 |
| 瓦片与点云（10） | `CesiumIon3DTilesetOptions`、`Load3DTilesetOptions`、`Picked3DTilesFeature`、`PointCloudShadingOptions`、`ResolvedPointCloudShading`、`Scene3DTileLoadingOptions`、`ThreeDTilesRenderOptions`、`TilesetFeatureProperties`、`TilesetLayer`、`Url3DTilesetOptions` | 归入 tilesets，保留点云配置和要素属性 |
| 模型（5） | `AddModelOptions`、`GltfModelLightingMode`、`GltfModelMaterialMode`、`GltfModelOptions`、`ModelLayer` | 归入 models，ModelLayer 对应 Model，更新姿态和加载契约 |
| 实例化（11） | `AddHismLayerOptions`、`HismApplyInstanceMatrix`、`HismArchetype`、`HismInstancePlacement`、`HismLayer`、`HismLayerRuntimeStats`、`HismLodLevel`、`HismManagerOptions`、`HismMeshPart`、`HismPickResult`、`HismRuntimeStats` | 使用 Instances 领域的稳定类型替代实现类。高级原型参数保留能力，逐个核对新旧字段 |
| 高级 Three.js（9） | `PositionPipelineApplyOptions`、`PositionPipelineComposeOptions`、`PositionPipelineStage`、`PositionPipelineStageContext`、`TelluxRenderer`、`TelluxWebGLRenderer`、`TelluxWebGPURenderer`、`WindSwayLeavesMaterialOptions`、`WindSwayUniformValues` | 与对应高级值一并评估迁至 tellux/three，主入口的 raw 类型仍须可达 |
| 控件（4） | `DebugSettingsPanelOptions`、`SpringControlOptions`、`TimelineOptions`、`ViewerWidgetOptions` | 保留 UI 配置，剥离调试面板的重复业务初值 |
| 字体（5） | `GlyphTextConfig`、`GlyphTextRun`、`MsdfAtlas`、`MsdfAtlasData`、`MsdfGlyphMetrics` | 保留资产数据与字形配置，核对资源作用域 |
| 实体（14） | `EntityOptions`、`EntityTransparencyMode`、`GraphicOutlineOptions`、`IconOptions`、`PointOptions`、`PolygonOptions`、`PolygonOutlineOptions`、`PolylineOptions`、`SymbolAnchor`、`SymbolOptions`、`SymbolTextRelative`、`TextOptions`、`ViewerEntityOptions`、`ViewerEntityTransparencyOptions` | 归入 entities，保留透明度与图形样式，明确贴地属性 |
| 输入事件与拾取（13） | `PickEntityOptions`、`PickObjectOptions`、`PickedEntity`、`PickedObject`、`ViewerClickEvent`、`ViewerEvent`、`ViewerEventListener`、`ViewerEventMap`、`ViewerMouseEvent`、`ViewerMouseMoveEvent`、`ViewerPickLayer`、`ViewerPickOptions`、`ViewerPickResult` | 迁移到显式拾取与判别联合，区分屏幕位置和地理位置 |
| 高亮（4） | `HighlightTarget`、`ViewerHighlightOptions`、`ViewerHighlightOutlineOptions`、`ViewerHighlightOverlayOptions` | 按目标和样式能力更新类型，保持一个操作入口 |
| 环境（15） | `CloudQualityPreset`、`CloudShadowQuality`、`ViewerAtmosphereLightingOptions`、`ViewerAtmosphereNightOptions`、`ViewerAtmosphereOptions`、`ViewerAtmospherePhotometricOptions`、`ViewerAtmosphereScatteringOptions`、`ViewerAtmosphereShadowOptions`、`ViewerAtmosphereSkyOptions`、`ViewerAtmosphereStarsOptions`、`ViewerCloudLayerOptions`、`ViewerCloudLookOptions`、`ViewerCloudOptions`、`ViewerCloudShadowOptions`、`ViewerFallbackAmbientLightOptions` | 迁入 scene.environment，字段按光照域拆分 |
| 内置效果（9） | `LensFlareQuality`、`ToneMappingMode`、`ViewerAutoExposureOptions`、`ViewerBloomOptions`、`ViewerLensFlareOptions`、`ViewerLensFlareThresholdOptions`、`ViewerPostProcessOptions`、`ViewerPostProcessStageOptions`、`ViewerToneMappingOptions` | 迁入 effects，原 Stage 配置不自动视作自定义管线阶段 |
| 资源配置（1） | `TelluxConfig` | 转为实例创建选项，旧全局对象按 D5 决策 |
| 资产名称（1） | `TelluxAssetName` | 保留资产入口与既有根入口可达性 |
| 根配置与公共值类型（7） | `ColorInput`、`SurfaceMaterialMode`、`ViewerOptions`、`ViewerRendererOptions`、`ViewerRendererType`、`ViewerSceneOptions`、`ViewerSurfaceMaterialOptions` | 保留可复用值类型，更新 Viewer、Scene、Renderer、Globe 的配置路径 |
