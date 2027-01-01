import { TilesRenderer } from '3d-tiles-renderer'
import * as TilesRendererPlugins from '3d-tiles-renderer/plugins'
import type { ImageOverlay } from '3d-tiles-renderer/plugins'
import type { ImageryLayer } from '../LayerManager'
import type { SurfaceMaterialOptions } from '../materials/materialMode'
import type { GlobeTileLoadingOptions } from '../types'
import {
  type ImageryOverlayContext,
  type ImageryOverlayFactory
} from './ImageryOverlayFactory'
import {
  OverlayDayNightPlugin,
  createOverlayDayNightParams,
  type OverlayDayNightParams
} from './overlayDayNight'
import {
  SurfaceMaterialPlugin,
  type ResolvedSurfaceMaterialMode
} from './TilesetModelPlugins'

type GeneratedSurfacePluginConstructor = new (options?: {
  overlay?: ImageOverlay | null
  projection?: 'ellipsoid' | 'source' | string
  applyOverlayTexture?: boolean
}) => object

type DirectTextureOverlay = ImageOverlay & {
  init(): Promise<unknown> | unknown
  whenReady(): Promise<unknown> | unknown
  hasContent(range: number[], level?: number | null): boolean
  getTexture(range: number[], level?: number | null): Promise<unknown> | unknown
  lockTexture(range: number[], level?: number | null): Promise<unknown> | unknown
  releaseTexture(range: number[], level?: number | null): void
  setResolution(resolution: number): void
}

export type SurfaceTilesetFactoryOptions = {
  imageryOverlayFactory: ImageryOverlayFactory
  getSurfaceMaterialMode: () => ResolvedSurfaceMaterialMode
  getSurfaceMaterialOptions: () => SurfaceMaterialOptions
  getGlobeOpacity?: () => number
  getTileLoading?: () => Required<GlobeTileLoadingOptions>
  useDirectOverlayTexture: boolean
  overlayDayNightParams?: OverlayDayNightParams
  registerCommonTilesetPlugins: (tileset: TilesRenderer) => void
}

export type SurfaceTilesetCreation = {
  tileset: TilesRenderer
  imageryContext: ImageryOverlayContext
  surfaceMaterialPlugin: SurfaceMaterialPlugin
}

const { GeneratedSurfacePlugin } = TilesRendererPlugins as unknown as {
  GeneratedSurfacePlugin: GeneratedSurfacePluginConstructor
}

const DIRECT_TEXTURE_RANGE_EPSILON = 2e-10

export class SurfaceTilesetFactory {
  constructor(private readonly options: SurfaceTilesetFactoryOptions) {}

  create(layers: ImageryLayer[], getLayerOrder: (layer: ImageryLayer) => number): SurfaceTilesetCreation {
    const tileset = new TilesRenderer()
    const tileLoading = this.options.getTileLoading?.()
    const imageryContext = this.options.imageryOverlayFactory.createContext(layers, getLayerOrder, {
      resolution: tileLoading?.imageryResolution,
      enableTileSplitting: tileLoading?.enableTileSplitting
    })
    const tilingOverlay = imageryContext.overlays.values().next().value ?? null
    const generatedSurfaceOverlay =
      tilingOverlay && this.options.useDirectOverlayTexture
        ? this.createCompositedDirectTextureOverlay(tilingOverlay)
        : tilingOverlay
    const surfaceMaterialPlugin = new SurfaceMaterialPlugin(
      this.options.getSurfaceMaterialMode(),
      this.options.getSurfaceMaterialOptions(),
      this.options.getGlobeOpacity?.() ?? 1,
      this.options.useDirectOverlayTexture
    )

    tileset.registerPlugin(generatedSurfaceOverlay ? new GeneratedSurfacePlugin({
      overlay: generatedSurfaceOverlay,
      projection: 'ellipsoid',
      applyOverlayTexture: this.options.useDirectOverlayTexture
    }) : new GeneratedSurfacePlugin({ projection: 'ellipsoid' }))
    tileset.registerPlugin(imageryContext.plugin)
    tileset.registerPlugin(new OverlayDayNightPlugin(
      this.options.overlayDayNightParams ?? createOverlayDayNightParams()
    ))
    tileset.registerPlugin(surfaceMaterialPlugin)
    this.options.registerCommonTilesetPlugins(tileset)
    // GeneratedSurfacePlugin overwrites tileset.errorTarget = 1 during init,
    // so apply the user/default globe tileLoading.errorTarget after plugin registration.
    if (tileLoading) {
      tileset.errorTarget = tileLoading.errorTarget
    }

    return {
      tileset,
      imageryContext,
      surfaceMaterialPlugin
    }
  }

  private createCompositedDirectTextureOverlay(overlay: ImageOverlay) {
    const source = overlay as DirectTextureOverlay
    const directOverlay = Object.create(overlay) as DirectTextureOverlay
    directOverlay.init = () => source.init()
    directOverlay.whenReady = () => source.whenReady()
    directOverlay.setResolution = (resolution) => source.setResolution(resolution)
    directOverlay.hasContent = (range, level) => source.hasContent(this.expandTextureRange(range), level)
    directOverlay.getTexture = (range, level) => source.getTexture(this.expandTextureRange(range), level)
    directOverlay.lockTexture = (range, level) => source.lockTexture(this.expandTextureRange(range), level)
    directOverlay.releaseTexture = (range, level) => source.releaseTexture(this.expandTextureRange(range), level)
    return directOverlay
  }

  private expandTextureRange(range: number[]) {
    const epsilon = DIRECT_TEXTURE_RANGE_EPSILON
    return [
      Math.max(0, range[0] - epsilon),
      Math.max(0, range[1] - epsilon),
      Math.min(1, range[2] + epsilon),
      Math.min(1, range[3] + epsilon)
    ]
  }
}
