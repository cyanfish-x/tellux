import type { CameraProjectionOptions } from '../Camera'
import type { ClockOptions } from '../Clock'
import type { EffectsOptions } from '../scene/EffectsSettings'
import type { AnchorManagerAddOptions } from '../space/AnchorManager'
import type { EntityOptions } from './entities'
import type { ViewerHighlightOptions } from './highlight'
import type { AddHismLayerOptions } from './hism'
import type { ImageryLayerOptions } from './imagery'
import type { AddModelOptions } from './models'
import type {
  EnvironmentOptions,
  ViewerEntityTransparencyOptions,
  ViewerSurfaceMaterialOptions
} from './scene'
import type { LonLatHeightLike } from './spatial'
import type {
  GlobeTileLoadingOptions,
  Load3DTilesetOptions,
  TerrainOptions
} from './terrain'
import type { ViewerWidgetOptions } from './widgets'

/**
 * Viewer 使用的 Three.js renderer 类型。
 *
 * Three.js renderer type used by Viewer.
 */
export type ViewerRendererType = 'webgl' | 'webgpu'

/**
 * 创建 Viewer 内部 Three.js renderer 时使用的配置项。
 *
 * Options used to create the internal Three.js renderer for Viewer.
 */
export interface ViewerRendererOptions {
  /**
   * 渲染后端类型（V2），默认 `'webgl'`。
   *
   * Rendering backend type (V2). Defaults to `'webgl'`.
   */
  backend?: ViewerRendererType
  /**
   * Renderer 类型（兼容别名，请优先使用 {@link backend}），默认 `'webgl'`。
   *
   * WebGPU 目前是实验能力；首版会降级 WebGL-only 的大气、云和后处理。
   *
   * Renderer type (legacy alias; prefer {@link backend}). Defaults to `'webgl'`.
   *
   * WebGPU is experimental; the first version degrades WebGL-only atmosphere,
   * clouds, and post-processing features.
   */
  type?: ViewerRendererType
  /**
   * 是否启用透明渲染背景，默认 `false`。创建期配置，运行时通过 `viewer.renderer.transparent` 只读查询。
   *
   * Enables a transparent rendering background. Defaults to `false`.
   * Init-only; read at runtime via `viewer.renderer.transparent`.
   */
  transparent?: boolean
  /**
   * 是否启用 renderer 级抗锯齿（硬件 MSAA），必须在创建时决定。
   * 图像空间抗锯齿见 `effects.antiAliasing`。
   *
   * Whether to enable renderer-level antialiasing (hardware MSAA). Must be
   * decided at creation. Image-space AA is configured on `effects.antiAliasing`.
   */
  antialias?: boolean
  /**
   * 多重采样数量。与 {@link ViewerRendererOptions.antialias} 同属硬件 MSAA，init-only。
   *
   * Number of multisampling samples. Same hardware-MSAA family as
   * {@link ViewerRendererOptions.antialias}; init-only.
   */
  samples?: number
  /**
   * WebGPU renderer 是否强制使用 Three.js WebGL2 fallback backend。
   *
   * 仅当后端为 `'webgpu'` 时生效。
   *
   * Whether the WebGPU renderer should force Three.js' WebGL2 fallback backend.
   * Only applies when the backend is `'webgpu'`.
   */
  forceWebGL?: boolean
  /**
   * 渲染器像素比，默认 `Math.min(window.devicePixelRatio, 2)`。
   *
   * Renderer pixel ratio. Defaults to `Math.min(window.devicePixelRatio, 2)`.
   */
  resolutionScale?: number
}

/**
 * `scene.globe` 初始化配置（与运行时 `viewer.scene.globe` 同构）。
 *
 * Initialization options for `scene.globe` (isomorphic with `viewer.scene.globe`).
 */
export interface ViewerGlobeOptions {
  /** 是否显示地球表面，默认 `true`。Whether the globe surface is shown. Defaults to `true`. */
  show?: boolean
  /** 地球皮肤整体透明度，范围 `0` 到 `1`，默认 `1`。Globe skin opacity from `0` to `1`. Defaults to `1`. */
  opacity?: number
  /** 基础地球表面 PBR 材质参数。Base globe surface PBR material options. */
  material?: ViewerSurfaceMaterialOptions
  /** 裸球瓦片加载参数。Base globe tile loading options. */
  tileLoading?: GlobeTileLoadingOptions
  /** 唯一地形源配置。Singleton terrain source options. */
  terrain?: TerrainOptions
}

/**
 * `scene.entities` 初始化配置（与运行时 `viewer.scene.entities` 同构）。
 *
 * Initialization options for `scene.entities` (isomorphic with `viewer.scene.entities`).
 */
export interface ViewerSceneEntitiesOptions {
  /** 实体透明渲染配置。Entity transparency rendering options. */
  transparency?: ViewerEntityTransparencyOptions
  /** 初始实体列表（仅作为初始化种子）。Initial entity list (seed only). */
  items?: EntityOptions[]
}

/**
 * `camera.controls` 初始化配置（与运行时 `viewer.camera.controls` 同构）。
 *
 * Initialization options for `camera.controls` (isomorphic with `viewer.camera.controls`).
 */
export interface ViewerCameraControlsOptions {
  /** 是否响应指针交互，默认 `true`。Whether pointer interaction is enabled. Defaults to `true`. */
  enabled?: boolean
  /** 是否启用阻尼，默认 `true`。Whether damping is enabled. Defaults to `true`. */
  enableDamping?: boolean
  /** 阻尼系数。Damping factor. */
  dampingFactor?: number
  /** 最小相机距离（米）。Minimum camera distance in meters. */
  minDistance?: number
  /** 最大相机距离（米）。Maximum camera distance in meters. */
  maxDistance?: number
  /** 最小俯仰角（度，`-90` 到 `90`）。Minimum pitch in degrees (`-90` to `90`). */
  minPitch?: number
  /** 最大俯仰角（度，`-90` 到 `90`）。Maximum pitch in degrees (`-90` to `90`). */
  maxPitch?: number
  /** 旋转速度。Rotation speed. */
  rotationSpeed?: number
  /** 缩放速度。Zoom speed. */
  zoomSpeed?: number
}

/**
 * `resources` 初始化配置，创建时确定实例隔离路径。
 *
 * Initialization options for `resources`, isolating asset paths per Viewer instance.
 */
export interface ViewerResourcesOptions {
  /** 静态资源父级目录。Parent directory for Tellux static assets. */
  baseUrl?: string
  /** Draco 解码器 URL 路径，默认 `'/draco/'`。Public URL path for Draco decoder files. Defaults to `'/draco/'`. */
  dracoDecoderPath?: string
}

/**
 * `viewer.resources` 只读快照。
 *
 * Read-only snapshot exposed on `viewer.resources`.
 */
export interface ViewerResourcesSnapshot {
  /** 静态资源父级目录。Parent directory for Tellux static assets. */
  readonly baseUrl: string
  /** Draco 解码器 URL 路径。Public URL path for Draco decoder files. */
  readonly dracoDecoderPath: string
}

/**
 * 创建 {@link Viewer} 时使用的 V2 声明式同构配置项。
 *
 * V2 declarative isomorphic options used to create a {@link Viewer} via
 * {@link Viewer.create}.
 */
export interface ViewerOptions {
  /**
   * 渲染器配置（与运行时 `viewer.renderer` 同构）。
   *
   * Renderer options (isomorphic with `viewer.renderer`).
   */
  renderer?: ViewerRendererOptions
  /**
   * 初始场景配置（与运行时 `viewer.scene` 同构）。
   *
   * Initial scene options (isomorphic with `viewer.scene`).
   */
  scene?: {
    /** 地球表面与唯一地形源配置。Globe surface and singleton terrain options. */
    globe?: ViewerGlobeOptions
    /** 自然环境配置（大气、天空、光照、体积云）。Natural environment options. */
    environment?: EnvironmentOptions
    /** 初始表面叠加图层列表。Initial surface overlay layer list. */
    overlays?: ImageryLayerOptions[]
    /** 初始 3D Tiles 集合列表。Initial 3D Tiles collection list. */
    tilesets?: Load3DTilesetOptions[]
    /** 初始 glTF 模型集合列表。Initial glTF model collection list. */
    models?: AddModelOptions[]
    /** 实体透明模式与初始实体列表。Entity transparency and initial entity items. */
    entities?: ViewerSceneEntitiesOptions
    /** 初始批量实例图层列表。Initial instanced layer list. */
    instances?: AddHismLayerOptions[]
    /** 初始局部锚点列表。Initial local anchor list. */
    anchors?: AnchorManagerAddOptions[]
  }
  /**
   * 初始相机视角与控制器配置（与运行时 `viewer.camera` 同构）。
   *
   * Initial camera view and controls options (isomorphic with `viewer.camera`).
   */
  camera?: {
    /** 初始相机经纬高（度 / 米，高度必填）。Initial camera position (height required). */
    position?: LonLatHeightLike
    /** 初始航向角（度）。Initial heading in degrees. */
    heading?: number
    /** 初始俯仰角（度）。Initial pitch in degrees. */
    pitch?: number
    /** 初始翻滚角（度）。Initial roll in degrees. */
    roll?: number
    /** 透视投影参数，仅初始化可配置。Perspective projection parameters; init-only. */
    projection?: CameraProjectionOptions
    /** 控制器参数。Camera controls options. */
    controls?: ViewerCameraControlsOptions
    /** 是否允许相机穿入地下，默认 `false`。Whether camera may go underground. Defaults to `false`. */
    allowUnderground?: boolean
  }
  /**
   * 初始场景时钟配置（与运行时 `viewer.clock` 同构）。
   *
   * Initial scene clock options (isomorphic with `viewer.clock`).
   */
  clock?: ClockOptions
  /**
   * 初始内置画面效果配置（与运行时 `viewer.effects` 同构）。
   *
   * Initial built-in visual effects options (isomorphic with `viewer.effects`).
   */
  effects?: EffectsOptions
  /**
   * 初始高亮样式配置（与运行时 `viewer.highlight` 同构）。
   *
   * Initial highlight style options (isomorphic with `viewer.highlight`).
   */
  highlight?: ViewerHighlightOptions
  /**
   * 实例级资源路径配置（运行时只读映射至 `viewer.resources`）。
   *
   * Per-instance resource path options (exposed read-only on `viewer.resources`).
   */
  resources?: ViewerResourcesOptions
  /**
   * 内置挂件初始可见性与 UI 配置（与运行时 `viewer.widgets` 同构）。
   *
   * Built-in widget initial visibility and UI options (isomorphic with `viewer.widgets`).
   */
  widgets?: ViewerWidgetOptions
  /**
   * 为 `true` 时自动启动渲染循环，默认 `true`。
   *
   * Starts the render loop automatically when `true`. Defaults to `true`.
   */
  useDefaultRenderLoop?: boolean
}
