# 自然环境、画面效果与自定义管线

V2 将自然环境统一收口到 `viewer.scene.environment`，内置画面效果独立为 `viewer.effects`，双后端自定义线性 HDR 扩展独立为 `viewer.pipeline`。初始化配置与运行时路径同构（`pipeline` 仅限运行时）。

## `scene.environment`

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl' },
  scene: {
    environment: {
      atmosphere: {
        show: true,
        scattering: { intensity: 0.6 },
        shadow: { radius: 3, sampleCount: 8 }
      },
      sky: {
        show: true,
        sun: true,
        moon: true,
        stars: { show: true, intensity: 1, pointSize: 1 }
      },
      lighting: {
        mode: 'light-source', // 'post-process'（默认） | 'light-source'
        sun: { enabled: true, intensity: 1.2 },
        sky: { enabled: true, intensity: 0.8 },
        ambient: { enabled: true, intensity: 0.5 },
        night: { enabled: true, moonLight: true },
        photometric: false
      },
      clouds: {
        show: true,
        quality: 'medium', // 'low' | 'medium' | 'high' | 'ultra'
        coverage: 0.35,
        speed: 0.001,      // UV 偏移/秒
        lightShafts: true,
        layer: { altitude: 1500, height: 650 },
        look: { detail: true, turbulence: true, haze: true },
        shadow: { quality: 'medium' }
      }
    }
  }
})
```

### 运行时调整

```ts
const { environment } = viewer.scene
environment.atmosphere.show = true
environment.sky.sun.show = false        // 太阳盘显隐与光照开关独立
environment.lighting.sun.enabled = true
environment.clouds.coverage = 0.5
environment.clouds.speed = 0.001
```

### 后端边界

- **体积云**：仅 WebGL 支持，WebGPU 下应保持 `clouds.show = false`。
- **`atmosphere.show = false`**：当前不承诺关闭大气后仍独立保留天空绘制。
- **`lighting.mode`**：`post-process` 把表面颜色作为 albedo 在后处理中计算大气光照（受光 PBR 材质会被关闭光源而变暗，3D Tiles 应使用 `materialMode: 'unlit'` 或改用 `light-source`）。

## 地球表面材质（`scene.globe`）

```ts
const { globe } = viewer.scene
globe.show = true
globe.opacity = 1
globe.material.roughness = 1
globe.material.metalness = 0
globe.material.useRoughnessMap = false
```

## 内置画面效果（`viewer.effects`）

```ts
const viewer = await Viewer.create(container, {
  renderer: { backend: 'webgl' },
  effects: {
    exposure: { mode: 'manual', value: 5, min: 2, max: 10, speed: 1.5 },
    toneMapping: { enabled: true, mode: 'agx' },
    bloom: { enabled: false, intensity: 0.5, radius: 0.85, luminanceThreshold: 1, luminanceSmoothing: 0.03 },
    lensFlare: { enabled: true, intensity: 0.005, quality: 'medium' },
    antiAliasing: { mode: 'auto' }, // 'auto' | 'none' | 'smaa' | 'taa'
    dithering: false
  }
})

// 运行时读写
viewer.effects.exposure.value = 6
console.log(viewer.effects.exposure.current) // 只读：当帧实际曝光值
viewer.effects.bloom.intensity = 0.8         // 不自动开启 enabled
viewer.effects.bloom.enabled = true
```

### 含 `enabled` 效果的初始化规则

- 省略时使用默认值（`toneMapping`、`lensFlare` 默认开启；`bloom`、`dithering` 默认关闭）。
- 传布尔值显式开关。
- 传参数对象默认视为**开启**；如需仅预置参数而保持关闭，必须显式传 `enabled: false`。
- 运行时修改子参数不会自动改写 `enabled`。

### 抗锯齿与能力校验

- `antiAliasing.mode: 'auto'`：WebGL 解析为 SMAA，WebGPU 保持默认关闭 TAA。
- `'none'`：双后端均合法，仅禁用后处理抗锯齿。
- 显式请求当前后端不支持的能力（例如 WebGL 选 `'taa'`、WebGPU 选 `'smaa'` 或 `dithering: true`）会抛出 `UnsupportedCapabilityError`。

## 自定义渲染管线（`viewer.pipeline`）

仅面向需要扩展线性 HDR 渲染阶段的高级应用。首批开放两个挂点与线性 HDR 颜色输入：

- `'afterScene'`：场景、大气、云层与透明内容合成之后，Bloom / LensFlare 之前。
- `'beforeToneMapping'`：内置 HDR 效果链之后，ToneMapping 与输出颜色空间转换之前。

```ts
const { pipeline } = viewer

if (pipeline.supports({ phase: 'afterScene', requires: ['color'] })) {
  const stage = pipeline.stages.add({
    id: 'my-stage',
    phase: 'afterScene',
    effect: {
      webgl: ({ camera, renderer }) => myWebGLPass,
      webgpu: (inputColorNode, { scenePass, camera }) => inputColorNode,
      dispose: () => myResources.dispose()
    }
  })

  stage.enabled = false
  stage.remove()
}

// 查看只读逻辑阶段快照
const snapshot = pipeline.inspect()
```

- `pipeline.stages` 同样遵循 `size / add / get / has / list / remove / removeAll / Iterable`。
- 阶段失败会抛出错误并保留上一条可用管线；`dispose()` 在移除、回滚或销毁时保证恰好调用一次。
