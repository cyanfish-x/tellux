import * as THREE from 'three'
import { WGS84_ELLIPSOID } from '3d-tiles-renderer'
import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { describe, expect, it, vi } from 'vitest'

import {
  createLayerManager,
  rejectImageryLayerReady,
  resolveImageryLayerReady,
  type ImageryLayerChange
} from '../LayerManager'
import { createEntityManager } from '../entities/EntityManager'
import { getEntityRoot } from '../entities/Entity'
import type { GroundClampContext } from '../entities/groundClamp'
import { createHismManager, type HismManager } from '../hism/core/HismManager'
import { validateHismLayerOptions } from '../hism/core/validateHismLayerOptions'
import { readLonLatHeight } from '../lonlat'
import { runBatchCreate } from '../lifecycle/ResourceLifecycle'
import { GltfModelLayer } from '../models/GltfModelLayer'
import { createModelManager } from '../models/ModelManager'
import { AnchorManager } from '../space/AnchorManager'
import {
  createTerrain,
  notifyTerrainLoadEnd,
  notifyTerrainLoadError,
  notifyTerrainLoadStart
} from '../Terrain'
import { createSceneTilesetCollection } from '../tiles/SceneTilesetCollection'
import type { TilesetManager } from '../tiles/TilesetManager'
import type { HismLayer, TerrainOptions, TilesetLayer } from '../types'

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends
  (<T>() => T extends B ? 1 : 2)
    ? true
    : false
type Assert<T extends true> = T

// Type-level check: HismManager.get must return HismLayer | null (no HismLayerImpl leak).
type _HismGetReturnsPublicInterface = Assert<Equal<ReturnType<HismManager['get']>, HismLayer | null>>

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createGltf(): GLTF {
  const scene = new THREE.Group()
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial()
  )
  scene.add(mesh)
  return {
    animations: [],
    scene,
    scenes: [scene],
    cameras: [],
    asset: { version: '2.0' },
    parser: {} as GLTF['parser'],
    userData: {}
  }
}

function createMockGroundClamp(): GroundClampContext {
  return {
    root: new THREE.Group(),
    uniforms: {
      u_cameraHigh: { value: new THREE.Vector3() },
      u_cameraLow: { value: new THREE.Vector3() },
      u_viewMatrixRTE: { value: new THREE.Matrix4() },
      u_projectionMatrix: { value: new THREE.Matrix4() },
      telluxGroundDepth: { value: null },
      uResolution: { value: new THREE.Vector2(800, 600) },
      uInverseProjection: { value: new THREE.Matrix4() }
    }
  }
}

function createMockTilesetEmitter() {
  const listeners = new Map<string, Set<(event: Record<string, unknown>) => void>>()
  const group = new THREE.Group()
  const emitter = {
    group,
    isLoading: true,
    addEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type)!.add(listener)
    },
    removeEventListener(type: string, listener: (event: Record<string, unknown>) => void) {
      listeners.get(type)?.delete(listener)
    },
    dispatchEvent(event: Record<string, unknown> & { type: string }) {
      for (const listener of [...(listeners.get(event.type) ?? [])]) {
        listener(event)
      }
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0
    }
  }
  return emitter
}

function createMockTilesetManager() {
  let nextId = 0
  const map = new Map<string, ReturnType<typeof createMockTilesetEmitter>>()
  const manager = {
    emitters: map,
    load3DTileset(options: { id?: string; show?: boolean; source: { type: 'url'; url: string } }): TilesetLayer {
      const id = options.id ?? `tileset-${++nextId}`
      if (map.has(id)) {
        throw new Error(`TilesetManager: 3D Tiles layer "${id}" already exists.`)
      }
      const emitter = createMockTilesetEmitter()
      emitter.group.visible = options.show ?? true
      map.set(id, emitter)
      return {
        id,
        tileset: emitter as never,
        pointCloudShading: {} as never,
        ready: Promise.resolve({} as TilesetLayer),
        status: 'loading',
        error: null,
        removed: false,
        isLoading: true,
        whenLoaded: () => Promise.resolve(),
        get show() {
          return emitter.group.visible
        },
        set show(value: boolean) {
          emitter.group.visible = value
        },
        remove() {
          if (!map.has(id)) return false
          map.delete(id)
          return true
        }
      }
    },
    remove3DTileset(id: string) {
      return map.delete(id)
    }
  }
  return manager as unknown as TilesetManager & {
    emitters: Map<string, ReturnType<typeof createMockTilesetEmitter>>
  }
}

function createEntityManagerFixture() {
  const groundClamp = createMockGroundClamp()
  const manager = createEntityManager({
    scene: new THREE.Scene(),
    toVector3: (input, target) => {
      const { longitude, latitude, height } = readLonLatHeight(input)
      return WGS84_ELLIPSOID.getCartographicToPosition(
        THREE.MathUtils.degToRad(latitude),
        THREE.MathUtils.degToRad(longitude),
        height,
        target
      )
    },
    ellipsoid: () => WGS84_ELLIPSOID,
    groundClamp,
    pixelRatio: () => 1,
    resolveColor: (color) => new THREE.Color(color)
  })
  return { manager, groundClamp }
}

function createHismManagerFixture() {
  const domElement = { clientWidth: 800, clientHeight: 600 } as HTMLElement
  return createHismManager({
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(60, 800 / 600, 1, 10000),
    domElement,
    showPickMarker: false,
    applyInstanceMatrix: (coords, _frame, _scale, target) => {
      const { longitude, latitude, height } = readLonLatHeight(coords)
      const pos = WGS84_ELLIPSOID.getCartographicToPosition(
        THREE.MathUtils.degToRad(latitude),
        THREE.MathUtils.degToRad(longitude),
        height,
        new THREE.Vector3()
      )
      target.makeTranslation(pos.x, pos.y, pos.z)
    }
  })
}

function createModelManagerWithLoader(loadAsync: (url: string) => Promise<GLTF>) {
  return createModelManager({
    scene: new THREE.Scene(),
    loader: { loadAsync } as unknown as GLTFLoader,
    getMaterialMode: () => 'basic',
    applyModelMatrix: (_options, target) => target.identity(),
    setPostProcessMaterialLights: vi.fn(),
    setHasLocalLighting: vi.fn()
  })
}

interface CollectionHarness {
  name: string
  create: () => {
    size: number
    add: (id?: string) => { id: string; removed: boolean; show: boolean; remove: () => boolean }
    get: (id: string) => { id: string; removed: boolean; show: boolean; remove: () => boolean } | null
    has: (id: string) => boolean
    list: () => Array<{ id: string; removed: boolean; show: boolean; remove: () => boolean }>
    remove: (target: string | { id: string; removed: boolean; show: boolean; remove: () => boolean }) => boolean
    removeAll: () => void
    [Symbol.iterator]: () => IterableIterator<{ id: string; removed: boolean; show: boolean; remove: () => boolean }>
  }
}

const COLLECTION_HARNESSES: CollectionHarness[] = [
  {
    name: 'LayerManager (overlays)',
    create: () => {
      const mgr = createLayerManager([], () => undefined)
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({ id, source: { type: 'xyz', url: 'https://example.test/{z}/{x}/{y}.png' } }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  },
  {
    name: 'SceneTilesetCollection (tilesets)',
    create: () => {
      const mgr = createSceneTilesetCollection(createMockTilesetManager(), () => undefined)
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({ id, source: { type: 'url', url: 'https://example.test/tileset.json' } }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  },
  {
    name: 'ModelManager (models)',
    create: () => {
      const mgr = createModelManagerWithLoader(async () => createGltf())
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({ id, type: 'gltf', url: '/model.glb', coordinates: [0, 0, 0] }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  },
  {
    name: 'EntityManager (entities)',
    create: () => {
      const { manager: mgr } = createEntityManagerFixture()
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({ id, position: [0, 0, 0] }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  },
  {
    name: 'HismManager (instances)',
    create: () => {
      const mgr = createHismManagerFixture()
      const geometry = new THREE.BoxGeometry(1, 1, 1)
      const material = new THREE.MeshBasicMaterial()
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({
          id,
          archetypes: [{ parts: [{ geometry, material }] }],
          instances: [{ coordinates: [0, 0, 0], archetype: 0 }]
        }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  },
  {
    name: 'AnchorManager (anchors)',
    create: () => {
      const mgr = new AnchorManager()
      return {
        get size() { return mgr.size },
        add: (id) => mgr.add({ id, position: [0, 0, 0] }),
        get: (id) => mgr.get(id),
        has: (id) => mgr.has(id),
        list: () => mgr.list(),
        remove: (target) => mgr.remove(target as never),
        removeAll: () => mgr.removeAll(),
        [Symbol.iterator]: () => mgr[Symbol.iterator]()
      }
    }
  }
]

describe('V2 unified collection contract (all 6 collections)', () => {
  for (const harness of COLLECTION_HARNESSES) {
    describe(harness.name, () => {
      it('supports size, add, get, has, list snapshot, iterator, remove, and removeAll', () => {
        const col = harness.create()
        expect(col.size).toBe(0)
        expect(col.get('missing')).toBeNull()
        expect(col.has('missing')).toBe(false)
        expect(col.list()).toEqual([])
        expect([...col]).toEqual([])

        const a = col.add()
        const b = col.add('explicit-b')
        expect(a.id).not.toBe(b.id)
        expect(col.size).toBe(2)
        expect(col.has(a.id)).toBe(true)
        expect(col.get(a.id)).toBe(a)
        expect(col.get('explicit-b')).toBe(b)

        const snapshot = col.list()
        expect(snapshot).toEqual([a, b])
        expect([...col]).toEqual([a, b])
        snapshot.pop()
        expect(col.size).toBe(2)

        expect(a.removed).toBe(false)
        expect(col.remove(a)).toBe(true)
        expect(a.removed).toBe(true)
        expect(col.remove(a)).toBe(false)
        expect(a.remove()).toBe(false)
        expect(col.size).toBe(1)

        col.removeAll()
        expect(col.size).toBe(0)
        expect(b.removed).toBe(true)
        expect(col.get('explicit-b')).toBeNull()
      })

      it('rejects duplicate IDs without mutating existing state', () => {
        const col = harness.create()
        const first = col.add('dup')
        expect(() => col.add('dup')).toThrow(/already exists/i)
        expect(col.size).toBe(1)
        expect(col.get('dup')).toBe(first)
      })

      it('prevents cross-collection and stale handle deletion or mutation of same-ID replacement', () => {
        const colA = harness.create()
        const colB = harness.create()

        const oldA = colA.add('shared')
        const itemB = colB.add('shared')

        // Cross-collection removal must return false and leave both untouched.
        expect(colB.remove(oldA)).toBe(false)
        expect(colA.remove(itemB)).toBe(false)
        expect(colA.get('shared')).toBe(oldA)
        expect(colB.get('shared')).toBe(itemB)

        // Remove oldA and recreate under the same ID.
        expect(colA.remove('shared')).toBe(true)
        expect(oldA.removed).toBe(true)

        const newA = colA.add('shared')
        const showBefore = newA.show

        // Stale handle must NOT delete or mutate replacement.
        expect(colA.remove(oldA)).toBe(false)
        expect(oldA.remove()).toBe(false)
        oldA.show = !showBefore

        expect(colA.get('shared')).toBe(newA)
        expect(newA.removed).toBe(false)
        expect(newA.show).toBe(showBefore)
        expect(oldA.id).toBe('shared')
        expect(oldA.removed).toBe(true)
      })
    })
  }
})

describe('batch initialization atomicity', () => {
  it('validates all items before creating any and rolls back on sync error', () => {
    const created: string[] = []
    const rolledBack: string[] = []

    expect(() =>
      runBatchCreate([{ id: 'a' }, { id: 'b' }, { id: 'a' }], {
        label: 'TestBatch',
        getId: (item) => item.id,
        create: (item) => {
          created.push(item.id)
          return item.id
        },
        rollback: (id) => rolledBack.push(id)
      })
    ).toThrow(/duplicate id/i)
    expect(created).toEqual([])
    expect(rolledBack).toEqual([])

    const boom = new Error('boom on second')
    expect(() =>
      runBatchCreate([{ id: 'first' }, { id: 'second' }, { id: 'third' }], {
        getId: (item) => item.id,
        create: (item) => {
          if (item.id === 'second') throw boom
          created.push(item.id)
          return item.id
        },
        rollback: (id) => rolledBack.push(id)
      })
    ).toThrow(boom)
    expect(created).toEqual(['first'])
    expect(rolledBack).toEqual(['first'])
  })

  it('rejects duplicate initial IDs in LayerManager before emitting any change', () => {
    const changes: ImageryLayerChange[] = []
    expect(() => createLayerManager([
      { id: 'dup', source: { type: 'xyz', url: 'https://a/{z}/{x}/{y}.png' } },
      { id: 'dup', source: { type: 'xyz', url: 'https://b/{z}/{x}/{y}.png' } }
    ], (_layers, change) => changes.push(change))).toThrow(/duplicate id/i)
    expect(changes).toEqual([])
  })
})

describe('Loadable state, failure retention, and AbortError on removal', () => {
  it('retains failed models in ModelManager and requires remove before retry', async () => {
    const failure = new Error('404 Not Found')
    let shouldFail = true
    const manager = createModelManagerWithLoader(async () => {
      if (shouldFail) throw failure
      return createGltf()
    })

    const model = manager.add({
      id: 'pump',
      type: 'gltf',
      url: '/missing.glb',
      coordinates: [0, 0, 0]
    })

    expect(model.status).toBe('loading')
    expect(model.error).toBeNull()
    await expect(model.ready).rejects.toBe(failure)

    expect(model.status).toBe('error')
    expect(model.error).toBe(failure)
    expect(model.removed).toBe(false)
    expect(manager.size).toBe(1)
    expect(manager.get('pump')).toBe(model)
    expect(model.root.visible).toBe(false)
    model.show = true
    expect(model.root.visible).toBe(false)

    // Duplicate ID still blocked until removed.
    expect(() => manager.add({
      id: 'pump',
      type: 'gltf',
      url: '/ok.glb',
      coordinates: [0, 0, 0]
    })).toThrow(/already exists/i)

    // Remove and retry succeeds.
    expect(manager.remove(model)).toBe(true)
    expect(model.status).toBe('removed')
    expect(model.removed).toBe(true)
    expect(manager.size).toBe(0)

    shouldFail = false
    const retry = manager.add({
      id: 'pump',
      type: 'gltf',
      url: '/ok.glb',
      coordinates: [0, 0, 0]
    })
    await expect(retry.ready).resolves.toBe(retry)
    expect(retry.status).toBe('ready')
    expect(retry.error).toBeNull()
  })

  it('aborts pending model ready with AbortError without unhandled rejection or late mutation', async () => {
    const deferred = createDeferred<GLTF>()
    const layer = new GltfModelLayer(
      'slow-model',
      { type: 'gltf', url: '/slow.glb', coordinates: [0, 0, 0] },
      { loadAsync: () => deferred.promise } as unknown as GLTFLoader,
      'basic',
      vi.fn()
    )
    const loadPromise = layer.load()
    expect(layer.remove()).toBe(true)
    expect(layer.status).toBe('removed')
    expect(layer.removed).toBe(true)

    const error = await layer.ready.then(
      () => null,
      (err) => err
    )
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).name).toBe('AbortError')

    // Late resolution must not resurrect the model.
    deferred.resolve(createGltf())
    await loadPromise
    expect(layer.model).toBeNull()
    expect(layer.status).toBe('removed')
  })

  it('tracks async GeoJSON imagery loading, failure retention, and removal abort', async () => {
    const changes: ImageryLayerChange[] = []
    const manager = createLayerManager([], (_layers, change) => changes.push(change))

    const layer = manager.add({
      id: 'geo',
      source: { type: 'geojson', url: 'https://example.test/data.geojson' }
    })
    expect(layer.status).toBe('loading')
    expect(layer.error).toBeNull()

    const fetchError = new Error('GeoJSON 404')
    rejectImageryLayerReady(layer, fetchError)
    await expect(layer.ready).rejects.toBe(fetchError)
    expect(layer.status).toBe('error')
    expect(layer.error).toBe(fetchError)
    expect(manager.size).toBe(1)
    expect(manager.get('geo')).toBe(layer)

    // Remove settled error handle -> status becomes removed, ready remains rejected with fetchError.
    expect(manager.remove(layer)).toBe(true)
    expect(layer.status).toBe('removed')
    await expect(layer.ready).rejects.toBe(fetchError)

    // Loading layer removed before settlement -> AbortError with no unhandled rejection.
    const loadingLayer = manager.add({
      id: 'geo-loading',
      source: { type: 'geojson', url: 'https://example.test/slow.geojson' }
    })
    expect(loadingLayer.status).toBe('loading')
    expect(loadingLayer.remove()).toBe(true)
    expect(loadingLayer.status).toBe('removed')
    await expect(loadingLayer.ready).rejects.toMatchObject({ name: 'AbortError' })

    // Late resolve after removal is ignored.
    expect(resolveImageryLayerReady(loadingLayer)).toBe(false)
    expect(loadingLayer.status).toBe('removed')

    // Inline GeoJSON source starts ready immediately.
    const inlineLayer = manager.add({
      id: 'geo-inline',
      source: {
        type: 'geojson',
        geojson: { type: 'FeatureCollection', features: [] }
      }
    })
    expect(inlineLayer.status).toBe('ready')
    await expect(inlineLayer.ready).resolves.toBe(inlineLayer)
  })

  it('tracks TilesetLayer root load, sub-tile error isolation, failure retention, and signal abort', async () => {
    const rawManager = createMockTilesetManager()
    const tilesets = createSceneTilesetCollection(rawManager, () => undefined)

    // 1) Root error retains handle and hides group.
    const failed = tilesets.add({
      id: 'bad-city',
      source: { type: 'url', url: 'https://example.test/404/tileset.json' }
    })
    const badEmitter = rawManager.emitters.get('bad-city')!
    expect(failed.status).toBe('loading')

    const rootErr = new Error('tileset.json 404')
    badEmitter.dispatchEvent({ type: 'load-error', tile: null, error: rootErr })
    await expect(failed.ready).rejects.toBe(rootErr)
    expect(failed.status).toBe('error')
    expect(failed.error).toBe(rootErr)
    expect(tilesets.size).toBe(1)
    expect(tilesets.get('bad-city')).toBe(failed)
    expect(badEmitter.group.visible).toBe(false)
    failed.show = true
    expect(badEmitter.group.visible).toBe(false)
    await expect(failed.whenLoaded()).rejects.toBe(rootErr)

    // 2) Sub-tile failure does not downgrade ready root.
    const city = tilesets.add({
      id: 'city',
      source: { type: 'url', url: 'https://example.test/city/tileset.json' }
    })
    const cityEmitter = rawManager.emitters.get('city')!
    cityEmitter.dispatchEvent({ type: 'load-tileset' })
    await expect(city.ready).resolves.toBe(city)
    expect(city.status).toBe('ready')

    cityEmitter.dispatchEvent({ type: 'load-error', tile: {}, error: new Error('subtile 404') })
    expect(city.status).toBe('ready')
    expect(city.error).toBeNull()

    // 3) whenLoaded({ signal }) cancels only that waiter.
    const controller = new AbortController()
    const abortedWait = city.whenLoaded({ signal: controller.signal })
    const keptWait = city.whenLoaded()
    controller.abort()
    await expect(abortedWait).rejects.toMatchObject({ name: 'AbortError' })

    cityEmitter.isLoading = false
    cityEmitter.dispatchEvent({ type: 'tiles-load-end' })
    await expect(keptWait).resolves.toBeUndefined()

    // 4) Remove while loading rejects ready and detaches listeners.
    const loading = tilesets.add({
      id: 'pending',
      source: { type: 'url', url: 'https://example.test/pending/tileset.json' }
    })
    const pendingEmitter = rawManager.emitters.get('pending')!
    const pendingWait = loading.whenLoaded()
    expect(pendingEmitter.listenerCount('load-tileset')).toBeGreaterThan(0)
    expect(tilesets.remove(loading)).toBe(true)
    expect(pendingEmitter.listenerCount('load-tileset')).toBe(0)
    await expect(loading.ready).rejects.toMatchObject({ name: 'AbortError' })
    await expect(pendingWait).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('HISM contract and mutual exclusion', () => {
  it('exposes instanceCount immediately, visibleInstanceCount as 0 before first update, and Loadable fields', async () => {
    const manager = createHismManagerFixture()
    const layer = manager.add({
      id: 'forest',
      archetypes: [{
        parts: [{
          geometry: new THREE.BoxGeometry(1, 1, 1),
          material: new THREE.MeshBasicMaterial()
        }]
      }],
      instances: [
        { coordinates: [116.391, 39.907, 0], archetype: 0 },
        { coordinates: [116.392, 39.908, 0], archetype: 0 }
      ]
    })

    expect(layer.instanceCount).toBe(2)
    expect(layer.visibleInstanceCount).toBe(0)
    expect(layer.status).toBe('ready')
    expect(layer.error).toBeNull()
    expect(layer.removed).toBe(false)
    await expect(layer.ready).resolves.toBe(layer)

    expect(layer.remove()).toBe(true)
    expect(layer.removed).toBe(true)
    expect(layer.status).toBe('removed')
    expect(layer.remove()).toBe(false)
  })

  it('rejects providing both source and archetypes together, or neither', () => {
    expect(() => validateHismLayerOptions({
      source: { type: 'gltf', url: '/tree.glb' },
      archetypes: [{ parts: [{ geometry: {} as never, material: {} as never }] }],
      instances: []
    })).toThrow(/must not be provided together/i)

    expect(() => validateHismLayerOptions({
      instances: []
    })).toThrow(/either "source" or "archetypes"/i)
  })
})

describe('Entity ground-clamped graphics facades and legacy aliases', () => {
  it('returns non-null facades for clamped polyline and polygon and drives shared properties', () => {
    const { manager, groundClamp } = createEntityManagerFixture()

    const route = manager.add({
      id: 'route',
      polyline: {
        positions: [
          [116.391, 39.907, 0],
          [116.395, 39.910, 0]
        ],
        clamp: true,
        width: 4,
        color: '#00aaff',
        opacity: 0.8
      }
    })
    expect(route.polyline).not.toBeNull()
    expect(route.polygon).toBeNull()
    expect(route.polyline!.color).toBe(0x00aaff)
    expect(route.polyline!.width).toBe(4)
    expect(route.polyline!.opacity).toBe(0.8)

    route.polyline!.color = '#ff5500'
    route.polyline!.width = 10
    route.polyline!.opacity = 0.5
    expect(route.polyline!.color).toBe(0xff5500)
    expect(route.polyline!.width).toBe(10)
    expect(route.polyline!.opacity).toBe(0.5)

    const area = manager.add({
      id: 'area',
      polygon: {
        positions: [
          [116.391, 39.907, 0],
          [116.395, 39.907, 0],
          [116.393, 39.910, 0]
        ],
        clamp: true,
        color: '#00ff00',
        opacity: 0.6
      }
    })
    expect(area.polygon).not.toBeNull()
    expect(area.polyline).toBeNull()
    expect(area.polygon!.outline).toBeNull()
    expect(area.polygon!.color).toBe(0x00ff00)
    area.polygon!.color = '#ff00ff'
    area.polygon!.opacity = 0.25
    expect(area.polygon!.color).toBe(0xff00ff)
    expect(area.polygon!.opacity).toBe(0.25)

    // Entity show drives ground group visibility as well as root visibility.
    expect(groundClamp.root.children).toHaveLength(2)
    route.show = false
    expect(getEntityRoot(route)?.visible).toBe(false)
    const routeGround = groundClamp.root.children.find((child) => child.name === 'route-ground')
    expect(routeGround?.visible).toBe(false)

    expect(manager.get('route')).toBe(route)
    expect(manager.get('missing')).toBeNull()
    expect(manager.has('route')).toBe(true)
    expect(manager.list()).toEqual([route, area])
  })
})

describe('Terrain resource generations and signal-scoped whenLoaded', () => {
  function createDeferredTerrainHarness() {
    let options: TerrainOptions | undefined
    let loading = false
    let loaded = false
    let progress = 0

    const terrain = createTerrain({
      getOptions: () => options,
      apply: (next) => {
        options = next ?? undefined
        if (!next) {
          loading = false
          loaded = false
          progress = 0
        }
        // Intentionally do NOT trigger loadstart yet to simulate "before first update".
      },
      isLoading: () => loading,
      isLoaded: () => loaded,
      getLoadProgress: () => progress
    })

    return {
      terrain,
      start() {
        loading = true
        loaded = false
        notifyTerrainLoadStart(terrain)
      },
      finish() {
        loading = false
        loaded = true
        progress = 1
        notifyTerrainLoadEnd(terrain)
      },
      failRoot(error: Error) {
        loading = false
        loaded = false
        progress = 0
        notifyTerrainLoadError(terrain, { error, url: 'https://example.test/layer.json', isRoot: true })
      }
    }
  }

  it('does not resolve prematurely before first update after set(), and isolates AbortSignal per waiter', async () => {
    const h = createDeferredTerrainHarness()
    await expect(h.terrain.whenLoaded()).resolves.toBeUndefined()

    h.terrain.set({ type: 'url', url: 'https://example.test/t1/' })
    const controller = new AbortController()
    const abortedWaiter = h.terrain.whenLoaded({ signal: controller.signal })
    const activeWaiter = h.terrain.whenLoaded()

    // Ensure it stays pending before first update even though loading/loaded flags look idle.
    const prematurelySettled = await Promise.race([
      activeWaiter.then(() => true, () => true),
      new Promise<false>((resolve) => setTimeout(() => resolve(false), 10))
    ])
    expect(prematurelySettled).toBe(false)

    // Aborting signal cancels only that waiter.
    controller.abort()
    await expect(abortedWaiter).rejects.toMatchObject({ name: 'AbortError' })

    h.start()
    h.finish()
    await expect(activeWaiter).resolves.toBeUndefined()
  })

  it('rejects late waiters in a failed cycle and allows retry on next set()', async () => {
    const h = createDeferredTerrainHarness()
    h.terrain.set({ type: 'url', url: 'https://example.test/bad/' })
    h.start()

    const earlyWaiter = h.terrain.whenLoaded()
    const rootError = new Error('terrain root 404')
    h.failRoot(rootError)

    await expect(earlyWaiter).rejects.toBe(rootError)
    // Late waiter in the same failed cycle still gets the failure.
    await expect(h.terrain.whenLoaded()).rejects.toBe(rootError)

    // New generation resets error state and succeeds cleanly.
    h.terrain.set({ type: 'url', url: 'https://example.test/good/' })
    const retryWaiter = h.terrain.whenLoaded()
    h.start()
    h.finish()
    await expect(retryWaiter).resolves.toBeUndefined()

    // Already-aborted signal immediately rejects with AbortError.
    const preAborted = new AbortController()
    preAborted.abort()
    await expect(h.terrain.whenLoaded({ signal: preAborted.signal })).rejects.toMatchObject({ name: 'AbortError' })
  })
})
