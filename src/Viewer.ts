import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { getSunDirectionECEF } from '@takram/three-atmosphere'
import {
  Camera,
  bindCameraControls,
  registerAllowUndergroundListener,
  registerCameraViewportProvider,
  createCamera
} from './Camera'
import { Clock, type ClockChangeEvent } from './Clock'
import {
  EntityManager,
  createEntityManager,
  disposeEntityManager,
  getEntityManagerRoot,
  refreshEntityManagerColors,
  syncEntityManagerResolution,
  updateEntityManager
} from './entities/EntityManager'
import { EntityRenderManager } from './entities/EntityRenderManager'
import { createInstanceFontRegistry, type FontRegistry } from './entities/GlyphAtlas'
import { createSymbolIconCache, type SymbolIconCache } from './entities/SymbolGraphic'
import { SymbolOcclusionPass } from './entities/SymbolOcclusionPass'
import { ToneMappingColorResolver } from './entities/invertToneMapping'
import { CAMERA_FRAME } from './constants'
import { createResourceResolver, telluxConfig, type ResourceResolver } from './config'
import { getEntityRoot } from './entities/Entity'
import {
  TargetFlightController,
  registerFlightHandle
} from './controls/TargetFlightController'
import { TelluxGlobeControls } from './controls/TelluxGlobeControls'
import {
  ViewerInteractionManager,
  type ViewerMouseEventV2
} from './controls/ViewerInteractionManager'
import { Globe, createGlobe } from './Globe'
import { createLayerManager } from './LayerManager'
import {
  createTerrain,
  disposeTerrain,
  notifyTerrainLoadEnd,
  notifyTerrainLoadError,
  notifyTerrainLoadStart
} from './Terrain'
import {
  createHismManager,
  disposeHismManager,
  getHismRtcUniforms,
  hideHismPickMarker,
  resolveHismInstanceParts,
  updateHismManager
} from './hism/core/HismManager'
import { validateHismLayerOptions } from './hism/core/validateHismLayerOptions'
import { HighlightManager } from './highlight'
import {
  cleanupRemovedHighlightTarget,
  createHighlightManager,
  disposeHighlightManager,
  getHighlightOutlineEffect,
  syncHighlightStyleFromSettings,
  updateHighlightManager
} from './highlight/HighlightManager'
import {
  ResourceScope,
  bindAbortSignal,
  runBatchCreate
} from './lifecycle/ResourceLifecycle'
import { ViewerLifecycleController } from './lifecycle/ViewerLifecycleController'
import {
  createModelManager,
  updateModelManager,
  disposeModelManager,
  setModelManagerMaterialMode,
  type ModelManager
} from './models/ModelManager'
import { AtmosphereManager } from './rendering/AtmosphereManager'
import { LocalLightingRegistry } from './rendering/localLighting'
import { PipelineManager } from './rendering/PipelineManager'
import { PostProcessingManager } from './rendering/PostProcessingManager'
import { GroundClampPass } from './rendering/GroundClampPass'
import {
  createRendererAdapter,
  type TelluxRendererAdapter,
  type TelluxWebGLRenderer,
  type TelluxWebGPURenderer
} from './rendering/RendererAdapter'
import { ViewerRenderer, createViewerRenderer } from './rendering/ViewerRenderer'
import { ViewportResizeManager } from './rendering/ViewportResizeManager'
import { ViewerRenderLoop } from './rendering/ViewerRenderLoop'
import { WebGPUAtmosphereManager } from './rendering/WebGPUAtmosphereManager'
import { WebGPUBloomManager } from './rendering/WebGPUBloomManager'
import { WebGPULensFlareManager } from './rendering/WebGPULensFlareManager'
import { WebGPUPostProcessingManager } from './rendering/WebGPUPostProcessingManager'
import { WebGPUTemporalAntialiasManager } from './rendering/WebGPUTemporalAntialiasManager'
import { CartographicPicker } from './sampling/CartographicPicker'
import { EntityPicker } from './sampling/EntityPicker'
import { HeightSampler } from './sampling/HeightSampler'
import { TilesetFeaturePicker } from './sampling/TilesetFeaturePicker'
import { ObjectPicker } from './sampling/ObjectPicker'
import { ScenePicker } from './sampling/ScenePicker'
import {
  Scene,
  bindSceneDomains,
  createScene,
  syncSceneRuntimeEffects,
  updateSceneFallbackAmbientLight
} from './Scene'
import {
  createEffectsSettings,
  getEffectsResolvedAntiAliasingMode,
  setEffectsCurrentExposure,
  type EffectsSettings
} from './scene/EffectsSettings'
import {
  createEnvironmentSettings,
  getEnvironmentWorldToECEFMatrix,
  type EnvironmentSettings
} from './scene/EnvironmentSettings'
import { HighlightSettings } from './scene/HighlightSettings'
import { resolveThreeToneMapping } from './scene/toneMapping'
import { AnchorManager } from './space/AnchorManager'
import { Coordinates, createCoordinates } from './space/Coordinates'
import { createSceneTilesetCollection } from './tiles/SceneTilesetCollection'
import { TilesetManager } from './tiles/TilesetManager'
import {
  resolveModelMaterialMode,
  resolveSceneContentMaterialMode,
  resolveSurfaceMaterialMode,
  resolveSurfaceMaterialOptions,
  resolveViewerCameraOptions,
  resolveViewerClockOptions,
  resolveViewerEnvironmentOptions,
  resolveViewerHighlightOptions,
  resolveViewerResolutionScale
} from './ViewerOptionsResolver'
import { WidgetManager } from './widgets/WidgetManager'
import type {
  EventListenerOptions,
  LonLatHeight,
  PickOptionsV2,
  PickResult,
  ScreenPosition,
  Unsubscribe,
  ViewerLifecycleEventMap,
  ViewerMilestone,
  ViewerOptions,
  ViewerResourcesSnapshot,
  ViewerWaitOptions,
  WidgetVisibilityFacade
} from './types'
import { readLonLatHeight } from './lonlat'

export { Camera } from './Camera'
export {
  Clock,
  type ClockChangeEvent,
  type ClockChangeReason,
  type ClockEventListener,
  type ClockEventMap,
  type ClockOptions,
  type ClockTickEvent,
  type DateTimeInput
} from './Clock'
export { Entity } from './entities/Entity'
export {
  PointGraphics,
  PolylineGraphics,
  PolygonGraphics,
  SymbolGraphics,
  IconGraphics,
  TextGraphics
} from './entities/EntityGraphics'
export {
  preloadFontMsdfAtlas,
  setMsdfAtlasForFont,
  disposeGlyphAtlases,
  type GlyphTextConfig,
  type GlyphTextRun
} from './entities/GlyphAtlas'
export type { MsdfAtlas, MsdfAtlasData, MsdfGlyphMetrics } from './entities/MsdfAtlasLoader'
export { loadMsdfAtlas, disposeMsdfAtlas } from './entities/MsdfAtlasLoader'
export { EntityManager } from './entities/EntityManager'
export { HighlightManager } from './highlight'
export { HismManager, type HismManagerOptions } from './hism'
export {
  PositionPipeline,
  HismCluster,
  HismPickMarker,
  createInstancedVegetationPipeline,
  createRTCPositionPipeline,
  createRTCPositionStage,
  createWindSwayLeavesMaterial,
  createWindSwayStage,
  createWindSwayUniforms,
  collectHismRuntimeStats,
  hasTelluxPositionPipeline,
  TELLUX_POSITION_PIPELINE_KEY,
  RTC_POSITION_STAGE_NAME,
  RTC_POSITION_STAGE_ORDER,
  WIND_SWAY_STAGE_NAME,
  WIND_SWAY_STAGE_ORDER,
  type PositionPipelineStage,
  type PositionPipelineStageContext,
  type PositionPipelineStagePhase,
  type PositionPipelineApplyOptions,
  type PositionPipelineComposeOptions,
  type WindSwayLeavesMaterialOptions,
  type WindSwayUniformValues
} from './hism'
export { ImageryLayer, LayerManager } from './LayerManager'
export { Globe } from './Globe'
export { Terrain } from './Terrain'
export { Scene } from './Scene'
export { SceneTilesetCollection } from './tiles/SceneTilesetCollection'
export { ModelManager } from './models/ModelManager'
export { ViewerRenderer } from './rendering/ViewerRenderer'
export { TelluxGlobeControls } from './controls/TelluxGlobeControls'
export type { ViewerControls } from './controls/ViewerControls'
export { SpringControl, type SpringControlOptions } from './SpringControl'
export { telluxConfig, type TelluxConfig } from './config'
export { AtmosphereLightingMode } from './types'
export {
  DEFAULT_POINT_CLOUD_SHADING,
  resolvePointCloudShading
} from './types/pointCloudShading'
export { DebugSettingsPanel, Timeline, type DebugSettingsPanelOptions, type TimelineOptions } from './widgets'
export type { TelluxRenderer, TelluxWebGLRenderer, TelluxWebGPURenderer } from './rendering/RendererAdapter'
export type {
  CameraDestination,
  CameraEllipsoid,
  CameraEllipsoidProvider,
  CameraFlyToOptions,
  CameraFlightEasingFunction,
  CameraOrientation,
  CameraProjectionOptions,
  CameraState,
  CameraSetViewOptions
} from './Camera'
export type {
  AddModelOptions,
  CloudQualityPreset,
  CloudShadowQuality,
  LensFlareQuality,
  CartographicFrameOptions,
  CesiumIonTerrainOptions,
  TiandituTerrainOptions,
  CesiumIon3DTilesetOptions,
  CesiumIonImagerySourceOptions,
  EntityTransparencyMode,
  FlyToTargetOffset,
  FlyToTargetOptions,
  FlyToTargetTarget,
  HeightSamplingSource,
  GeoJSONData,
  GeoJSONFeature,
  GeoJSONFeatureCollection,
  GeoJSONFeatureProperties,
  GeoJSONFeatureStyle,
  GeoJSONGeometry,
  GeoJSONGetStyleCallback,
  GeoJSONImagerySourceOptions,
  GltfModelLightingMode,
  GltfModelMaterialMode,
  GltfModelOptions,
  ColorInput,
  EntityOptions,
  GraphicOutlineOptions,
  PointOptions,
  PolylineOptions,
  PolygonOptions,
  PolygonOutlineOptions,
  SymbolOptions,
  IconOptions,
  TextOptions,
  SymbolAnchor,
  SymbolTextRelative,
  ImageryLayerOptions,
  ImageryLayerSourceOptions,
  ImageryLayerStyleOptions,
  AddHismLayerOptions,
  HismApplyInstanceMatrix,
  HismLayer,
  HismLayerRuntimeStats,
  HismPickResult,
  HismRuntimeStats,
  HismArchetype,
  HismInstancePlacement,
  HismLodLevel,
  HismMeshPart,
  Load3DTilesetOptions,
  LonLat,
  LonLatHeight,
  LonLatHeightLike,
  LonLatLike,
  ModelLayer,
  MVTImagerySourceOptions,
  MVTFeatureProperties,
  MVTFeatureStyle,
  PointCloudShadingOptions,
  ResolvedPointCloudShading,
  MVTGetStyleCallback,
  Picked3DTilesFeature,
  PickedObject,
  PickEntityOptions,
  PickObjectOptions,
  PickedEntity,
  ScreenPosition,
  SampleHeightMostDetailedOptions,
  SampleHeightOptions,
  TerrainEventListener,
  TerrainEventMap,
  TerrainLoadErrorEvent,
  TerrainLoadEvent,
  TerrainOptions,
  TerrainRenderOptions,
  TerrainTileLoadingOptions,
  Scene3DTileLoadingOptions,
  ThreeDTilesRenderOptions,
  ViewerSurfaceMaterialOptions,
  SurfaceMaterialMode,
  TilesetFeatureProperties,
  TilesetLayer,
  Url3DTilesetOptions,
  UrlTerrainOptions,
  ViewerClickEvent,
  ViewerEvent,
  ViewerEventListener,
  ViewerEventMap,
  ViewerMouseEvent,
  ViewerMouseMoveEvent,
  ViewerPickLayer,
  ViewerPickOptions,
  ViewerPickResult,
  ViewerAtmosphereLightingOptions,
  ViewerAtmospherePhotometricOptions,
  ViewerAtmosphereNightOptions,
  ViewerAtmosphereOptions,
  ViewerAtmosphereScatteringOptions,
  ViewerAtmosphereShadowOptions,
  ViewerAtmosphereSkyOptions,
  ViewerAtmosphereStarsOptions,
  ViewerAutoExposureOptions,
  ViewerBloomOptions,
  ViewerCloudLayerOptions,
  ViewerCloudLookOptions,
  ViewerCloudOptions,
  ViewerCloudShadowOptions,
  ViewerEntityOptions,
  ViewerEntityTransparencyOptions,
  ViewerFallbackAmbientLightOptions,
  ViewerLensFlareOptions,
  ViewerLensFlareThresholdOptions,
  ViewerPostProcessOptions,
  ViewerPostProcessStageOptions,
  ViewerToneMappingOptions,
  ToneMappingMode,
  ViewerRendererOptions,
  ViewerRendererType,
  ViewerSceneOptions,
  ViewerWidgetOptions,
  ViewerOptions,
  HighlightTarget,
  ViewerHighlightOptions,
  ViewerHighlightOutlineOptions,
  ViewerHighlightOverlayOptions,
  WMSImagerySourceOptions,
  WMTSImagerySourceOptions,
  WMTSTileMatrix,
  XYZImagerySourceOptions
} from './types'

type ViewerAtmosphereManager = AtmosphereManager | WebGPUAtmosphereManager

/**
 * V2 Viewer 事件映射（生命周期事件 + 零隐式拾取鼠标事件）。
 *
 * V2 Viewer event map combining lifecycle events and zero-implicit-pick mouse events.
 */
export interface ViewerAllEventMap extends ViewerLifecycleEventMap<Viewer> {
  click: ViewerMouseEventV2
  mousemove: ViewerMouseEventV2
}

export type ViewerAllEventListener<K extends keyof ViewerAllEventMap> = (
  event: ViewerAllEventMap[K]
) => void

const NOOP_UNSUBSCRIBE: Unsubscribe = () => undefined

const MOUSE_EVENTS = new Set<keyof ViewerAllEventMap>(['click', 'mousemove'])

function assertUniqueIds<T extends { id?: string }>(
  label: string,
  items: readonly T[] | undefined,
  validate?: (item: T, index: number) => void
) {
  if (!items || items.length === 0) return
  const seen = new Set<string>()
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]
    if (item.id !== undefined) {
      if (seen.has(item.id)) {
        throw new Error(`${label}: duplicate id "${item.id}".`)
      }
      seen.add(item.id)
    }
    validate?.(item, i)
  }
}

function validateInitialSceneCollections(options: ViewerOptions) {
  const scene = options.scene
  if (!scene) return

  assertUniqueIds('LayerManager', scene.overlays)
  assertUniqueIds('SceneTilesetCollection', scene.tilesets)
  assertUniqueIds('ModelManager', scene.models, (model) => {
    if (model.type !== 'gltf') {
      throw new Error(`ModelManager: unsupported model type "${String(model.type)}".`)
    }
    const pos = model.position ?? model.coordinates
    if (pos === undefined) {
      throw new Error('ModelManager: model options require "position" (LonLatHeightLike).')
    }
    readLonLatHeight(pos)
  })
  assertUniqueIds('EntityManager', scene.entities?.items, (entity) => {
    if (entity.position !== undefined) {
      readLonLatHeight(entity.position)
    }
  })
  assertUniqueIds('HismManager', scene.instances, (layer) => {
    validateHismLayerOptions(layer)
  })
  assertUniqueIds('AnchorManager', scene.anchors, (anchor) => {
    readLonLatHeight(anchor.position)
  })
}

/**
 * Tellux 主视图类（V2 领域门面）。
 *
 * 仅通过静态异步工厂 {@link Viewer.create} 创建。承载 `scene`、`camera`、`clock`、
 * `renderer`、`effects`、`pipeline`、`coordinates`、`highlight`、`resources`、`widgets`
 * 等稳定领域引用。
 *
 * Main Tellux viewer (V2 domain facade).
 *
 * Created exclusively via the async factory {@link Viewer.create}. Exposes
 * stable domain references including `scene`, `camera`, `clock`, `renderer`,
 * `effects`, `pipeline`, `coordinates`, `highlight`, `resources`, and `widgets`.
 */
export class Viewer {
  /**
   * 接收渲染画布的容器元素。
   *
   * Container element that receives the rendering canvas.
   */
  readonly container: HTMLElement
  /**
   * 场景领域门面（含 `globe` / `environment` / 六大集合 / `sampleHeight*` / `raw`）。
   *
   * Scene domain facade (`globe`, `environment`, all six collections, height sampling, and `raw`).
   */
  readonly scene: Scene
  /**
   * 相机控制器门面（含 `controls` / `allowUnderground` / `isFlying` / `setView` / `getView` / `flyTo` / `cancelFlight` / `raw`）。
   *
   * Camera controller facade.
   */
  readonly camera: Camera
  /**
   * 场景模拟时钟。
   *
   * Scene simulation clock.
   */
  readonly clock: Clock
  /**
   * 渲染器门面（含只读 `backend` / `transparent` / `antialias` / `samples`、可写 `resolutionScale` 与 `raw`）。
   *
   * Renderer facade.
   */
  readonly renderer: ViewerRenderer
  /**
   * 内置画面效果门面（`exposure` / `toneMapping` / `bloom` / `lensFlare` / `antiAliasing` / `dithering`）。
   *
   * Built-in visual effects facade.
   */
  readonly effects: EffectsSettings
  /**
   * 双后端统一逻辑渲染管线门面。
   *
   * Unified dual-backend logical rendering pipeline facade.
   */
  readonly pipeline: PipelineManager
  /**
   * 全局空间坐标转换门面（`geoToWorld` / `worldToGeo` / `geoToScreen` / `worldToScreen` / `getLocalToWorldMatrix`）。
   *
   * Global spatial coordinate conversion facade.
   */
  readonly coordinates: Coordinates
  /**
   * 统一高亮门面（`outline` / `overlay` / `set` / `get` / `clear` / `setHover` / `getHover`）。
   *
   * Unified highlight facade.
   */
  readonly highlight: HighlightManager
  /**
   * 创建期确定的只读实例资源路径快照。
   *
   * Frozen read-only snapshot of per-instance resource paths.
   */
  readonly resources: ViewerResourcesSnapshot
  /**
   * 内置挂件可见性门面（`timeline` / `debugPanel`）。
   *
   * Built-in widget visibility facades (`timeline` / `debugPanel`).
   */
  readonly widgets: {
    readonly timeline: WidgetVisibilityFacade
    readonly debugPanel: WidgetVisibilityFacade
  }

  private readonly threeCamera: THREE.PerspectiveCamera
  private readonly rendererAdapter: TelluxRendererAdapter
  private readonly resourceResolver: ResourceResolver
  private readonly fontRegistry: FontRegistry
  private readonly symbolIconCache: SymbolIconCache
  private readonly dracoLoader: DRACOLoader
  private readonly transparentOverlayTexture: THREE.CanvasTexture
  private readonly cameraCartographicScratch = {
    lat: 0,
    lon: 0,
    height: 0,
    azimuth: 0,
    elevation: 0,
    roll: 0
  }
  private readonly gltfLoader: GLTFLoader
  private readonly localLightingRegistry: LocalLightingRegistry
  private readonly highlightSettings: HighlightSettings
  private readonly entitiesManager: EntityManager
  private readonly colorResolver: ToneMappingColorResolver
  private readonly entityRenderManager: EntityRenderManager
  private readonly symbolOcclusionPass: SymbolOcclusionPass | null
  private readonly groundClampPass: GroundClampPass | null
  private readonly viewport: ViewportResizeManager
  private readonly atmosphere: ViewerAtmosphereManager | null
  private readonly postProcessing: PostProcessingManager | null
  private readonly webgpuPostProcessing: WebGPUPostProcessingManager | null
  private readonly webgpuBloom: WebGPUBloomManager | null
  private readonly webgpuLensFlare: WebGPULensFlareManager | null
  private readonly webgpuTemporalAntialias: WebGPUTemporalAntialiasManager | null
  private readonly tilesetManager: TilesetManager
  private readonly globeFacade: Globe
  private modelCollection: ModelManager | null = null
  private readonly environmentSettings: EnvironmentSettings
  private readonly cartographicPicker: CartographicPicker
  private readonly tilesetFeaturePicker: TilesetFeaturePicker
  private readonly entityPicker: EntityPicker
  private readonly objectPicker: ObjectPicker
  private readonly scenePicker: ScenePicker
  private readonly heightSampler: HeightSampler
  private readonly targetFlights: TargetFlightController
  private readonly interactions: ViewerInteractionManager
  private readonly widgetManager: WidgetManager
  private readonly lifecycle: ViewerLifecycleController<Viewer>
  private readonly renderLoop: ViewerRenderLoop<Viewer>
  private readonly mouseListenerCleanups = new WeakMap<
    Function,
    Map<string, Set<() => void>>
  >()
  private readonly unbindCameraControls: () => void
  private readonly unbindAllowUnderground: () => void
  private readonly unbindCameraViewport: () => void
  private currentResolutionScale: number
  private readonly overlaySunDirection = new THREE.Vector3()
  private readonly overlayWorldToECEF = new THREE.Matrix4()
  private readonly handleClockChange = (event: ClockChangeEvent) => {
    if (event.reason === 'currentTime' || event.reason === 'tick') {
      this.atmosphere?.updateSunDirection(event.currentTime)
    }
  }

  /**
   * 异步创建 Viewer。完成参数校验、能力校验、渲染器初始化与初始集合装配后返回。
   * 任一步骤失败时自动撤销已建 DOM、监听器与资源并 reject。
   *
   * Asynchronously creates a Viewer. Resolves after validating options and
   * capabilities, initializing the renderer, and assembling initial scene
   * collections. Rolls back DOM, listeners, and resources on any failure.
   */
  static async create(
    container: HTMLElement | string,
    options: ViewerOptions = {}
  ): Promise<Viewer> {
    const viewer = new Viewer(container, options)
    try {
      await viewer.rendererAdapter.ready
      return viewer
    } catch (error) {
      try {
        viewer.destroy()
      } catch {
        // Preserve original initialization failure.
      }
      throw error
    }
  }

  private constructor(container: HTMLElement | string, options: ViewerOptions = {}) {
    const resolvedContainer = Viewer.resolveContainer(container)
    // Pre-validate all initial collection lists before allocating GPU/DOM resources.
    validateInitialSceneCollections(options)

    const constructionScope = new ResourceScope()
    const ownedCleanups: Array<() => void> = []

    try {
      this.container = resolvedContainer
      this.resourceResolver = createResourceResolver({
        baseUrl: options.resources?.baseUrl,
        dracoDecoderPath: options.resources?.dracoDecoderPath
      })
      this.resources = Object.freeze({
        baseUrl: this.resourceResolver.baseUrl,
        dracoDecoderPath: this.resourceResolver.dracoDecoderPath
      })

      this.fontRegistry = createInstanceFontRegistry()
      constructionScope.defer(() => this.fontRegistry.dispose())
      this.symbolIconCache = createSymbolIconCache()
      this.currentResolutionScale = resolveViewerResolutionScale(options)

      const width = resolvedContainer.clientWidth || 1
      const height = resolvedContainer.clientHeight || 1
      const cameraOptions = resolveViewerCameraOptions(options.camera)

      let atmosphere: ViewerAtmosphereManager | null = null
      let postProcessing: PostProcessingManager | null = null
      let tilesets: TilesetManager | null = null
      let highlightManager: HighlightManager | null = null
      let entityRenderManager: EntityRenderManager | null = null
      let webgpuBloom: WebGPUBloomManager | null = null
      let webgpuLensFlare: WebGPULensFlareManager | null = null
      let webgpuTemporalAntialias: WebGPUTemporalAntialiasManager | null = null

      this.lifecycle = new ViewerLifecycleController<Viewer>({
        viewer: this,
        getViewportSize: () => ({
          width: this.container.clientWidth,
          height: this.container.clientHeight
        }),
        onDestroy: () => this.disposeOwnedResources()
      })

      this.threeCamera = new THREE.PerspectiveCamera(
        cameraOptions.projection.fov,
        width / height,
        cameraOptions.projection.near,
        cameraOptions.projection.far
      )
      this.camera = createCamera(
        this.threeCamera,
        () => tilesets?.tileset.ellipsoid ?? null
      )

      this.rendererAdapter = createRendererAdapter(options)
      constructionScope.defer(() => this.rendererAdapter.dispose())
      const activeBackend = this.rendererAdapter.type

      // Validate environment and effects capabilities against the actual backend BEFORE building passes.
      const environmentOptions = resolveViewerEnvironmentOptions(
        options.scene?.environment,
        activeBackend
      )
      this.effects = createEffectsSettings(options.effects, {
        getBackend: () => activeBackend,
        onChange: () => {
          postProcessing?.applyEffects()
          webgpuBloom?.sync(this.effects.bloom)
          webgpuLensFlare?.sync(this.effects.lensFlare)
          webgpuTemporalAntialias?.setEnabled(
            getEffectsResolvedAntiAliasingMode(this.effects) === 'taa'
          )
        },
        onToneMappingChange: () => this.applyToneMapping()
      })

      this.renderer = createViewerRenderer(this.rendererAdapter, {
        getResolutionScale: () => this.currentResolutionScale,
        setResolutionScale: (value) => {
          this.currentResolutionScale = value
          this.rendererAdapter.setPixelRatio(value)
          this.resize()
        }
      })
      this.rendererAdapter.setPixelRatio(this.currentResolutionScale)
      this.rendererAdapter.setSize(width, height)
      this.renderer.raw.toneMapping = resolveThreeToneMapping(
        this.effects.toneMapping.enabled,
        this.effects.toneMapping.mode
      )
      this.renderer.raw.toneMappingExposure = this.effects.exposure.current
      this.colorResolver = new ToneMappingColorResolver({
        toneMapping: this.renderer.raw.toneMapping,
        exposure: this.renderer.raw.toneMappingExposure
      })
      resolvedContainer.appendChild(this.renderer.raw.domElement)
      constructionScope.defer(() => {
        this.renderer.raw.domElement.parentElement?.removeChild(this.renderer.raw.domElement)
      })

      this.transparentOverlayTexture = this.createTransparentOverlayTexture()
      constructionScope.defer(() => this.transparentOverlayTexture.dispose())

      this.highlightSettings = new HighlightSettings(
        resolveViewerHighlightOptions(options.highlight),
        () => {
          if (highlightManager) syncHighlightStyleFromSettings(highlightManager)
          postProcessing?.applyEffects()
        }
      )

      const threeScene = new THREE.Scene()
      const fallbackAmbientLight = new THREE.AmbientLight(0xffffff, 0)
      threeScene.add(fallbackAmbientLight)

      this.environmentSettings = createEnvironmentSettings(environmentOptions, {
        fallbackAmbientLight,
        getBackend: () => activeBackend,
        applyAtmosphereState: (state) => atmosphere?.applyAtmosphereState(state),
        applyCloudsState: (state) => atmosphere?.applyCloudsState(state),
        onEffectsChange: () => {
          postProcessing?.applyEffects()
          if (atmosphere instanceof WebGPUAtmosphereManager) {
            atmosphere.setAtmosphereVisible(this.environmentSettings.atmosphere.show)
          }
        },
        onSurfaceMaterialModeChange: () => {
          if (tilesets) this.syncSurfaceMaterialMode()
        },
        applyWorldToECEFMatrix: (matrix) => atmosphere?.setWorldToECEFMatrix(matrix)
      })
      this.scene = createScene({
        raw: threeScene,
        environment: this.environmentSettings
      })

      this.webgpuPostProcessing = this.renderer.backend === 'webgpu'
        ? new WebGPUPostProcessingManager(
            this.rendererAdapter,
            this.renderer.raw as TelluxWebGPURenderer,
            this.scene.raw,
            this.threeCamera
          )
        : null
      constructionScope.defer(() => this.webgpuPostProcessing?.dispose())

      this.webgpuBloom = this.webgpuPostProcessing
        ? new WebGPUBloomManager(this.webgpuPostProcessing)
        : null
      constructionScope.defer(() => this.webgpuBloom?.dispose())
      webgpuBloom = this.webgpuBloom

      this.webgpuLensFlare = this.webgpuPostProcessing
        ? new WebGPULensFlareManager(this.webgpuPostProcessing)
        : null
      constructionScope.defer(() => this.webgpuLensFlare?.dispose())
      webgpuLensFlare = this.webgpuLensFlare

      this.webgpuTemporalAntialias = this.webgpuPostProcessing
        ? new WebGPUTemporalAntialiasManager(this.webgpuPostProcessing, this.threeCamera)
        : null
      constructionScope.defer(() => this.webgpuTemporalAntialias?.dispose())
      webgpuTemporalAntialias = this.webgpuTemporalAntialias

      this.atmosphere = this.createAtmosphereManager(() => postProcessing?.applyEffects())
      constructionScope.defer(() => this.atmosphere?.dispose())
      atmosphere = this.atmosphere
      this.atmosphere?.addLightSourcesTo(this.scene.raw)
      syncSceneRuntimeEffects(this.scene)
      this.webgpuBloom?.sync(this.effects.bloom)
      this.webgpuLensFlare?.sync(this.effects.lensFlare)
      this.webgpuTemporalAntialias?.setEnabled(
        getEffectsResolvedAntiAliasingMode(this.effects) === 'taa'
      )

      this.clock = new Clock(resolveViewerClockOptions(options))
      this.clock.on('change', this.handleClockChange)
      constructionScope.defer(() => this.clock.off('change', this.handleClockChange))

      this.dracoLoader = new DRACOLoader()
      constructionScope.defer(() => this.dracoLoader.dispose())
      this.dracoLoader.setDecoderPath(this.resourceResolver.dracoDecoderPath)
      this.gltfLoader = new GLTFLoader()
      this.gltfLoader.setDRACOLoader(this.dracoLoader)

      const terrainFacade = createTerrain({
        getOptions: () => this.tilesetManager.terrainOptions,
        apply: (terrain) => {
          this.heightSampler.resetForTerrainChange()
          this.tilesetManager.setTerrain(terrain)
        },
        isLoading: () => this.tilesetManager.terrainIsLoading,
        isLoaded: () => this.tilesetManager.terrainIsLoaded,
        getLoadProgress: () => this.tilesetManager.terrainLoadProgress
      })
      constructionScope.defer(() => disposeTerrain(terrainFacade))

      const globeOptions = options.scene?.globe
      const surfaceMaterialOptions = resolveSurfaceMaterialOptions(globeOptions?.material)
      this.tilesetManager = new TilesetManager({
        scene: this.scene.raw,
        camera: this.threeCamera,
        renderer: this.renderer.raw,
        useWebGPUCompatibleSurfaceOverlay: this.renderer.backend === 'webgpu',
        dracoLoader: this.dracoLoader,
        transparentOverlayTexture: this.transparentOverlayTexture,
        terrain: globeOptions?.terrain,
        surfaceMaterialMode: resolveSurfaceMaterialMode(
          'auto',
          this.environmentSettings.lighting.mode
        ),
        surfaceMaterialOptions,
        sceneTilesetMaterialMode: resolveSceneContentMaterialMode(
          this.environmentSettings.lighting.mode
        ),
        onPointCloudEdlChange: () => this.postProcessing?.applyEffects(),
        onTerrainLoadStart: () => notifyTerrainLoadStart(terrainFacade),
        onTerrainLoadEnd: () => notifyTerrainLoadEnd(terrainFacade),
        onTerrainLoadError: (event) => notifyTerrainLoadError(terrainFacade, event)
      })
      constructionScope.defer(() => this.tilesetManager.dispose())
      tilesets = this.tilesetManager

      this.cartographicPicker = new CartographicPicker(
        this.renderer.raw.domElement,
        this.threeCamera,
        this.tilesetManager
      )
      this.tilesetFeaturePicker = new TilesetFeaturePicker(
        this.renderer.raw.domElement,
        this.threeCamera,
        this.tilesetManager
      )
      this.heightSampler = new HeightSampler(this.tilesetManager)
      constructionScope.defer(() => this.heightSampler.dispose())

      const tilesetCollection = createSceneTilesetCollection(
        this.tilesetManager,
        () => this.cancelMostDetailedHeightSampling()
      )
      constructionScope.defer(() => tilesetCollection.removeAll())

      this.globeFacade = createGlobe(
        this.tilesetManager,
        () => {
          if (tilesets) this.syncSurfaceMaterialMode()
        },
        terrainFacade
      )
      if (globeOptions?.show !== undefined) {
        this.globeFacade.show = globeOptions.show
      }
      if (globeOptions?.opacity !== undefined) {
        this.globeFacade.opacity = globeOptions.opacity
      }
      if (globeOptions?.material) {
        if (globeOptions.material.roughness !== undefined) {
          this.globeFacade.material.roughness = surfaceMaterialOptions.roughness
        }
        if (globeOptions.material.metalness !== undefined) {
          this.globeFacade.material.metalness = surfaceMaterialOptions.metalness
        }
        if (globeOptions.material.useRoughnessMap !== undefined) {
          this.globeFacade.material.useRoughnessMap = surfaceMaterialOptions.useRoughnessMap
        }
      }
      if (globeOptions?.tileLoading) {
        if (globeOptions.tileLoading.errorTarget !== undefined) {
          this.globeFacade.tileLoading.errorTarget = globeOptions.tileLoading.errorTarget
        }
        if (globeOptions.tileLoading.imageryResolution !== undefined) {
          this.globeFacade.tileLoading.imageryResolution =
            globeOptions.tileLoading.imageryResolution
        }
        if (globeOptions.tileLoading.enableTileSplitting !== undefined) {
          this.globeFacade.tileLoading.enableTileSplitting =
            globeOptions.tileLoading.enableTileSplitting
        }
      }

      this.coordinates = createCoordinates({
        getEllipsoid: () => this.tilesetManager.tileset.ellipsoid,
        worldToScreen: (point) => this.camera.worldToScreen(point),
        geoToScreen: (point) => this.camera.geoToScreen(point)
      })
      this.unbindCameraViewport = registerCameraViewportProvider(this.camera, () => ({
        width: this.container.clientWidth,
        height: this.container.clientHeight
      }))
      ownedCleanups.push(this.unbindCameraViewport)

      // 贴地分类 pass 仅 WebGL（依赖 setEffects 深度纹理链）；WebGPU 下为 null。
      this.groundClampPass = this.rendererAdapter.supportsWebGLEffects
        ? new GroundClampPass(this.threeCamera)
        : null
      constructionScope.defer(() => this.groundClampPass?.dispose())

      const initialEntityTransparencyMode = options.scene?.entities?.transparency?.mode ?? 'auto'
      this.entitiesManager = createEntityManager({
        scene: this.scene.raw,
        toVector3: (input, target) => this.coordinates.geoToWorld(input, target),
        ellipsoid: () => this.tilesetManager.tileset.ellipsoid,
        groundClamp: this.groundClampPass
          ? { root: this.groundClampPass.root, uniforms: this.groundClampPass.sharedUniforms }
          : null,
        pixelRatio: () => this.currentResolutionScale,
        resolveColor: this.colorResolver.resolveColor,
        fontRegistry: this.fontRegistry,
        iconCache: this.symbolIconCache,
        transparencyMode: initialEntityTransparencyMode,
        onTransparencyModeChange: (mode) => {
          entityRenderManager?.setRequestedMode(mode)
          postProcessing?.applyEffects()
        }
      })
      constructionScope.defer(() => disposeEntityManager(this.entitiesManager))

      const entitiesRoot = getEntityManagerRoot(this.entitiesManager)!
      this.entityRenderManager = new EntityRenderManager({
        root: entitiesRoot,
        camera: this.threeCamera,
        requestedMode: initialEntityTransparencyMode,
        supportsWeightedOit: this.rendererAdapter.supportsWebGLEffects
      })
      entityRenderManager = this.entityRenderManager
      constructionScope.defer(() => this.entityRenderManager.dispose())

      this.symbolOcclusionPass = this.rendererAdapter.supportsWebGLEffects
        ? new SymbolOcclusionPass(entitiesRoot, this.threeCamera)
        : null
      constructionScope.defer(() => this.symbolOcclusionPass?.dispose())

      this.entityPicker = new EntityPicker(
        this.renderer.raw.domElement,
        this.threeCamera,
        this.entitiesManager
      )
      this.objectPicker = new ObjectPicker(
        this.renderer.raw.domElement,
        this.threeCamera,
        this.scene.raw
      )
      this.targetFlights = new TargetFlightController({
        camera: this.camera,
        tilesets: this.tilesetManager
      })
      constructionScope.defer(() => this.targetFlights.dispose())

      this.viewport = new ViewportResizeManager({
        container: this.container,
        camera: this.threeCamera,
        renderer: this.rendererAdapter,
        tilesets: this.tilesetManager,
        onResize: (w, h) => {
          this.webgpuPostProcessing?.setSize(w, h)
          this.postProcessing?.setSize(w, h)
        }
      })
      constructionScope.defer(() => this.viewport.dispose())

      this.camera.setView({
        position: cameraOptions.position,
        heading: cameraOptions.heading,
        pitch: cameraOptions.pitch,
        roll: cameraOptions.roll
      })
      this.camera.allowUnderground = cameraOptions.allowUnderground

      const controls = new TelluxGlobeControls(
        this.scene.raw,
        this.threeCamera,
        this.renderer.raw.domElement
      )
      constructionScope.defer(() => controls.dispose())
      if (this.renderer.backend === 'webgpu') {
        controls.useWebGPUCompatiblePivotMaterial()
      }
      this.unbindCameraControls = bindCameraControls(this.camera, controls)
      ownedCleanups.push(this.unbindCameraControls)
      controls.setEllipsoid(
        this.tilesetManager.surfaceTileset.ellipsoid,
        this.tilesetManager.surfaceTileset.group
      )
      controls.enabled = cameraOptions.controls.enabled
      controls.enableDamping = cameraOptions.controls.enableDamping
      if (cameraOptions.controls.dampingFactor !== undefined) {
        controls.dampingFactor = cameraOptions.controls.dampingFactor
      }
      if (cameraOptions.controls.minDistance !== undefined) {
        controls.minDistance = cameraOptions.controls.minDistance
      }
      if (cameraOptions.controls.maxDistance !== undefined) {
        controls.maxDistance = cameraOptions.controls.maxDistance
      }
      if (cameraOptions.controls.minPitch !== undefined) {
        controls.minPitch = cameraOptions.controls.minPitch
      }
      if (cameraOptions.controls.maxPitch !== undefined) {
        controls.maxPitch = cameraOptions.controls.maxPitch
      }
      if (cameraOptions.controls.rotationSpeed !== undefined) {
        controls.rotationSpeed = cameraOptions.controls.rotationSpeed
      }
      if (cameraOptions.controls.zoomSpeed !== undefined) {
        controls.zoomSpeed = cameraOptions.controls.zoomSpeed
      }
      controls.adjustHeight = false
      controls.pitchProvider = () => this.camera.getPitch()
      controls.isFlyingProvider = () => this.camera.isFlying
      this.unbindAllowUnderground = registerAllowUndergroundListener(
        this.camera,
        (value) => {
          controls.adjustHeight = !value
        }
      )
      ownedCleanups.push(this.unbindAllowUnderground)

      const overlayCollection = createLayerManager(
        options.scene?.overlays,
        (layers, change) => {
          if (change.type === 'structure') {
            this.cancelMostDetailedHeightSampling()
            this.tilesetManager.setImageryLayers(layers)
            controls.setEllipsoid(
              this.tilesetManager.surfaceTileset.ellipsoid,
              this.tilesetManager.surfaceTileset.group
            )
          } else if (change.type === 'order') {
            this.tilesetManager.syncImageryLayerOrder(layers)
          } else if (change.type === 'visibility' || change.type === 'style') {
            this.tilesetManager.syncImageryLayer(change.layer)
          }
        }
      )
      constructionScope.defer(() => overlayCollection.removeAll())

      const hismScaleMatrix = new THREE.Matrix4()
      const instanceCollection = createHismManager({
        scene: this.scene.raw,
        camera: this.threeCamera,
        domElement: this.renderer.raw.domElement,
        applyInstanceMatrix: (coordinates, frame, scale, target) => {
          this.coordinates.getLocalToWorldMatrix(coordinates, frame, target)
          if (scale === undefined) return
          if (typeof scale === 'number') {
            hismScaleMatrix.makeScale(scale, scale, scale)
          } else {
            hismScaleMatrix.makeScale(scale[0], scale[1], scale[2])
          }
          target.multiply(hismScaleMatrix)
        }
      })
      constructionScope.defer(() => disposeHismManager(instanceCollection))

      this.localLightingRegistry = new LocalLightingRegistry((enabled) => {
        this.postProcessing?.setHasLocalLighting(enabled)
      })
      const anchorCollection = new AnchorManager({
        ellipsoid: this.tilesetManager.tileset.ellipsoid,
        localLightingRegistry: this.localLightingRegistry
      })
      this.scene.raw.add(anchorCollection.anchorsRoot)
      constructionScope.defer(() => {
        anchorCollection.dispose()
        this.scene.raw.remove(anchorCollection.anchorsRoot)
      })

      this.highlight = createHighlightManager({
        scene: this.scene.raw,
        camera: this.threeCamera,
        settings: this.highlightSettings,
        webglOutlineAvailable: this.rendererAdapter.supportsWebGLEffects,
        resolveColor: this.colorResolver.resolveColor,
        resolveHismInstanceParts: (pick) =>
          resolveHismInstanceParts(instanceCollection, pick),
        hideHismPickMarker: () => hideHismPickMarker(instanceCollection)
      })
      constructionScope.defer(() => disposeHighlightManager(this.highlight))
      highlightManager = this.highlight

      this.postProcessing = this.rendererAdapter.supportsWebGLEffects && this.atmosphere
        ? new PostProcessingManager(
            this.renderer.raw as TelluxWebGLRenderer,
            this.scene,
            this.effects,
            this.highlightSettings,
            this.scene.raw,
            this.threeCamera,
            this.atmosphere as AtmosphereManager,
            () => this.camera.getCurrentHeight(),
            this.entityRenderManager,
            this.groundClampPass ?? undefined,
            this.symbolOcclusionPass ?? undefined,
            getHighlightOutlineEffect(this.highlight),
            () => this.tilesetManager.getPointCloudEdlState()
          )
        : null
      constructionScope.defer(() => this.postProcessing?.dispose())
      postProcessing = this.postProcessing

      this.pipeline = this.postProcessing
        ? new PipelineManager({
            backend: 'webgl',
            postProcessing: this.postProcessing,
            camera: this.threeCamera,
            renderer: this.renderer.raw as TelluxWebGLRenderer
          })
        : new PipelineManager({
            backend: 'webgpu',
            postProcessing: this.webgpuPostProcessing!
          })
      constructionScope.defer(() => this.pipeline.dispose())

      const modelCollection = createModelManager({
        scene: this.scene.raw,
        loader: this.gltfLoader,
        getMaterialMode: () => resolveModelMaterialMode(this.environmentSettings.lighting.mode),
        ellipsoid: () => this.tilesetManager.tileset.ellipsoid,
        localLightingRegistry: this.localLightingRegistry,
        flightController: this.targetFlights,
        setPostProcessMaterialLights: (enabled) => {
          this.atmosphere?.setPostProcessMaterialLights(enabled)
        },
        setHasLocalLighting: (enabled) => {
          this.postProcessing?.setHasLocalLighting(enabled)
        }
      })
      constructionScope.defer(() => disposeModelManager(modelCollection))
      this.modelCollection = modelCollection

      this.scenePicker = new ScenePicker({
        entityPicker: this.entityPicker,
        tilesetFeaturePicker: this.tilesetFeaturePicker,
        objectPicker: this.objectPicker,
        hismManager: instanceCollection,
        getObjectRoot: () => this.scene.raw,
        cartographicPicker: this.cartographicPicker,
        worldToGeo: (point) => this.coordinates.worldToGeo(point)
      })

      this.interactions = new ViewerInteractionManager({
        viewer: this,
        camera: this.camera,
        controls,
        domElement: this.renderer.raw.domElement,
        implicitPick: false,
        pickCartographic: (position) => this.cartographicPicker.pick(position),
        pickNearest: () => null,
        pickAll: () => []
      })
      constructionScope.defer(() => this.interactions.dispose())

      // Register tileset, entity, and anchor handles with TargetFlightController on add()
      // (ModelManager already registers model handles internally).
      const flightBox = new THREE.Box3()
      const origTilesetAdd = tilesetCollection.add.bind(tilesetCollection)
      tilesetCollection.add = (item) => {
        const handle = origTilesetAdd(item)
        registerFlightHandle(this.targetFlights, handle, {
          kind: 'tileset',
          isRemoved: () => handle.removed,
          isReady: () => handle.status === 'ready',
          getBoundingSphere: (target) => {
            handle.tileset.group.updateMatrixWorld(true)
            if (!handle.tileset.getBoundingBox(flightBox)) return null
            flightBox.applyMatrix4(handle.tileset.group.matrixWorld)
            if (flightBox.isEmpty()) return null
            return flightBox.getBoundingSphere(target)
          }
        })
        return handle
      }
      const origEntityAdd = this.entitiesManager.add.bind(this.entitiesManager)
      this.entitiesManager.add = (item) => {
        const handle = origEntityAdd(item)
        registerFlightHandle(this.targetFlights, handle, {
          kind: 'entity',
          isRemoved: () => handle.removed,
          isReady: () => !handle.removed,
          getBoundingSphere: (target) => {
            const root = getEntityRoot(handle)
            if (!root) return null
            root.updateMatrixWorld(true)
            flightBox.setFromObject(root)
            if (flightBox.isEmpty()) return null
            return flightBox.getBoundingSphere(target)
          }
        })
        return handle
      }
      const origAnchorAdd = anchorCollection.add.bind(anchorCollection)
      anchorCollection.add = (item) => {
        const handle = origAnchorAdd(item)
        registerFlightHandle(this.targetFlights, handle, {
          kind: 'anchor',
          isRemoved: () => handle.removed,
          isReady: () => !handle.removed,
          getBoundingSphere: (target) => {
            handle.raw.updateMatrixWorld(true)
            flightBox.setFromObject(handle.raw)
            if (flightBox.isEmpty()) return null
            return flightBox.getBoundingSphere(target)
          }
        })
        return handle
      }

      // Bind all scene domain facades before initial batch creation so scene.* is complete.
      bindSceneDomains(this.scene, {
        globe: this.globeFacade,
        overlays: overlayCollection,
        tilesets: tilesetCollection,
        models: modelCollection,
        entities: this.entitiesManager,
        instances: instanceCollection,
        anchors: anchorCollection,
        heightSampler: this.heightSampler
      })

      // Batch-create initial collections (overlays already created via createLayerManager).
      if (options.scene?.tilesets?.length) {
        runBatchCreate(options.scene.tilesets, {
          label: 'SceneTilesetCollection',
          getId: (item) => item.id,
          create: (item) => tilesetCollection.add(item),
          rollback: (handle) => {
            cleanupRemovedHighlightTarget(this.highlight, handle)
            tilesetCollection.remove(handle)
          }
        })
      }
      if (options.scene?.models?.length) {
        runBatchCreate(options.scene.models, {
          label: 'ModelManager',
          getId: (item) => item.id,
          create: (item) => modelCollection.add(item),
          rollback: (handle) => {
            cleanupRemovedHighlightTarget(this.highlight, handle)
            modelCollection.remove(handle)
          }
        })
      }
      if (options.scene?.entities?.items?.length) {
        runBatchCreate(options.scene.entities.items, {
          label: 'EntityManager',
          getId: (item) => item.id,
          create: (item) => this.entitiesManager.add(item),
          rollback: (handle) => {
            cleanupRemovedHighlightTarget(this.highlight, handle)
            this.entitiesManager.remove(handle)
          }
        })
      }
      if (options.scene?.instances?.length) {
        runBatchCreate(options.scene.instances, {
          label: 'HismManager',
          getId: (item) => item.id,
          create: (item) => instanceCollection.add(item),
          rollback: (handle) => {
            cleanupRemovedHighlightTarget(this.highlight, handle)
            instanceCollection.remove(handle)
          }
        })
      }
      if (options.scene?.anchors?.length) {
        runBatchCreate(options.scene.anchors, {
          label: 'AnchorManager',
          getId: (item) => item.id,
          create: (item) => anchorCollection.add(item),
          rollback: (handle) => {
            cleanupRemovedHighlightTarget(this.highlight, handle)
            anchorCollection.remove(handle)
          }
        })
      }

      // Sync initial RTC camera reference if needed.
      void getHismRtcUniforms(instanceCollection)

      this.widgetManager = new WidgetManager(this, options.widgets)
      this.widgets = this.widgetManager
      constructionScope.defer(() => this.widgetManager.dispose())

      this.renderLoop = new ViewerRenderLoop<Viewer>({
        renderer: this.rendererAdapter,
        heightSampler: this.heightSampler,
        lifecycle: this.lifecycle,
        hasValidViewportSize: () =>
          this.container.clientWidth > 0 && this.container.clientHeight > 0,
        renderFrame: (deltaTime, time) => this.renderFrame(deltaTime, time)
      })
      constructionScope.defer(() => this.renderLoop.dispose())

      this.postProcessing?.applyEffects()
      this.atmosphere?.loadTextures()
      this.atmosphere?.updateSunDirection(this.clock.currentTime)

      this.resize()
      this.widgetManager.mount()

      if (options.useDefaultRenderLoop !== false) {
        this.useDefaultRenderLoop = true
      }

      constructionScope.commit()
    } catch (error) {
      for (let i = ownedCleanups.length - 1; i >= 0; i -= 1) {
        try {
          ownedCleanups[i]()
        } catch {
          // Preserve original error.
        }
      }
      constructionScope.rollback()
      throw error
    }
  }

  /**
   * Viewer 实例是否已被销毁。
   *
   * Whether this Viewer instance has been destroyed.
   */
  get destroyed(): boolean {
    return this.lifecycle.destroyed
  }

  /**
   * Tellux 是否接管动画循环。
   *
   * Whether Tellux owns the animation loop.
   */
  get useDefaultRenderLoop(): boolean {
    return this.renderLoop.useDefaultRenderLoop
  }

  set useDefaultRenderLoop(value: boolean) {
    this.renderLoop.useDefaultRenderLoop = value
  }

  /**
   * 注册 Viewer 事件监听器并返回幂等退订函数。
   *
   * 支持生命周期事件（`preUpdate` / `postUpdate` / `preRender` / `postRender` /
   * `firstRender` / `error` / `destroy`）与零隐式拾取鼠标事件（`click` / `mousemove`）。
   *
   * Registers a Viewer event listener and returns an idempotent unsubscribe function.
   */
  on<K extends keyof ViewerAllEventMap>(
    type: K,
    listener: ViewerAllEventListener<K>,
    options?: EventListenerOptions
  ): Unsubscribe {
    if (this.destroyed || options?.signal?.aborted) {
      return NOOP_UNSUBSCRIBE
    }
    if (MOUSE_EVENTS.has(type)) {
      return this.subscribeMouseEvent(
        type as 'click' | 'mousemove',
        listener as unknown as (event: ViewerMouseEventV2) => void,
        false,
        options
      )
    }
    return this.lifecycle.on(
      type as keyof ViewerLifecycleEventMap<Viewer>,
      listener as never,
      options
    )
  }

  /**
   * 注册单次 Viewer 事件监听器（触发一次后自动移除）并返回幂等退订函数。
   *
   * Registers a one-shot Viewer event listener and returns an idempotent unsubscribe function.
   */
  once<K extends keyof ViewerAllEventMap>(
    type: K,
    listener: ViewerAllEventListener<K>,
    options?: EventListenerOptions
  ): Unsubscribe {
    if (this.destroyed || options?.signal?.aborted) {
      return NOOP_UNSUBSCRIBE
    }
    if (MOUSE_EVENTS.has(type)) {
      return this.subscribeMouseEvent(
        type as 'click' | 'mousemove',
        listener as unknown as (event: ViewerMouseEventV2) => void,
        true,
        options
      )
    }
    return this.lifecycle.once(
      type as keyof ViewerLifecycleEventMap<Viewer>,
      listener as never,
      options
    )
  }

  /**
   * 移除 Viewer 事件监听器。
   *
   * Removes a Viewer event listener.
   */
  off<K extends keyof ViewerAllEventMap>(
    type: K,
    listener: ViewerAllEventListener<K>
  ): void {
    if (MOUSE_EVENTS.has(type)) {
      const byType = this.mouseListenerCleanups.get(listener)
      const cleanups = byType?.get(type)
      if (cleanups) {
        for (const cleanup of Array.from(cleanups)) {
          cleanup()
        }
      }
      return
    }
    this.lifecycle.off(type as keyof ViewerLifecycleEventMap<Viewer>, listener as never)
  }

  /**
   * 等待可重放里程碑（目前支持 `'firstRender'`）。
   * 仅观察状态，不会擅自启动渲染循环。
   *
   * Waits for a replayable milestone (currently `'firstRender'`). Observes state
   * only and never starts the render loop.
   */
  when(milestone: ViewerMilestone, options?: ViewerWaitOptions): Promise<void> {
    return this.lifecycle.when(milestone, options)
  }

  /**
   * 显式拾取屏幕位置最近的可选中目标；未命中时返回 `null`。
   *
   * Explicitly picks the nearest selectable target at a screen position, or
   * returns `null` when nothing is hit.
   */
  pick(position: ScreenPosition, options: PickOptionsV2 = {}): PickResult | null {
    return this.scenePicker.pick(position, options)
  }

  /**
   * 显式拾取屏幕位置全部可选中目标（按距离排序并去重）；未命中返回 `[]`。
   *
   * Explicitly picks all selectable targets at a screen position (sorted nearest-first
   * and deduplicated), or returns `[]` on miss.
   */
  pickAll(position: ScreenPosition, options: PickOptionsV2 = {}): PickResult[] {
    return this.scenePicker.pickAll(position, options)
  }

  /**
   * 显式求取屏幕位置对应的经纬高坐标；未命中时返回 `null`。
   *
   * Explicitly picks the geographic position under a screen pixel, or returns
   * `null` on miss.
   */
  pickPosition(position: ScreenPosition): LonLatHeight | null {
    return this.scenePicker.pickPosition(position)
  }

  /**
   * 渲染一帧并返回经过时间（秒）。
   *
   * Renders one frame and returns elapsed delta time in seconds.
   */
  render(time = performance.now()): number {
    if (this.destroyed || !this.rendererAdapter.hasInitialized()) return 0
    return this.renderLoop.render(time)
  }

  /**
   * 将渲染器、相机和屏幕空间图形尺寸同步到容器大小。
   *
   * Resizes the renderer, camera, and screen-space graphics to match the container.
   */
  resize(): void {
    if (this.destroyed) return
    this.viewport.resize()
    syncEntityManagerResolution(
      this.entitiesManager,
      this.renderer.raw.domElement.width,
      this.renderer.raw.domElement.height,
      this.currentResolutionScale
    )
  }

  /**
   * 幂等销毁 Viewer：停止循环、终止飞行与未完成等待、解绑 Anchor/阶段/监听器，
   * 释放引擎持有的全部资源，并恰好派发一次 `destroy` 事件。
   *
   * Idempotently destroys the Viewer, releasing all engine-owned resources,
   * unbinding anchors/stages/listeners, aborting pending waits, and emitting
   * `destroy` exactly once.
   */
  destroy(): void {
    this.lifecycle.destroy()
  }

  private subscribeMouseEvent(
    type: 'click' | 'mousemove',
    listener: (event: ViewerMouseEventV2) => void,
    once: boolean,
    options?: EventListenerOptions
  ): Unsubscribe {
    let active = true
    let detachAbort: Unsubscribe = NOOP_UNSUBSCRIBE
    let detachInteraction: Unsubscribe = NOOP_UNSUBSCRIBE

    const cleanup = () => {
      if (!active) return
      active = false
      detachAbort()
      detachInteraction()
      const byType = this.mouseListenerCleanups.get(listener)
      const set = byType?.get(type)
      if (set) {
        set.delete(cleanup)
        if (set.size === 0) {
          byType?.delete(type)
        }
      }
    }

    const wrapped = (event: ViewerMouseEventV2) => {
      if (!active) return
      if (once) cleanup()
      listener(event)
    }

    detachInteraction = this.interactions.onV2(type, wrapped)
    detachAbort = bindAbortSignal(options?.signal, cleanup)

    let byType = this.mouseListenerCleanups.get(listener)
    if (!byType) {
      byType = new Map()
      this.mouseListenerCleanups.set(listener, byType)
    }
    let set = byType.get(type)
    if (!set) {
      set = new Set()
      byType.set(type, set)
    }
    set.add(cleanup)
    return cleanup
  }

  private disposeOwnedResources(): void {
    this.clock.off('change', this.handleClockChange)
    this.unbindAllowUnderground()
    this.unbindCameraViewport()
    this.renderLoop.dispose()
    this.viewport.dispose()
    this.interactions.dispose()
    this.scene.anchors.dispose()
    this.scene.raw.remove(this.scene.anchors.anchorsRoot)
    disposeModelManager(this.scene.models)
    this.scene.tilesets.removeAll()
    this.scene.overlays.removeAll()
    disposeHismManager(this.scene.instances)
    this.pipeline.dispose()
    disposeHighlightManager(this.highlight)
    this.postProcessing?.dispose()
    this.entityRenderManager.dispose()
    this.symbolOcclusionPass?.dispose()
    disposeEntityManager(this.entitiesManager)
    this.fontRegistry.dispose()
    this.groundClampPass?.dispose()
    this.widgetManager.dispose()
    disposeTerrain(this.scene.globe.terrain)
    this.heightSampler.dispose()
    this.targetFlights.dispose()

    this.webgpuTemporalAntialias?.dispose()
    this.webgpuLensFlare?.dispose()
    this.webgpuBloom?.dispose()
    this.atmosphere?.dispose()
    this.webgpuPostProcessing?.dispose()
    this.transparentOverlayTexture.dispose()
    this.tilesetManager.dispose()
    try {
      this.camera.controls.dispose()
    } finally {
      this.unbindCameraControls()
    }
    this.dracoLoader.dispose()
    this.rendererAdapter.dispose()

    if (this.renderer.raw.domElement.parentElement) {
      this.renderer.raw.domElement.parentElement.removeChild(this.renderer.raw.domElement)
    }
  }

  private applyToneMapping(): void {
    const { enabled, mode } = this.effects.toneMapping
    const exposure = this.effects.exposure.current
    this.renderer.raw.toneMapping = resolveThreeToneMapping(enabled, mode)
    this.renderer.raw.toneMappingExposure = exposure
    this.colorResolver.setState({
      toneMapping: this.renderer.raw.toneMapping,
      exposure
    })
    refreshEntityManagerColors(this.entitiesManager)
    syncHighlightStyleFromSettings(this.highlight)
  }

  private updateAutoExposure(deltaTime: number): void {
    const exposure = this.effects.exposure
    if (exposure.mode !== 'auto') return

    const nightFactor = this.atmosphere?.getNightFactor() ?? 0
    const min = Math.min(exposure.min, exposure.max)
    const max = Math.max(exposure.min, exposure.max)
    const target = THREE.MathUtils.lerp(min, max, nightFactor)
    const current = exposure.current
    const next =
      exposure.speed <= 0
        ? target
        : THREE.MathUtils.damp(current, target, exposure.speed, deltaTime)
    if (Math.abs(next - current) < 1e-4) return
    setEffectsCurrentExposure(this.effects, next)
    this.applyToneMapping()
  }

  private renderFrame(deltaTime: number, time: number): void {
    this.clearFrameBuffer()
    this.clock.tick(deltaTime)
    this.postProcessing?.setDeltaTime(deltaTime)
    this.resize()
    this.camera.controls.update()
    this.widgetManager.update(deltaTime, time)
    const currentHeight = this.syncFallbackAmbientLight()
    this.postProcessing?.updateForCameraHeight(currentHeight)
    this.updateOverlayDayNightLighting()
    this.tilesetManager.update()
    if (this.atmosphere instanceof WebGPUAtmosphereManager) {
      this.atmosphere.setAtmosphereVisible(this.scene.environment.atmosphere.show)
    }
    this.atmosphere?.updateLightSources()
    this.updateAutoExposure(deltaTime)
    updateModelManager(this.scene.models, deltaTime)
    updateHismManager(this.scene.instances, deltaTime)
    updateHighlightManager(this.highlight)
    updateEntityManager(this.entitiesManager, deltaTime)
    if (this.postProcessing) {
      this.postProcessing.renderFrame(() =>
        this.rendererAdapter.render(this.scene.raw, this.threeCamera)
      )
    } else {
      try {
        this.entityRenderManager.beginFrame()
        this.symbolOcclusionPass?.beginFrame()
        this.rendererAdapter.render(this.scene.raw, this.threeCamera)
        this.renderSymbolsAfterComposite()
      } finally {
        this.symbolOcclusionPass?.endFrame()
        this.entityRenderManager.endFrame()
      }
    }
  }

  private updateOverlayDayNightLighting(): void {
    getSunDirectionECEF(this.clock.currentTime, this.overlaySunDirection)
    this.tilesetManager.updateOverlayDayNight(
      this.overlaySunDirection,
      getEnvironmentWorldToECEFMatrix(this.scene.environment, this.overlayWorldToECEF)
    )
  }

  private renderSymbolsAfterComposite(): void {
    const pass = this.symbolOcclusionPass
    if (!pass) return
    const renderer = this.renderer.raw as TelluxWebGLRenderer
    const previousToneMapping = renderer.toneMapping
    renderer.toneMapping = THREE.NoToneMapping
    renderer.setEffects([])
    try {
      pass.renderAfterComposite(renderer, null)
    } finally {
      renderer.toneMapping = previousToneMapping
    }
  }

  private clearFrameBuffer(): void {
    const renderTarget = this.rendererAdapter.getRenderTarget()
    this.rendererAdapter.setRenderTarget(null)
    this.rendererAdapter.clear(true, true, true)
    this.rendererAdapter.setRenderTarget(renderTarget)
  }

  private createTransparentOverlayTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const texture = new THREE.CanvasTexture(canvas)
    texture.generateMipmaps = false
    texture.needsUpdate = true
    return texture
  }

  private syncFallbackAmbientLight(): number {
    this.threeCamera.updateMatrix()
    const cartographic = this.tilesetManager.tileset.ellipsoid.getCartographicFromObjectFrame(
      this.threeCamera.matrix,
      this.cameraCartographicScratch,
      CAMERA_FRAME
    )
    updateSceneFallbackAmbientLight(this.scene, cartographic.height)
    return cartographic.height
  }

  private syncSurfaceMaterialMode(): void {
    this.tilesetManager.setSurfaceMaterial(
      resolveSurfaceMaterialMode(
        this.globeFacade.material.mode,
        this.environmentSettings.lighting.mode
      ),
      {
        roughness: this.globeFacade.material.roughness,
        metalness: this.globeFacade.material.metalness,
        useRoughnessMap: this.globeFacade.material.useRoughnessMap
      }
    )
    const contentMaterialMode = resolveSceneContentMaterialMode(
      this.environmentSettings.lighting.mode
    )
    this.tilesetManager.setSceneTilesetMaterialMode(contentMaterialMode)
    if (this.modelCollection) {
      setModelManagerMaterialMode(
        this.modelCollection,
        resolveModelMaterialMode(this.environmentSettings.lighting.mode)
      )
    }
  }

  private cancelMostDetailedHeightSampling(): void {
    this.heightSampler.cancelMostDetailedSampling()
  }

  private createAtmosphereManager(
    onWebGLCompositionChange: () => void
  ): ViewerAtmosphereManager | null {
    if (this.rendererAdapter.supportsWebGLEffects) {
      return new AtmosphereManager(
        this.renderer.raw as TelluxWebGLRenderer,
        this.threeCamera,
        onWebGLCompositionChange,
        this.resourceResolver.resolveAssetUrl
      )
    }

    if (this.renderer.backend === 'webgpu') {
      if (!this.webgpuPostProcessing) {
        throw new Error(
          'WebGPU post-processing graph must be created before the atmosphere manager.'
        )
      }
      return new WebGPUAtmosphereManager(
        this.webgpuPostProcessing,
        this.renderer.raw as TelluxWebGPURenderer,
        this.scene.raw,
        this.threeCamera,
        this.resourceResolver.resolveAssetUrl
      )
    }

    return null
  }

  private static resolveContainer(container: HTMLElement | string): HTMLElement {
    if (typeof container !== 'string') return container

    const element = document.getElementById(container)
    if (!element) {
      throw new Error(`Tellux Viewer container element with id "${container}" was not found.`)
    }

    return element
  }
}
