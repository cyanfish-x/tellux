import { WGS84_ELLIPSOID } from '3d-tiles-renderer'
import * as THREE from 'three'
import type { GLTF, GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  bindCameraControls,
  Camera,
  createCamera,
  registerAllowUndergroundListener
} from '../Camera'
import type { ViewerControls } from '../controls/ViewerControls'
import { TargetFlightController } from '../controls/TargetFlightController'
import { ViewerInteractionManager } from '../controls/ViewerInteractionManager'
import {
  Entity,
  getEntityRoot,
  refreshEntityColors,
  updateEntity
} from '../entities/Entity'
import {
  createEntityManager,
  disposeEntityManager,
  EntityManager,
  getEntityManagerRoot,
  refreshEntityManagerColors,
  updateEntityManager
} from '../entities/EntityManager'
import {
  IconGraphics,
  PointGraphics,
  PolygonGraphics,
  PolylineGraphics,
  SymbolGraphics,
  TextGraphics
} from '../entities/EntityGraphics'
import {
  createHighlightManager,
  disposeHighlightManager,
  HighlightManager
} from '../highlight/HighlightManager'
import {
  createHismManager,
  disposeHismManager,
  getHismRtcUniforms,
  hideHismPickMarker,
  HismManager,
  resolveHismInstanceParts,
  updateHismManager
} from '../hism/core/HismManager'
import {
  createImageryLayer,
  createLayerManager,
  ImageryLayer,
  LayerManager
} from '../LayerManager'
import { GLTF_FORWARD_CORRECTION_Y } from '../models/GltfModelLayer'
import {
  applyModelGeoFrameMatrix,
  createModelManager,
  disposeModelManager
} from '../models/ModelManager'
import { LocalLightingRegistry } from '../rendering/localLighting'
import { EntityPicker } from '../sampling/EntityPicker'
import { ObjectPicker } from '../sampling/ObjectPicker'
import { ScenePicker } from '../sampling/ScenePicker'
import type { TilesetFeaturePicker } from '../sampling/TilesetFeaturePicker'
import { HighlightSettings } from '../scene/HighlightSettings'
import { AnchorManager } from '../space/AnchorManager'
import { buildGeoFrameMatrix } from '../space/geoFrame'
import type { PickResult } from '../types'

function createStubElement(): HTMLElement {
  const listeners = new Map<string, Set<EventListener>>()
  const ctx2d = {
    beginPath() {},
    arc() {},
    closePath() {},
    fill() {},
    stroke() {},
    clearRect() {},
    fillRect() {},
    fillText() {},
    measureText: (text: string) => ({ width: text.length * 8 }),
    save() {},
    restore() {},
    translate() {},
    scale() {},
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h
    }),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h
    }),
    putImageData() {},
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    textBaseline: 'top'
  }
  return {
    width: 0,
    height: 0,
    clientWidth: 200,
    clientHeight: 100,
    getContext: () => ctx2d,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({})
    }),
    addEventListener(type: string, listener: EventListener) {
      let set = listeners.get(type)
      if (!set) {
        set = new Set()
        listeners.set(type, set)
      }
      set.add(listener)
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener)
    },
    dispatchEvent(event: Event) {
      listeners.get(event.type)?.forEach((listener) => listener(event))
      return true
    }
  } as unknown as HTMLElement
}

beforeEach(() => {
  vi.stubGlobal('document', {
    createElement: () => createStubElement()
  })
  if (typeof globalThis.MouseEvent === 'undefined') {
    class StubMouseEvent {
      readonly type: string
      readonly clientX: number
      readonly clientY: number
      constructor(type: string, init: { clientX?: number; clientY?: number } = {}) {
        this.type = type
        this.clientX = init.clientX ?? 0
        this.clientY = init.clientY ?? 0
      }
    }
    vi.stubGlobal('MouseEvent', StubMouseEvent)
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function createTestEntityManager(options?: {
  onTransparencyModeChange?: (mode: 'auto' | 'weighted-oit' | 'sorted') => void
}) {
  const scene = new THREE.Scene()
  const manager = createEntityManager({
    scene,
    toVector3: (_input, target) => target.set(0, 0, 0),
    ellipsoid: () => WGS84_ELLIPSOID,
    groundClamp: null,
    pixelRatio: () => 1,
    onTransparencyModeChange: options?.onTransparencyModeChange
  })
  return { scene, manager }
}

function createFakeGltf(mesh?: THREE.Object3D): GLTF {
  const scene = new THREE.Group()
  const box =
    mesh ??
    new THREE.Mesh(
      new THREE.BoxGeometry(2, 4, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff })
    )
  scene.add(box)
  return {
    scene,
    scenes: [scene],
    animations: [],
    cameras: [],
    asset: {},
    parser: {} as GLTF['parser'],
    userData: {}
  }
}

describe('P7-B private constructor & internal surface encapsulation', () => {
  it('hides internal members and legacy aliases from public instances', () => {
    const { manager: entityManager } = createTestEntityManager()
    const entity = entityManager.add({
      id: 'e1',
      point: { pixelSize: 8 },
      polyline: { positions: [[0, 0, 0], [1, 1, 0]] },
      polygon: { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] }
    })

    // Type-level guards ensuring private constructors reject direct `new`
    // @ts-expect-error PointGraphics constructor is private
    void (() => new PointGraphics(null as never))
    // @ts-expect-error PolylineGraphics constructor is private
    void (() => new PolylineGraphics(null as never))
    // @ts-expect-error PolygonGraphics constructor is private
    void (() => new PolygonGraphics(null as never))
    // @ts-expect-error SymbolGraphics constructor is private
    void (() => new SymbolGraphics(null as never))
    // @ts-expect-error IconGraphics constructor is private
    void (() => new IconGraphics(null as never))
    // @ts-expect-error TextGraphics constructor is private
    void (() => new TextGraphics(null as never))
    // @ts-expect-error Entity constructor is private
    void (() => new Entity('x', {}, null as never))
    // @ts-expect-error EntityManager constructor is private
    void (() => new EntityManager(null as never))
    // @ts-expect-error ImageryLayer constructor is private
    void (() => new ImageryLayer(null as never, null as never))
    // @ts-expect-error LayerManager constructor is private
    void (() => new LayerManager([], () => {}))
    // @ts-expect-error HismManager constructor is private
    void (() => new HismManager(null as never))
    // @ts-expect-error HighlightManager constructor is private
    void (() => new HighlightManager(null as never))
    // @ts-expect-error Camera constructor is private
    void (() => new Camera(new THREE.PerspectiveCamera()))

    // Entity runtime checks
    expect('object3D' in entity).toBe(false)
    expect('update' in entity).toBe(false)
    expect('refreshColors' in entity).toBe(false)
    expect(getEntityRoot(entity)).toBeInstanceOf(THREE.Group)
    expect(() => updateEntity(entity, 0.016)).not.toThrow()
    expect(() => refreshEntityColors(entity)).not.toThrow()

    // EntityManager runtime checks
    expect('root' in entityManager).toBe(false)
    expect('update' in entityManager).toBe(false)
    expect('refreshColors' in entityManager).toBe(false)
    expect('dispose' in entityManager).toBe(false)
    expect('getById' in entityManager).toBe(false)
    expect('contains' in entityManager).toBe(false)
    expect('values' in entityManager).toBe(false)
    expect(getEntityManagerRoot(entityManager)).toBeInstanceOf(THREE.Group)
    expect(() => updateEntityManager(entityManager, 0.016)).not.toThrow()
    expect(() => refreshEntityManagerColors(entityManager)).not.toThrow()
    disposeEntityManager(entityManager)

    // HismManager runtime checks
    const hismScene = new THREE.Scene()
    const hismCamera = new THREE.PerspectiveCamera()
    const hismDom = document.createElement('div')
    const hismManager = createHismManager({
      scene: hismScene,
      camera: hismCamera,
      domElement: hismDom,
      applyInstanceMatrix: (_c, _f, _s, target) => target.identity()
    })
    expect('rtcUniforms' in hismManager).toBe(false)
    expect('resolveInstanceParts' in hismManager).toBe(false)
    expect('hidePickMarker' in hismManager).toBe(false)
    expect('update' in hismManager).toBe(false)
    expect('dispose' in hismManager).toBe(false)
    expect(getHismRtcUniforms(hismManager)).toBeDefined()
    expect(() => hideHismPickMarker(hismManager)).not.toThrow()
    expect(() => updateHismManager(hismManager, 0.016)).not.toThrow()
    expect(
      resolveHismInstanceParts(hismManager, {
        layerId: 'missing',
        clusterKey: '0:0',
        archetypeIndex: 0,
        lodIndex: 0,
        partIndex: 0,
        instanceId: 0,
        point: new THREE.Vector3(),
        distance: 1
      })
    ).toBeNull()
    disposeHismManager(hismManager)

    // HighlightManager runtime checks
    const highlightManager = createHighlightManager({
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      settings: new HighlightSettings(
        {
          outline: {
            enabled: true,
            color: '#7cff5b',
            hiddenColor: '#7cff5b',
            edgeStrength: 1.5,
            xray: true
          },
          overlay: {
            enabled: true,
            color: '#7cff5b',
            opacity: 0.55,
            hoverColor: '#38bdf8',
            hoverOpacity: 0.42
          }
        },
        () => {}
      ),
      webglOutlineAvailable: false
    })
    expect('dispose' in highlightManager).toBe(false)
    expect(() => disposeHighlightManager(highlightManager)).not.toThrow()

    // Camera runtime checks
    const camera = createCamera(new THREE.PerspectiveCamera(), () => WGS84_ELLIPSOID)
    expect('onAllowUndergroundChange' in camera).toBe(false)
    const listener = vi.fn()
    const off = registerAllowUndergroundListener(camera, listener)
    camera.allowUnderground = true
    expect(listener).toHaveBeenCalledWith(true)
    off()
    camera.allowUnderground = false
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('wires EntityManager.transparency.mode and notifies changes', () => {
    const onChange = vi.fn()
    const { manager } = createTestEntityManager({ onTransparencyModeChange: onChange })
    expect(manager.transparency.mode).toBe('auto')
    manager.transparency.mode = 'sorted'
    expect(manager.transparency.mode).toBe('sorted')
    expect(onChange).toHaveBeenCalledWith('sorted')
    manager.transparency.mode = 'sorted'
    expect(onChange).toHaveBeenCalledTimes(1)
    disposeEntityManager(manager)
  })

  it('binds Camera.controls via WeakMap and rejects access before binding', () => {
    const camera = createCamera(new THREE.PerspectiveCamera(), () => WGS84_ELLIPSOID)
    expect(() => camera.controls).toThrow(/not bound/i)
    const fakeControls = { enabled: true } as unknown as ViewerControls
    const unbind = bindCameraControls(camera, fakeControls)
    expect(camera.controls).toBe(fakeControls)
    unbind()
    expect(() => camera.controls).toThrow(/not bound/i)
  })
})

describe('P7-B D4 null contract', () => {
  it('returns null (not undefined) for missing entity position, graphic outlines, and imagery layer name', () => {
    const { manager } = createTestEntityManager()
    const entity = manager.add({
      id: 'd4',
      point: { pixelSize: 10 },
      polygon: { positions: [[0, 0, 0], [1, 0, 0], [1, 1, 0]] },
      symbol: { text: { text: 'hello' } }
    })

    expect(entity.position).toBeNull()
    expect(entity.point?.outline).toBeNull()
    expect(entity.polygon?.outline).toBeNull()
    expect(entity.symbol?.text?.outline).toBeNull()

    entity.position = [116, 39, 10]
    expect(entity.position).toEqual([116, 39, 10])
    entity.position = undefined
    expect(entity.position).toBeNull()
    disposeEntityManager(manager)

    const layerManager = createLayerManager([], () => {})
    const layer = layerManager.add({
      id: 'base',
      source: { type: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png' }
    })
    expect(layer.getName()).toBeNull()
    layer.setName('卫星图')
    expect(layer.getName()).toBe('卫星图')
    layer.setName(undefined)
    expect(layer.getName()).toBeNull()

    const directLayer = createImageryLayer(
      { id: 'direct', source: { type: 'xyz', url: 'https://example.com/{z}/{x}/{y}.png' } },
      { remove: () => false, move: () => false, update: () => {} }
    )
    expect(directLayer.getName()).toBeNull()
  })
})

describe('P7-B Model D2 frame, shared LocalLightingRegistry & flight handle branding', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('aligns model root strictly with D2 geo frame and isolates glTF +Z forward correction', async () => {
    const scene = new THREE.Scene()
    const anchorManager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
    const gltf = createFakeGltf()
    const modelManager = createModelManager({
      scene,
      loader: {
        loadAsync: vi.fn(async () => gltf)
      } as Pick<GLTFLoader, 'loadAsync'> as GLTFLoader,
      getMaterialMode: () => 'basic',
      ellipsoid: () => WGS84_ELLIPSOID,
      setPostProcessMaterialLights: vi.fn()
    })

    const coord = [116.391, 39.907, 50] as const
    const anchor = anchorManager.add({ id: 'a0', position: coord })
    const model = modelManager.add({
      type: 'gltf',
      id: 'm0',
      url: '/m0.glb',
      coordinates: coord,
      heading: 0,
      pitch: 0,
      roll: 0
    })
    await model.ready

    const expected = buildGeoFrameMatrix(WGS84_ELLIPSOID, {
      position: coord,
      heading: 0,
      pitch: 0,
      roll: 0
    })
    const directMatrix = applyModelGeoFrameMatrix(
      WGS84_ELLIPSOID,
      { coordinates: coord, heading: 0, pitch: 0, roll: 0 },
      new THREE.Matrix4()
    )
    for (let i = 0; i < 16; i += 1) {
      expect(model.root.matrix.elements[i]).toBeCloseTo(expected.elements[i]!, 8)
      expect(model.root.matrix.elements[i]).toBeCloseTo(anchor.raw.matrix.elements[i]!, 8)
      expect(directMatrix.elements[i]).toBeCloseTo(expected.elements[i]!, 8)
    }

    // glTF intrinsic +Z forward maps to -Z (North) inside model.root space
    expect(GLTF_FORWARD_CORRECTION_Y).toBe(Math.PI)
    model.root.updateMatrixWorld(true)
    const forwardInGltf = new THREE.Vector3(0, 0, 1)
    const forwardWorld = model.model!.localToWorld(forwardInGltf.clone())
    const forwardInModelRoot = model.root.worldToLocal(forwardWorld)
    expect(forwardInModelRoot.x).toBeCloseTo(0, 6)
    expect(forwardInModelRoot.y).toBeCloseTo(0, 6)
    expect(forwardInModelRoot.z).toBeCloseTo(-1, 6)

    disposeModelManager(modelManager)
    anchorManager.dispose()
  })

  it('shares LocalLightingRegistry between Model and Anchor without prematurely disabling lighting', async () => {
    const onChange = vi.fn()
    const registry = new LocalLightingRegistry(onChange)
    const anchorManager = new AnchorManager({
      ellipsoid: WGS84_ELLIPSOID,
      localLightingRegistry: registry
    })
    const scene = new THREE.Scene()
    const modelManager = createModelManager({
      scene,
      loader: {
        loadAsync: vi.fn(async () => createFakeGltf())
      } as Pick<GLTFLoader, 'loadAsync'> as GLTFLoader,
      getMaterialMode: () => 'basic',
      ellipsoid: () => WGS84_ELLIPSOID,
      setPostProcessMaterialLights: vi.fn(),
      localLightingRegistry: registry
    })

    expect(registry.hasLocalLighting).toBe(false)

    // 1. Add local model -> ON
    const model = modelManager.add({
      type: 'gltf',
      id: 'local-model',
      url: '/local.glb',
      coordinates: [116, 39, 0],
      lighting: 'local'
    })
    await model.ready
    expect(registry.size).toBe(1)
    expect(registry.hasLocalLighting).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(true)

    // 2. Bind anchor with local lighting -> still ON (size 2, no duplicate onChange)
    const anchor = anchorManager.add({ id: 'a1', position: [116, 39, 0], lighting: 'local' })
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    anchor.bind(box)
    expect(registry.size).toBe(2)
    expect(onChange).toHaveBeenCalledTimes(1)

    // 3. Remove model -> Anchor keeps local lighting ON
    expect(modelManager.remove(model)).toBe(true)
    expect(registry.size).toBe(1)
    expect(registry.hasLocalLighting).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)

    // 4. Add second model, then unbind anchor -> Model keeps lighting ON
    const model2 = modelManager.add({
      type: 'gltf',
      id: 'local-model-2',
      url: '/local2.glb',
      coordinates: [116, 39, 0],
      lighting: 'local'
    })
    await model2.ready
    anchor.unbind(box)
    expect(registry.size).toBe(1)
    expect(registry.hasLocalLighting).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)

    // 5. Remove final model -> lighting turns OFF
    expect(modelManager.remove(model2)).toBe(true)
    expect(registry.size).toBe(0)
    expect(registry.hasLocalLighting).toBe(false)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(false)

    disposeModelManager(modelManager)
    anchorManager.dispose()
  })

  it('brands model handles for Camera.flyTo and rejects unregistered/removed handles safely', async () => {
    const scene = new THREE.Scene()
    const camera = createCamera(new THREE.PerspectiveCamera(), () => WGS84_ELLIPSOID)
    const fakeTilesets = {
      tileset: { ellipsoid: WGS84_ELLIPSOID }
    } as never
    const flightController = new TargetFlightController({
      camera,
      tilesets: fakeTilesets
    })
    let resolveLoad!: (gltf: GLTF) => void
    const modelManager = createModelManager({
      scene,
      loader: {
        loadAsync: () =>
          new Promise<GLTF>((resolve) => {
            resolveLoad = resolve
          })
      } as Pick<GLTFLoader, 'loadAsync'> as GLTFLoader,
      getMaterialMode: () => 'basic',
      ellipsoid: () => WGS84_ELLIPSOID,
      setPostProcessMaterialLights: vi.fn(),
      flightController
    })

    const model = modelManager.add({
      type: 'gltf',
      id: 'fly-model',
      url: '/fly.glb',
      coordinates: [116, 39, 10]
    })

    // While loading: recognized by brand/registry and rejected as not ready
    await expect(camera.flyTo(model)).rejects.toThrow(/before it is ready/i)

    resolveLoad(createFakeGltf())
    await model.ready

    // After removal: rejected as unregistered/removed handle (never treated as view position)
    modelManager.remove(model)
    await expect(camera.flyTo(model)).rejects.toThrow(/unregistered|removed/i)

    flightController.dispose()
    disposeModelManager(modelManager)
  })
})

describe('P7-B HismManager.getRuntimeStats(), ViewerInteractionManager & ScenePicker', () => {
  it('reports accurate HISM runtime stats via getRuntimeStats()', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1e9)
    camera.position.set(0, 0, 10)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)
    const domElement = document.createElement('div')
    const manager = createHismManager({
      scene,
      camera,
      domElement,
      showPickMarker: false,
      applyInstanceMatrix: (_c, _f, _s, target) => target.identity()
    })

    expect(manager.getRuntimeStats()).toEqual({
      layerCount: 0,
      clusterCount: 0,
      totalInstances: 0,
      visibleInstances: 0,
      visibleClusters: 0,
      drawCalls: 0,
      activeLodCounts: {}
    })

    const geo = new THREE.BoxGeometry(1, 1, 1)
    const mat = new THREE.MeshBasicMaterial()
    manager.add({
      id: 'trees',
      archetypes: [{ parts: [{ geometry: geo, material: mat }] }],
      instances: [
        { coordinates: [116, 39, 0], archetype: 0 },
        { coordinates: [116.0001, 39, 0], archetype: 0 }
      ]
    })

    const stats = manager.getRuntimeStats()
    expect(stats.layerCount).toBe(1)
    expect(stats.totalInstances).toBe(2)
    expect(stats.clusterCount).toBeGreaterThanOrEqual(1)

    disposeHismManager(manager)
    geo.dispose()
    mat.dispose()
  })

  it('defaults ViewerInteractionManager.implicitPick to false (zero implicit raycasts)', () => {
    const domElement = document.createElement('div')
    vi.spyOn(domElement, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 100,
      right: 200,
      bottom: 100,
      x: 0,
      y: 0,
      toJSON: () => ({})
    })
    const pickNearest = vi.fn(() => null)
    const pickAll = vi.fn(() => [])
    const pickCartographic = vi.fn(() => null)
    const rafCallbacks: FrameRequestCallback[] = []
    const interaction = new ViewerInteractionManager({
      viewer: {} as never,
      camera: createCamera(new THREE.PerspectiveCamera()),
      controls: { enabled: true, adjustHeight: false } as never,
      domElement,
      pickNearest,
      pickAll,
      pickCartographic,
      scheduleAnimationFrame: (cb) => {
        rafCallbacks.push(cb)
        return rafCallbacks.length
      },
      cancelAnimationFrame: () => {}
    })

    const clickEvents: unknown[] = []
    const moveEvents: unknown[] = []
    interaction.onV2('click', (e) => clickEvents.push(e))
    interaction.onV2('mousemove', (e) => moveEvents.push(e))

    domElement.dispatchEvent(new MouseEvent('click', { clientX: 40, clientY: 20 }))
    domElement.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 30 }))
    rafCallbacks.forEach((cb) => cb(16))

    expect(pickNearest).not.toHaveBeenCalled()
    expect(pickAll).not.toHaveBeenCalled()
    expect(pickCartographic).not.toHaveBeenCalled()
    expect(clickEvents).toHaveLength(1)
    expect(moveEvents).toHaveLength(1)
    expect(Object.keys(clickEvents[0] as object).sort()).toEqual([
      'originalEvent',
      'screenPosition',
      'type',
      'viewer'
    ])
    expect(Object.keys(moveEvents[0] as object).sort()).toEqual([
      'originalEvent',
      'screenPosition',
      'type',
      'viewer'
    ])
    interaction.dispose()
  })

  it('uses V2 discriminated union PickResult as primary contract in ScenePicker.pick/pickAll', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    )
    const root = new THREE.Group()
    root.add(mesh)
    const fakeHit = {
      object: mesh,
      point: new THREE.Vector3(1, 2, 3),
      distance: 5,
      faceIndex: 0
    }
    const entityPicker = {
      pick: vi.fn(() => null),
      pickEntities: vi.fn(() => [])
    } as unknown as EntityPicker
    const tilesetFeaturePicker = {
      pick: vi.fn(() => null),
      pickAll: vi.fn(() => [])
    } as unknown as TilesetFeaturePicker
    const objectPicker = {
      pick: vi.fn(() => fakeHit),
      pickObjects: vi.fn(() => [fakeHit])
    } as unknown as ObjectPicker
    const hismManager = createHismManager({
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(),
      domElement: document.createElement('div'),
      showPickMarker: false,
      applyInstanceMatrix: (_c, _f, _s, target) => target.identity()
    })

    const picker = new ScenePicker({
      entityPicker,
      tilesetFeaturePicker,
      objectPicker,
      hismManager,
      getObjectRoot: () => root,
      cartographicPicker: {
        pick: () => ({ longitude: 116, latitude: 39, height: 10 })
      }
    })

    const hit: PickResult | null = picker.pick({ x: 10, y: 20 }, { root })
    expect(hit).toMatchObject({
      type: 'object',
      target: mesh,
      distance: 5,
      screenPosition: { x: 10, y: 20 },
      faceIndex: 0,
      position: null
    })
    const all = picker.pickAll({ x: 10, y: 20 }, { root })
    expect(all).toHaveLength(1)
    expect(all[0]).toEqual(hit)
    expect(picker.pickPosition({ x: 10, y: 20 })).toEqual({
      longitude: 116,
      latitude: 39,
      height: 10
    })

    disposeHismManager(hismManager)
    mesh.geometry.dispose()
    mesh.material.dispose()
  })
})
