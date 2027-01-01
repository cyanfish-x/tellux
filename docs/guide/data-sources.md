# 数据源

本章给出常用数据源的 V2 配置示例，覆盖地形、栅格影像、矢量图层和 3D Tiles。代码中的 `url` 统一使用占位域名 `example.com`。

## 地形（`scene.globe.terrain`）

### Cesium Ion 世界地形

```ts
const viewer = await Viewer.create(container, {
  scene: {
    globe: {
      terrain: {
        type: 'cesium-ion',
        assetId: 1,
        apiToken: YOUR_CESIUM_ION_TOKEN,
        tileLoading: { enableTileSplitting: true }
      }
    }
  }
})
```

### 自托管 quantized-mesh

```ts
const viewer = await Viewer.create(container, {
  scene: {
    globe: {
      terrain: {
        type: 'url',
        url: 'https://example.com/terrain/layer.json'
      }
    }
  }
})
```

## 栅格影像（`scene.overlays`）

### XYZ 影像

```ts
viewer.scene.overlays.add({
  name: 'World Imagery',
  source: {
    type: 'xyz',
    url: 'https://example.com/imagery/{z}/{y}/{x}',
    levels: 19
  }
})
```

### NASA GIBS（WMS）

```ts
viewer.scene.overlays.add({
  name: 'Land Cover',
  source: {
    type: 'wms',
    url: 'https://example.com/wms',
    layer: 'MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual',
    version: '1.1.1',
    crs: 'EPSG:4326',
    styles: 'default',
    format: 'image/png',
    transparent: true,
    levels: 10,
    tileDimension: 512,
    contentBoundingBox: [-180, -90, 180, 90],
    preprocessURL(url) {
      const next = new URL(url)
      next.searchParams.set('TIME', '2024-01-01')
      return next.toString()
    }
  },
  style: { opacity: 0.82 }
})
```

### 天地图影像（WMTS）

```ts
viewer.scene.overlays.add({
  name: '天地图影像',
  source: {
    type: 'wmts',
    url: 'https://example.com/wmts',
    layer: 'img',
    tileMatrixSet: 'w',
    style: 'default',
    format: 'tiles',
    projection: 'EPSG:3857',
    levels: 18,
    preprocessURL(url) {
      const next = new URL(url)
      next.searchParams.set('tk', YOUR_TIANDITU_TOKEN)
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
    apiToken: YOUR_CESIUM_ION_TOKEN,
    assetId: 2
  }
})
```

## 矢量图层

### MVT 矢量瓦片

```ts
viewer.scene.overlays.add({
  name: '矢量设施',
  source: {
    type: 'mvt',
    url: 'https://example.com/tiles/{z}/{x}/{y}.pbf',
    levels: 15,
    resolution: 1024
  },
  style: {
    getStyle(layerName, _properties) {
      if (layerName === 'power_line') return { stroke: '#e6b800', strokeWidth: 2 }
      if (layerName === 'power_tower' || layerName === 'power_pole') {
        return { fill: '#ffffff', stroke: '#000000', radius: 3 }
      }
      return { visible: false }
    }
  }
})
```

### GeoJSON

```ts
viewer.scene.overlays.add({
  name: '行政区',
  source: {
    type: 'geojson',
    url: '/data/districts.geojson',
    resolution: 1024
  },
  style: {
    fill: 'rgba(20, 184, 166, 0.14)',
    stroke: '#ff0000',
    strokeWidth: 3
  }
})
```

## 3D Tiles（`scene.tilesets`）

### 自托管 3D Tiles（URL）

```ts
const layer = viewer.scene.tilesets.add({
  id: 'discrete-lod',
  source: {
    type: 'url',
    url: 'https://example.com/tileset.json'
  }
})

await layer.ready
await viewer.camera.flyTo(layer, { distance: 1200 })
```

### Cesium Ion 3D Tiles

```ts
const layer = viewer.scene.tilesets.add({
  id: 'photogrammetry',
  source: {
    type: 'cesium-ion',
    assetId: 75343,
    apiToken: YOUR_CESIUM_ION_TOKEN
  }
})
```

::: tip 跨域与令牌
公开 XYZ / WMS 服务可能有跨域（CORS）或访问频率限制；Cesium Ion 资源必须有有效令牌。`preprocessURL` 可用于追加鉴权参数或签名。
:::
