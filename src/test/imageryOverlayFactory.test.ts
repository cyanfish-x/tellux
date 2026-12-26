import { WMSTilesOverlay, WMTSTilesOverlay, XYZTilesOverlay } from '3d-tiles-renderer/plugins'
import * as THREE from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { ImageryOverlayFactory } from '../tiles/ImageryOverlayFactory'

beforeAll(() => {
  vi.stubGlobal('location', { href: 'http://localhost/' })
})

function createFactory() {
  return new ImageryOverlayFactory({
    renderer: {} as never,
    transparentOverlayTexture: new THREE.Texture()
  })
}

describe('ImageryOverlayFactory WMS overlays', () => {
  it('lowercases WMS KVP names in preprocessURL for strict servers', () => {
    const factory = createFactory()
    const overlay = factory.createOverlay({
      type: 'wms',
      url: 'https://example.test/wms/compose',
      layer: 'GEOS_IRX',
      version: '1.3.0',
      crs: 'EPSG:4326',
      preprocessURL(url) {
        const next = new URL(url)
        next.searchParams.set('datetime', '202607081100')
        return next.toString()
      }
    })

    expect(overlay).not.toBeNull()
    expect(overlay).toBeInstanceOf(WMSTilesOverlay)

    const processed = overlay?.preprocessURL?.(
      'https://example.test/wms/compose?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=GEOS_IRX&CRS=EPSG%3A4326&BBOX=112.5,33.75,118.125,39.375&WIDTH=256&HEIGHT=256&FORMAT=image%2Fpng'
    )
    expect(processed).toBeDefined()

    const nextUrl = new URL(processed!)
    expect(nextUrl.searchParams.get('service')).toBe('WMS')
    expect(nextUrl.searchParams.get('request')).toBe('GetMap')
    expect(nextUrl.searchParams.get('layers')).toBe('GEOS_IRX')
    expect(nextUrl.searchParams.get('bbox')).toBe('112.5,33.75,118.125,39.375')
    expect(nextUrl.searchParams.get('datetime')).toBe('202607081100')
    expect(nextUrl.searchParams.has('SERVICE')).toBe(false)
    expect(nextUrl.searchParams.has('REQUEST')).toBe(false)
  })
})

describe('ImageryOverlayFactory WMTS overlays', () => {
  it('creates a WMTSTilesOverlay for tianditu-style wmts source config', () => {
    const factory = createFactory()
    const overlay = factory.createOverlay({
      type: 'wmts',
      url: 'http://example.test/img_w/wmts',
      layer: 'img',
      tileMatrixSet: 'w',
      style: 'default',
      format: 'tiles',
      projection: 'EPSG:3857',
      levels: 18
    })

    expect(overlay).not.toBeNull()
    expect(overlay).toBeInstanceOf(WMTSTilesOverlay)
  })

  it('converts EPSG:4326 contentBoundingBox from degrees to radians', () => {
    const factory = createFactory()
    const overlay = factory.createOverlay({
      type: 'wmts',
      url: 'http://example.test/wmts',
      layer: 'img',
      tileMatrixSet: 'w',
      projection: 'EPSG:4326',
      contentBoundingBox: [-180, -90, 180, 90]
    })

    const imageSource = (overlay as { imageSource?: { contentBoundingBox?: number[] } }).imageSource
    expect(imageSource?.contentBoundingBox?.[0]).toBeCloseTo(-Math.PI)
    expect(imageSource?.contentBoundingBox?.[1]).toBeCloseTo(-Math.PI / 2)
    expect(imageSource?.contentBoundingBox?.[2]).toBeCloseTo(Math.PI)
    expect(imageSource?.contentBoundingBox?.[3]).toBeCloseTo(Math.PI / 2)
  })

  it('converts EPSG:3857 contentBoundingBox from web mercator meters to radians', () => {
    const factory = createFactory()
    const halfEarth = 6378137 * Math.PI
    const overlay = factory.createOverlay({
      type: 'wmts',
      url: 'http://example.test/wmts',
      layer: 'img',
      tileMatrixSet: 'w',
      projection: 'EPSG:3857',
      contentBoundingBox: [-halfEarth, -halfEarth, halfEarth, halfEarth]
    })

    const imageSource = (overlay as { imageSource?: { contentBoundingBox?: number[] } }).imageSource
    expect(imageSource?.contentBoundingBox?.[0]).toBeCloseTo(-Math.PI)
    expect(imageSource?.contentBoundingBox?.[2]).toBeCloseTo(Math.PI)
  })

  it('passes preprocessURL and dimensions through to the overlay', () => {
    const factory = createFactory()
    const preprocessURL = (url: string) => {
      const next = new URL(url)
      next.searchParams.set('tk', 'test-token')
      return next.toString()
    }

    const overlay = factory.createOverlay({
      type: 'wmts',
      url: 'http://example.test/wmts',
      layer: 'img',
      tileMatrixSet: 'w',
      dimensions: { TIME: '2024-01-01' },
      preprocessURL
    })

    expect(overlay?.preprocessURL).toBe(preprocessURL)
    const imageSource = (overlay as { imageSource?: { dimensions?: Record<string, string | number> } }).imageSource
    expect(imageSource?.dimensions).toEqual({ TIME: '2024-01-01' })
  })

  it('preserves RESTful template placeholders for absolute and relative WMTS URLs', async () => {
    type InitializableWMTSOverlay = {
      init(): Promise<unknown>
      imageSource: { getUrl(x: number, y: number, level: number): string }
    }
    const factory = createFactory()

    const absoluteOverlay = factory.createOverlay({
      type: 'wmts',
      url: 'https://example.test/wmts/rest/{Style}/{TIME}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png',
      layer: 'img',
      tileMatrixSet: 'GoogleMapsCompatible',
      style: 'default',
      dimensions: { TIME: '2024-01-01' }
    }) as unknown as InitializableWMTSOverlay | null

    expect(absoluteOverlay).not.toBeNull()
    await absoluteOverlay!.init()
    expect(absoluteOverlay!.imageSource.getUrl(3, 5, 4)).toBe(
      'https://example.test/wmts/rest/default/2024-01-01/GoogleMapsCompatible/4/5/3.png'
    )

    const relativeOverlay = factory.createOverlay({
      type: 'wmts',
      url: '/gwc/wmts/rest/ortho/{TileMatrixSet}/{TileMatrix}/{TileCol}/{TileRow}?format=image/png',
      layer: 'ortho',
      tileMatrixSet: 'EPSG:3857'
    }) as unknown as InitializableWMTSOverlay | null

    expect(relativeOverlay).not.toBeNull()
    await relativeOverlay!.init()
    expect(relativeOverlay!.imageSource.getUrl(10, 20, 6)).toBe(
      'http://localhost/gwc/wmts/rest/ortho/EPSG:3857/6/10/20?format=image/png'
    )
  })
})

describe('ImageryOverlayFactory ImageOverlayPlugin._updateLayers (3d-tiles-renderer 0.5)', () => {
  it('writes every overlay slot even before meshInfo is populated', () => {
    const factory = createFactory()
    const context = factory.createContext([], () => 0)
    const plugin = context.plugin as unknown as {
      tiles: { recalculateBytesUsed: () => void }
      overlays: unknown[]
      overlayInfo: Map<unknown, { tileInfo: Map<unknown, { meshInfo: Map<unknown, unknown>; target: unknown }> }>
      tileControllers: Map<unknown, AbortController>
      tileScenes: Map<unknown, THREE.Object3D>
      meshParams: WeakMap<object, { layerMaps: { value: unknown[]; length?: number }; layerInfo: { value: unknown[]; length?: number } }>
      _updateLayers: (tile: unknown) => void
    }
    plugin.tiles = { recalculateBytesUsed: vi.fn() }

    const material = new THREE.MeshBasicMaterial()
    material.defines = {}
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    const tile = { engineData: { scene: mesh } }
    const params = {
      layerMaps: { value: [] as unknown[] },
      layerInfo: { value: [] as unknown[] }
    }
    plugin.tileControllers.set(tile, new AbortController())
    plugin.tileScenes.set(tile, mesh)
    plugin.meshParams.set(mesh, params)

    const overlayA = { color: new THREE.Color(0xffffff), alphaInvert: false, alphaMask: false }
    const overlayB = { color: new THREE.Color(0xff0000), alphaInvert: false, alphaMask: false }
    const meshInfoA = new Map([[mesh, { attribute: new THREE.Float32BufferAttribute([0, 0, 0], 3) }]])
    const meshInfoB = new Map<unknown, unknown>()

    plugin.overlays.push(overlayA)
    plugin.overlayInfo.set(overlayA, {
      tileInfo: new Map([[tile, { meshInfo: meshInfoA, target: null }]])
    })

    // First overlay ready -> updates LAYER_COUNT to 1 with defined layerInfo[0].
    plugin._updateLayers(tile)
    expect(mesh.material.defines?.LAYER_COUNT).toBe(1)
    expect(params.layerInfo.value[0]).toBe(overlayA)

    // Second overlay added before async meshInfo population finishes:
    // 0.5 writes its slot anyway (layerInfo defined, layerMaps null), so
    // StructuredUniform upload no longer reads undefined.color — the bug
    // the removed 0.4-era guard worked around.
    plugin.overlays.push(overlayB)
    plugin.overlayInfo.set(overlayB, {
      tileInfo: new Map([[tile, { meshInfo: meshInfoB, target: null }]])
    })
    plugin._updateLayers(tile)
    expect(mesh.material.defines?.LAYER_COUNT).toBe(2)
    expect(params.layerInfo.value).toEqual([overlayA, overlayB])
    expect(params.layerMaps.value[1]).toBeNull()

    // Once overlayB populates meshInfo, update proceeds with both slots defined.
    meshInfoB.set(mesh, { attribute: new THREE.Float32BufferAttribute([0, 0, 0], 3) })
    plugin._updateLayers(tile)
    expect(mesh.material.defines?.LAYER_COUNT).toBe(2)
    expect(params.layerInfo.value[0]).toBe(overlayA)
    expect(params.layerInfo.value[1]).toBe(overlayB)

    // Removing all overlays still resets LAYER_COUNT to 0.
    plugin.overlays.length = 0
    plugin._updateLayers(tile)
    expect(mesh.material.defines?.LAYER_COUNT).toBe(0)

    mesh.geometry.dispose()
    mesh.material.dispose()
  })
})

describe('ImageryOverlayFactory XYZ overlays', () => {
  it('falls back to transparentOverlayTexture when XYZ getTexture or lockTexture returns null', async () => {
    const fallbackTexture = new THREE.Texture()
    const factory = new ImageryOverlayFactory({
      renderer: {} as never,
      transparentOverlayTexture: fallbackTexture
    })

    const overlay = factory.createOverlay({
      type: 'xyz',
      url: 'https://example.test/tiles/{z}/{x}/{y}.png',
      levels: 18
    }) as unknown as InstanceType<typeof XYZTilesOverlay> & {
      regionImageSource: {
        get: (...args: unknown[]) => THREE.Texture | null
        lock: (...args: unknown[]) => Promise<THREE.Texture | null>
      }
      getTexture(range: number[], level?: number | null): THREE.Texture | null
      lockTexture(range: number[], level?: number | null): Promise<THREE.Texture | null>
    }

    expect(overlay).toBeInstanceOf(XYZTilesOverlay)
    overlay.regionImageSource = {
      get: () => null,
      lock: async () => null
    }

    expect(overlay.getTexture([0, 0, 1, 1], 0)).toBe(fallbackTexture)
    await expect(overlay.lockTexture([0, 0, 1, 1], 0)).resolves.toBe(fallbackTexture)
  })

  it('guards XYZ imageSource.release against missing DataCache key errors while rethrowing unexpected errors', () => {
    const factory = createFactory()
    const overlay = factory.createOverlay({
      type: 'xyz',
      url: 'https://example.test/tiles/{z}/{x}/{y}.png'
    }) as unknown as {
      imageSource: {
        release: (...args: number[]) => void
        releaseViaFullKey: (key: string) => void
      }
    }

    // Releasing an untracked tile key on a fresh DataCache throws the missing-key error natively,
    // which the guard must swallow cleanly.
    expect(() => overlay.imageSource.release(0, 0, 0)).not.toThrow()

    // Non-DataCache errors must still propagate.
    const unexpectedError = new Error('Unexpected cache corruption')
    vi.spyOn(overlay.imageSource, 'releaseViaFullKey').mockImplementationOnce(() => {
      throw unexpectedError
    })
    expect(() => overlay.imageSource.release(1, 2, 3)).toThrow(unexpectedError)
  })
})

describe('ImageryOverlayFactory MVT overlays', () => {
  type PatchedMVTOverlay = {
    imageSource: {
      _contentCache: {
        fetchData: (url: string, options?: RequestInit) => Promise<Response>
        fetchItem: (tokens: [number, number, number], signal?: AbortSignal) => Promise<unknown>
      }
      _canvasRenderer: {
        tileExtent: number
        setStyle: (style: unknown) => void
        _renderPoints: (geometry: unknown) => void
      }
      _renderVectorTile: (vectorTile: unknown) => void
    }
  }

  it('treats 204 and 404 sparse MVT responses as empty tiles while rejecting server errors', async () => {
    const factory = createFactory()
    const overlay = factory.createOverlay({
      type: 'mvt',
      url: 'https://example.test/mvt/{z}/{x}/{y}.pbf'
    }) as unknown as PatchedMVTOverlay

    expect(overlay).not.toBeNull()
    const contentCache = overlay.imageSource._contentCache

    contentCache.fetchData = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(contentCache.fetchItem([1, 2, 3])).resolves.toBeNull()

    contentCache.fetchData = vi.fn().mockResolvedValueOnce(
      new Response('<html>404 Not Found</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' }
      })
    )
    await expect(contentCache.fetchItem([1, 2, 3])).resolves.toBeNull()

    contentCache.fetchData = vi.fn().mockResolvedValueOnce(
      new Response('Internal Server Error', { status: 500 })
    )
    await expect(contentCache.fetchItem([1, 2, 3])).rejects.toThrow(/HTTP 500/)
  })

  it('applies each MVT layer extent dynamically during rendering and restores the default extent', () => {
    const factory = createFactory()
    const overlay = factory.createOverlay(
      {
        type: 'mvt',
        url: 'https://example.test/mvt/{z}/{x}/{y}.pbf'
      },
      {
        getStyle: (layerName: string) => ({
          fill: '#ffffff',
          order: layerName === 'roads' ? 1 : 2
        })
      }
    ) as unknown as PatchedMVTOverlay

    const renderer = overlay.imageSource._canvasRenderer
    const recordedCalls: Array<{ extent: number; coords: unknown }> = []
    vi.spyOn(renderer, 'setStyle').mockImplementation(() => {})
    vi.spyOn(renderer, '_renderPoints').mockImplementation((geometry) => {
      recordedCalls.push({ extent: renderer.tileExtent, coords: geometry })
    })

    const makePointLayer = (extent: number | undefined, coord: number) => ({
      extent,
      length: 1,
      feature: () => ({
        type: 1,
        properties: { kind: 'poi' },
        loadGeometry: () => [[{ x: coord, y: coord }]]
      })
    })

    // Mixed-extent tile: 'buildings' (order 2, extent 1024) and 'roads' (order 1, extent 512).
    overlay.imageSource._renderVectorTile({
      layers: {
        buildings: makePointLayer(1024, 512),
        roads: makePointLayer(512, 256)
      }
    })

    expect(recordedCalls).toEqual([
      { extent: 512, coords: [[{ x: 256, y: 256 }]] },
      { extent: 1024, coords: [[{ x: 512, y: 512 }]] }
    ])
    expect(renderer.tileExtent).toBe(4096)

    // Uniform non-4096 tile extent fast path.
    recordedCalls.length = 0
    overlay.imageSource._renderVectorTile({
      layers: {
        parcels: makePointLayer(2048, 1024)
      }
    })
    expect(recordedCalls).toEqual([{ extent: 2048, coords: [[{ x: 1024, y: 1024 }]] }])
    expect(renderer.tileExtent).toBe(4096)
  })
})
