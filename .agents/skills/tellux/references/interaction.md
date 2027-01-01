# 交互：事件 / 显式拾取 / 高亮 / 高度采样

V2 将鼠标事件与拾取彻底解耦：**`click` / `mousemove` 零隐式拾取**，订阅返回幂等退订函数 `() => void`，所有空值查询统一返回 **`null`**（D4）。

## 鼠标事件

`ViewerMouseEventV2` 只包含 `type`、`viewer`、`screenPosition` 与 `originalEvent`。

```ts
const controller = new AbortController()

const stopHover = viewer.on('mousemove', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.setHover(hit)
}, { signal: controller.signal })

const stopClick = viewer.on('click', ({ screenPosition }) => {
  const geo = viewer.pickPosition(screenPosition)
  if (geo !== null) {
    console.log(geo.longitude, geo.latitude, geo.height)
  }
}, { signal: controller.signal })

// 单个退订或通过 AbortController 批量退订
stopHover()
controller.abort()
```

`viewer.once(type, listener, options?)` 同样返回 `() => void`；`viewer.off(type, listener)` 返回 `void`。

### 生命周期事件

支持：`preUpdate` / `postUpdate` / `preRender` / `postRender` / `firstRender` / `error` / `destroy`。一次性状态请使用 `await viewer.when('firstRender', { signal })`。

## 显式拾取

### `viewer.pickPosition(screenPosition)` —— 屏幕坐标 → 经纬高

优先命中已加载 3D Tiles，未命中回退 WGS84 椭球表面；均未命中返回 `null`。

```ts
const pos = viewer.pickPosition({ x: 400, y: 300 })
if (pos !== null) {
  console.log(pos.longitude, pos.latitude, pos.height)
}
```

### `viewer.pick` / `viewer.pickAll` —— 对象拾取

```ts
const hit = viewer.pick({ x: 400, y: 300 })
// hit?.type: 'entity' | 'model' | 'tilesFeature' | 'instance' | 'object'

const hits = viewer.pickAll({ x: 400, y: 300 }, { limit: 10 })

// 收窄图层
viewer.pick(pos, { layers: ['tilesFeature'] })
viewer.pick(pos, { layers: ['instance'] })

// 指定原生对象子树（传入 root 且省略 layers 时默认为 ['object']；与非 'object' 图层混用会抛错）
viewer.pick(pos, { root: anchor.raw, recursive: true })
```

- 默认 `layers`（未传 `root`）：`['entity', 'instance', 'tilesFeature']`。
- `PickResult` 统一含 `type`、`target`、`distance`、`screenPosition`、`worldPosition: Vector3 | null`、`position: LonLatHeight | null`。
- `tolerance` 控制点/线实体屏幕容差（CSS 像素）。

## 高亮（`viewer.highlight`）

```ts
// 选中 / 清空选中
const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
viewer.highlight.set(hit)       // 传 null 等价 clear()
viewer.highlight.clear()
const selected = viewer.highlight.get() // 无选中时为 null

// 悬停 / 仅清悬停（保留选中）
viewer.highlight.setHover(hit)  // 传 null 仅清除悬停
const hovered = viewer.highlight.getHover()

// 样式配置（与初始化 options.highlight 同构）
viewer.highlight.outline.color = '#7cff5b'
viewer.highlight.outline.edgeStrength = 1.5
viewer.highlight.overlay.color = '#7cff5b'
viewer.highlight.overlay.opacity = 0.55
viewer.highlight.overlay.hoverColor = '#38bdf8'
viewer.highlight.overlay.hoverOpacity = 0.42
```

- 无效目标、已移除句柄或当前后端不支持的样式（例如 WebGPU 下要求描边高亮）会**抛出错误**并保留原有状态。
- 3D Tiles 要素使用叠加几何（双后端可用）；整对象 / HISM 实例使用后处理描边（仅 WebGL）。

## 高度采样（`viewer.scene.sampleHeight*`）

空值统一返回 **`null`**，高度 **`0` 是有效值**，务必使用 `!== null` 判断。

```ts
// 同步单点
const h = viewer.scene.sampleHeight([121.4737, 31.2304])
if (h !== null) console.log('高度:', h)

// 同步批量
const list = viewer.scene.sampleHeight(
  [[121.4737, 31.2304], [116.4074, 39.9042]],
  { source: 'terrain' }
)

// 异步高精度（会主动加载所需瓦片，支持 AbortSignal）
const detailed = await viewer.scene.sampleHeightMostDetailed(
  [[121.4737, 31.2304], [116.4074, 39.9042]],
  { source: 'all', signal: controller.signal }
)
```

`source` 支持 `'all'`（默认）、`'terrain'`、`'tileset'`。手动渲染模式（`useDefaultRenderLoop: false`）下调用方需继续调用 `viewer.render()` 推进采样。
