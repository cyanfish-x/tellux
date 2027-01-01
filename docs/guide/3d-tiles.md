# 3D Tiles

Tellux 通过 `viewer.scene.tilesets` 加载独立的 3D Tiles 场景数据，适用于倾斜摄影、建筑群、点云等数据。

## 从 `tileset.json` 加载

```ts
const layer = viewer.scene.tilesets.add({
  id: 'city',
  source: {
    type: 'url',
    url: 'https://example.com/tileset.json'
  }
})
```

摄影测量等街景模型通常需要更细的 LOD，并配合 `creasedNormals` 改善后处理光照：

```ts
const layer = viewer.scene.tilesets.add({
  id: 'hk',
  source: {
    type: 'url',
    url: '/3dtiles/hk/tileset.json'
  },
  creasedNormals: true,
  tileLoading: {
    errorTarget: 4,
    loadSiblings: true
  }
})
```

`tileLoading.errorTarget` 是目标屏幕空间误差（像素），默认 `16`；`loadSiblings` 可减少相机移动时的空洞，默认 `true`。

Network 面板中出现状态为 `canceled` 的 `.b3dm` 请求通常是 LOD 细化主动中止不再需要的瓦片下载，不代表数据缺失。

## 从 Cesium Ion 加载

```ts
const layer = viewer.scene.tilesets.add({
  id: 'ion-tileset',
  source: {
    type: 'cesium-ion',
    assetId: 123456,
    apiToken: cesiumIonToken
  }
})
```

点云支持 Cesium 形 `pointCloudShading` 着色（默认关闭 `attenuation` 与 `eyeDomeLighting`）：

```ts
const layer = viewer.scene.tilesets.add({
  source: {
    type: 'cesium-ion',
    apiToken,
    assetId: 43978
  },
  pointCloudShading: {
    attenuation: true,
    geometricErrorScale: 1,
    maximumAttenuation: 8,
    eyeDomeLighting: true,
    normalShading: true
  }
})

layer.pointCloudShading.eyeDomeLighting = false
```

| 字段 | Tellux 默认 | 说明 |
| --- | --- | --- |
| `attenuation` | `false` | 按瓦片 `geometricError` 调屏幕点大小 |
| `eyeDomeLighting` | `false` | 独立 mask + 深度 EDL；**仅 WebGL** |
| `normalShading` | `true` | 有几何 `normal` 时接受场景光照；无法线时始终 unlit，`false` 可强制 unlit |
| `baseResolution` | — | 瓦片缺少有效 `geometricError` 时的 attenuation 回退值 |
| `backFaceCulling` | — | 类型预留，当前 no-op |

无法线点云按 unlit 处理，保留原始顶点色；WebGL 全屏 AgX output pass 下自动做显示色逆变换，避免曝光将点色冲白。完整示例见 [`point-cloud-3d-tiles.html`](../../point-cloud-3d-tiles.html)。

## 定位到 3D Tiles

使用统一的 `viewer.camera.flyTo(layer, options)`：

```ts
await layer.ready
const arrived = await viewer.camera.flyTo(layer, {
  heading: 30,
  pitch: -35,
  distance: 1200,
  duration: 1.6
})
```

正常抵达返回 `true`，被用户交互或新飞行打断返回 `false`。

## 高斯泼溅案例

[高斯泼溅案例](../../gaussian-splat-3d-tiles.html) 在示例侧接入 `GaussianSplatPlugin` / Spark（使用 WebGL），并非 `viewer.scene.tilesets` 的内置高斯 API。默认加载 Cesium ion / Redmond，并提供 SvirnasAlyt、Elevator 和 Spark / Butterfly 预设。

案例通过 `stabilizeSplatRaycast` 为静态高斯数据添加双精度求交与空间索引，防止缩放和旋转时的错误高度交点导致的推远和抖动。

## 移除图层

```ts
layer.remove()

// 或按 id 移除
viewer.scene.tilesets.remove('city')
```
