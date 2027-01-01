import * as THREE from 'three'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import type { TilesRenderer } from '3d-tiles-renderer'
import type { ImageOverlay } from '3d-tiles-renderer/plugins'
import { describe, expect, it, vi } from 'vitest'

import { createImageryLayer, createLayerManager } from '../LayerManager'
import type { TelluxRenderer } from '../rendering/RendererAdapter'
import { ImageryOverlayFactory } from '../tiles/ImageryOverlayFactory'
import { TilesetManager } from '../tiles/TilesetManager'
import type { TerrainOptions } from '../types'

function createMockRenderer(): TelluxRenderer {
  return {
    domElement: {} as HTMLCanvasElement,
    toneMapping: THREE.NoToneMapping,
    toneMappingExposure: 1,
    getSize: (target: THREE.Vector2) => target.set(800, 600)
  } as unknown as TelluxRenderer
}

function createTilesetManagerHarness(options: {
  useWebGPUCompatibleSurfaceOverlay?: boolean
  terrain?: TerrainOptions
} = {}) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(60, 800 / 600, 0.1, 1e8)
  const dracoLoader = new DRACOLoader()
  const tilesetManager = new TilesetManager({
    scene,
    camera,
    renderer: createMockRenderer(),
    useWebGPUCompatibleSurfaceOverlay: options.useWebGPUCompatibleSurfaceOverlay,
    dracoLoader,
    transparentOverlayTexture: new THREE.Texture(),
    terrain: options.terrain,
    surfaceMaterialMode: 'standard',
    surfaceMaterialOptions: {
      roughness: 1,
      metalness: 0,
      useRoughnessMap: false
    },
    sceneTilesetMaterialMode: 'standard'
  })

  const overlays = createLayerManager([], (layers, change) => {
    if (change.type === 'structure') {
      tilesetManager.setImageryLayers(layers)
    } else if (change.type === 'order') {
      tilesetManager.syncImageryLayerOrder(layers)
    } else if (change.type === 'visibility' || change.type === 'style') {
      tilesetManager.syncImageryLayer(change.layer)
    }
  })

  return { tilesetManager, overlays, dracoLoader }
}

function getPluginOverlays(tileset: TilesRenderer | null, pluginName = 'IMAGE_OVERLAY_PLUGIN'): ImageOverlay[] {
  if (!tileset) return []
  const plugin = tileset.getPluginByName(pluginName) as { overlays?: ImageOverlay[] } | null
  return plugin?.overlays ?? []
}

describe('TilesetManager incremental imagery overlay sync', () => {
  it('syncs non-primary WebGL imagery overlays without rebuilding the surface tileset', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness()
    const initialEmptySurface = tilesetManager.surfaceTileset
    const emptyDisposeSpy = vi.spyOn(initialEmptySurface, 'dispose')

    try {
      // First visible base layer establishes the generated surface tiling scheme -> rebuilds once.
      overlays.add({
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg',
          levels: 18
        }
      })

      const baseSurface = tilesetManager.surfaceTileset
      expect(baseSurface).not.toBe(initialEmptySurface)
      expect(emptyDisposeSpy).toHaveBeenCalledTimes(1)
      expect(getPluginOverlays(baseSurface)).toHaveLength(1)

      const baseDisposeSpy = vi.spyOn(baseSurface, 'dispose')

      // Adding visible and hidden upper layers keeps the existing surface tileset intact.
      overlays.add({
        id: 'ortho',
        style: { opacity: 0.8 },
        source: {
          type: 'xyz',
          url: 'https://example.test/ortho/{z}/{y}/{x}.png',
          levels: 20
        }
      })
      overlays.add({
        id: 'hidden',
        show: false,
        source: {
          type: 'xyz',
          url: 'https://example.test/hidden/{z}/{y}/{x}.png'
        }
      })
      overlays.add({
        id: 'labels',
        style: { opacity: 0.6 },
        source: {
          type: 'xyz',
          url: 'https://example.test/labels/{z}/{y}/{x}.png'
        }
      })

      expect(tilesetManager.surfaceTileset).toBe(baseSurface)
      expect(baseDisposeSpy).not.toHaveBeenCalled()
      const afterAdds = getPluginOverlays(baseSurface)
      expect(afterAdds).toHaveLength(3)
      expect(afterAdds[1]?.opacity).toBeCloseTo(0.8)
      expect(afterAdds[2]?.opacity).toBeCloseTo(0.6)

      // Removing a non-primary overlay also updates incrementally without rebuilding.
      const removedOverlay = afterAdds[1]
      expect(overlays.remove('ortho')).toBe(true)

      expect(tilesetManager.surfaceTileset).toBe(baseSurface)
      expect(baseDisposeSpy).not.toHaveBeenCalled()
      const afterRemove = getPluginOverlays(baseSurface)
      expect(afterRemove).toHaveLength(2)
      expect(afterRemove).not.toContain(removedOverlay)
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('rebuilds the surface tileset when the primary visible tiling layer changes', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness()

    try {
      const base = overlays.add({
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg',
          levels: 18
        }
      })
      overlays.add({
        id: 'secondary',
        source: {
          type: 'xyz',
          url: 'https://example.test/secondary/{z}/{y}/{x}.png',
          levels: 20
        }
      })

      const firstSurface = tilesetManager.surfaceTileset

      // Removing the primary layer promotes "secondary" -> surface tileset must rebuild.
      expect(base.remove()).toBe(true)
      const secondSurface = tilesetManager.surfaceTileset
      expect(secondSurface).not.toBe(firstSurface)
      expect(getPluginOverlays(secondSurface)).toHaveLength(1)

      // Hiding the current primary layer and adding a new visible layer also rebuilds to match the new primary.
      overlays.get('secondary')!.show = false
      overlays.add({
        id: 'tertiary',
        source: {
          type: 'xyz',
          url: 'https://example.test/tertiary/{z}/{y}/{x}.png',
          levels: 16
        }
      })
      const thirdSurface = tilesetManager.surfaceTileset
      expect(thirdSurface).not.toBe(secondSurface)
      expect(getPluginOverlays(thirdSurface)).toHaveLength(1)

      // Clearing all layers rebuilds back to an empty surface tileset.
      overlays.removeAll()
      expect(tilesetManager.surfaceTileset).not.toBe(thirdSurface)
      expect(getPluginOverlays(tilesetManager.surfaceTileset)).toHaveLength(0)
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('replaces non-primary overlay instances when a layer id is recreated with a new ImageryLayer handle', () => {
    const { tilesetManager, dracoLoader } = createTilesetManagerHarness()
    const noopOwner = {
      remove: () => true,
      move: () => true,
      update: () => {}
    }

    try {
      const base = createImageryLayer({
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg'
        }
      }, noopOwner)
      const dynamicV1 = createImageryLayer({
        id: 'dynamic',
        style: { opacity: 0.4 },
        source: {
          type: 'xyz',
          url: 'https://example.test/v1/{z}/{y}/{x}.png'
        }
      }, noopOwner)
      const dynamicV2 = createImageryLayer({
        id: 'dynamic',
        style: { opacity: 0.9 },
        source: {
          type: 'xyz',
          url: 'https://example.test/v2/{z}/{y}/{x}.png'
        }
      }, noopOwner)

      tilesetManager.setImageryLayers([base, dynamicV1])
      const surface = tilesetManager.surfaceTileset
      const firstOverlayInstance = getPluginOverlays(surface)[1]
      expect(firstOverlayInstance?.opacity).toBeCloseTo(0.4)

      tilesetManager.setImageryLayers([base, dynamicV2])
      expect(tilesetManager.surfaceTileset).toBe(surface)
      const secondOverlayInstance = getPluginOverlays(surface)[1]
      expect(secondOverlayInstance).not.toBe(firstOverlayInstance)
      expect(secondOverlayInstance?.opacity).toBeCloseTo(0.9)
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('syncs WebGL terrain imagery overlays incrementally without rebuilding the terrain tileset', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness({
      terrain: {
        type: 'cesium-ion',
        assetId: 1,
        apiToken: 'test-token'
      }
    })

    try {
      const initialTerrainTileset = tilesetManager.terrainTileset
      expect(initialTerrainTileset).not.toBeNull()
      const terrainDisposeSpy = vi.spyOn(initialTerrainTileset!, 'dispose')

      overlays.add({
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg'
        }
      })
      overlays.add({
        id: 'ortho',
        source: {
          type: 'xyz',
          url: 'https://example.test/ortho/{z}/{y}/{x}.png'
        }
      })

      expect(tilesetManager.terrainTileset).toBe(initialTerrainTileset)
      expect(terrainDisposeSpy).not.toHaveBeenCalled()
      expect(getPluginOverlays(initialTerrainTileset)).toHaveLength(2)

      overlays.remove('ortho')
      expect(tilesetManager.terrainTileset).toBe(initialTerrainTileset)
      expect(terrainDisposeSpy).not.toHaveBeenCalled()
      expect(getPluginOverlays(initialTerrainTileset)).toHaveLength(1)
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('preserves full tileset rebuild behavior in WebGPU direct overlay mode', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness({
      useWebGPUCompatibleSurfaceOverlay: true,
      terrain: {
        type: 'cesium-ion',
        assetId: 1,
        apiToken: 'test-token'
      }
    })

    try {
      overlays.add({
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg'
        }
      })
      const surfaceAfterBase = tilesetManager.surfaceTileset
      const terrainAfterBase = tilesetManager.terrainTileset

      overlays.add({
        id: 'overlay',
        source: {
          type: 'xyz',
          url: 'https://example.test/overlay/{z}/{y}/{x}.png'
        }
      })

      expect(tilesetManager.surfaceTileset).not.toBe(surfaceAfterBase)
      expect(tilesetManager.terrainTileset).not.toBe(terrainAfterBase)
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('does not repeatedly rebuild the surface tileset when the first visible layer returns no overlay', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness()
    const originalCreateOverlay = ImageryOverlayFactory.prototype.createOverlay
    const createOverlaySpy = vi
      .spyOn(ImageryOverlayFactory.prototype, 'createOverlay')
      .mockImplementation(function (this: ImageryOverlayFactory, source, style) {
        if (source.type === 'xyz' && source.url.includes('/broken/')) {
          return null
        }
        return originalCreateOverlay.call(this, source, style)
      })

    try {
      const initialEmptySurface = tilesetManager.surfaceTileset

      overlays.add({
        id: 'broken-primary',
        source: {
          type: 'xyz',
          url: 'https://example.test/broken/{z}/{y}/{x}.jpg'
        }
      })

      const surfaceAfterBrokenPrimary = tilesetManager.surfaceTileset
      expect(surfaceAfterBrokenPrimary).not.toBe(initialEmptySurface)
      expect(getPluginOverlays(surfaceAfterBrokenPrimary)).toHaveLength(0)

      const surfaceDisposeSpy = vi.spyOn(surfaceAfterBrokenPrimary, 'dispose')

      overlays.add({
        id: 'ortho',
        source: {
          type: 'xyz',
          url: 'https://example.test/ortho/{z}/{y}/{x}.png'
        }
      })
      overlays.add({
        id: 'labels',
        source: {
          type: 'xyz',
          url: 'https://example.test/labels/{z}/{y}/{x}.png'
        }
      })

      expect(tilesetManager.surfaceTileset).toBe(surfaceAfterBrokenPrimary)
      expect(surfaceDisposeSpy).not.toHaveBeenCalled()
      expect(getPluginOverlays(surfaceAfterBrokenPrimary)).toHaveLength(2)

      expect(overlays.remove('labels')).toBe(true)
      expect(tilesetManager.surfaceTileset).toBe(surfaceAfterBrokenPrimary)
      expect(surfaceDisposeSpy).not.toHaveBeenCalled()
      expect(getPluginOverlays(surfaceAfterBrokenPrimary)).toHaveLength(1)
    } finally {
      createOverlaySpy.mockRestore()
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })

  it('skips redundant order, style, and render updates for unchanged overlays during incremental sync', () => {
    const { tilesetManager, overlays, dracoLoader } = createTilesetManagerHarness()

    try {
      const base = overlays.add({
        id: 'base',
        style: { opacity: 0.9, dayOpacity: 0.8, nightOpacity: 0.3, color: '#ffccaa' },
        source: {
          type: 'xyz',
          url: 'https://example.test/base/{z}/{y}/{x}.jpg'
        }
      })

      const surface = tilesetManager.surfaceTileset
      const plugin = surface.getPluginByName('IMAGE_OVERLAY_PLUGIN') as {
        setOverlayOrder(overlay: ImageOverlay, order?: number): void
      }
      const setOrderSpy = vi.spyOn(plugin, 'setOverlayOrder')
      const applyStyleSpy = vi.spyOn(ImageryOverlayFactory.prototype, 'applyLayerStyleToOverlay')
      const dispatchSpy = vi.spyOn(surface, 'dispatchEvent')

      // Adding a trailing overlay only configures the new overlay; existing base is untouched.
      const labels = overlays.add({
        id: 'labels',
        source: {
          type: 'xyz',
          url: 'https://example.test/labels/{z}/{y}/{x}.png'
        }
      })
      expect(setOrderSpy).not.toHaveBeenCalled()
      expect(applyStyleSpy).toHaveBeenCalledTimes(1)
      expect(applyStyleSpy).toHaveBeenCalledWith(labels, getPluginOverlays(surface)[1])
      expect(dispatchSpy).toHaveBeenCalledWith({ type: 'needs-render' })

      setOrderSpy.mockClear()
      applyStyleSpy.mockClear()
      dispatchSpy.mockClear()

      // Removing the trailing overlay leaves the base order/style untouched.
      expect(overlays.remove('labels')).toBe(true)
      expect(setOrderSpy).not.toHaveBeenCalled()
      expect(applyStyleSpy).not.toHaveBeenCalled()
      expect(dispatchSpy).toHaveBeenCalledWith({ type: 'needs-render' })

      setOrderSpy.mockClear()
      applyStyleSpy.mockClear()
      dispatchSpy.mockClear()

      // Re-applying the exact same layer list triggers no order/style/render updates at all.
      tilesetManager.setImageryLayers([base])
      expect(setOrderSpy).not.toHaveBeenCalled()
      expect(applyStyleSpy).not.toHaveBeenCalled()
      expect(dispatchSpy).not.toHaveBeenCalled()
    } finally {
      tilesetManager.dispose()
      dracoLoader.dispose()
    }
  })
})
