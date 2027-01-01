# Viewer API

`Viewer` 是 Tellux 的主组合根门面。所有托管门面类（含 `Viewer`）均收口为私有构造函数，统一通过异步工厂 `Viewer.create()` 创建。

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create(container, options)
const viewerById = await Viewer.create('viewer', options)

// 等待首帧合格提交（仅承诺首帧提交，不代表地形或模型已加载完成）
await viewer.when('firstRender')
```

## 静态工厂

### `static create(container, options?): Promise<Viewer>`

异步创建 Viewer 并完成渲染器及必需子系统的初始化。参数与初始 ID 校验失败、必要能力缺失或初始化异常时，已创建的 DOM、监听器与 GPU 资源会自动回滚销毁并拒绝 Promise。

#### `container`

类型：`HTMLElement | string`

挂载 canvas 的容器元素或其 `id`。容器须具备有效的非零宽高。

#### `options`

类型：`ViewerOptions`

声明式同构配置项，仅接受 `renderer`、`scene`、`camera`、`clock`、`effects`、`highlight`、`resources`、`widgets` 与 `useDefaultRenderLoop`。完整字段见 [类型入口](/api/types)。

## 属性

### `container`

类型：`HTMLElement`（只读）

挂载的容器元素。

### `destroyed`

类型：`boolean`（只读）

Viewer 是否已销毁。销毁后所有新异步操作会拒绝。

### `useDefaultRenderLoop`

类型：`boolean`（可读写，默认 `true`）

Tellux 是否自动接管动画循环。设为 `false` 后需自行调用 `viewer.render()` 推进渲染；手动模式下 `when('firstRender')` 不会擅自启动循环，`sampleHeightMostDetailed` 等任务也需要调用方继续推进帧循环。

### `scene`

类型：`Scene`

场景内容、地球/地形、自然环境与高度采样门面：

- `globe`：裸球与地形表面（`show` / `opacity` / `material` / `tileLoading` / `ellipsoid` / `raw` / `terrain`）。
- `environment`：自然环境（`atmosphere` / `sky` / `lighting` / `clouds`）。
- `overlays`：影像与矢量叠加图层集合（`LayerManager`）。
- `tilesets`：独立场景 3D Tiles 集合（`SceneTilesetCollection`）。
- `models`：引擎托管的 glTF / GLB 模型集合（`ModelManager`）。
- `entities`：地理实体集合与透明渲染配置（`EntityManager`，含 `transparency`）。
- `instances`：大规模批量实例化图层集合（`HismManager`）。
- `anchors`：局部地理参考系集合（`AnchorManager`，用于绑定原生 Three.js `Object3D` 子树）。
- `sampleHeight()` / `sampleHeightMostDetailed()`：高度采样入口。
- `raw`：底层 `THREE.Scene`。

全部六个集合遵循统一的最小契约：`size`、`add`、`get(id)`（无则返回 `null`）、`has(id)`、`list()`、`remove(idOrHandle)`、`removeAll()` 与 `Iterable`。

### `camera`

类型：`Camera`

视角与控制器门面：

- `controls`：`ViewerControls`（`enabled` / `enableDamping` / `dampingFactor` / `minDistance` / `maxDistance` / `minPitch` / `maxPitch` / `rotationSpeed` / `zoomSpeed` / `raw`）。
- `allowUnderground`：是否允许相机穿入地下，默认 `false`。
- `isFlying`：当前是否正在执行程序飞行。
- `raw`：底层 `THREE.PerspectiveCamera`。
- `setView(options)` / `getView()` / `flyTo(target, options?)` / `cancelFlight()`。

### `clock`

类型：`Clock`

统一的场景模拟时钟（驱动太阳、月亮、大气与时间条控件）。

- `currentTime`：读取与赋值均为 `Date` 副本；初始化时支持 `Date | string | number`。
- `shouldAnimate`：是否随渲染循环推进。
- `multiplier`：时间倍率（负数表示倒放）。
- `tick(deltaSeconds)`：手动推进时间。Viewer 默认在循环中自动推进，应用勿重复调用。
- `on(type, listener, options?)` / `once(type, listener, options?)`：支持 `'change'` 与 `'tick'`，返回幂等退订函数 `() => void`。
- `off(type, listener)`：返回 `void`。

### `renderer`

类型：`ViewerRenderer`

渲染器门面：

- `backend`：只读渲染后端（`'webgl' | 'webgpu'`）。
- `transparent` / `antialias` / `samples`：创建期只读属性。
- `resolutionScale`：可读写像素比。不要直接调用 `renderer.raw.setPixelRatio()`。
- `raw`：底层 `TelluxRenderer`（`TelluxWebGLRenderer | TelluxWebGPURenderer`）。

### `effects`

类型：`EffectsSettings`

内置画面效果门面，与 `ViewerOptions.effects` 同构：

- `exposure`：`mode`（`'manual' | 'auto'`）/ `value`（手动预设）/ 只读 `current`（当帧实际值）/ `min` / `max` / `speed`。
- `toneMapping`：`enabled` / `mode`（默认 `'agx'`）。
- `bloom`：`enabled` / `intensity` / `radius` / `luminanceThreshold` / `luminanceSmoothing`。
- `lensFlare`：`enabled` / `intensity` / `quality` / `threshold`。
- `antiAliasing`：`mode`（`'auto' | 'none' | 'smaa' | 'taa'`）。
- `dithering`：`enabled`。

### `pipeline`

类型：`PipelineManager`

双后端统一的自定义线性 HDR 渲染阶段扩展（仅运行时入口，不进入 `ViewerOptions`）：

- `backend`：只读后端标识。
- `stages`：用户阶段集合（`size` / `add` / `get` / `has` / `list` / `remove` / `removeAll` / `Iterable`）。
- `supports({ phase, requires? })`：查询当前后端是否支持指定逻辑挂点（`'afterScene' | 'beforeToneMapping'`）与资源需求（首批为 `['color']`）。
- `inspect()`：返回深度冻结的逻辑阶段检查快照。

### `coordinates`

类型：`Coordinates`

全局空间坐标转换门面（经度在前、纬度在后，度；高度为椭球高，米，必填；世界坐标为 ECEF 米）：

- `geoToWorld(p, out?)` → `THREE.Vector3`
- `worldToGeo(p)` → `LonLatHeight`
- `geoToScreen(p)` → `ScreenPosition | null`
- `worldToScreen(p)` → `ScreenPosition | null`
- `getLocalToWorldMatrix(p, frame?, out?)` → `THREE.Matrix4`（右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北）

### `highlight`

类型：`HighlightManager`

统一高亮门面：

- `outline`：描边高亮样式（仅 WebGL）。
- `overlay`：3D Tiles 叠加高亮样式。
- `set(target | null)`：设置选中高亮；传入 `null` 等价 `clear()`。
- `get()`：返回当前选中目标或 `null`。
- `clear()`：清除选中高亮。
- `setHover(target | null)`：设置悬停高亮；传入 `null` 仅清悬停。
- `getHover()`：返回当前悬停目标或 `null`。

无效目标、已移除句柄或当前后端不支持的样式会抛出错误且不破坏原有高亮状态。

### `resources`

类型：`ViewerResourcesSnapshot`（只读）

创建时确定的实例隔离资源路径快照：

- `readonly baseUrl: string`
- `readonly dracoDecoderPath: string`

### `widgets`

包含内置挂件的可见性门面（首次设 `show = true` 时按需创建挂载）：

- `widgets.timeline.show`
- `widgets.debugPanel.show`

## 方法

### `on(type, listener, options?)` / `once(type, listener, options?)` / `off(type, listener)`

- 支持生命周期事件：`preUpdate` / `postUpdate` / `preRender` / `postRender` / `firstRender` / `error` / `destroy`。
- 支持零隐式拾取鼠标事件：`click` / `mousemove`（负载为 `{ type, viewer, screenPosition, originalEvent }`）。
- `on` 与 `once` 返回幂等退订函数 `() => void`，并支持 `{ signal?: AbortSignal }`；`off` 返回 `void`。

### `when(milestone, options?): Promise<void>`

等待可重放里程碑（目前支持 `'firstRender'`）。仅观察状态，不会擅自启动渲染循环。支持 `{ signal?: AbortSignal }`，取消仅拒绝本次等待，不影响共享里程碑。

### `pick(position, options?): PickResult | null`

显式拾取屏幕坐标最近的可选中目标；未命中返回 `null`。

- 默认 `layers`（未传 `root`）：`['entity', 'instance', 'tilesFeature']`。
- 传入 `root` 且省略 `layers` 时默认为 `['object']`；`root` 与非 `'object'` 图层混用会抛出参数错误。
- 支持 `layers`（`'entity' | 'model' | 'tilesFeature' | 'instance' | 'object'`）、`root`、`recursive`、`tolerance`。

### `pickAll(position, options?): PickResult[]`

按距离由近到远返回全部命中结果；未命中返回 `[]`。额外支持 `limit`（全局排序后截取条数）。

### `pickPosition(position): LonLatHeight | null`

显式求取屏幕坐标对应的经纬高。优先命中已加载 3D Tiles，未命中回退 WGS84 椭球表面；均未命中返回 `null`。

### `render(time?): number`

渲染一帧并返回以秒为单位的帧间隔。

### `resize(): void`

将渲染器和相机尺寸同步到容器布局尺寸。

### `destroy(): void`

幂等销毁 Viewer。停止循环、取消未完成的飞行与等待、解绑事件与阶段，释放引擎持有的 GPU 资源；不会释放应用绑定到 `scene.anchors` 的自有资产。
