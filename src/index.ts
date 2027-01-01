import {
  Camera,
  Clock,
  Entity,
  EntityManager,
  Globe,
  ImageryLayer,
  LayerManager,
  ModelManager,
  PointGraphics,
  PolygonGraphics,
  PolylineGraphics,
  SymbolGraphics,
  IconGraphics,
  TextGraphics,
  Scene,
  SceneTilesetCollection,
  AtmosphereLightingMode,
  DebugSettingsPanel,
  Timeline,
  SpringControl,
  Terrain,
  preloadFontMsdfAtlas,
  setMsdfAtlasForFont,
  disposeGlyphAtlases,
  loadMsdfAtlas,
  disposeMsdfAtlas,
  telluxConfig,
  Viewer,
  ViewerRenderer
} from './Viewer'
import { Anchor } from './space/Anchor'
import { AnchorManager } from './space/AnchorManager'
import { Coordinates } from './space/Coordinates'
import { EffectsSettings } from './scene/EffectsSettings'
import { EnvironmentSettings } from './scene/EnvironmentSettings'
import { UnsupportedCapabilityError } from './rendering/EnvironmentCapabilities'
import { PipelineManager } from './rendering/PipelineManager'

export {
  Anchor,
  AnchorManager,
  Coordinates,
  EffectsSettings,
  EnvironmentSettings,
  PipelineManager,
  UnsupportedCapabilityError
}

export type {
  AnchorLightingMode
} from './space/Anchor'
export type {
  AnchorManagerAddOptions
} from './space/AnchorManager'
export type {
  FrameOptions
} from './space/Coordinates'
export type {
  GeoFrameScaleInput
} from './space/geoFrame'
export type {
  EffectsOptions
} from './scene/EffectsSettings'
export type {
  Collection,
  Loadable,
  LoadableStatus,
  ResourceHandle,
  StreamingResource,
  StreamingWaitOptions
} from './lifecycle/ResourceLifecycle'
export type {
  AntiAliasingMode,
  PipelineInspection,
  PipelinePhase,
  PipelineResource,
  PipelineStageCollection,
  PipelineStageErrorEvent,
  PipelineStageHandle,
  PipelineStageOptions
} from './types/pipeline'
export type {
  ViewerMouseEventV2
} from './controls/ViewerInteractionManager'
export type {
  EnvironmentOptions,
  EventListenerOptions,
  FlyToHandleKind,
  FlyToHandleOptions,
  FlyToViewOptions,
  GlobeTileLoadingOptions,
  PickLayerV2,
  PickOptionsV2,
  PickResult,
  Unsubscribe,
  ViewerDestroyEvent,
  ViewerErrorEvent,
  ViewerErrorStage,
  ViewerFirstRenderEvent,
  ViewerFrameEvent,
  ViewerLifecycleEventMap,
  ViewerMilestone,
  ViewerPostRenderEvent,
  ViewerPostUpdateEvent,
  ViewerPreRenderEvent,
  ViewerPreUpdateEvent,
  ViewerResourcesSnapshot,
  ViewerWaitOptions,
  WidgetVisibilityFacade
} from './types'
export type {
  ViewerAllEventListener,
  ViewerAllEventMap
} from './Viewer'

export type {
  ClockChangeEvent,
  ClockChangeReason,
  ClockEventListener,
  ClockEventMap,
  ClockOptions,
  ClockTickEvent,
  DateTimeInput
} from './Clock'

export {
  Camera,
  Clock,
  Entity,
  EntityManager,
  Globe,
  HismManager,
  HighlightManager,
  ImageryLayer,
  LayerManager,
  ModelManager,
  PointGraphics,
  PolygonGraphics,
  PolylineGraphics,
  SymbolGraphics,
  IconGraphics,
  TextGraphics,
  preloadFontMsdfAtlas,
  setMsdfAtlasForFont,
  disposeGlyphAtlases,
  loadMsdfAtlas,
  disposeMsdfAtlas,
  Scene,
  SceneTilesetCollection,
  collectHismRuntimeStats,
  AtmosphereLightingMode,
  DEFAULT_POINT_CLOUD_SHADING,
  resolvePointCloudShading,
  DebugSettingsPanel,
  Timeline,
  SpringControl,
  Terrain,
  Viewer,
  ViewerRenderer,
  type CameraDestination,
  type CameraEllipsoid,
  type CameraEllipsoidProvider,
  type CameraFlyToOptions,
  type CameraFlightEasingFunction,
  type CameraOrientation,
  type CameraProjectionOptions,
  type CameraState,
  type CameraSetViewOptions,
  type AddHismLayerOptions,
  type AddModelOptions,
  type CloudQualityPreset,
  type CloudShadowQuality,
  type LensFlareQuality,
  type DebugSettingsPanelOptions,
  type TimelineOptions,
  type CartographicFrameOptions,
  type CesiumIon3DTilesetOptions,
  type CesiumIonImagerySourceOptions,
  type CesiumIonTerrainOptions,
  type TiandituTerrainOptions,
  type ColorInput,
  type EntityOptions,
  type GraphicOutlineOptions,
  type PointOptions,
  type PolylineOptions,
  type PolygonOptions,
  type PolygonOutlineOptions,
  type SymbolOptions,
  type IconOptions,
  type TextOptions,
  type SymbolAnchor,
  type SymbolTextRelative,
  type GlyphTextConfig,
  type GlyphTextRun,
  type MsdfAtlas,
  type MsdfAtlasData,
  type MsdfGlyphMetrics,
  type FlyToTargetOffset,
  type FlyToTargetOptions,
  type FlyToTargetTarget,
  type GeoJSONData,
  type GeoJSONFeature,
  type GeoJSONFeatureCollection,
  type GeoJSONFeatureProperties,
  type GeoJSONFeatureStyle,
  type GeoJSONGeometry,
  type GeoJSONGetStyleCallback,
  type GeoJSONImagerySourceOptions,
  type GltfModelLightingMode,
  type GltfModelMaterialMode,
  type GltfModelOptions,
  type HismArchetype,
  type HismInstancePlacement,
  type HismLayer,
  type HismMeshPart,
  type HismLodLevel,
  type HismPickResult,
  type HighlightTarget,
  type ViewerHighlightOptions,
  type ViewerHighlightOutlineOptions,
  type ViewerHighlightOverlayOptions,
  type HismRuntimeStats,
  type HismLayerRuntimeStats,
  type HismManagerOptions,
  type HismApplyInstanceMatrix,
  type ImageryLayerOptions,
  type ImageryLayerSourceOptions,
  type ImageryLayerStyleOptions,
  type Load3DTilesetOptions,
  type LonLat,
  type LonLatHeight,
  type LonLatHeightLike,
  type LonLatLike,
  type ModelLayer,
  type MVTImagerySourceOptions,
  type MVTFeatureProperties,
  type MVTFeatureStyle,
  type MVTGetStyleCallback,
  type Picked3DTilesFeature,
  type PickedObject,
  type PickObjectOptions,
  type PickEntityOptions,
  type PickedEntity,
  type ScreenPosition,
  type SampleHeightMostDetailedOptions,
  type SampleHeightOptions,
  type SurfaceMaterialMode,
  type ViewerSurfaceMaterialOptions,
  type SpringControlOptions,
  type TerrainEventListener,
  type TerrainEventMap,
  type TerrainLoadErrorEvent,
  type TerrainLoadEvent,
  type TerrainOptions,
  type TerrainRenderOptions,
  type TerrainTileLoadingOptions,
  type Scene3DTileLoadingOptions,
  type ThreeDTilesRenderOptions,
  type PointCloudShadingOptions,
  type ResolvedPointCloudShading,
  type TelluxConfig,
  type TilesetFeatureProperties,
  type TilesetLayer,
  type Url3DTilesetOptions,
  type UrlTerrainOptions,
  type EntityTransparencyMode,
  type HeightSamplingSource,
  type ViewerClickEvent,
  type ViewerEvent,
  type ViewerEventListener,
  type ViewerEventMap,
  type ViewerEntityOptions,
  type ViewerEntityTransparencyOptions,
  type ViewerMouseEvent,
  type ViewerMouseMoveEvent,
  type ViewerPickLayer,
  type ViewerPickOptions,
  type ViewerPickResult,
  type ViewerRendererOptions,
  type ViewerRendererType,
  type ViewerControls,
  type ViewerAtmosphereLightingOptions,
  type ViewerAtmospherePhotometricOptions,
  type ViewerAtmosphereNightOptions,
  type ViewerAtmosphereOptions,
  type ViewerAtmosphereScatteringOptions,
  type ViewerAtmosphereShadowOptions,
  type ViewerAtmosphereSkyOptions,
  type ViewerAtmosphereStarsOptions,
  type ViewerAutoExposureOptions,
  type ViewerBloomOptions,
  type ViewerCloudLayerOptions,
  type ViewerCloudLookOptions,
  type ViewerCloudOptions,
  type ViewerCloudShadowOptions,
  type ViewerFallbackAmbientLightOptions,
  type ViewerLensFlareOptions,
  type ViewerLensFlareThresholdOptions,
  type ViewerPostProcessOptions,
  type ViewerPostProcessStageOptions,
  type ViewerToneMappingOptions,
  type ToneMappingMode,
  type ViewerSceneOptions,
  type ViewerWidgetOptions,
  type ViewerOptions,
  type TelluxRenderer,
  type TelluxWebGLRenderer,
  type TelluxWebGPURenderer,
  type WMSImagerySourceOptions,
  type WMTSImagerySourceOptions,
  type WMTSTileMatrix,
  type XYZImagerySourceOptions
} from './Viewer'
export type { CameraView, CameraViewOptions } from './Camera'
export { telluxAssetFileNames, telluxAssetUrls, type TelluxAssetName } from './assets'

/**
 * Tellux 库入口对象。
 *
 * Tellux library entry object.
 */
const tellux = {
  Viewer,
  Scene,
  AtmosphereLightingMode,
  Camera,
  Clock,
  ImageryLayer,
  LayerManager,
  ModelManager,
  Globe,
  Terrain,
  ViewerRenderer,
  Anchor,
  AnchorManager,
  Coordinates,
  PipelineManager,
  DebugSettingsPanel,
  Timeline,
  SpringControl,
  preloadFontMsdfAtlas,
  setMsdfAtlasForFont,
  disposeGlyphAtlases,
  loadMsdfAtlas,
  disposeMsdfAtlas,

  /**
   * Tellux 静态资源父级目录。
   *
   * Parent directory for Tellux static assets.
   */
  get baseUrl() {
    return telluxConfig.baseUrl
  },

  set baseUrl(value: string) {
    telluxConfig.baseUrl = value
  }
}

export { tellux }
export default tellux
