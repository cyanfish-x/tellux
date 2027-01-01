# 光照模式与参数

Tellux 的大气光照统一由 `viewer.scene.environment.lighting` 控制。初始化配置与运行时路径同构。

## 光照模式

Tellux 提供两种大气光照模式：

- `'post-process'`（默认）：Takram 原生空气透视后处理光照路径，将渲染结果作为表面反照率（albedo）在后处理中计算太阳光、天空光、大气透射与空气散射。输入材质应为不受光材质（`MeshBasicMaterial` 或 `unlit`）。
- `'light-source'`：在 Three.js 场景中使用 Takram 的太阳方向光与天空光探针，适合大多数 3D GIS 场景（3D Tiles、地形、影像叠加层、自定义 Three.js 模型与 PBR 材质）。

```ts
const viewer = await Viewer.create(container, {
  scene: {
    environment: {
      lighting: {
        mode: 'light-source',
        sun: { enabled: true, intensity: 1.2 },
        sky: { enabled: true, intensity: 0.8 },
        ambient: { enabled: true, intensity: 0.5 },
        photometric: false
      }
    }
  }
})

// 运行时切换
viewer.scene.environment.lighting.mode = 'post-process'
viewer.scene.environment.lighting.albedoScale = 0.6
```

### 局部光源与 `models.add({ lighting: 'local' })`

城市夜景、广告牌、窗灯等局部光源应使用 `lighting: 'local'`（`materialMode: 'preserve'` 时默认即为 `'local'`）。局部模型保留前向着色，不被大气日夜因子当作地表反照率压暗。

```ts
const model = viewer.scene.models.add({
  type: 'gltf',
  url: 'https://example.com/city.glb',
  position: [121.47, 31.23, 0],
  materialMode: 'preserve',
  lighting: 'local'
})
```

`Anchor` 默认也使用 `lighting: 'local'`；需要参与地表光照时可显式设为 `'globe'`。

### 地球表面与 3D Tiles 材质

基础地表与地形的 PBR 参数位于 `viewer.scene.globe.material`（默认 `roughness: 1`、`metalness: 0`、`useRoughnessMap: false`）：

```ts
viewer.scene.globe.material.roughness = 0.9
viewer.scene.globe.material.metalness = 0
viewer.scene.globe.material.useRoughnessMap = false
```

摄影测量 3D Tiles 若法线不稳定，可开启 `creasedNormals: true`；若需始终不受 Three.js 光源影响，可设为 `materialMode: 'unlit'`。

## 常用光照参数

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `environment.lighting.mode` | `'post-process'` | 大气光照模式，可选 `'light-source'` 或 `'post-process'`。 |
| `environment.lighting.sun` | `{ enabled: true, intensity: 1 }` | 太阳直射光照开关与强度缩放（支持传 `boolean`）。 |
| `environment.lighting.sky` | `{ enabled: true, intensity: 1 }` | 天空环境光照开关与强度缩放（支持传 `boolean`）。 |
| `environment.lighting.ambient` | `{ enabled: true, intensity: 0.5 }` | 夜间兜底环境光开关与强度（支持传 `boolean`）。 |
| `environment.lighting.albedoScale` | `1` | 后处理光照反照率缩放（主要作用于 `'post-process'`）。 |
| `environment.lighting.night` | `{ enabled: false, ... }` | 夜间月光与冷色环境补光。 |
| `environment.lighting.photometric` | `{ enabled: false, sunIlluminance: 111000 }` | 光度单位开关与正午太阳照度锚（lux）。 |

## 光度单位与自动曝光

启用光度单位与自动曝光时，通过 `scene.environment.lighting.photometric` 与 `effects.exposure` 配置：

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl' },
  scene: {
    environment: {
      lighting: {
        mode: 'light-source',
        photometric: { enabled: true, sunIlluminance: 111000 }
      }
    }
  },
  effects: {
    exposure: {
      mode: 'auto',
      value: 5,
      min: 2,
      max: 10,
      speed: 1.2
    }
  }
})
```

- `photometric` 只缩放 Takram 太阳强度语义锚，不会改写点光或 `emissiveIntensity`。
- `effects.exposure.mode` 切换为 `'auto'` 时，系统按太阳高度在 `min`（白天）与 `max`（夜晚）之间平滑插值，当帧实际值通过只读 `viewer.effects.exposure.current` 读取，不覆盖手动预设 `viewer.effects.exposure.value`。
- WebGPU 后端无 `LightingMaskPass`，在 `post-process` 模式下不承诺与 WebGL 等价的按像素局部光照隔离。
