import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { TilesRenderer } from '3d-tiles-renderer'
import { CesiumIonAuthPlugin } from '3d-tiles-renderer/core/plugins'
import {
  GLTFExtensionsPlugin,
  TilesFadePlugin,
  UpdateOnChangePlugin,
} from '3d-tiles-renderer/plugins'
import { TileCreasedNormalsPlugin } from '../TileCreasedNormalsPlugin'
import type { ImageryLayer } from '../LayerManager'
import type { SurfaceMaterialOptions } from '../materials/materialMode'
import { TilesetSamplingAdapter } from './TilesetSamplingAdapter'
import { HeightSamplingTilesetPool } from './HeightSamplingTilesetPool'
import {
  ImageryOverlayFactory,
  type ImageryOverlayContext
} from './ImageryOverlayFactory'
import type { ImageOverlay } from '3d-tiles-renderer/plugins'
import {
  clampOverlayOpacity,
  createOverlayDayNightParams,
  syncOverlayDayNightOpacities,
  type OverlayDayNightFields,
  type OverlayDayNightParams
} from './overlayDayNight'
import { SurfaceTilesetFactory } from './SurfaceTilesetFactory'
import { TerrainTilesetFactory } from './TerrainTilesetFactory'
import {
  SceneTilesetMaterialPlugin,
  SurfaceMaterialPlugin,
  TileUnlitMaterialPlugin,
  createMaterialsUnlitCompatibilityPlugin,
  type ResolvedSurfaceMaterialMode,
  type SceneTilesetMaterialMode,
  type TileModelProcessingOptions
} from './TilesetModelPlugins'
import {
  PointCloudShadingController,
  aggregatePointCloudEdl,
  attachPointCloudShadingController,
  type PointCloudEdlAggregate
} from './PointCloudShadingController'
import { PointCloudColorTransform } from './PointCloudColorTransform'
import {
  LoadableController,
  createAbortError
} from '../lifecycle/ResourceLifecycle'
import type {
  GlobeTileLoadingOptions,
  Load3DTilesetOptions,
  HeightSamplingSource,
  TerrainOptions,
  TilesetLayer,
} from '../types'
import type { TelluxRenderer } from '../rendering/RendererAdapter'

export type HeightSamplingTilesetEntry = {
  source: TilesRenderer
  tileset: TilesRenderer
  poolKey?: string
  poolRevision?: number
  useSamplingCamera?: boolean
  regionMask?: boolean
}

export interface TilesetManagerOptions {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: TelluxRenderer
  useWebGPUCompatibleSurfaceOverlay?: boolean
  dracoLoader: DRACOLoader
  transparentOverlayTexture: THREE.Texture
  terrain?: TerrainOptions
  globeTileLoading?: GlobeTileLoadingOptions
  surfaceMaterialMode: ResolvedSurfaceMaterialMode
  surfaceMaterialOptions: SurfaceMaterialOptions
  sceneTilesetMaterialMode: SceneTilesetMaterialMode
  onPointCloudEdlChange?: () => void
  onTerrainLoadStart?: () => void
  onTerrainLoadEnd?: () => void
  onTerrainLoadError?: (event: { error: Error; url: string; isRoot: boolean }) => void
}

export class TilesetManager {
  private activeSurfaceTileset: TilesRenderer
  private activeTerrainTileset: TilesRenderer | null = null
  private readonly sceneTilesets = new Map<string, TilesRenderer>()
  private readonly sceneTilesetOptions = new Map<string, Load3DTilesetOptions>()
  private readonly sceneTilesetMaterialPlugins = new WeakMap<TilesRenderer, SceneTilesetMaterialPlugin>()
  private readonly pointCloudShadingControllers = new Map<string, PointCloudShadingController>()
  private readonly pointCloudColorTransform: PointCloudColorTransform | null
  private readonly surfaceMaterialPlugins = new WeakMap<TilesRenderer, SurfaceMaterialPlugin>()
  private readonly heightSamplingAdapter = new TilesetSamplingAdapter()
  private readonly heightSamplingTilesetPool: HeightSamplingTilesetPool
  private readonly imageryOverlayFactory: ImageryOverlayFactory
  private readonly overlayDayNightParams: OverlayDayNightParams
  private readonly surfaceTilesetFactory: SurfaceTilesetFactory
  private readonly terrainTilesetFactory: TerrainTilesetFactory
  private readonly imageryOverlayContexts = new WeakMap<TilesRenderer, ImageryOverlayContext>()
  private readonly imageryOverlayOrders = new WeakMap<ImageOverlay, number>()
  private readonly overlayColorScratch = new THREE.Color()
  private readonly rendererSize = new THREE.Vector2()
  private currentImageryLayers: ImageryLayer[] = []
  private surfaceTilingLayer: ImageryLayer | null = null
  private currentTerrain: TerrainOptions | undefined
  private terrainLoadState: 'none' | 'loading' | 'loaded' | 'error' = 'none'
  private terrainRootLoaded = false
  private boundTerrainTileset: TilesRenderer | null = null
  private globeShow = true
  private globeOpacity = 1
  private globeTileLoading: Required<GlobeTileLoadingOptions>
  private sceneTilesetId = 0

  constructor(private readonly options: TilesetManagerOptions) {
    this.pointCloudColorTransform = 'isWebGLRenderer' in options.renderer
      ? new PointCloudColorTransform(() => ({
          toneMapping: options.renderer.toneMapping,
          exposure: options.renderer.toneMappingExposure
        }))
      : null
    this.heightSamplingTilesetPool = new HeightSamplingTilesetPool({
      isReusable: (tileset) => this.heightSamplingAdapter.isReusableForHeightSampling(tileset)
    })
    this.imageryOverlayFactory = new ImageryOverlayFactory({
      renderer: options.renderer,
      transparentOverlayTexture: options.transparentOverlayTexture
    })
    this.overlayDayNightParams = createOverlayDayNightParams()
    this.globeTileLoading = resolveGlobeTileLoading(options.globeTileLoading)
    this.surfaceTilesetFactory = new SurfaceTilesetFactory({
      imageryOverlayFactory: this.imageryOverlayFactory,
      getSurfaceMaterialMode: () => this.options.surfaceMaterialMode,
      getSurfaceMaterialOptions: () => this.options.surfaceMaterialOptions,
      getGlobeOpacity: () => this.globeOpacity,
      getTileLoading: () => this.globeTileLoading,
      useDirectOverlayTexture: options.useWebGPUCompatibleSurfaceOverlay ?? false,
      overlayDayNightParams: this.overlayDayNightParams,
      registerCommonTilesetPlugins: (tileset) => this.registerCommonTilesetPlugins(tileset)
    })
    this.terrainTilesetFactory = new TerrainTilesetFactory({
      imageryOverlayFactory: this.imageryOverlayFactory,
      getSurfaceMaterialMode: () => this.options.surfaceMaterialMode,
      getSurfaceMaterialOptions: () => this.options.surfaceMaterialOptions,
      getGlobeOpacity: () => this.globeOpacity,
      useDirectOverlayTexture: options.useWebGPUCompatibleSurfaceOverlay ?? false,
      overlayDayNightParams: this.overlayDayNightParams,
      registerCommonTilesetPlugins: (tileset) => this.registerCommonTilesetPlugins(tileset)
    })
    this.currentTerrain = options.terrain

    this.activeSurfaceTileset = this.createSurfaceTileset(this.currentImageryLayers)
    this.options.scene.add(this.activeSurfaceTileset.group)
    if (this.currentTerrain) {
      this.activeTerrainTileset = this.createTerrainTileset(this.currentTerrain, this.currentImageryLayers)
      this.options.scene.add(this.activeTerrainTileset.group)
      this.bindTerrainLoadListeners(this.activeTerrainTileset)
      this.terrainLoadState = 'loading'
      this.terrainRootLoaded = false
    }
    this.syncGlobeVisibility()
  }

  get tileset() {
    return this.activeTerrainTileset ?? this.activeSurfaceTileset
  }

  get surfaceTileset() {
    return this.activeSurfaceTileset
  }

  get terrainTileset() {
    return this.activeTerrainTileset
  }

  get terrainOptions() {
    return this.currentTerrain
  }

  get terrainIsLoading() {
    return this.terrainLoadState === 'loading'
  }

  get terrainIsLoaded() {
    return this.terrainLoadState === 'loaded'
  }

  get terrainLoadProgress() {
    if (this.terrainLoadState === 'loaded') return 1
    if (this.terrainLoadState !== 'loading' || !this.terrainRootLoaded) return 0
    const raw = this.activeTerrainTileset?.loadProgress ?? 0
    if (!Number.isFinite(raw)) return 0
    return Math.min(1, Math.max(0, raw))
  }

  get loadedSceneTilesets() {
    return [...this.sceneTilesets.values()]
  }

  get loadedSceneTilesetEntries() {
    return Array.from(this.sceneTilesets, ([id, tileset]) => ({ id, tileset }))
  }

  setSurfaceMaterial(mode: ResolvedSurfaceMaterialMode, options: SurfaceMaterialOptions) {
    this.options.surfaceMaterialMode = mode
    this.options.surfaceMaterialOptions = { ...options }
    this.surfaceMaterialPlugins.get(this.activeSurfaceTileset)?.setMaterial(
      mode,
      this.options.surfaceMaterialOptions,
      this.activeSurfaceTileset
    )
    if (this.activeTerrainTileset) {
      this.surfaceMaterialPlugins.get(this.activeTerrainTileset)?.setMaterial(
        mode,
        this.options.surfaceMaterialOptions,
        this.activeTerrainTileset
      )
    }
  }

  setSceneTilesetMaterialMode(mode: SceneTilesetMaterialMode) {
    this.options.sceneTilesetMaterialMode = mode
    this.sceneTilesets.forEach((tileset) => {
      this.sceneTilesetMaterialPlugins.get(tileset)?.setMode(mode, tileset)
    })
  }

  setImageryLayers(layers: ImageryLayer[] = []) {
    this.invalidateHeightSamplingTilesetPool()
    this.currentImageryLayers = layers

    const useDirectOverlay = this.options.useWebGPUCompatibleSurfaceOverlay ?? false
    const nextPrimaryLayer = this.findPrimaryVisibleLayer(layers)

    if (!useDirectOverlay && nextPrimaryLayer === this.surfaceTilingLayer) {
      this.reconcileTilesetImageryLayers(this.activeSurfaceTileset, this.currentImageryLayers)
    } else {
      this.replaceSurfaceTileset(this.createSurfaceTileset(this.currentImageryLayers))
    }

    if (this.currentTerrain) {
      if (!useDirectOverlay && this.activeTerrainTileset) {
        this.reconcileTilesetImageryLayers(this.activeTerrainTileset, this.currentImageryLayers)
      } else {
        this.replaceTerrainTileset(this.createTerrainTileset(this.currentTerrain, this.currentImageryLayers))
      }
    }
  }

  syncImageryLayer(layer: ImageryLayer) {
    this.syncTilesetImageryLayer(this.activeSurfaceTileset, layer)
    if (this.activeTerrainTileset) {
      this.syncTilesetImageryLayer(this.activeTerrainTileset, layer)
    }
  }

  syncImageryLayerOrder(layers: ImageryLayer[] = []) {
    this.currentImageryLayers = layers
    this.syncTilesetImageryLayerOrder(this.activeSurfaceTileset)
    if (this.activeTerrainTileset) {
      this.syncTilesetImageryLayerOrder(this.activeTerrainTileset)
    }
  }

  setTerrain(terrain: TerrainOptions | null | undefined) {
    this.invalidateHeightSamplingTilesetPool()
    this.currentTerrain = terrain ?? undefined
    this.replaceTerrainTileset(
      this.currentTerrain
        ? this.createTerrainTileset(this.currentTerrain, this.currentImageryLayers)
        : null
    )
  }

  applyGlobeShow(show: boolean) {
    this.globeShow = show
    this.syncGlobeVisibility()
  }

  applyGlobeOpacity(opacity: number) {
    this.globeOpacity = opacity
    this.surfaceMaterialPlugins.get(this.activeSurfaceTileset)?.setOpacity(
      opacity,
      this.activeSurfaceTileset
    )
    if (this.activeTerrainTileset) {
      this.surfaceMaterialPlugins.get(this.activeTerrainTileset)?.setOpacity(
        opacity,
        this.activeTerrainTileset
      )
    }
  }

  getGlobeTileLoading(): Required<GlobeTileLoadingOptions> {
    return { ...this.globeTileLoading }
  }

  setGlobeTileLoading(partial: GlobeTileLoadingOptions) {
    const next = resolveGlobeTileLoading({
      ...this.globeTileLoading,
      ...partial
    })
    const errorTargetChanged = next.errorTarget !== this.globeTileLoading.errorTarget
    const pluginOptionsChanged =
      next.imageryResolution !== this.globeTileLoading.imageryResolution ||
      next.enableTileSplitting !== this.globeTileLoading.enableTileSplitting

    this.globeTileLoading = next

    if (pluginOptionsChanged) {
      this.rebuildSurfaceTileset()
      return
    }

    if (errorTargetChanged) {
      this.activeSurfaceTileset.errorTarget = next.errorTarget
      this.requestTilesetRender(this.activeSurfaceTileset)
    }
  }

  rebuildSurfaceTileset() {
    this.replaceSurfaceTileset(this.createSurfaceTileset(this.currentImageryLayers))
  }

  load3DTileset(options: Load3DTilesetOptions): TilesetLayer {
    const id = options.id ?? this.createSceneTilesetId()
    if (this.sceneTilesets.has(id)) {
      throw new Error(`TilesetManager: 3D Tiles layer "${id}" already exists.`)
    }

    const tileset = this.createSceneTileset(options)
    this.registerCommonTilesetPlugins(tileset, this.getSceneTilesetModelProcessingOptions(options))
    this.registerSceneTilesetMaterialPlugins(tileset, options)
    const pointCloudShading = this.registerPointCloudShadingController(id, tileset, options)
    tileset.group.visible = options.show ?? true
    this.sceneTilesets.set(id, tileset)
    this.sceneTilesetOptions.set(id, { ...options, id })
    this.options.scene.add(tileset.group)

    const loadable = new LoadableController<TilesetLayer>()
    let removed = false
    const handle: TilesetLayer = {
      id,
      tileset,
      pointCloudShading,
      ready: loadable.ready,
      get status() {
        return loadable.status
      },
      get error() {
        return loadable.error
      },
      get removed() {
        return removed
      },
      get isLoading() {
        return !removed && Boolean((tileset as { isLoading?: boolean }).isLoading)
      },
      whenLoaded: () => (
        removed
          ? Promise.reject(createAbortError(`Tileset "${id}" was removed.`))
          : Promise.resolve()
      ),
      get show() {
        return tileset.group.visible
      },
      set show(value: boolean) {
        if (removed) return
        tileset.group.visible = value
      },
      remove: () => {
        if (removed || this.sceneTilesets.get(id) !== tileset) return false
        removed = true
        loadable.markRemoved(`Tileset "${id}" was removed before it finished loading.`)
        return this.remove3DTileset(id)
      }
    }
    return handle
  }

  get3DTileset(id: string) {
    return this.sceneTilesets.get(id) ?? null
  }

  remove3DTileset(id: string) {
    const tileset = this.sceneTilesets.get(id)
    if (!tileset) return false

    this.options.scene.remove(tileset.group)
    tileset.dispose()
    this.sceneTilesets.delete(id)
    this.sceneTilesetOptions.delete(id)
    this.pointCloudShadingControllers.delete(id)
    this.options.onPointCloudEdlChange?.()
    this.invalidateHeightSamplingTilesetPool()
    return true
  }

  getPointCloudEdlState(): PointCloudEdlAggregate {
    return aggregatePointCloudEdl(this.pointCloudShadingControllers.values())
  }

  createHeightSamplingTilesets(source: HeightSamplingSource = 'all'): HeightSamplingTilesetEntry[] {
    const entries: HeightSamplingTilesetEntry[] = []

    if (source !== 'terrain') {
      this.sceneTilesets.forEach((sourceTileset, id) => {
        if (!sourceTileset.group.visible) return

        const options = this.sceneTilesetOptions.get(id)
        if (!options) return

        const poolKey = `tileset:${id}`
        const tileset = this.acquireHeightSamplingTileset(poolKey, () => {
          const samplingTileset = this.createSceneTileset(options)
          this.registerGltfExtensionsPlugin(samplingTileset)
          this.registerSceneTilesetMaterialPlugins(samplingTileset, options)
          return samplingTileset
        })
        this.copyTilesetTransform(sourceTileset, tileset)
        entries.push({
          source: sourceTileset,
          tileset,
          poolKey,
          poolRevision: this.heightSamplingTilesetPool.revision,
          useSamplingCamera: true,
          regionMask: true
        })
      })
    }

    if (source !== 'tileset' && this.activeTerrainTileset && this.currentTerrain) {
      const poolKey = 'terrain'
      const tileset = this.acquireHeightSamplingTileset(poolKey, () => this.createHeightSamplingTerrainTileset(this.currentTerrain!))
      this.copyTilesetTransform(this.activeTerrainTileset, tileset)
      entries.push({
        source: this.activeTerrainTileset,
        tileset,
        poolKey,
        poolRevision: this.heightSamplingTilesetPool.revision,
        useSamplingCamera: true,
        regionMask: true
      })
    }

    return entries
  }

  createSceneRegionHeightSamplingTilesets(source: HeightSamplingSource = 'all'): HeightSamplingTilesetEntry[] {
    const entries: HeightSamplingTilesetEntry[] = []

    if (source !== 'terrain') {
      this.sceneTilesets.forEach((tileset) => {
        if (!tileset.group.visible) return
        entries.push({
          source: tileset,
          tileset,
          useSamplingCamera: false,
          regionMask: false
        })
      })
    }

    if (source !== 'tileset' && this.activeTerrainTileset) {
      entries.push({
        source: this.activeTerrainTileset,
        tileset: this.activeTerrainTileset,
        useSamplingCamera: false,
        regionMask: false
      })
    }

    return entries
  }

  disposeHeightSamplingTilesets(entries: HeightSamplingTilesetEntry[]) {
    entries.forEach((entry) => {
      this.releaseHeightSamplingTileset(entry)
    })
  }

  update() {
    this.pointCloudColorTransform?.update()
    this.tileset.update()
    this.sceneTilesets.forEach((tileset, id) => {
      if (tileset.group.visible) {
        tileset.update()
        this.pointCloudShadingControllers.get(id)?.update()
      }
    })
  }

  updateOverlayDayNight(
    sunDirection: THREE.Vector3,
    worldToECEF: THREE.Matrix4
  ) {
    this.overlayDayNightParams.telluxSunDirection.value.copy(sunDirection)
    this.overlayDayNightParams.telluxWorldToECEF.value.copy(worldToECEF)
    const tileset = this.activeTerrainTileset ?? this.activeSurfaceTileset
    const overlays = this.imageryOverlayContexts.get(tileset)?.plugin.overlays ?? []
    syncOverlayDayNightOpacities(this.overlayDayNightParams, overlays)
  }

  resize() {
    this.setTilesetResolution(this.activeSurfaceTileset)
    if (this.activeTerrainTileset) {
      this.setTilesetResolution(this.activeTerrainTileset)
    }
    this.sceneTilesets.forEach((tileset) => {
      this.setTilesetResolution(tileset)
    })
  }

  dispose() {
    this.invalidateHeightSamplingTilesetPool()
    this.sceneTilesets.forEach((tileset) => {
      this.options.scene.remove(tileset.group)
      tileset.dispose()
    })
    this.sceneTilesets.clear()
    this.sceneTilesetOptions.clear()
    this.pointCloudShadingControllers.clear()
    this.pointCloudColorTransform?.dispose()
    this.unbindTerrainLoadListeners()
    this.terrainLoadState = 'none'
    this.terrainRootLoaded = false
    this.activeTerrainTileset?.dispose()
    this.activeSurfaceTileset.dispose()
  }

  private registerPointCloudShadingController(
    id: string,
    tileset: TilesRenderer,
    options: Load3DTilesetOptions
  ) {
    const controller = new PointCloudShadingController({
      initial: options.pointCloudShading,
      getCamera: () => this.options.camera,
      getViewportSize: () => {
        this.options.renderer.getSize(this.rendererSize)
        return this.rendererSize
      },
      getErrorTarget: () => tileset.errorTarget,
      colorTransform: this.pointCloudColorTransform ?? undefined,
      onEdlChange: () => this.options.onPointCloudEdlChange?.()
    })
    attachPointCloudShadingController(tileset, controller)
    this.pointCloudShadingControllers.set(id, controller)
    this.options.onPointCloudEdlChange?.()
    return controller.shading
  }

  private createSurfaceTileset(layers: ImageryLayer[] = []) {
    const creation = this.surfaceTilesetFactory.create(layers, (layer) => this.getLayerOrder(layer))

    this.surfaceTilingLayer = this.findPrimaryVisibleLayer(layers)
    this.imageryOverlayContexts.set(creation.tileset, creation.imageryContext)
    this.recordContextOverlayOrders(creation.imageryContext)
    this.surfaceMaterialPlugins.set(creation.tileset, creation.surfaceMaterialPlugin)
    return creation.tileset
  }

  private createTerrainTileset(
    terrain: TerrainOptions,
    layers: ImageryLayer[] = []
  ) {
    const creation = this.terrainTilesetFactory.create(
      terrain,
      layers,
      (layer) => this.getLayerOrder(layer)
    )

    this.imageryOverlayContexts.set(creation.tileset, creation.imageryContext)
    this.recordContextOverlayOrders(creation.imageryContext)
    this.surfaceMaterialPlugins.set(creation.tileset, creation.surfaceMaterialPlugin)
    return creation.tileset
  }

  private registerCommonTilesetPlugins(tileset: TilesRenderer, modelProcessing: TileModelProcessingOptions = {}) {
    this.registerGltfExtensionsPlugin(tileset)
    this.registerTileModelProcessingPlugins(tileset, modelProcessing)
    // LOD fade uses shader dither (fadeIn/fadeOut), not material.opacity.
    // globe.opacity is host-material compositing and is not overwritten here.
    tileset.registerPlugin(new TilesFadePlugin())
    tileset.registerPlugin(new UpdateOnChangePlugin())
    tileset.setCamera(this.options.camera)
    this.setTilesetResolution(tileset)
  }

  private setTilesetResolution(tileset: TilesRenderer) {
    this.options.renderer.getSize(this.rendererSize)
    tileset.setResolution(this.options.camera, this.rendererSize.x, this.rendererSize.y)
  }

  private registerGltfExtensionsPlugin(tileset: TilesRenderer) {
    tileset.registerPlugin(new GLTFExtensionsPlugin({
      dracoLoader: this.options.dracoLoader,
      plugins: [createMaterialsUnlitCompatibilityPlugin],
      autoDispose: false
    }))
  }

  private registerTileModelProcessingPlugins(tileset: TilesRenderer, options: TileModelProcessingOptions) {
    if (options.creasedNormals) {
      tileset.registerPlugin(new TileCreasedNormalsPlugin())
    }
  }

  private getSceneTilesetModelProcessingOptions(options: Load3DTilesetOptions): TileModelProcessingOptions {
    return {
      creasedNormals: options.creasedNormals ?? false
    }
  }

  private registerSceneTilesetMaterialPlugins(tileset: TilesRenderer, options: Load3DTilesetOptions) {
    if (options.materialMode === 'unlit') {
      tileset.registerPlugin(new TileUnlitMaterialPlugin())
      return
    }

    const plugin = new SceneTilesetMaterialPlugin(this.options.sceneTilesetMaterialMode)
    tileset.registerPlugin(plugin)
    this.sceneTilesetMaterialPlugins.set(tileset, plugin)
  }

  private replaceSurfaceTileset(nextTileset: TilesRenderer) {
    const previousTileset = this.activeSurfaceTileset

    this.options.scene.remove(previousTileset.group)
    previousTileset.dispose()
    this.activeSurfaceTileset = nextTileset
    this.options.scene.remove(nextTileset.group)
    this.options.scene.add(nextTileset.group)
    if (this.activeTerrainTileset) {
      this.options.scene.remove(this.activeTerrainTileset.group)
      this.options.scene.add(this.activeTerrainTileset.group)
    }
    this.syncGlobeVisibility()
    this.resize()
  }

  private replaceTerrainTileset(nextTileset: TilesRenderer | null) {
    const previousTileset = this.activeTerrainTileset
    const previousState = this.terrainLoadState

    if (previousTileset) {
      this.unbindTerrainLoadListeners()
      this.options.scene.remove(previousTileset.group)
      previousTileset.dispose()
    }
    this.activeTerrainTileset = nextTileset
    this.terrainRootLoaded = false
    if (nextTileset) {
      this.options.scene.add(nextTileset.group)
      this.bindTerrainLoadListeners(nextTileset)
      this.terrainLoadState = 'loading'
      if (previousState !== 'loading') {
        this.options.onTerrainLoadStart?.()
      }
    } else {
      this.terrainLoadState = 'none'
    }
    this.syncGlobeVisibility()
    this.resize()
  }

  private readonly handleTerrainLoadTileSet = () => {
    this.terrainRootLoaded = true
  }

  private readonly handleTerrainLoadStart = () => {
    if (this.terrainLoadState === 'loading') return
    this.terrainLoadState = 'loading'
    this.options.onTerrainLoadStart?.()
  }

  private readonly handleTerrainLoadEnd = () => {
    if (this.terrainLoadState === 'loaded') return
    this.terrainRootLoaded = true
    this.terrainLoadState = 'loaded'
    this.options.onTerrainLoadEnd?.()
  }

  private readonly handleTerrainUpdateAfter = () => {
    const tileset = this.boundTerrainTileset
    if (!tileset || !this.terrainRootLoaded || this.terrainLoadState !== 'loading') return
    if ((tileset as { isLoading?: boolean }).isLoading) return
    this.terrainLoadState = 'loaded'
    this.options.onTerrainLoadEnd?.()
  }

  private readonly handleTerrainLoadError = (event: { tile: unknown; error: Error; url: string | URL }) => {
    const isRoot = event.tile === null
    const error = event.error instanceof Error ? event.error : new Error(String(event.error))
    if (isRoot) {
      this.terrainLoadState = 'error'
    } else if (this.boundTerrainTileset) {
      // 3d-tiles-renderer dispatches needs-update on tile success but not load-error;
      // dispatch it here so UpdateOnChangePlugin runs once more and tiles-load-end can fire.
      this.boundTerrainTileset.dispatchEvent({ type: 'needs-update' })
    }
    this.options.onTerrainLoadError?.({
      error,
      url: String(event.url),
      isRoot
    })
  }

  private bindTerrainLoadListeners(tileset: TilesRenderer) {
    this.unbindTerrainLoadListeners()
    this.boundTerrainTileset = tileset
    tileset.addEventListener('load-tileset', this.handleTerrainLoadTileSet)
    tileset.addEventListener('tiles-load-start', this.handleTerrainLoadStart)
    tileset.addEventListener('tiles-load-end', this.handleTerrainLoadEnd)
    tileset.addEventListener('update-after', this.handleTerrainUpdateAfter)
    tileset.addEventListener('load-error', this.handleTerrainLoadError)
  }

  private unbindTerrainLoadListeners() {
    const tileset = this.boundTerrainTileset
    if (!tileset) return
    tileset.removeEventListener('load-tileset', this.handleTerrainLoadTileSet)
    tileset.removeEventListener('tiles-load-start', this.handleTerrainLoadStart)
    tileset.removeEventListener('tiles-load-end', this.handleTerrainLoadEnd)
    tileset.removeEventListener('update-after', this.handleTerrainUpdateAfter)
    tileset.removeEventListener('load-error', this.handleTerrainLoadError)
    this.boundTerrainTileset = null
  }

  private syncGlobeVisibility() {
    const show = this.globeShow
    this.activeSurfaceTileset.group.visible = show && this.activeTerrainTileset === null
    if (this.activeTerrainTileset) {
      this.activeTerrainTileset.group.visible = show
    }
  }

  private createHeightSamplingTerrainTileset(terrain: TerrainOptions) {
    return this.terrainTilesetFactory.createHeightSamplingTileset(terrain, (tileset) => {
      this.registerGltfExtensionsPlugin(tileset)
    })
  }

  private acquireHeightSamplingTileset(poolKey: string, createTileset: () => TilesRenderer) {
    return this.heightSamplingTilesetPool.acquire(poolKey, createTileset)
  }

  private releaseHeightSamplingTileset(entry: HeightSamplingTilesetEntry) {
    this.heightSamplingTilesetPool.release(entry)
  }

  private invalidateHeightSamplingTilesetPool() {
    this.heightSamplingTilesetPool.invalidate()
  }

  private copyTilesetTransform(source: TilesRenderer, target: TilesRenderer) {
    source.group.updateMatrixWorld(true)
    target.group.matrixAutoUpdate = source.group.matrixAutoUpdate
    target.group.position.copy(source.group.position)
    target.group.quaternion.copy(source.group.quaternion)
    target.group.scale.copy(source.group.scale)
    target.group.matrix.copy(source.group.matrix)
    target.group.updateMatrixWorld(true)
  }

  private reconcileTilesetImageryLayers(tileset: TilesRenderer, layers: ImageryLayer[]) {
    const context = this.imageryOverlayContexts.get(tileset)
    if (!context) return

    const nextVisibleLayersById = new Map<string, ImageryLayer>()
    layers.forEach((layer) => {
      if (layer.isVisible() && layer.status !== 'error') {
        nextVisibleLayersById.set(layer.id, layer)
      }
    })

    let changed = false

    for (const [id, overlay] of [...context.overlays.entries()]) {
      const nextLayer = nextVisibleLayersById.get(id)
      if (!nextLayer || context.layers.get(id) !== nextLayer) {
        context.plugin.deleteOverlay(overlay)
        context.overlays.delete(id)
        context.layers.delete(id)
        this.imageryOverlayOrders.delete(overlay)
        changed = true
      }
    }

    layers.forEach((layer, index) => {
      if (!layer.isVisible() || layer.status === 'error') return

      const existingOverlay = context.overlays.get(layer.id)
      if (existingOverlay) {
        if (this.imageryOverlayOrders.get(existingOverlay) !== index) {
          context.plugin.setOverlayOrder(existingOverlay, index)
          this.imageryOverlayOrders.set(existingOverlay, index)
          changed = true
        }
        if (this.didOverlayStyleChange(layer, existingOverlay)) {
          this.imageryOverlayFactory.applyLayerStyleToOverlay(layer, existingOverlay)
          changed = true
        }
        return
      }

      const nextOverlay = this.imageryOverlayFactory.createOverlay(layer.source, layer.getStyle(), layer)
      if (!nextOverlay) return

      this.imageryOverlayFactory.applyLayerStyleToOverlay(layer, nextOverlay)
      context.overlays.set(layer.id, nextOverlay)
      context.layers.set(layer.id, layer)
      context.plugin.addOverlay(nextOverlay, index)
      this.imageryOverlayOrders.set(nextOverlay, index)
      changed = true
    })

    if (changed) {
      this.requestTilesetRender(tileset)
    }
  }

  private syncTilesetImageryLayer(tileset: TilesRenderer, layer: ImageryLayer) {
    const context = this.imageryOverlayContexts.get(tileset)
    if (!context) return

    let overlay = context.overlays.get(layer.id)
    if (!layer.isVisible() || layer.status === 'error') {
      if (overlay) {
        context.plugin.deleteOverlay(overlay)
        context.overlays.delete(layer.id)
        context.layers.delete(layer.id)
        this.imageryOverlayOrders.delete(overlay)
        this.requestTilesetRender(tileset)
      }
      return
    }

    const order = this.getLayerOrder(layer)
    if (!overlay) {
      const nextOverlay = this.imageryOverlayFactory.createOverlay(layer.source, layer.getStyle(), layer)
      if (!nextOverlay) return

      overlay = nextOverlay
      context.overlays.set(layer.id, overlay)
      context.layers.set(layer.id, layer)
      context.plugin.addOverlay(overlay, order)
    } else {
      context.plugin.setOverlayOrder(overlay, order)
    }
    this.imageryOverlayOrders.set(overlay, order)

    this.imageryOverlayFactory.applyLayerStyleToOverlay(layer, overlay)
    this.requestTilesetRender(tileset)
  }

  private syncTilesetImageryLayerOrder(tileset: TilesRenderer) {
    const context = this.imageryOverlayContexts.get(tileset)
    if (!context) return

    this.currentImageryLayers.forEach((layer, index) => {
      const overlay = context.overlays.get(layer.id)
      if (overlay) {
        context.plugin.setOverlayOrder(overlay, index)
        this.imageryOverlayOrders.set(overlay, index)
      }
    })
    this.requestTilesetRender(tileset)
  }

  private findPrimaryVisibleLayer(layers: ImageryLayer[]) {
    return layers.find((layer) => layer.isVisible() && layer.status !== 'error') ?? null
  }

  private recordContextOverlayOrders(context: ImageryOverlayContext) {
    context.overlays.forEach((overlay, id) => {
      const layer = context.layers.get(id)
      if (layer) {
        this.imageryOverlayOrders.set(overlay, this.getLayerOrder(layer))
      }
    })
  }

  private didOverlayStyleChange(layer: ImageryLayer, overlay: ImageOverlay) {
    const style = layer.getStyle()
    const nextOpacity = style.opacity ?? 1
    const dayNight = overlay as Partial<OverlayDayNightFields>
    if (
      overlay.opacity !== nextOpacity
      || dayNight.dayOpacity !== clampOverlayOpacity(style.dayOpacity)
      || dayNight.nightOpacity !== clampOverlayOpacity(style.nightOpacity)
    ) {
      return true
    }

    const nextColor = style.color !== undefined
      ? this.overlayColorScratch.set(style.color)
      : this.overlayColorScratch.set(0xffffff)
    if (overlay.color instanceof THREE.Color) {
      return !overlay.color.equals(nextColor)
    }
    return overlay.color !== nextColor.getHex()
  }

  private getLayerOrder(layer: ImageryLayer) {
    const index = this.currentImageryLayers.findIndex((item) => item.id === layer.id)
    return index === -1 ? this.currentImageryLayers.length : index
  }

  private requestTilesetRender(tileset: TilesRenderer) {
    tileset.dispatchEvent({ type: 'needs-render' })
  }

  private createSceneTileset(options: Load3DTilesetOptions) {
    let tileset: TilesRenderer
    switch (options.source.type) {
      case 'url':
        tileset = new TilesRenderer(options.source.url)
        break
      case 'cesium-ion': {
        tileset = new TilesRenderer()
        tileset.registerPlugin(
          new CesiumIonAuthPlugin({
            apiToken: options.source.apiToken,
            assetId: String(options.source.assetId),
            autoRefreshToken: options.source.autoRefreshToken ?? true,
            assetTypeHandler: (type) => {
              throw new Error(`TilesetManager: Cesium Ion asset type "${type}" is not supported by load3DTileset.`)
            }
          })
        )
        break
      }
    }

    this.applySceneTilesetLoadingOptions(tileset, options)
    return tileset
  }

  private applySceneTilesetLoadingOptions(tileset: TilesRenderer, options: Load3DTilesetOptions) {
    const tileLoading = options.tileLoading
    if (tileLoading?.errorTarget !== undefined) {
      tileset.errorTarget = tileLoading.errorTarget
    }
    if (tileLoading?.loadSiblings !== undefined) {
      tileset.loadSiblings = tileLoading.loadSiblings
    }
  }

  private createSceneTilesetId() {
    do {
      this.sceneTilesetId += 1
    } while (this.sceneTilesets.has(`tileset-${this.sceneTilesetId}`))

    return `tileset-${this.sceneTilesetId}`
  }

}

const DEFAULT_GLOBE_TILE_LOADING: Required<GlobeTileLoadingOptions> = {
  errorTarget: 1,
  imageryResolution: 256,
  enableTileSplitting: true
}

function resolveGlobeTileLoading(
  input: GlobeTileLoadingOptions = {}
): Required<GlobeTileLoadingOptions> {
  const errorTarget =
    input.errorTarget !== undefined && Number.isFinite(input.errorTarget) && input.errorTarget >= 0
      ? input.errorTarget
      : DEFAULT_GLOBE_TILE_LOADING.errorTarget
  const imageryResolution =
    input.imageryResolution !== undefined &&
    Number.isFinite(input.imageryResolution) &&
    input.imageryResolution >= 1
      ? Math.round(input.imageryResolution)
      : DEFAULT_GLOBE_TILE_LOADING.imageryResolution
  const enableTileSplitting =
    input.enableTileSplitting !== undefined
      ? Boolean(input.enableTileSplitting)
      : DEFAULT_GLOBE_TILE_LOADING.enableTileSplitting

  return {
    errorTarget,
    imageryResolution,
    enableTileSplitting
  }
}
