# 交互与拾取

Tellux V2 将鼠标事件与拾取彻底解耦：

- **`click` / `mousemove` 零隐式拾取**：只传递像素坐标 `screenPosition` 与原始事件，不自动执行射线求交。
- **统一空值契约（D4）**：拾取未命中、采样无数据统一返回 **`null`**（高度 `0` 仍为有效值）。
- **订阅返回退订函数（D4）**：`on` / `once` 返回幂等退订函数 `() => void`，`off` 返回 `void`。

## 鼠标事件

```ts
const controller = new AbortController()

const stopClick = viewer.on('click', ({ screenPosition, originalEvent }) => {
  const geo = viewer.pickPosition(screenPosition)
  if (geo !== null) {
    console.log('点击坐标', geo.longitude, geo.latitude, geo.height)
  }

  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  if (hit?.type === 'tilesFeature') {
    console.log('命中要素', hit.target.properties)
  }
}, { signal: controller.signal })

const stopMove = viewer.on('mousemove', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.setHover(hit)
}, { signal: controller.signal })

// 单条退订或批量取消
stopClick()
controller.abort()
```

`ViewerMouseEventV2` 包含字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `type` | `'click' \| 'mousemove'` | 事件类型。 |
| `viewer` | `Viewer` | 触发事件的 Viewer 实例。 |
| `screenPosition` | `ScreenPosition` | 相对 canvas 左上角的像素坐标 `{ x, y }`。 |
| `originalEvent` | `MouseEvent` | 原始 DOM 鼠标事件。 |

原始 `mousemove` 会按 `requestAnimationFrame` 合并；需要拾取时再由业务代码按需调用并决定 `layers` 范围。

## 屏幕拾取

### `pickPosition(screenPosition)`

把屏幕像素坐标转成经纬高。优先命中已加载的 3D Tiles，未命中时回退到 WGS84 椭球表面；均未命中返回 `null`。

```ts
const geo = viewer.pickPosition({ x: 400, y: 300 })
if (geo !== null) {
  console.log(geo.latitude, geo.longitude, geo.height)
}
```

### `pick(position, options?)` / `pickAll(position, options?)`

统一对象拾取。`PickResult` 使用 `type` 判别（`'entity' | 'model' | 'tilesFeature' | 'instance' | 'object'`），所有变体共享公共字段：

- `distance`: 射线到命中点的距离
- `screenPosition`: 发起拾取的屏幕坐标
- `worldPosition`: `THREE.Vector3 | null`
- `position`: `LonLatHeight | null`

```ts
const hit = viewer.pick({ x: 400, y: 300 })
if (hit?.type === 'tilesFeature') {
  console.log(hit.target.properties)
} else if (hit?.type === 'entity') {
  console.log(hit.target.id)
} else if (hit?.type === 'instance') {
  console.log(hit.instanceId)
}

const hits = viewer.pickAll({ x: 400, y: 300 }, { limit: 10 })
```

`PickOptionsV2`：

| 字段 | 说明 |
| --- | --- |
| `layers` | 参与拾取的层：`'entity'` \| `'model'` \| `'tilesFeature'` \| `'instance'` \| `'object'`。 |
| `root` | object 子树拾取根节点；传入且省略 `layers` 时默认为 `['object']`。与非 `'object'` 图层混用会抛错。 |
| `recursive` | object 层是否递归子节点，默认 `true`。 |
| `tolerance` | 点 / 线实体屏幕容差（CSS 像素）。 |
| `limit` | `pickAll` 排序后最多返回条数，默认不限制。 |

未传 `root` 时的默认 `layers` 为 `['entity', 'instance', 'tilesFeature']`。

```ts
viewer.pick(pos, { layers: ['instance'] })
viewer.pick(pos, { layers: ['tilesFeature'] })
viewer.pick(pos, { root: anchor.raw, recursive: true })
```

> 拾取只针对**当前已加载到场景中的内容**，不会请求视角外或未加载的瓦片。

## 高度采样（`viewer.scene.sampleHeight*`）

### 同步采样：`scene.sampleHeight`

只用当前已加载内容沿当地地表法线向下求交，不请求视角外瓦片；无数据返回 **`null`**。**高度 `0` 是有效值**，务必使用 `!== null` 判断。

```ts
const height = viewer.scene.sampleHeight([121.4737, 31.2304])
if (height !== null) {
  console.log('地表高度:', height)
}

const heights = viewer.scene.sampleHeight(
  [
    [121.4737, 31.2304],
    [116.4074, 39.9042]
  ],
  { source: 'terrain' }
)
```

`source` 支持 `'all'`（默认）、`'terrain'`、`'tileset'`。

### 异步高精度采样：`scene.sampleHeightMostDetailed`

会主动加载所需层级瓦片，支持传入 `AbortSignal` 取消本次调用：

```ts
const positions = [
  [121.4737, 31.2304],
  [116.4074, 39.9042],
  [113.2644, 23.1291]
]

const results = await viewer.scene.sampleHeightMostDetailed(positions, {
  source: 'terrain',
  signal: controller.signal
})

results.forEach((height, i) => {
  if (height !== null) {
    console.log(positions[i], '高度:', height)
  } else {
    console.log(positions[i], '未命中')
  }
})
```

::: warning 手动渲染循环下需自行推进
当 `viewer.useDefaultRenderLoop` 为 `false` 时，调用方必须继续调用 `viewer.render()` 推进采样，否则任务会等待超时。
:::

## 高亮

拾取之后如需设置选中或悬停视觉状态，使用 `viewer.highlight`（详见 [高亮](./highlight)）：

```ts
viewer.on('click', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.set(hit) // 传入 null 等价 clear()
})
```
