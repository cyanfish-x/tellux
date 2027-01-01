# 大气、云、画面效果与自定义管线

Tellux V2 将视觉氛围与渲染扩展清晰拆分为三个领域：

- `viewer.scene.environment`：大气（`atmosphere`）、天空（`sky`）、光照（`lighting`）、体积云（`clouds`）。
- `viewer.effects`：内置画面效果（`exposure`、`toneMapping`、`bloom`、`lensFlare`、`antiAliasing`、`dithering`）。
- `viewer.pipeline`：高级双后端自定义线性 HDR 渲染阶段扩展（仅运行时入口，不进入 `ViewerOptions`）。

地球表面着色位于 `viewer.scene.globe.material`。

## `scene.environment`

```ts
const viewer = await Viewer.create(container, {
  scene: {
    environment: {
      atmosphere: {
        show: true,
        scattering: { intensity: 0.6 },
        shadow: { radius: 3, sampleCount: 8 }
      },
      sky: {
        show: true,
        sun: { show: true, angularRadius: 0.004675 },
        moon: { show: true, angularRadius: 0.0045, radianceScale: 1 },
        stars: { show: true, intensity: 1, pointSize: 1 },
        ground: { show: true }
      },
      lighting: {
        mode: 'light-source',
        sun: { enabled: true, intensity: 1 },
        sky: { enabled: true, intensity: 1 },
        ambient: { enabled: true, intensity: 0.5 },
        night: { enabled: true, moonLight: true }
      },
      clouds: {
        show: true,
        quality: 'medium',
        coverage: 0.35,
        speed: 0.001,
        lightShafts: true,
        layer: { altitude: 1500, height: 650 },
        look: { detail: true, turbulence: true, haze: true },
        shadow: { quality: 'medium' }
      }
    }
  }
})
```

### 大气与天空

- `environment.atmosphere.show`：大气总开关。当前不承诺关闭大气后仍独立保留天空绘制。
- `environment.atmosphere.scattering`：散射物理参数（`transmittance`、`inscatter`、`intensity`、`horizonBlend`、`horizonRange`、`rayleighScatteringScale`、`mieScatteringScale`、`groundAlbedo` 等）。
- `environment.atmosphere.shadow`：体积云投射在地表的阴影模糊半径 `radius` 与 PCF 采样数 `sampleCount`。
- `environment.sky`：`sun` / `moon` / `stars` / `ground` 显隐与外观，**太阳盘显隐与太阳光照开关独立**。

### 体积云（仅 WebGL）

WebGL 下云专用贴图在大气与云首次同时开启后异步加载并复用。体积云从约 20 km 起随相机高度淡出，约 40 km 以上不渲染；`clouds.show` 与 `coverage` 不会被改写。

```ts
viewer.scene.environment.clouds.coverage = 0.7
viewer.scene.environment.clouds.quality = 'high'
viewer.scene.environment.clouds.speed = 0.001 // UV 偏移/秒
```

::: warning WebGPU 限制
体积云是 WebGL 专属能力，在 WebGPU 模式下不渲染；请设 `clouds: { show: false }`。
:::

## 地球表面材质（`scene.globe`）

```ts
viewer.scene.globe.show = true
viewer.scene.globe.opacity = 1
viewer.scene.globe.material.roughness = 1
viewer.scene.globe.material.metalness = 0
viewer.scene.globe.material.useRoughnessMap = false
```

## 内置画面效果（`viewer.effects`）

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl' },
  effects: {
    exposure: {
      mode: 'manual', // 'manual' | 'auto'
      value: 5,
      min: 2,
      max: 10,
      speed: 1.5
    },
    toneMapping: {
      enabled: true,
      mode: 'agx' // 'linear' | 'reinhard' | 'cineon' | 'aces-filmic' | 'agx' | 'neutral'
    },
    bloom: {
      enabled: false, // 省略 enabled 仅传参数对象时默认开启
      intensity: 1,
      radius: 0.85,
      luminanceThreshold: 1,
      luminanceSmoothing: 0.03
    },
    lensFlare: {
      enabled: true,
      intensity: 0.005,
      quality: 'medium',
      threshold: { level: 10, range: 1 }
    },
    antiAliasing: {
      mode: 'auto' // 'auto' | 'none' | 'smaa' | 'taa'
    },
    dithering: false
  }
})
```

### 运行时修改与开关规则

```ts
viewer.effects.exposure.value = 8
console.log(viewer.effects.exposure.current) // 只读：当帧实际曝光值

viewer.effects.bloom.intensity = 0.8 // 仅预置参数，不自动修改 enabled
viewer.effects.bloom.enabled = true
```

- 对含 `enabled` 的可选效果，初始化省略使用默认值，传布尔值显式开关，传参数对象默认开启（显式 `enabled: false` 优先）。
- `antiAliasing.mode: 'auto'` 在 WebGL 解析为 SMAA，在 WebGPU 保持默认关闭 TAA；`'none'` 在双后端均合法。
- 显式请求当前后端不支持的能力（如 WebGPU 下设 `smaa` 或 `dithering: true`）会抛出 `UnsupportedCapabilityError`。

::: warning WebGPU 后处理边界
WebGPU 支持 Bloom、LensFlare 与 TAA（固定顺序 Bloom → LensFlare → TAA）；SMAA 与抖动仅 WebGL 支持。
:::

## 自定义渲染管线（`viewer.pipeline`）

仅在需要扩展自定义线性 HDR 渲染阶段时使用。首批开放两个挂点与线性 HDR 颜色输入：

- `'afterScene'`：场景、大气、云层与透明内容合成之后，Bloom / LensFlare 等内置 HDR 效果之前。
- `'beforeToneMapping'`：内置 HDR 效果链结束后，色调映射与最终输出颜色空间转换之前。

```ts
const { pipeline } = viewer

if (pipeline.supports({ phase: 'afterScene', requires: ['color'] })) {
  const stage = pipeline.stages.add({
    id: 'custom-grade',
    phase: 'afterScene',
    effect: {
      webgl: ({ camera, renderer }) => myWebGLPass,
      webgpu: (inputColorNode, { scenePass, camera }) => inputColorNode,
      setSize: (width, height, pixelRatio) => {},
      dispose: () => myResources.dispose()
    }
  })

  stage.enabled = false
  stage.remove()
}

// 深度冻结的只读检查快照
const info = pipeline.inspect()
```

- `pipeline.stages` 遵循统一集合契约：`size / add / get / has / list / remove / removeAll / Iterable`。
- 阶段构建或切换失败会抛出错误并保留上一条可用管线；`dispose()` 在移除、回滚或销毁时保证恰好调用一次。
