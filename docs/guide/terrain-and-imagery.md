# 地形与影像

Tellux 在 `viewer.scene.globe` 下管理裸球表面、裸球瓦片加载参数与唯一地形源 `terrain`，在 `viewer.scene.overlays` 下管理栅格影像与贴地矢量叠加图层。

::: tip 从旧版本升级
从 0.3/0.4 升级到 V2 API 请参考 [迁移到 V2 API](./migration-v2.md)（`viewer.terrain` → `viewer.scene.globe.terrain`，`viewer.overlays` → `viewer.scene.overlays`）。历史 0.2 → 0.3 迁移见 [从 0.2 迁移到 0.3](./migration-0.3.md)。
:::

## 裸球瓦片加载参数（`scene.globe.tileLoading`）

`scene.globe.tileLoading` 与 `terrain.tileLoading` 参数同构，用于调节裸球 LOD、影像合成分辨率与瓦片拆分：

```ts
const viewer = await Viewer.create(container, {
  scene: {
    globe: {
      show: true,
      opacity: 1,
      tileLoading: {
        errorTarget: 1,
        imageryResolution: 256,
        enableTileSplitting: true
      }
    }
  }
})

// 运行时也可直接调整
viewer.scene.globe.tileLoading.errorTarget = 2
```

## 天地图 swdx 地形

默认配置下，首批高程请求可以和低层级影像同时开始。

```ts
const tiandituToken = import.meta.env.VITE_TIANDITU_TOKEN ?? ''

const viewer = await Viewer.create(container, {
  scene: {
    globe: {
      terrain: {
        type: 'tianditu',
        apiToken: tiandituToken,
        tileLoading: { enableTileSplitting: true }
      }
    },
    overlays: [
      {
        source: {
          type: 'xyz',
          url: `https://t0.tianditu.gov.cn/DataServer?T=img_w&x={x}&y={y}&l={z}&tk=${tiandituToken}`,
          levels: 18
        }
      }
    ]
  }
})
```

运行时切换地形：

```ts
viewer.scene.globe.terrain.set({
  type: 'tianditu',
  apiToken: tiandituToken,
  urls: ['0', '1', '2', '3', '4', '5', '6', '7'].map(
    (subdomain) =>
      `https://t${subdomain}.tianditu.gov.cn/mapservice/swdx?T=elv_c&tk=${tiandituToken}`
  )
})
```

## Cesium 地形

```ts
const viewer = await Viewer.create(container, {
  scene: {
    globe: {
      terrain: {
        type: 'url',
        url: 'https://example.com/terrain/layer.json',
        tileLoading: {
          errorTarget: 1,
          imageryResolution: 256,
          enableTileSplitting: true
        }
      }
    }
  }
})

// 运行时切换或清空
viewer.scene.globe.terrain.set({ type: 'url', url: 'https://example.com/terrain/' })
viewer.scene.globe.terrain.clear()
```

## 监听地形加载状态

`viewer.scene.globe.terrain` 暴露只读状态属性、事件监听与 Promise 等待方法：

- `terrain.current`：当前地形源配置；未启用时为 `null`。
- `terrain.isLoading` / `terrain.isLoaded` / `terrain.loadProgress`（`[0, 1]`）。
- `terrain.on(type, listener)` / `terrain.once(type, listener)`：支持 `loadstart`、`loadend`、`loaderror`，**返回幂等退订函数 `() => void`**（不支持链式返回 `this`）。`off()` 返回 `void`。
- `terrain.whenLoaded(options?)`：在**当前视角**瓦片队列空闲时 resolve；无地形或已空闲时立即 resolve；支持 `{ signal?: AbortSignal }`。

```ts
const { terrain } = viewer.scene.globe

const stopStart = terrain.on('loadstart', (event) => {
  console.log('terrain loading', event.loadProgress)
})
const stopEnd = terrain.on('loadend', () => {
  console.log('current view idle', terrain.isLoaded)
})
const stopErr = terrain.on('loaderror', (event) => {
  console.error('terrain error', event.url, event.isRoot, event.error)
})

await terrain.whenLoaded()

stopStart()
stopEnd()
stopErr()
```

::: tip 流式细化语义
流式地形会在相机移动时持续细化瓦片，因此 `isLoaded`、`loadend` 和 `whenLoaded()` 表示**当前视角**的瓦片队列已空闲，而非全球瓦片已全部缓存。
:::

## 影像与矢量叠加图层（`scene.overlays`）

所有影像图层通过 `viewer.scene.overlays` 管理，遵循统一集合契约：`size`、`add`、`get(id)`（无则返回 `null`）、`has(id)`、`list()`、`remove(idOrHandle)`、`removeAll()` 与 `Iterable`。

### XYZ 影像

启用地形后，XYZ 影像在最高层级会尽量按源像素对齐。请按服务实际层级数设置 `levels`（例如 z0 到 z18 共 19 级）。

```ts
const layer = viewer.scene.overlays.add({
  id: 'world-imagery',
  name: 'World imagery',
  source: {
    type: 'xyz',
    url: 'https://example.com/imagery/{z}/{y}/{x}',
    levels: 19
  }
})
```

### WMS 影像

```ts
viewer.scene.overlays.add({
  name: 'Boundary',
  source: {
    type: 'wms',
    url: 'https://example.com/geoserver/wms',
    layer: 'workspace:layer',
    transparent: true
  },
  style: { opacity: 0.72 }
})
```

### WMTS 影像

```ts
const tiandituToken = import.meta.env.VITE_TIANDITU_TOKEN ?? ''

viewer.scene.overlays.add({
  name: '天地图影像',
  source: {
    type: 'wmts',
    url: 'http://t0.tianditu.gov.cn/img_w/wmts',
    layer: 'img',
    tileMatrixSet: 'w',
    style: 'default',
    format: 'tiles',
    projection: 'EPSG:3857',
    levels: 18,
    preprocessURL(url) {
      if (!tiandituToken) return url
      const next = new URL(url)
      next.searchParams.set('tk', tiandituToken)
      return next.toString()
    }
  }
})
```

### Cesium Ion 影像

```ts
viewer.scene.overlays.add({
  name: 'Bing aerial',
  source: {
    type: 'cesium-ion',
    apiToken,
    assetId: 2
  }
})
```

### 图层管理

```ts
const { overlays } = viewer.scene
const layer = overlays.add({ id: 'my-layer', source: { type: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png' } })

layer.show = false
layer.setStyle({ opacity: 0.5, color: '#ffffff' })
layer.moveTo(0)
layer.setName('卫星影像')

// 按 id 查找（不存在返回 null）
const found = overlays.get('my-layer')
const all = overlays.list()

// 移除（传句柄或 id）
layer.remove()
overlays.remove('my-layer')
overlays.removeAll()
```

影像支持按太阳方向设置昼夜透明度（`dayOpacity` / `nightOpacity`，再乘 `opacity`）：

```ts
overlays.add({
  name: 'Night lights',
  source: { type: 'xyz', url: 'https://example.com/night-lights/{z}/{y}/{x}', levels: 9 },
  style: { dayOpacity: 0, nightOpacity: 1 }
})
```

## 矢量图层（GeoJSON / MVT）

```ts
viewer.scene.overlays.add({
  name: '行政区',
  source: { type: 'geojson', url: '/data/districts.geojson' },
  style: {
    getStyle: (_feature, properties) => {
      const population = Number(properties?.population ?? 0)
      return {
        fill: population > 1_000_000 ? 'rgba(220, 80, 80, 0.5)' : 'rgba(80, 140, 220, 0.4)',
        stroke: '#333333',
        strokeWidth: 1
      }
    }
  }
})

viewer.scene.overlays.add({
  name: '道路',
  source: { type: 'mvt', url: 'https://example.com/tiles/{z}/{x}/{y}.mvt', levels: 16 },
  style: {
    getStyle: (layerName, _properties) => {
      if (layerName === 'road') return { stroke: '#ffaa33', strokeWidth: 2 }
      return null
    }
  }
})
```

::: tip 栅格化矢量
GeoJSON / MVT 图层会把矢量内容**栅格化**成纹理再贴到地表，描边宽度和点半径以像素为单位，受 `resolution`（默认 GeoJSON `256`、MVT `512`）影响。
:::
