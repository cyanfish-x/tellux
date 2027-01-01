import { describe, expect, it, vi } from 'vitest'
import {
  createTerrain,
  disposeTerrain,
  notifyTerrainLoadEnd,
  notifyTerrainLoadError,
  notifyTerrainLoadStart
} from '../Terrain'
import type { TerrainLoadErrorEvent, TerrainLoadEvent, TerrainOptions } from '../types'

const SAMPLE_TERRAIN: TerrainOptions = {
  type: 'url',
  url: 'https://example.com/terrain/'
}

function createHarness(initialTerrain?: TerrainOptions) {
  let options: TerrainOptions | undefined = initialTerrain
  let state: 'none' | 'loading' | 'loaded' | 'error' = initialTerrain ? 'loading' : 'none'
  let progress = 0

  const terrain = createTerrain({
    getOptions: () => options,
    apply: (next) => {
      options = next ?? undefined
      if (!options) {
        state = 'none'
        progress = 0
        return
      }
      state = 'loading'
      progress = 0
      notifyTerrainLoadStart(terrain)
    },
    isLoading: () => state === 'loading',
    isLoaded: () => state === 'loaded',
    getLoadProgress: () => (state === 'loaded' ? 1 : state === 'loading' ? progress : 0)
  })

  return {
    terrain,
    setProgress(value: number) {
      progress = value
    },
    triggerLoadStart() {
      state = 'loading'
      notifyTerrainLoadStart(terrain)
    },
    triggerLoadEnd() {
      state = 'loaded'
      progress = 1
      notifyTerrainLoadEnd(terrain)
    },
    triggerLoadError(error: Error, url: string, isRoot: boolean) {
      if (isRoot) {
        state = 'error'
        progress = 0
      }
      notifyTerrainLoadError(terrain, { error, url, isRoot })
    }
  }
}

describe('Terrain load status', () => {
  it('reports idle non-loaded state and resolves whenLoaded when no terrain is configured', async () => {
    const { terrain } = createHarness()

    expect(terrain.current).toBeNull()
    expect(terrain.isLoading).toBe(false)
    expect(terrain.isLoaded).toBe(false)
    expect(terrain.loadProgress).toBe(0)
    await expect(terrain.whenLoaded()).resolves.toBeUndefined()
  })

  it('tracks initial load, completion, and camera-refinement cycles', async () => {
    const h = createHarness(SAMPLE_TERRAIN)
    const starts: TerrainLoadEvent[] = []
    const ends: TerrainLoadEvent[] = []

    const onStart = (event: TerrainLoadEvent) => {
      expect(event.terrain).toBe(h.terrain)
      expect(h.terrain.isLoading).toBe(true)
      expect(h.terrain.isLoaded).toBe(false)
      starts.push(event)
    }
    const onEnd = (event: TerrainLoadEvent) => {
      expect(event.terrain).toBe(h.terrain)
      expect(h.terrain.isLoading).toBe(false)
      expect(h.terrain.isLoaded).toBe(true)
      expect(event.loadProgress).toBe(1)
      ends.push(event)
    }

    const unsubStart = h.terrain.on('loadstart', onStart)
    const unsubEnd = h.terrain.on('loadend', onEnd)
    expect(typeof unsubStart).toBe('function')
    expect(typeof unsubEnd).toBe('function')
    expect(h.terrain.isLoading).toBe(true)
    expect(h.terrain.isLoaded).toBe(false)

    h.setProgress(0.45)
    expect(h.terrain.loadProgress).toBe(0.45)

    const loadedPromise = h.terrain.whenLoaded()
    h.triggerLoadEnd()
    await expect(loadedPromise).resolves.toBeUndefined()

    expect(h.terrain.isLoaded).toBe(true)
    expect(h.terrain.isLoading).toBe(false)
    expect(h.terrain.loadProgress).toBe(1)
    expect(ends).toHaveLength(1)

    // Subsequent camera movement re-triggers refinement.
    h.setProgress(0.2)
    h.triggerLoadStart()
    expect(h.terrain.isLoading).toBe(true)
    expect(h.terrain.isLoaded).toBe(false)
    expect(h.terrain.loadProgress).toBe(0.2)
    expect(starts).toHaveLength(1)

    const refinementPromise = h.terrain.whenLoaded()
    h.triggerLoadEnd()
    await expect(refinementPromise).resolves.toBeUndefined()
    expect(ends).toHaveLength(2)

    // Unsubscribe stops further notifications.
    expect(h.terrain.off('loadstart', onStart)).toBeUndefined()
    expect(h.terrain.off('loadend', onEnd)).toBeUndefined()
    h.triggerLoadStart()
    h.triggerLoadEnd()
    expect(starts).toHaveLength(1)
    expect(ends).toHaveLength(2)
  })

  it('resolves whenLoaded immediately when the current view is already idle', async () => {
    const h = createHarness(SAMPLE_TERRAIN)
    h.triggerLoadEnd()

    await expect(h.terrain.whenLoaded()).resolves.toBeUndefined()
  })

  it('emits loaderror and rejects whenLoaded only for root metadata failures', async () => {
    const h = createHarness(SAMPLE_TERRAIN)
    const errors: TerrainLoadErrorEvent[] = []
    h.terrain.on('loaderror', (event) => errors.push(event))

    const pending = h.terrain.whenLoaded()

    const tileError = new Error('tile 404')
    h.triggerLoadError(tileError, 'https://example.com/terrain/0/0/0.terrain', false)
    expect(errors).toHaveLength(1)
    expect(errors[0].isRoot).toBe(false)
    expect(errors[0].error).toBe(tileError)
    expect(h.terrain.isLoading).toBe(true)

    const rootError = new Error('layer.json 404')
    h.triggerLoadError(rootError, 'https://example.com/terrain/layer.json', true)
    await expect(pending).rejects.toBe(rootError)
    expect(errors).toHaveLength(2)
    expect(errors[1].isRoot).toBe(true)
    expect(h.terrain.isLoaded).toBe(false)
    expect(h.terrain.isLoading).toBe(false)
    expect(h.terrain.loadProgress).toBe(0)
  })

  it('cancels pending whenLoaded promises on set(), clear(), and disposal', async () => {
    const h = createHarness(SAMPLE_TERRAIN)

    const beforeSet = h.terrain.whenLoaded()
    h.terrain.set({ type: 'url', url: 'https://example.com/terrain-2/' })
    await expect(beforeSet).rejects.toThrow(/terrain changed/i)
    expect(h.terrain.isLoading).toBe(true)

    const beforeClear = h.terrain.whenLoaded()
    h.terrain.clear()
    await expect(beforeClear).rejects.toThrow(/cleared/i)
    expect(h.terrain.isLoading).toBe(false)
    expect(h.terrain.isLoaded).toBe(false)
    expect(h.terrain.loadProgress).toBe(0)

    h.terrain.set(SAMPLE_TERRAIN)
    const onEnd = vi.fn()
    h.terrain.on('loadend', onEnd)
    const beforeDispose = h.terrain.whenLoaded()
    disposeTerrain(h.terrain)
    await expect(beforeDispose).rejects.toThrow(/destroyed/i)

    expect(h.terrain.isLoading).toBe(false)
    expect(h.terrain.isLoaded).toBe(false)
    expect(h.terrain.loadProgress).toBe(0)

    notifyTerrainLoadEnd(h.terrain)
    expect(onEnd).not.toHaveBeenCalled()
    await expect(h.terrain.whenLoaded()).resolves.toBeUndefined()
  })
})
