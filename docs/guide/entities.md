# 实体绘制

实体（Entity）是 Tellux 在地球上绘制点、折线、多边形以及屏幕空间图标与文字标注（`symbol`）的高层抽象。所有实体通过 `viewer.scene.entities` 管理，初始化可通过 `scene.entities: { transparency, items }` 传入。

## 实体与图形组件

一个 `Entity` 可挂载任意组合的图形组件，共享同一个 `id`、`position` 和 `properties`：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 实体 id，缺省时自动生成；集合内唯一。 |
| `position` | `LonLatHeightLike` | 经纬高位置，驱动 `point` 与 `symbol`。 |
| `point` | `PointOptions` | 点图形配置。 |
| `polyline` | `PolylineOptions` | 折线图形配置。 |
| `polygon` | `PolygonOptions` | 多边形图形配置。 |
| `symbol` | `SymbolOptions` | 屏幕空间图标 + 文字标签配置。 |
| `properties` | `Record<string, unknown>` | 自定义属性。 |
| `show` | `boolean` | 是否可见，默认 `true`。 |

```ts
const station = viewer.scene.entities.add({
  id: 'poi-1',
  position: [121.4737, 31.2304, 50],
  point: { pixelSize: 12, color: '#ffd166', outline: { color: '#0f172a', width: 2 } },
  properties: { kind: 'poi', label: '陆家嘴' }
})
```

::: tip position 只驱动点与 symbol 图形
`position` 只影响 `point` 与 `symbol`。折线和多边形各自使用 `positions` 顶点序列。
:::

## 点（`point`）

点图形以**恒定像素大小**渲染：

```ts
viewer.scene.entities.add({
  position: [121.4737, 31.2304, 50],
  point: { pixelSize: 12, color: '#38bdf8', outline: { color: '#0f172a', width: 2 } }
})

const entity = viewer.scene.entities.get('poi-1')
if (entity?.point) {
  entity.point.color = '#ff5555'
  entity.point.pixelSize = 16
}
```

## 折线（`polyline`）

- **绝对高**（默认）：使用 `Line2` 渲染恒定像素宽度，`width` 单位为像素。
- **贴地**（`clamp: true`）：通过 GPU 深度分类贴合地形 / 3D Tiles，**仅 WebGL**，`width` 单位为米。

```ts
// 绝对高折线
viewer.scene.entities.add({
  polyline: {
    positions: [[121.46, 31.23, 50], [121.48, 31.24, 50], [121.49, 31.22, 50]],
    width: 3,
    color: '#f472b6'
  }
})

// 贴地折线
const route = viewer.scene.entities.add({
  polyline: {
    positions: [[121.46, 31.23], [121.48, 31.24], [121.49, 31.22]],
    width: 6,
    color: '#f472b6',
    clamp: true
  }
})
if (route.polyline) {
  route.polyline.color = '#ff5500'
}
```

## 多边形（`polygon`）

支持平面多边形、拉伸体块（`extrudeHeight`）与贴地多边形（`clamp: true`，仅 WebGL）：

```ts
// 平面多边形
viewer.scene.entities.add({
  polygon: {
    positions: [[121.46, 31.23], [121.48, 31.23], [121.48, 31.22], [121.46, 31.22]],
    height: 50,
    color: 'rgba(45, 212, 191, 0.35)',
    outline: { color: '#5eead4' }
  }
})

// 拉伸体块
viewer.scene.entities.add({
  polygon: {
    positions: [[121.47, 31.229], [121.472, 31.229], [121.472, 31.231], [121.47, 31.231]],
    height: 50,
    extrudeHeight: 350,
    color: 'rgba(244, 114, 182, 0.55)',
    outline: { color: '#f9a8d4' }
  }
})

// 贴地多边形
viewer.scene.entities.add({
  polygon: {
    positions: [[121.46, 31.23], [121.48, 31.23], [121.48, 31.22], [121.46, 31.22]],
    color: 'rgba(45, 212, 191, 0.5)',
    clamp: true
  }
})
```

贴地多边形暂不支持 `extrudeHeight` 与 `outline`。

## 图标与文字标签（`symbol`）

Symbol 是锚点驱动的屏幕空间标注，使用 SDF 渲染图标与文字：

```ts
const poi = viewer.scene.entities.add({
  id: 'poi-0',
  position: [121.4737, 31.2304, 50],
  symbol: {
    icon: { image: '/markers/poi.png', scale: 1, color: '#ef4444' },
    text: { text: '陆家嘴', color: '#ffffff', outline: { color: '#0f172a', width: 2 } },
    anchor: 'bottom',
    textRelative: 'right'
  },
  properties: { kind: 'poi', label: '陆家嘴' }
})

if (poi.symbol?.text) {
  poi.symbol.text.color = '#ff5555' // 改色不重建纹理
  poi.symbol.text.text = '新名称'
}
if (poi.symbol?.icon) {
  poi.symbol.icon.scale = 1.2
}
```

## 集合管理（`viewer.scene.entities`）

遵循统一集合契约，查询无果返回 **`null`**：

```ts
const { entities } = viewer.scene

const entity = entities.add({ point: { pixelSize: 10 }, position: [121.47, 31.23, 0] })
const found = entities.get('poi-1') // Entity | null
const exists = entities.has('poi-1')
const all = entities.list()

entities.remove('poi-1')
entities.remove(entity)
entities.removeAll()
```

## 颜色与半透明（`transparency`）

颜色字段接受 `ColorInput`（hex 数值、CSS 字符串或 `THREE.Color`）。半透明渲染策略在 `scene.entities.transparency.mode` 配置，与运行时路径同构：

```ts
const viewer = await Viewer.create(container, {
  scene: {
    entities: {
      transparency: { mode: 'auto' }, // 'auto' | 'weighted-oit' | 'sorted'
      items: []
    }
  }
})

viewer.scene.entities.transparency.mode = 'weighted-oit'
```

## 拾取与运行时描边

```ts
viewer.on('click', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['entity'], tolerance: 6 })
  if (hit?.type === 'entity') {
    console.log(hit.target.id, hit.target.properties)
  }
})

const outline = entity.point?.outline
if (outline) {
  outline.color = '#ff8800'
  outline.width = 0 // 隐藏；改回正数即可恢复
}
```

描边子对象是否存在由初始化配置决定，未提供时为 `undefined`。

Symbol 设计取舍见 [Symbol 实体设计文档](../design/symbol-entity.md)，贴地设计取舍见 [贴地设计文档](../design/ground-clamp.md)。
