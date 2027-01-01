import { TerrainImageryPlugin } from './TerrainImageryPlugin'
import * as THREE from 'three'
import * as TilesRendererPlugins from '3d-tiles-renderer/plugins'
import {
  CesiumIonOverlay,
  GeoJSONOverlay,
  ImageOverlayPlugin,
  WMSTilesOverlay,
  WMTSTilesOverlay,
  type ImageOverlay,
  XYZTilesOverlay
} from '3d-tiles-renderer/plugins'
import {
  rejectImageryLayerReady,
  resolveImageryLayerReady,
  type ImageryLayer
} from '../LayerManager'
import type {
  GeoJSONGetStyleCallback,
  GeoJSONImagerySourceOptions,
  ImageryLayerSourceOptions,
  ImageryLayerStyleOptions,
  MVTFeatureProperties,
  MVTGetStyleCallback,
  MVTImagerySourceOptions,
  WMSImagerySourceOptions,
  WMTSImagerySourceOptions,
  XYZImagerySourceOptions
} from '../types'
import type { TelluxRenderer } from '../rendering/RendererAdapter'
import { applyOverlayDayNightStyle } from './overlayDayNight'

const DEFAULT_MVT_TILE_EXTENT = 4096

type MVTVectorTileLayerLike = {
  extent?: number
  length: number
  feature(index: number): unknown
}

type MVTVectorTileLike = {
  layers: Record<string, MVTVectorTileLayerLike>
}

type MVTContentCacheInternal = {
  fetchOptions?: RequestInit
  getUrl(x: number, y: number, level: number): string
  fetchData(url: string, options?: RequestInit): Promise<Response>
  fetchItem(tokens: [number, number, number], signal?: AbortSignal): Promise<MVTVectorTileLike | null>
  _parseVectorTile(buffer: ArrayBuffer): Promise<MVTVectorTileLike | null>
}

type MVTImageSourceInternal = {
  getStyle?: (layerName: string, properties: MVTFeatureProperties | null) => { order?: number } | null | undefined
  _contentCache?: MVTContentCacheInternal
  _canvasRenderer?: {
    tileExtent: number
  }
  _renderVectorTile?: (vectorTile: MVTVectorTileLike) => void
}

type MVTOverlayOptions = {
  url: string
  levels?: number
  projection?: string
  resolution?: number
  opacity?: number
  color?: THREE.ColorRepresentation
  getStyle?: MVTGetStyleCallback
}

type MVTOverlayInstance = ImageOverlay & {
  fetchOptions: RequestInit
  imageSource?: MVTImageSourceInternal
  getTexture(range: number[]): THREE.Texture | null
  lockTexture(range: number[]): Promise<THREE.Texture | null>
}

type MVTOverlayConstructor = new (options: MVTOverlayOptions) => MVTOverlayInstance

type GeoJSONOverlayOptions = {
  geojson?: GeoJSONImagerySourceOptions['geojson']
  url?: string
  resolution?: number
  pointRadius?: number
  strokeStyle?: string
  strokeWidth?: number
  fillStyle?: string
  opacity?: number
  color?: THREE.ColorRepresentation
  getStyle?: GeoJSONGetStyleCallback
  preprocessURL?: (url: string) => string | null
}

type FetchableImageSource = {
  fetchData(url: string, options?: RequestInit): Promise<Response>
  init?: () => Promise<void>
}

type GeoJSONOverlayInstance = ImageOverlay & {
  imageSource?: FetchableImageSource
  getTexture(range: number[]): THREE.Texture | null
  lockTexture(range: number[]): Promise<THREE.Texture | null>
  fetch(url: string, options?: RequestInit): Promise<Response>
}

type GeoJSONOverlayConstructor = new (options: GeoJSONOverlayOptions) => GeoJSONOverlayInstance

type ReleasableImageSource = {
  release(...args: number[]): void
}

type XYZOverlayInstance = InstanceType<typeof XYZTilesOverlay> & {
  imageSource?: ReleasableImageSource
  getTexture(range: number[], level?: number | null): THREE.Texture | null
  lockTexture(range: number[], level?: number | null): Promise<THREE.Texture | null>
}

type WMSOverlayInstance = InstanceType<typeof WMSTilesOverlay> & {
  imageSource?: ReleasableImageSource
  getTexture(range: number[], level?: number | null): THREE.Texture | null
  lockTexture(range: number[], level?: number | null): Promise<THREE.Texture | null>
}

type WMTSOverlayInstance = InstanceType<typeof WMTSTilesOverlay> & {
  imageSource?: ReleasableImageSource
  fetchOptions?: RequestInit
  getTexture(range: number[], level?: number | null): THREE.Texture | null
  lockTexture(range: number[], level?: number | null): Promise<THREE.Texture | null>
}

type RegionVisibleOverlayInstance = ImageOverlay & {
  setRegionVisible(range: number[], visible: boolean): void
}

export type ImageryOverlayContextOptions = {
  terrain?: boolean
  resolution?: number
  enableTileSplitting?: boolean
}

export type ImageryOverlayPluginLike = {
  overlays?: ImageOverlay[]
  addOverlay(overlay: ImageOverlay, order?: number): void
  setOverlayOrder(overlay: ImageOverlay, order?: number): void
  deleteOverlay(overlay: ImageOverlay): void
}

export type ImageryOverlayContext = {
  plugin: ImageryOverlayPluginLike
  overlays: Map<string, ImageOverlay>
  layers: Map<string, ImageryLayer>
}

export type ImageryOverlayFactoryOptions = {
  renderer: TelluxRenderer
  transparentOverlayTexture: THREE.Texture
}

const { MVTOverlay } = TilesRendererPlugins as unknown as {
  MVTOverlay: MVTOverlayConstructor
}

const TelluxGeoJSONOverlay = GeoJSONOverlay as unknown as GeoJSONOverlayConstructor

export class ImageryOverlayFactory {
  constructor(private readonly options: ImageryOverlayFactoryOptions) {}

  createContext(
    layers: ImageryLayer[],
    getLayerOrder: (layer: ImageryLayer) => number,
    options: ImageryOverlayContextOptions = {}
  ): ImageryOverlayContext {
    const Plugin = options.terrain ? TerrainImageryPlugin : ImageOverlayPlugin
    const plugin = new Plugin({
      renderer: this.options.renderer as THREE.WebGLRenderer,
      overlays: [],
      resolution: options.resolution,
      enableTileSplitting: options.enableTileSplitting ?? true
    })
    const overlays = new Map<string, ImageOverlay>()
    const activeLayers = new Map<string, ImageryLayer>()

    layers.forEach((layer) => {
      if (!layer.isVisible() || layer.status === 'error') return

      const overlay = this.createOverlay(layer.source, layer.getStyle(), layer)
      if (overlay) {
        this.applyLayerStyleToOverlay(layer, overlay)
        overlays.set(layer.id, overlay)
        activeLayers.set(layer.id, layer)
        plugin.addOverlay(overlay, getLayerOrder(layer))
      }
    })

    return { plugin, overlays, layers: activeLayers }
  }

  createOverlay(
    source: ImageryLayerSourceOptions,
    style: ImageryLayerStyleOptions = {},
    layer?: ImageryLayer
  ): ImageOverlay | null {
    let overlay: ImageOverlay

    switch (source.type) {
      case 'xyz':
        overlay = this.createXYZOverlay(source, style)
        break
      case 'cesium-ion':
        overlay = new CesiumIonOverlay({
          apiToken: source.apiToken,
          assetId: source.assetId,
          autoRefreshToken: source.autoRefreshToken ?? true,
          opacity: style.opacity,
          color: style.color === undefined ? undefined : new THREE.Color(style.color)
        })
        break
      case 'geojson':
        overlay = this.createGeoJSONOverlay(source, style, layer)
        break
      case 'mvt':
        overlay = this.createMVTOverlay(source, style)
        break
      case 'wms':
        overlay = this.createWMSOverlay(source, style)
        break
      case 'wmts':
        overlay = this.createWMTSOverlay(source, style)
        break
    }

    this.patchRegionVisibilityGuard(overlay)
    applyOverlayDayNightStyle(overlay, style)
    return overlay
  }

  applyLayerStyleToOverlay(layer: ImageryLayer, overlay: ImageOverlay) {
    const style = layer.getStyle()
    overlay.opacity = style.opacity ?? 1
    applyOverlayDayNightStyle(overlay, style)
    if (style.color !== undefined) {
      overlay.color = new THREE.Color(style.color)
    } else if (overlay.color instanceof THREE.Color) {
      overlay.color.set(0xffffff)
    } else {
      overlay.color = new THREE.Color(0xffffff)
    }
  }

  private createXYZOverlay(resource: XYZImagerySourceOptions, style: ImageryLayerStyleOptions = {}) {
    const overlay = new XYZTilesOverlay({
      url: resource.url,
      levels: resource.levels,
      tileDimension: resource.tileDimension,
      projection: resource.projection,
      opacity: style.opacity,
      color: style.color === undefined ? undefined : new THREE.Color(style.color),
      preprocessURL: resource.preprocessURL
    }) as XYZOverlayInstance

    this.patchMissingTiledOverlayReleaseGuard(overlay)
    this.patchMissingTextureFallback(overlay)

    return overlay
  }

  private createGeoJSONOverlay(
    resource: GeoJSONImagerySourceOptions,
    style: ImageryLayerStyleOptions = {},
    layer?: ImageryLayer
  ) {
    const overlay = new TelluxGeoJSONOverlay({
      geojson: resource.geojson,
      url: resource.url ? this.normalizeResourceUrl(resource.url) : undefined,
      resolution: resource.resolution,
      pointRadius: style.pointRadius,
      strokeStyle: style.stroke,
      strokeWidth: style.strokeWidth,
      fillStyle: style.fill,
      opacity: style.opacity,
      color: style.color,
      getStyle: this.createGeoJSONGetStyle(style),
      preprocessURL: resource.preprocessURL
    })

    if (resource.fetchOptions || resource.preprocessURL) {
      const fetchOptions = resource.fetchOptions
      const fetchGeoJSON = (url: string, options: RequestInit = {}) => {
        const normalizedUrl = resource.preprocessURL ? resource.preprocessURL(url) : url
        if (normalizedUrl === null) {
          return Promise.reject(new Error('TilesetManager: GeoJSON URL preprocessing returned null.'))
        }

        return fetch(normalizedUrl, this.mergeFetchOptions(fetchOptions, options))
      }

      overlay.fetch = fetchGeoJSON
      if (overlay.imageSource) {
        overlay.imageSource.fetchData = fetchGeoJSON
      }
    }

    if (layer && !resource.geojson && resource.url && overlay.imageSource) {
      const imageSource = overlay.imageSource
      const originalFetchData = imageSource.fetchData.bind(imageSource)
      imageSource.fetchData = async (url: string, options?: RequestInit) => {
        const response = await originalFetchData(url, options)
        if (!response.ok) {
          throw new Error(`GeoJSONOverlay: Failed to fetch GeoJSON (HTTP ${response.status}).`)
        }
        return response
      }

      if (typeof imageSource.init === 'function') {
        const originalInit = imageSource.init.bind(imageSource)
        imageSource.init = async () => {
          try {
            await originalInit()
            if (!layer.removed) {
              resolveImageryLayerReady(layer)
            }
          } catch (error) {
            if (!layer.removed) {
              rejectImageryLayerReady(layer, error)
            }
            throw error
          }
        }
      }
    }

    this.patchMissingTextureFallback(overlay)
    return overlay
  }

  private createGeoJSONGetStyle(style: ImageryLayerStyleOptions): GeoJSONGetStyleCallback | undefined {
    const getStyle = style.getStyle as GeoJSONGetStyleCallback | undefined
    if (!getStyle) return undefined

    const defaultStyle = {
      fill: style.fill,
      stroke: style.stroke,
      strokeWidth: style.strokeWidth,
      radius: style.pointRadius
    }

    return (feature, properties) => {
      const featureStyle = getStyle(feature, properties)
      return featureStyle === null ? null : {
        ...defaultStyle,
        ...featureStyle
      }
    }
  }

  private createMVTOverlay(resource: MVTImagerySourceOptions, style: ImageryLayerStyleOptions = {}) {
    const getStyle = (style.getStyle as MVTGetStyleCallback | undefined) ?? (() => ({}))
    const overlay = new MVTOverlay({
      url: resource.url,
      levels: resource.levels,
      projection: resource.projection,
      resolution: resource.resolution,
      opacity: style.opacity,
      color: style.color,
      getStyle
    })

    if (resource.fetchOptions) {
      overlay.fetchOptions = resource.fetchOptions
    }

    this.patchMVTOverlaySource(overlay)
    this.patchMissingTextureFallback(overlay)
    return overlay
  }

  private createWMSOverlay(resource: WMSImagerySourceOptions, style: ImageryLayerStyleOptions = {}) {
    const overlay = new WMSTilesOverlay({
      url: this.normalizeResourceUrl(resource.url),
      layer: resource.layer,
      crs: resource.crs,
      format: resource.format,
      tileDimension: resource.tileDimension,
      styles: resource.styles,
      version: resource.version,
      levels: resource.levels,
      transparent: resource.transparent,
      contentBoundingBox: this.normalizeImageryContentBoundingBox(
        resource.contentBoundingBox,
        resource.crs ?? 'EPSG:4326'
      ),
      opacity: style.opacity,
      color: style.color === undefined ? undefined : new THREE.Color(style.color),
      preprocessURL: this.createWMSPreprocessURL(resource)
    }) as WMSOverlayInstance

    if (resource.fetchOptions) {
      overlay.fetchOptions = resource.fetchOptions
    }

    this.patchMissingTiledOverlayReleaseGuard(overlay)
    this.patchMissingTextureFallback(overlay)

    return overlay
  }

  private createWMTSOverlay(resource: WMTSImagerySourceOptions, style: ImageryLayerStyleOptions = {}) {
    const overlay = new WMTSTilesOverlay({
      url: this.normalizeWMTSResourceUrl(resource.url),
      layer: resource.layer,
      tileMatrixSet: resource.tileMatrixSet,
      style: resource.style,
      format: resource.format,
      dimensions: resource.dimensions,
      tileMatrixLabels: resource.tileMatrixLabels,
      ...(resource.tileMatrices ? { tileMatrices: resource.tileMatrices } : {}),
      projection: resource.projection,
      levels: resource.levels,
      tileDimension: resource.tileDimension,
      contentBoundingBox: this.normalizeImageryContentBoundingBox(
        resource.contentBoundingBox,
        resource.projection ?? 'EPSG:3857'
      ),
      opacity: style.opacity,
      color: style.color === undefined ? undefined : new THREE.Color(style.color),
      preprocessURL: resource.preprocessURL
    } as ConstructorParameters<typeof WMTSTilesOverlay>[0]) as WMTSOverlayInstance

    if (resource.fetchOptions) {
      overlay.fetchOptions = resource.fetchOptions
    }

    this.patchMissingTiledOverlayReleaseGuard(overlay)
    this.patchMissingTextureFallback(overlay)

    return overlay
  }

  // TODO(3d-tiles-renderer-upgrade): 3d-tiles-renderer@0.5.5 MVTImageSource 将
  // VectorShapeCanvasRenderer.tileExtent 硬编码为 4096（未读取每层 MVT 规范的 layer.extent），
  // 且 MVTContentCache.fetchItem 未跳过稀疏图层标准 204/404 空响应而直接喂入 Protobuf 解析抛错。
  // 上游修复后移除此守卫。
  private patchMVTOverlaySource(overlay: MVTOverlayInstance) {
    const imageSource = overlay.imageSource
    if (!imageSource) return

    const contentCache = imageSource._contentCache
    if (
      contentCache &&
      typeof contentCache.getUrl === 'function' &&
      typeof contentCache.fetchData === 'function' &&
      typeof contentCache._parseVectorTile === 'function'
    ) {
      contentCache.fetchItem = async ([tx, ty, tl], signal) => {
        const url = contentCache.getUrl(tx, ty, tl)
        const response = await contentCache.fetchData(url, { ...contentCache.fetchOptions, signal })
        if (response.status === 204 || response.status === 404) {
          return null
        }
        if (!response.ok) {
          throw new Error(`MVTOverlay: Failed to fetch vector tile (HTTP ${response.status}).`)
        }
        const buffer = await response.arrayBuffer()
        return contentCache._parseVectorTile(buffer)
      }
    }

    const canvasRenderer = imageSource._canvasRenderer
    const originalRenderVectorTile = imageSource._renderVectorTile
    if (canvasRenderer && typeof originalRenderVectorTile === 'function') {
      const resolveLayerExtent = (layer: MVTVectorTileLayerLike | undefined) => {
        const extent = Number(layer?.extent)
        return Number.isFinite(extent) && extent > 0 ? extent : DEFAULT_MVT_TILE_EXTENT
      }

      imageSource._renderVectorTile = (vectorTile: MVTVectorTileLike) => {
        if (!vectorTile?.layers) return
        const layerNames = Object.keys(vectorTile.layers)
        if (layerNames.length === 0) return

        const previousExtent = canvasRenderer.tileExtent
        const firstExtent = resolveLayerExtent(vectorTile.layers[layerNames[0]])
        const uniformExtent = layerNames.every(
          (name) => resolveLayerExtent(vectorTile.layers[name]) === firstExtent
        )

        try {
          if (uniformExtent) {
            canvasRenderer.tileExtent = firstExtent
            originalRenderVectorTile.call(imageSource, vectorTile)
            return
          }

          const getStyle = imageSource.getStyle
          const sortedNames = [...layerNames].sort((left, right) => {
            if (getStyle) {
              const orderLeft = getStyle(left, null)?.order ?? 0
              const orderRight = getStyle(right, null)?.order ?? 0
              if (orderLeft !== orderRight) return orderLeft - orderRight
            }
            return left.localeCompare(right)
          })

          for (const layerName of sortedNames) {
            const layer = vectorTile.layers[layerName]
            if (!layer) continue
            canvasRenderer.tileExtent = resolveLayerExtent(layer)
            originalRenderVectorTile.call(imageSource, {
              layers: { [layerName]: layer }
            })
          }
        } finally {
          canvasRenderer.tileExtent = previousExtent
        }
      }
    }
  }

  private patchMissingTiledOverlayReleaseGuard(overlay: XYZOverlayInstance | WMSOverlayInstance | WMTSOverlayInstance) {
    const imageSource = overlay.imageSource
    if (!imageSource) return

    const release = imageSource.release.bind(imageSource)
    imageSource.release = (...args: number[]) => {
      try {
        release(...args)
      } catch (error) {
        if (this.isMissingDataCacheReleaseError(error)) return
        throw error
      }
    }
  }

  private patchMissingTextureFallback(
    overlay: Pick<
      GeoJSONOverlayInstance | MVTOverlayInstance | XYZOverlayInstance | WMSOverlayInstance | WMTSOverlayInstance,
      'getTexture' | 'lockTexture'
    >
  ) {
    const getTexture = overlay.getTexture.bind(overlay)
    overlay.getTexture = (range: number[], level?: number | null) => {
      return getTexture(range, level) ?? this.options.transparentOverlayTexture
    }

    const lockTexture = overlay.lockTexture.bind(overlay)
    overlay.lockTexture = async (range: number[], level?: number | null) => {
      return (await lockTexture(range, level)) ?? this.options.transparentOverlayTexture
    }
  }

  private patchRegionVisibilityGuard(overlay: ImageOverlay) {
    const regionOverlay = overlay as Partial<RegionVisibleOverlayInstance>
    if (typeof regionOverlay.setRegionVisible !== 'function') return

    const setRegionVisible = regionOverlay.setRegionVisible.bind(overlay)
    const visibleRegionCounts = new Map<string, number>()

    regionOverlay.setRegionVisible = (range: number[], visible: boolean) => {
      const key = range.join('_')
      const count = visibleRegionCounts.get(key) ?? 0

      if (!visible && count === 0) return

      if (visible) {
        visibleRegionCounts.set(key, count + 1)
      } else if (count === 1) {
        visibleRegionCounts.delete(key)
      } else {
        visibleRegionCounts.set(key, count - 1)
      }

      setRegionVisible(range, visible)
    }
  }

  private isMissingDataCacheReleaseError(error: unknown) {
    return error instanceof Error &&
      error.message === 'DataCache: Attempting to release key that does not exist'
  }

  private mergeFetchOptions(base: RequestInit | undefined, override: RequestInit = {}): RequestInit {
    if (!base) return override

    const headers = new Headers(base.headers)
    new Headers(override.headers).forEach((value, key) => {
      headers.set(key, value)
    })

    return {
      ...base,
      ...override,
      headers
    }
  }

  private normalizeImageryContentBoundingBox(
    bbox: [number, number, number, number] | undefined,
    projection: string
  ) {
    if (!bbox) return undefined

    const crs = projection.toUpperCase()
    if (crs === 'EPSG:3857' || crs === 'EPSG:900913') {
      const [minX, minY, maxX, maxY] = bbox
      return [
        this.webMercatorXToLongitude(minX),
        this.webMercatorYToLatitude(minY),
        this.webMercatorXToLongitude(maxX),
        this.webMercatorYToLatitude(maxY)
      ] as [number, number, number, number]
    }

    return bbox.map((value) => value * THREE.MathUtils.DEG2RAD) as [number, number, number, number]
  }

  private webMercatorXToLongitude(x: number) {
    return x / 6378137
  }

  private webMercatorYToLatitude(y: number) {
    return 2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2
  }

  private createWMSPreprocessURL(resource: WMSImagerySourceOptions) {
    const preprocessURL = resource.preprocessURL

    return (url: string) => {
      let normalizedUrl = url
      if (this.isWMS11Version(resource.version)) {
        normalizedUrl = this.normalizeWMS11URL(normalizedUrl)
      }
      normalizedUrl = this.normalizeWMSKVPLowercase(normalizedUrl)
      return preprocessURL ? preprocessURL(normalizedUrl) : normalizedUrl
    }
  }

  private normalizeWMSKVPLowercase(url: string) {
    const nextUrl = new URL(url, location.href)
    const params = [...nextUrl.searchParams.entries()]
    nextUrl.search = ''
    for (const [key, value] of params) {
      nextUrl.searchParams.set(key.toLowerCase(), value)
    }
    return nextUrl.toString()
  }

  private isWMS11Version(version: string | undefined) {
    return version ? /^1\.1\./.test(version) : false
  }

  private normalizeWMS11URL(url: string) {
    const nextUrl = new URL(url, location.href)
    const crs = nextUrl.searchParams.get('CRS')
    if (!crs) return url

    nextUrl.searchParams.delete('CRS')
    nextUrl.searchParams.set('SRS', crs)

    if (crs.toUpperCase() === 'EPSG:4326') {
      const bbox = nextUrl.searchParams.get('BBOX')?.split(',').map(Number)
      if (bbox?.length === 4 && bbox.every(Number.isFinite)) {
        nextUrl.searchParams.set('BBOX', [bbox[1], bbox[0], bbox[3], bbox[2]].join(','))
      }
    }

    return nextUrl.toString()
  }

  private normalizeWMTSResourceUrl(url: string) {
    const placeholders: string[] = []
    const tokenizedUrl = url.replace(/\{[^{}]+\}/g, (match) => {
      const token = `__TELLUX_WMTS_TPL_${placeholders.length}__`
      placeholders.push(match)
      return token
    })
    const normalized = this.normalizeResourceUrl(tokenizedUrl)
    return placeholders.length === 0
      ? normalized
      : normalized.replace(/__TELLUX_WMTS_TPL_(\d+)__/g, (_, index) => placeholders[Number(index)])
  }

  private normalizeResourceUrl(url: string) {
    return new URL(url, location.href).toString()
  }
}
