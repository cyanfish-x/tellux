# 类型入口

Tellux 公开三个包入口（由 `package.json` 的 `exports` 声明）：

- `tellux`：主入口，导出全部 V2 托管门面类（不可公开 `new`）、`Anchor`、`AnchorManager`、`Coordinates`、`EnvironmentSettings`、`EffectsSettings`、`PipelineManager`、`UnsupportedCapabilityError`、工具函数与全部公开类型（含 `TelluxRenderer` 系列）。
- `tellux/assets`：内置静态资源清单与 URL 映射（`telluxAssetFileNames`、`telluxAssetUrls`、`TelluxAssetName`）。
- `tellux/three`：高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质子入口。

## 常用类型分组

- **Viewer 与配置**：`ViewerOptions`、`ViewerGlobeOptions`、`ViewerSceneEntitiesOptions`、`ViewerCameraControlsOptions`、`ViewerResourcesOptions`、`ViewerResourcesSnapshot`、`ViewerWidgetOptions`、`WidgetVisibilityFacade`
- **环境与效果**：`EnvironmentOptions`、`EffectsOptions`、`AtmosphereLightingMode`、`CloudQualityPreset`、`CloudShadowQuality`、`LensFlareQuality`、`ToneMappingMode`、`AntiAliasingMode`、`UnsupportedCapabilityError`
- **自定义管线**：`PipelinePhase`、`PipelineResource`、`PipelineStageOptions`、`PipelineStageHandle`、`PipelineStageCollection`、`PipelineInspection`、`PipelineStageErrorEvent`
- **地球、地形与叠加层**：`GlobeTileLoadingOptions`、`TerrainOptions`、`TerrainTileLoadingOptions`、`TerrainLoadEvent`、`TerrainLoadErrorEvent`、`SurfaceMaterialMode`、`ViewerSurfaceMaterialOptions`、`ImageryLayerOptions`、`Load3DTilesetOptions`
- **模型、实体与实例**：`AddModelOptions`、`ModelLayer`、`EntityOptions`、`EntityTransparencyMode`、`ViewerEntityTransparencyOptions`、`AddHismLayerOptions`、`HismLayer`、`HismArchetype`、`HismInstancePlacement`、`HismRuntimeStats`
- **空间与锚点**：`LonLat`、`LonLatHeight`、`LonLatLike`、`LonLatHeightLike`、`ScreenPosition`、`FrameOptions`、`AnchorLightingMode`、`AnchorManagerAddOptions`
- **相机与时钟**：`CameraView`、`CameraViewOptions`、`CameraSetViewOptions`、`FlyToViewOptions`、`FlyToHandleOptions`、`FlyToHandleKind`、`ViewerControls`、`ClockOptions`、`ClockChangeEvent`、`ClockTickEvent`
- **事件、拾取与高亮**：`ViewerMouseEventV2`、`ViewerMilestone`、`ViewerLifecycleEventMap`、`Unsubscribe`、`EventListenerOptions`、`ViewerWaitOptions`、`PickLayerV2`、`PickOptionsV2`、`PickResult`、`HighlightTarget`、`ViewerHighlightOptions`
- **渲染器**：`ViewerRendererOptions`、`ViewerRendererType`、`TelluxRenderer`、`TelluxWebGLRenderer`、`TelluxWebGPURenderer`

### `tellux/three` 子入口导出

值导出（14）：

- `TelluxGlobeControls`
- `RTCAutoUniforms`
- `applyRTCInstancing` / `setRTCMatrixAt`
- `PositionPipeline` / `createRTCPositionPipeline` / `createRTCPositionStage` / `hasTelluxPositionPipeline`
- `HismCluster` / `HismPickMarker`
- `createInstancedVegetationPipeline` / `createWindSwayLeavesMaterial` / `createWindSwayStage` / `createWindSwayUniforms`

类型导出（10）：

- `PositionPipelineApplyOptions` / `PositionPipelineComposeOptions` / `PositionPipelineStage` / `PositionPipelineStageContext` / `PositionPipelineStagePhase`
- `TelluxRenderer` / `TelluxWebGLRenderer` / `TelluxWebGPURenderer`
- `WindSwayLeavesMaterialOptions` / `WindSwayUniformValues`

## `ViewerOptions` 配置项参考

V2 初始化配置与运行时路径严格同构。`pipeline`、`coordinates` 与事件监听器仅通过运行时门面访问，不进入 `ViewerOptions`。

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create(container, {
  // —— 渲染器（对应 viewer.renderer）
  renderer: {
    backend: 'webgl',           // 'webgl'（默认）| 'webgpu'（实验性）；type 为兼容别名
    transparent: false,         // 创建期只读
    antialias: undefined,       // 硬件 MSAA，创建期只读
    samples: undefined,         // 多重采样数，创建期只读
    forceWebGL: undefined,      // 仅 backend: 'webgpu' 生效，强制 WebGL2 fallback
    resolutionScale: Math.min(window.devicePixelRatio, 2) // 运行时可读写
  },

  // —— 场景（对应 viewer.scene）
  scene: {
    // 地球表面与唯一地形源
    globe: {
      show: true,
      opacity: 1,
      material: {
        roughness: 1,
        metalness: 0,
        useRoughnessMap: false
      },
      tileLoading: {
        errorTarget: 1,
        imageryResolution: 256,
        enableTileSplitting: true
      },
      terrain: {
        type: 'url',
        url: 'https://example.com/terrain/layer.json',
        tileLoading: {
          errorTarget: 1,
          imageryResolution: 256,
          enableTileSplitting: true
        }
      }
    },

    // 自然环境（对应 viewer.scene.environment）
    environment: {
      atmosphere: {
        show: true,
        scattering: {
          transmittance: true,
          inscatter: true,
          intensity: 0.6,
          horizonBlend: true,
          horizonRange: [0, 0.6],
          correctAltitude: true,
          correctGeometricError: true,
          solarIrradianceScale: 1,
          rayleighScatteringScale: 1,
          mieScatteringScale: 1,
          mieExtinctionScale: 1,
          miePhaseFunctionG: 0.8,
          absorptionExtinctionScale: 1,
          groundAlbedo: 0.1
        },
        shadow: {
          radius: 3,
          sampleCount: 8
        }
      },
      sky: {
        show: true,
        sun: { show: true, angularRadius: 0.004675 },       // 弧度
        moon: { show: true, angularRadius: 0.0045, radianceScale: 1 },
        stars: { show: true, intensity: 1, pointSize: 1 },
        ground: { show: true }
      },
      lighting: {
        mode: 'post-process',   // 'post-process'（默认）| 'light-source'
        albedoScale: 1,
        sun: { enabled: true, intensity: 1 },
        sky: { enabled: true, intensity: 1 },
        ambient: { enabled: true, intensity: 0.5 },
        night: {
          enabled: false,
          moonLight: true,
          ambientLight: true,
          color: 0x9bbcff,
          moonLightIntensity: 0.18,
          ambientIntensity: 0.08,
          useMoonPhase: true,
          transitionRange: [-0.08, 0.05]
        },
        photometric: {
          enabled: false,
          sunIlluminance: 111000
        }
      },
      clouds: {                 // 仅 WebGL 渲染
        show: true,
        quality: 'medium',      // 'low' | 'medium' | 'high' | 'ultra'
        lightShafts: true,
        coverage: 0.3,
        speed: 0.001,           // UV 偏移/秒
        layer: { altitude: 1500, height: 650 },
        look: { detail: true, turbulence: true, haze: true },
        shadow: { quality: 'medium' }
      }
    },

    // 初始集合
    overlays: [
      { id: 'base', source: { type: 'xyz', url: 'https://example.com/imagery/{z}/{x}/{y}.png', levels: 19 } }
    ],
    tilesets: [],
    models: [],
    entities: {
      transparency: { mode: 'auto' }, // 'auto' | 'weighted-oit' | 'sorted'
      items: []
    },
    instances: [],
    anchors: []
  },

  // —— 相机（对应 viewer.camera）
  camera: {
    position: [139.8, 35.6812, 500], // [longitude, latitude, height]，高度必填
    heading: -90,
    pitch: -10,
    roll: 0,
    allowUnderground: false,
    projection: { fov: 50, near: 10, far: 1_000_000 }, // 仅初始化可配置
    controls: {
      enabled: true,
      enableDamping: true
    }
  },

  // —— 场景时钟（对应 viewer.clock）
  clock: {
    currentTime: '2026-09-01T08:00:00Z',
    shouldAnimate: false,
    multiplier: 1
  },

  // —— 内置画面效果（对应 viewer.effects）
  effects: {
    exposure: {
      mode: 'manual',           // 'manual' | 'auto'
      value: 5,
      min: 2,
      max: 10,
      speed: 1.5
    },
    toneMapping: {
      enabled: true,
      mode: 'agx'               // 'linear' | 'reinhard' | 'cineon' | 'aces-filmic' | 'agx' | 'neutral'
    },
    bloom: {
      enabled: false,           // 传对象不带 enabled 时默认视为开启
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
      mode: 'auto'              // 'auto' | 'none' | 'smaa' | 'taa'
    },
    dithering: false
  },

  // —— 高亮样式（对应 viewer.highlight）
  highlight: {
    outline: {
      enabled: true,            // 仅 WebGL
      color: '#7cff5b',
      edgeStrength: 1.5,
      xray: true
    },
    overlay: {
      enabled: true,
      color: '#7cff5b',
      opacity: 0.55,
      hoverColor: '#38bdf8',
      hoverOpacity: 0.42
    }
  },

  // —— 实例隔离资源路径（运行时只读映射至 viewer.resources）
  resources: {
    baseUrl: '/static/tellux/',
    dracoDecoderPath: '/draco/'
  },

  // —— 内置挂件（运行时通过 viewer.widgets.<name>.show 切换）
  widgets: {
    timeline: false,
    debugPanel: false
  },

  // —— 默认渲染循环
  useDefaultRenderLoop: true
})
```

## 坐标类型

```ts
interface LonLat {
  readonly longitude: number
  readonly latitude: number
}

interface LonLatHeight extends LonLat {
  readonly height: number
}

type LonLatLike = LonLat | readonly [longitude: number, latitude: number]

type LonLatHeightLike =
  | LonLatHeight
  | readonly [longitude: number, latitude: number, height: number]
```

经度在前、纬度在后（度），高度为椭球高（米）。`LonLatHeightLike` 必填高度，运行时不会把缺省高度补为 `0`。

## 鼠标事件类型（`ViewerMouseEventV2`）

```ts
interface ViewerMouseEventV2 {
  readonly type: 'click' | 'mousemove'
  readonly viewer: Viewer
  readonly screenPosition: ScreenPosition
  readonly originalEvent: MouseEvent
}
```

鼠标事件不包含自动拾取字段。需要命中对象或经纬高时，显式调用 `viewer.pick(event.screenPosition)`、`viewer.pickAll(event.screenPosition)` 或 `viewer.pickPosition(event.screenPosition)`。

## `CameraView`

`viewer.camera.getView()` 返回完整的 `CameraView` 对象（`position: LonLatHeight` 与 `heading / pitch / roll`），可直接传回 `viewer.camera.setView` 或 `viewer.camera.flyTo`。
