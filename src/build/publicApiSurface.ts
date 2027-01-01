export const PACKAGE_TYPES = './dist/index.d.ts'

export const PACKAGE_EXPORTS = {
  '.': {
    types: './dist/index.d.ts',
    import: './dist/index.js'
  },
  './assets': {
    types: './dist/assets.d.ts',
    import: './dist/assets.js'
  },
  './three': {
    types: './dist/three.d.ts',
    import: './dist/three.js'
  }
} as const

export const PUBLIC_VALUE_EXPORTS = [
  'Anchor',
  'AnchorManager',
  'AtmosphereLightingMode',
  'Camera',
  'Clock',
  'Coordinates',
  'DEFAULT_POINT_CLOUD_SHADING',
  'DebugSettingsPanel',
  'EffectsSettings',
  'Entity',
  'EntityManager',
  'EnvironmentSettings',
  'Globe',
  'HighlightManager',
  'HismManager',
  'IconGraphics',
  'ImageryLayer',
  'LayerManager',
  'ModelManager',
  'PipelineManager',
  'PointGraphics',
  'PolygonGraphics',
  'PolylineGraphics',
  'Scene',
  'SceneTilesetCollection',
  'SpringControl',
  'SymbolGraphics',
  'Terrain',
  'TextGraphics',
  'Timeline',
  'UnsupportedCapabilityError',
  'Viewer',
  'ViewerRenderer',
  'collectHismRuntimeStats',
  'default',
  'disposeGlyphAtlases',
  'disposeMsdfAtlas',
  'loadMsdfAtlas',
  'preloadFontMsdfAtlas',
  'resolvePointCloudShading',
  'setMsdfAtlasForFont',
  'tellux',
  'telluxAssetFileNames',
  'telluxAssetUrls'
] as const

export const PUBLIC_TYPE_EXPORTS = [
  'AddHismLayerOptions',
  'AddModelOptions',
  'AnchorLightingMode',
  'AnchorManagerAddOptions',
  'AntiAliasingMode',
  'CameraDestination',
  'CameraEllipsoid',
  'CameraEllipsoidProvider',
  'CameraFlightEasingFunction',
  'CameraFlyToOptions',
  'CameraOrientation',
  'CameraProjectionOptions',
  'CameraSetViewOptions',
  'CameraState',
  'CameraView',
  'CameraViewOptions',
  'CartographicFrameOptions',
  'CesiumIon3DTilesetOptions',
  'CesiumIonImagerySourceOptions',
  'CesiumIonTerrainOptions',
  'ClockChangeEvent',
  'ClockChangeReason',
  'ClockEventListener',
  'ClockEventMap',
  'ClockOptions',
  'ClockTickEvent',
  'CloudQualityPreset',
  'CloudShadowQuality',
  'Collection',
  'ColorInput',
  'DateTimeInput',
  'DebugSettingsPanelOptions',
  'EffectsOptions',
  'EntityOptions',
  'EntityTransparencyMode',
  'EnvironmentOptions',
  'EventListenerOptions',
  'FlyToHandleKind',
  'FlyToHandleOptions',
  'FlyToTargetOffset',
  'FlyToTargetOptions',
  'FlyToTargetTarget',
  'FlyToViewOptions',
  'FrameOptions',
  'GeoFrameScaleInput',
  'GeoJSONData',
  'GeoJSONFeature',
  'GeoJSONFeatureCollection',
  'GeoJSONFeatureProperties',
  'GeoJSONFeatureStyle',
  'GeoJSONGeometry',
  'GeoJSONGetStyleCallback',
  'GeoJSONImagerySourceOptions',
  'GlobeTileLoadingOptions',
  'GltfModelLightingMode',
  'GltfModelMaterialMode',
  'GltfModelOptions',
  'GlyphTextConfig',
  'GlyphTextRun',
  'GraphicOutlineOptions',
  'HeightSamplingSource',
  'HighlightTarget',
  'HismApplyInstanceMatrix',
  'HismArchetype',
  'HismInstancePlacement',
  'HismLayer',
  'HismLayerRuntimeStats',
  'HismLodLevel',
  'HismManagerOptions',
  'HismMeshPart',
  'HismPickResult',
  'HismRuntimeStats',
  'IconOptions',
  'ImageryLayerOptions',
  'ImageryLayerSourceOptions',
  'ImageryLayerStyleOptions',
  'LensFlareQuality',
  'Load3DTilesetOptions',
  'Loadable',
  'LoadableStatus',
  'LonLat',
  'LonLatHeight',
  'LonLatHeightLike',
  'LonLatLike',
  'MVTFeatureProperties',
  'MVTFeatureStyle',
  'MVTGetStyleCallback',
  'MVTImagerySourceOptions',
  'ModelLayer',
  'MsdfAtlas',
  'MsdfAtlasData',
  'MsdfGlyphMetrics',
  'PickEntityOptions',
  'PickLayerV2',
  'PickObjectOptions',
  'PickOptionsV2',
  'PickResult',
  'Picked3DTilesFeature',
  'PickedEntity',
  'PickedObject',
  'PipelineInspection',
  'PipelinePhase',
  'PipelineResource',
  'PipelineStageCollection',
  'PipelineStageErrorEvent',
  'PipelineStageHandle',
  'PipelineStageOptions',
  'PointCloudShadingOptions',
  'PointOptions',
  'PolygonOptions',
  'PolygonOutlineOptions',
  'PolylineOptions',
  'ResolvedPointCloudShading',
  'ResourceHandle',
  'SampleHeightMostDetailedOptions',
  'SampleHeightOptions',
  'Scene3DTileLoadingOptions',
  'ScreenPosition',
  'SpringControlOptions',
  'StreamingResource',
  'StreamingWaitOptions',
  'SurfaceMaterialMode',
  'SymbolAnchor',
  'SymbolOptions',
  'SymbolTextRelative',
  'TelluxAssetName',
  'TelluxConfig',
  'TelluxRenderer',
  'TelluxWebGLRenderer',
  'TelluxWebGPURenderer',
  'TerrainEventListener',
  'TerrainEventMap',
  'TerrainLoadErrorEvent',
  'TerrainLoadEvent',
  'TerrainOptions',
  'TerrainRenderOptions',
  'TerrainTileLoadingOptions',
  'TextOptions',
  'ThreeDTilesRenderOptions',
  'TiandituTerrainOptions',
  'TilesetFeatureProperties',
  'TilesetLayer',
  'TimelineOptions',
  'ToneMappingMode',
  'Unsubscribe',
  'Url3DTilesetOptions',
  'UrlTerrainOptions',
  'ViewerAllEventListener',
  'ViewerAllEventMap',
  'ViewerAtmosphereLightingOptions',
  'ViewerAtmosphereNightOptions',
  'ViewerAtmosphereOptions',
  'ViewerAtmospherePhotometricOptions',
  'ViewerAtmosphereScatteringOptions',
  'ViewerAtmosphereShadowOptions',
  'ViewerAtmosphereSkyOptions',
  'ViewerAtmosphereStarsOptions',
  'ViewerAutoExposureOptions',
  'ViewerBloomOptions',
  'ViewerClickEvent',
  'ViewerCloudLayerOptions',
  'ViewerCloudLookOptions',
  'ViewerCloudOptions',
  'ViewerCloudShadowOptions',
  'ViewerControls',
  'ViewerDestroyEvent',
  'ViewerEntityOptions',
  'ViewerEntityTransparencyOptions',
  'ViewerErrorEvent',
  'ViewerErrorStage',
  'ViewerEvent',
  'ViewerEventListener',
  'ViewerEventMap',
  'ViewerFallbackAmbientLightOptions',
  'ViewerFirstRenderEvent',
  'ViewerFrameEvent',
  'ViewerHighlightOptions',
  'ViewerHighlightOutlineOptions',
  'ViewerHighlightOverlayOptions',
  'ViewerLensFlareOptions',
  'ViewerLensFlareThresholdOptions',
  'ViewerLifecycleEventMap',
  'ViewerMilestone',
  'ViewerMouseEvent',
  'ViewerMouseEventV2',
  'ViewerMouseMoveEvent',
  'ViewerOptions',
  'ViewerPickLayer',
  'ViewerPickOptions',
  'ViewerPickResult',
  'ViewerPostProcessOptions',
  'ViewerPostProcessStageOptions',
  'ViewerPostRenderEvent',
  'ViewerPostUpdateEvent',
  'ViewerPreRenderEvent',
  'ViewerPreUpdateEvent',
  'ViewerRendererOptions',
  'ViewerRendererType',
  'ViewerResourcesSnapshot',
  'ViewerSceneOptions',
  'ViewerSurfaceMaterialOptions',
  'ViewerToneMappingOptions',
  'ViewerWaitOptions',
  'ViewerWidgetOptions',
  'WMSImagerySourceOptions',
  'WMTSImagerySourceOptions',
  'WMTSTileMatrix',
  'WidgetVisibilityFacade',
  'XYZImagerySourceOptions'
] as const

export const THREE_VALUE_EXPORTS = [
  'HismCluster',
  'HismPickMarker',
  'PositionPipeline',
  'RTCAutoUniforms',
  'TelluxGlobeControls',
  'applyRTCInstancing',
  'createInstancedVegetationPipeline',
  'createRTCPositionPipeline',
  'createRTCPositionStage',
  'createWindSwayLeavesMaterial',
  'createWindSwayStage',
  'createWindSwayUniforms',
  'hasTelluxPositionPipeline',
  'setRTCMatrixAt'
] as const

export const THREE_TYPE_EXPORTS = [
  'PositionPipelineApplyOptions',
  'PositionPipelineComposeOptions',
  'PositionPipelineStage',
  'PositionPipelineStageContext',
  'PositionPipelineStagePhase',
  'TelluxRenderer',
  'TelluxWebGLRenderer',
  'TelluxWebGPURenderer',
  'WindSwayLeavesMaterialOptions',
  'WindSwayUniformValues'
] as const

const BANNED_MEMBER_NAMES = [
  'syncStyleFromSettings',
  'syncRuntimeEffects',
  'pointGraphicImpl',
  'symbolGraphicImpl',
  'polylineGraphicImpl',
  'HismLayerImpl',
  'onAllowUndergroundChange',
  'EntityPickGraphics'
] as const

export interface BarrelExports {
  values: string[]
  types: string[]
}

export interface ApiSurfaceHit {
  file: string
  pattern: string
  excerpt: string
}

export function stripComments(source: string) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
}

export function parseBarrelExports(source: string): BarrelExports {
  const values = new Set<string>()
  const types = new Set<string>()
  const text = stripComments(source)
  const blockPattern = /export\s+(type\s+)?\{([^}]*)\}/g

  for (const match of text.matchAll(blockPattern)) {
    const blockIsType = Boolean(match[1])
    for (const rawItem of match[2].split(',')) {
      const item = rawItem.trim()
      if (!item) continue
      const isType = blockIsType || /^type\s+/.test(item)
      const name = item.replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim()
      if (!name) continue
      if (isType) types.add(name)
      else values.add(name)
    }
  }

  if (/\bexport\s+default\b/.test(text)) {
    values.add('default')
  }

  const valueDeclPattern =
    /\bexport\s+(?:declare\s+)?(?:const|let|var|function|class|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g
  for (const match of text.matchAll(valueDeclPattern)) {
    values.add(match[1])
  }

  const typeDeclPattern =
    /\bexport\s+(?:declare\s+)?(?:type|interface)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g
  for (const match of text.matchAll(typeDeclPattern)) {
    types.add(match[1])
  }

  return {
    values: [...values].sort(),
    types: [...types].sort()
  }
}

export function findBannedApiSurfaceHits(
  files: Iterable<{ file: string; source: string }>
): ApiSurfaceHit[] {
  const hits: ApiSurfaceHit[] = []

  for (const { file, source } of files) {
    const text = stripComments(source)
    for (const name of BANNED_MEMBER_NAMES) {
      const index = findIdentifier(text, name)
      if (index >= 0) {
        hits.push({
          file,
          pattern: name,
          excerpt: excerptAt(text, index)
        })
      }
    }

    if (isSettingsDeclarationFile(file)) {
      const applyIndex = findSettingsApply(text)
      if (applyIndex >= 0) {
        hits.push({
          file,
          pattern: 'Settings.apply',
          excerpt: excerptAt(text, applyIndex)
        })
      }
    }
  }

  return hits
}

export function assertPackageExportContract(pkg: {
  types?: string
  exports?: unknown
}) {
  const failures: string[] = []
  if (pkg.types !== PACKAGE_TYPES) {
    failures.push(`types: expected ${PACKAGE_TYPES}, got ${String(pkg.types)}`)
  }
  if (JSON.stringify(pkg.exports) !== JSON.stringify(PACKAGE_EXPORTS)) {
    failures.push('exports mapping drifted from the stable public API contract')
  }
  return failures
}

function findIdentifier(text: string, name: string) {
  const pattern = new RegExp(`\\b${name}\\b`)
  const match = pattern.exec(text)
  return match ? match.index : -1
}

function findSettingsApply(text: string) {
  const match = /\bapply\s*\(/.exec(text)
  return match ? match.index : -1
}

function isSettingsDeclarationFile(file: string) {
  return /(?:^|[/\\])[A-Za-z0-9]+Settings\.d\.ts$/.test(file.replace(/\\/g, '/'))
}

function excerptAt(text: string, index: number) {
  const start = Math.max(0, index - 24)
  const end = Math.min(text.length, index + 48)
  return text.slice(start, end).replace(/\s+/g, ' ').trim()
}
