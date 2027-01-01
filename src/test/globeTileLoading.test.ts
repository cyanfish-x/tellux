import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { createGlobe } from '../Globe'
import { createTerrain } from '../Terrain'
import { SurfaceTilesetFactory } from '../tiles/SurfaceTilesetFactory'
import type { ImageryLayer } from '../LayerManager'
import type { TilesetManager } from '../tiles/TilesetManager'
import type { GlobeTileLoadingOptions, TerrainOptions } from '../types'

const DEFAULT_LOADING: Required<GlobeTileLoadingOptions> = {
  errorTarget: 1,
  imageryResolution: 256,
  enableTileSplitting: true
}

function createFakeImageryOverlayFactory() {
  const createContext = vi.fn((_layers: ImageryLayer[], _getOrder: (layer: ImageryLayer) => number, _options?: {
    resolution?: number
    enableTileSplitting?: boolean
  }) => ({
    plugin: {
      overlays: [],
      addOverlay: vi.fn(),
      setOverlayOrder: vi.fn(),
      deleteOverlay: vi.fn()
    },
    overlays: new Map(),
    layers: new Map()
  }))

  return {
    createContext,
    createOverlay: vi.fn(() => null),
    applyLayerStyleToOverlay: vi.fn()
  }
}

describe('Globe tileLoading (#25)', () => {
  it('applies globe tileLoading options to SurfaceTilesetFactory on creation', () => {
    const imageryOverlayFactory = createFakeImageryOverlayFactory()
    let currentLoading: Required<GlobeTileLoadingOptions> = {
      errorTarget: 6,
      imageryResolution: 512,
      enableTileSplitting: false
    }

    const factory = new SurfaceTilesetFactory({
      imageryOverlayFactory: imageryOverlayFactory as never,
      getSurfaceMaterialMode: () => 'basic',
      getSurfaceMaterialOptions: () => ({ roughness: 1, metalness: 0, useRoughnessMap: false }),
      getTileLoading: () => currentLoading,
      useDirectOverlayTexture: false,
      registerCommonTilesetPlugins: vi.fn()
    })

    const creation = factory.create([], () => 0)
    expect(creation.tileset.errorTarget).toBe(6)
    expect(imageryOverlayFactory.createContext).toHaveBeenCalledWith(
      [],
      expect.any(Function),
      {
        resolution: 512,
        enableTileSplitting: false
      }
    )

    creation.tileset.dispose()
  })

  it('preserves user globe.tileLoading across terrain switch/clear, primary imagery swap, and rebuild', () => {
    let globeTileLoading: Required<GlobeTileLoadingOptions> = { ...DEFAULT_LOADING }
    let activeTerrain: TerrainOptions | null = null
    let terrainErrorTarget: number | null = null
    let surfaceRebuildCount = 0
    const surfaceTileset = {
      errorTarget: globeTileLoading.errorTarget,
      ellipsoid: { radius: new THREE.Vector3(6378137, 6378137, 6356752.314245) },
      group: new THREE.Group()
    }
    const createdSurfaceHistory: Array<Required<GlobeTileLoadingOptions>> = []

    const rebuildSurface = () => {
      surfaceRebuildCount += 1
      surfaceTileset.errorTarget = globeTileLoading.errorTarget
      createdSurfaceHistory.push({ ...globeTileLoading })
    }

    const mockManager = {
      tileset: surfaceTileset,
      applyGlobeShow: vi.fn(),
      applyGlobeOpacity: vi.fn(),
      getGlobeTileLoading: () => ({ ...globeTileLoading }),
      setGlobeTileLoading: (partial: GlobeTileLoadingOptions) => {
        const next: Required<GlobeTileLoadingOptions> = {
          errorTarget: partial.errorTarget ?? globeTileLoading.errorTarget,
          imageryResolution: partial.imageryResolution ?? globeTileLoading.imageryResolution,
          enableTileSplitting: partial.enableTileSplitting ?? globeTileLoading.enableTileSplitting
        }
        const pluginChanged =
          next.imageryResolution !== globeTileLoading.imageryResolution ||
          next.enableTileSplitting !== globeTileLoading.enableTileSplitting
        globeTileLoading = next
        if (pluginChanged) {
          rebuildSurface()
        } else {
          surfaceTileset.errorTarget = next.errorTarget
        }
      },
      rebuildSurfaceTileset: rebuildSurface,
      setTerrain: (terrain: TerrainOptions | null) => {
        activeTerrain = terrain
        terrainErrorTarget = terrain ? (terrain.tileLoading?.errorTarget ?? 1) : null
      },
      setImageryLayers: () => {
        // Primary imagery swap rebuilds the base globe tileset using user globeTileLoading.
        rebuildSurface()
      }
    }

    const terrain = createTerrain({
      getOptions: () => activeTerrain,
      apply: (next) => mockManager.setTerrain(next),
      isLoading: () => false,
      isLoaded: () => activeTerrain !== null,
      getLoadProgress: () => (activeTerrain ? 1 : 0)
    })

    const globe = createGlobe(mockManager as unknown as TilesetManager, () => {}, terrain)

    // Terrain facade is mounted on globe.
    expect(globe.terrain).toBe(terrain)
    expect(globe.terrain.current).toBeNull()

    // Defaults
    expect(globe.tileLoading.errorTarget).toBe(1)
    expect(globe.tileLoading.imageryResolution).toBe(256)
    expect(globe.tileLoading.enableTileSplitting).toBe(true)

    // Runtime errorTarget update happens in-place without rebuilding surface tileset.
    globe.tileLoading.errorTarget = 4
    expect(surfaceTileset.errorTarget).toBe(4)
    expect(surfaceRebuildCount).toBe(0)

    // Runtime imageryResolution / enableTileSplitting trigger surface rebuild.
    globe.tileLoading.imageryResolution = 512
    globe.tileLoading.enableTileSplitting = false
    expect(surfaceRebuildCount).toBe(2)
    expect(surfaceTileset.errorTarget).toBe(4)
    expect(createdSurfaceHistory[createdSurfaceHistory.length - 1]).toEqual({
      errorTarget: 4,
      imageryResolution: 512,
      enableTileSplitting: false
    })

    // Switching to terrain uses terrain's own tileLoading; globe.tileLoading is untouched.
    globe.terrain.set({
      type: 'url',
      url: 'https://example.com/terrain/',
      tileLoading: { errorTarget: 2, imageryResolution: 128, enableTileSplitting: true }
    })
    expect(terrainErrorTarget).toBe(2)
    expect(globe.tileLoading.errorTarget).toBe(4)
    expect(globe.tileLoading.imageryResolution).toBe(512)
    expect(globe.tileLoading.enableTileSplitting).toBe(false)

    // Clearing terrain keeps user globe.tileLoading values.
    globe.terrain.clear()
    expect(globe.terrain.current).toBeNull()
    expect(surfaceTileset.errorTarget).toBe(4)
    expect(globe.tileLoading.imageryResolution).toBe(512)
    expect(globe.tileLoading.enableTileSplitting).toBe(false)

    // Swapping primary imagery and rebuilding base globe both restore user globe.tileLoading.
    mockManager.setImageryLayers()
    mockManager.rebuildSurfaceTileset()
    expect(createdSurfaceHistory[createdSurfaceHistory.length - 1]).toEqual({
      errorTarget: 4,
      imageryResolution: 512,
      enableTileSplitting: false
    })
    expect(surfaceTileset.errorTarget).toBe(4)
  })
})
