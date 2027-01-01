import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockCreateRendererAdapter,
  mockDomElements,
  mockAtmosphereCtor,
  mockPostProcessingCtor,
  mockTilesetManagerCtor,
  mockWebGPUAtmosphereCtor,
  mockWebGPUPostProcessingCtor
} = vi.hoisted(() => {
  const mockDomElements: Array<{ parentElement: unknown }> = []
  return {
    mockDomElements,
    mockAtmosphereCtor: vi.fn(),
    mockPostProcessingCtor: vi.fn(),
    mockTilesetManagerCtor: vi.fn(),
    mockWebGPUAtmosphereCtor: vi.fn(),
    mockWebGPUPostProcessingCtor: vi.fn(),
    mockCreateRendererAdapter: vi.fn()
  }
})

vi.mock('../rendering/RendererAdapter', () => ({
  createRendererAdapter: mockCreateRendererAdapter
}))

vi.mock('../rendering/AtmosphereManager', () => ({
  AtmosphereManager: class MockAtmosphereManager {
    readonly applyAtmosphereState = vi.fn()
    readonly applyCloudsState = vi.fn()
    readonly addLightSourcesTo = vi.fn()
    readonly setWorldToECEFMatrix = vi.fn()
    readonly setPostProcessMaterialLights = vi.fn()
    readonly setCloudsEnabled = vi.fn()
    readonly applyCloudAltitudeFade = vi.fn()
    readonly syncCloudAtmosphereComposition = vi.fn()
    readonly loadTextures = vi.fn()
    readonly updateSunDirection = vi.fn()
    readonly updateLightSources = vi.fn()
    readonly getNightFactor = vi.fn(() => 0)
    readonly dispose = vi.fn()
    constructor(...args: unknown[]) {
      mockAtmosphereCtor(...args)
    }
  }
}))

vi.mock('../rendering/PostProcessingManager', () => ({
  PostProcessingManager: class MockPostProcessingManager {
    readonly applyEffects = vi.fn()
    readonly updateForCameraHeight = vi.fn()
    readonly setHasLocalLighting = vi.fn()
    readonly setDeltaTime = vi.fn()
    readonly setSize = vi.fn()
    readonly setCustomStageErrorHandler = vi.fn()
    readonly setCustomStages = vi.fn()
    readonly getLogicalStages = vi.fn(() => [])
    readonly renderFrame = vi.fn((draw: () => void) => draw())
    readonly dispose = vi.fn()
    constructor(...args: unknown[]) {
      mockPostProcessingCtor(...args)
    }
  }
}))

vi.mock('../rendering/WebGPUAtmosphereManager', () => ({
  WebGPUAtmosphereManager: class MockWebGPUAtmosphereManager {
    readonly applyAtmosphereState = vi.fn()
    readonly applyCloudsState = vi.fn()
    readonly addLightSourcesTo = vi.fn()
    readonly setWorldToECEFMatrix = vi.fn()
    readonly setPostProcessMaterialLights = vi.fn()
    readonly setAtmosphereVisible = vi.fn()
    readonly loadTextures = vi.fn()
    readonly updateSunDirection = vi.fn()
    readonly updateLightSources = vi.fn()
    readonly getNightFactor = vi.fn(() => 0)
    readonly dispose = vi.fn()
    constructor(...args: unknown[]) {
      mockWebGPUAtmosphereCtor(...args)
    }
  }
}))

vi.mock('../rendering/WebGPUPostProcessingManager', () => ({
  WEBGPU_AFTER_SCENE_ORDER: 50,
  WEBGPU_BEFORE_TONE_MAPPING_ORDER: 150,
  WebGPUPostProcessingManager: class MockWebGPUPostProcessingManager {
    readonly scenePass = {}
    readonly setStageErrorHandler = vi.fn()
    readonly setSize = vi.fn()
    readonly getLogicalStages = vi.fn(() => [])
    readonly dispose = vi.fn()
    constructor(...args: unknown[]) {
      mockWebGPUPostProcessingCtor(...args)
    }
  }
}))

vi.mock('../rendering/WebGPUBloomManager', () => ({
  WebGPUBloomManager: class {
    sync = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../rendering/WebGPULensFlareManager', () => ({
  WebGPULensFlareManager: class {
    sync = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../rendering/WebGPUTemporalAntialiasManager', () => ({
  WebGPUTemporalAntialiasManager: class {
    setEnabled = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../rendering/GroundClampPass', () => ({
  GroundClampPass: class {
    readonly root = new THREE.Group()
    readonly sharedUniforms = {}
    dispose = vi.fn()
  }
}))

vi.mock('../entities/SymbolOcclusionPass', () => ({
  SymbolOcclusionPass: class {
    beginFrame = vi.fn()
    endFrame = vi.fn()
    renderAfterComposite = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../entities/EntityRenderManager', () => ({
  EntityRenderManager: class {
    setRequestedMode = vi.fn()
    beginFrame = vi.fn()
    endFrame = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../highlight/OutlineHighlighter', () => ({
  OutlineHighlighter: class {
    readonly effect = { selection: new Set<THREE.Object3D>() }
    setStyle = vi.fn()
    setSelect = vi.fn()
    setHover = vi.fn()
    clearSelect = vi.fn()
    clearHover = vi.fn()
    dispose = vi.fn()
  }
}))

vi.mock('../tiles/TilesetManager', async () => {
  const { WGS84_ELLIPSOID } = await import('3d-tiles-renderer')
  return {
    TilesetManager: class MockTilesetManager {
      readonly tileset = {
        ellipsoid: WGS84_ELLIPSOID,
        group: new THREE.Group(),
        getBoundingBox: () => false
      }
      readonly surfaceTileset = this.tileset
      terrainOptions: unknown = null
      terrainIsLoading = false
      terrainIsLoaded = false
      terrainLoadProgress = 0
      private tileLoading = {
        errorTarget: 1,
        imageryResolution: 256,
        enableTileSplitting: true
      }
      constructor(options: { terrain?: unknown }) {
        this.terrainOptions = options.terrain ?? null
        mockTilesetManagerCtor(options)
      }
      getGlobeTileLoading() {
        return { ...this.tileLoading }
      }
      setGlobeTileLoading(patch: Partial<typeof this.tileLoading>) {
        Object.assign(this.tileLoading, patch)
      }
      applyGlobeShow = vi.fn((show: boolean) => {
        this.tileset.group.visible = show
      })
      applyGlobeOpacity = vi.fn()
      setSurfaceMaterial = vi.fn()
      setSceneTilesetMaterialMode = vi.fn()
      setTerrain = vi.fn((terrain: unknown) => {
        this.terrainOptions = terrain
      })
      setImageryLayers = vi.fn()
      syncImageryLayerOrder = vi.fn()
      syncImageryLayer = vi.fn()
      getPointCloudEdlState = vi.fn(() => ({ enabled: false, strength: 1, radius: 1 }))
      updateOverlayDayNight = vi.fn()
      update = vi.fn()
      resize = vi.fn()
      load3DTileset = vi.fn()
      remove3DTileset = vi.fn(() => true)
      dispose = vi.fn()
    }
  }
})

import { Viewer } from '../Viewer'
import { LOCAL_LIGHTING_LAYER } from '../rendering/localLighting'
import { UnsupportedCapabilityError } from '../rendering/EnvironmentCapabilities'

function createFakeDomElement(width = 800, height = 600) {
  const listeners = new Map<string, Set<EventListener>>()
  const children: FakeElement[] = []
  const el: FakeElement = {
    clientWidth: width,
    clientHeight: height,
    parentElement: null,
    width,
    height,
    style: {},
    children,
    appendChild(child: FakeElement) {
      child.parentElement = el
      children.push(child)
      return child
    },
    removeChild(child: FakeElement) {
      const idx = children.indexOf(child)
      if (idx !== -1) {
        children.splice(idx, 1)
        child.parentElement = null
      }
      return child
    },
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
    getBoundingClientRect() {
      return { left: 0, top: 0, width: el.clientWidth, height: el.clientHeight }
    },
    querySelector() {
      return null
    },
    getRootNode() {
      return el
    },
    hasAttribute() {
      return false
    },
    getAttribute() {
      return null
    },
    setAttribute() {},
    removeAttribute() {},
    getContext() {
      return {
        beginPath: vi.fn(),
        arc: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        fillStyle: ''
      }
    }
  }
  return el
}

interface FakeElement {
  clientWidth: number
  clientHeight: number
  parentElement: FakeElement | null
  width: number
  height: number
  style: Record<string, string>
  children: FakeElement[]
  appendChild(child: FakeElement): FakeElement
  removeChild(child: FakeElement): FakeElement
  addEventListener(type: string, listener: EventListener): void
  removeEventListener(type: string, listener: EventListener): void
  getBoundingClientRect(): { left: number; top: number; width: number; height: number }
  querySelector(): null
  getRootNode(): FakeElement
  hasAttribute(name: string): boolean
  getAttribute(name: string): string | null
  setAttribute(name: string, value: string): void
  removeAttribute(name: string): void
  getContext(): unknown
}

function createFakeAdapter(backend: 'webgl' | 'webgpu' = 'webgl', readyPromise?: Promise<void>) {
  const domElement = createFakeDomElement(800, 600)
  mockDomElements.push(domElement)
  const renderer = {
    domElement,
    toneMapping: THREE.NoToneMapping,
    toneMappingExposure: 1,
    setPixelRatio: vi.fn(),
    setSize: vi.fn(),
    getSize: vi.fn((target: THREE.Vector2) => target.set(domElement.width, domElement.height)),
    getPixelRatio: vi.fn(() => 1),
    getRenderTarget: vi.fn(() => null),
    setRenderTarget: vi.fn(),
    setEffects: vi.fn(),
    clear: vi.fn(),
    render: vi.fn(),
    setAnimationLoop: vi.fn(),
    dispose: vi.fn()
  }
  let initialized = backend === 'webgl'
  const ready = readyPromise ?? Promise.resolve()
  void ready.then(() => {
    initialized = true
  }, () => {
    initialized = false
  })
  return {
    type: backend,
    transparent: false,
    antialias: true,
    samples: backend === 'webgpu' ? 4 : 0,
    renderer,
    supportsWebGLEffects: backend === 'webgl',
    ready,
    hasInitialized: () => initialized,
    setPixelRatio: vi.fn(),
    getSize: vi.fn((target: THREE.Vector2) => target.set(domElement.width, domElement.height)),
    setSize: vi.fn((w: number, h: number) => {
      domElement.width = w
      domElement.height = h
    }),
    getRenderTarget: vi.fn(() => null),
    setRenderTarget: vi.fn(),
    clear: vi.fn(),
    setRenderDelegate: vi.fn(),
    render: vi.fn(),
    setAnimationLoop: vi.fn(),
    dispose: vi.fn()
  }
}

beforeEach(() => {
  mockDomElements.length = 0
  mockCreateRendererAdapter.mockReset()
  mockAtmosphereCtor.mockClear()
  mockPostProcessingCtor.mockClear()
  mockTilesetManagerCtor.mockClear()
  mockWebGPUAtmosphereCtor.mockClear()
  mockWebGPUPostProcessingCtor.mockClear()

  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  })
  vi.stubGlobal('document', {
    createElement: () => createFakeDomElement(1, 1),
    getElementById: () => null
  })
  vi.stubGlobal('ResizeObserver', class {
    observe = vi.fn()
    unobserve = vi.fn()
    disconnect = vi.fn()
  })
  mockCreateRendererAdapter.mockImplementation((opts?: { renderer?: { backend?: 'webgl' | 'webgpu' } }) =>
    createFakeAdapter(opts?.renderer?.backend ?? 'webgl')
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('V2 Viewer facade assembly', () => {
  it('exposes the full V2 domain tree and blocks direct construction at compile time', async () => {
    const container = createFakeDomElement(800, 600)
    // @ts-expect-error Viewer constructor is private in V2; use Viewer.create().
    const _compileCheck = () => new Viewer(container as unknown as HTMLElement)
    void _compileCheck

    const viewer = await Viewer.create(container as unknown as HTMLElement, {
      useDefaultRenderLoop: false,
      renderer: { backend: 'webgl', resolutionScale: 1.5 },
      scene: {
        globe: {
          show: true,
          opacity: 0.9,
          material: { roughness: 0.6, metalness: 0.1, useRoughnessMap: true },
          tileLoading: { errorTarget: 4, imageryResolution: 512, enableTileSplitting: false }
        },
        environment: {
          atmosphere: { show: true },
          sky: { sun: { show: false } },
          lighting: { sun: { enabled: true, intensity: 1.2 } },
          clouds: { show: true, speed: 0.002 }
        },
        overlays: [{ id: 'base', source: { type: 'xyz', url: 'https://example.test/{z}/{x}/{y}.png' } }],
        entities: {
          transparency: { mode: 'sorted' },
          items: [{ id: 'e1', position: [116, 39, 10], point: { pixelSize: 8 } }]
        },
        anchors: [{ id: 'a1', position: [116.391, 39.907, 0] }]
      },
      camera: {
        position: [116.391, 39.907, 2000],
        heading: 15,
        pitch: -45,
        roll: 0,
        allowUnderground: true,
        controls: { enabled: true, minPitch: -80, maxPitch: 60 }
      },
      effects: {
        exposure: { mode: 'manual', value: 4.5 },
        bloom: { intensity: 0.4 },
        antiAliasing: { mode: 'auto' }
      },
      resources: { baseUrl: '/project-a/', dracoDecoderPath: '/custom-draco/' },
      widgets: { timeline: false, debugPanel: false }
    })

    // V2 top-level tree
    expect(viewer.container).toBe(container)
    expect(viewer.destroyed).toBe(false)
    expect(viewer.useDefaultRenderLoop).toBe(false)
    expect(viewer.renderer.backend).toBe('webgl')
    expect(viewer.renderer.resolutionScale).toBe(1.5)
    expect(viewer.resources).toEqual({ baseUrl: '/project-a/', dracoDecoderPath: '/custom-draco/' })
    expect(Object.isFrozen(viewer.resources)).toBe(true)
    expect(viewer.widgets.timeline.show).toBe(false)
    expect(viewer.widgets.debugPanel.show).toBe(false)

    // Scene domains
    expect(viewer.scene.raw).toBeInstanceOf(THREE.Scene)
    expect(viewer.scene.globe.show).toBe(true)
    expect(viewer.scene.globe.opacity).toBe(0.9)
    expect(viewer.scene.globe.material.roughness).toBe(0.6)
    expect(viewer.scene.globe.tileLoading.errorTarget).toBe(4)
    expect(viewer.scene.globe.tileLoading.imageryResolution).toBe(512)
    expect(viewer.scene.globe.tileLoading.enableTileSplitting).toBe(false)
    expect(viewer.scene.globe.terrain.current).toBeNull()
    expect(viewer.scene.environment.sky.sun.show).toBe(false)
    expect(viewer.scene.environment.lighting.sun.intensity).toBe(1.2)
    expect(viewer.scene.environment.clouds.speed).toBe(0.002)
    expect(viewer.scene.environment.clouds.active).toBe(false)
    expect(viewer.scene.overlays.has('base')).toBe(true)
    expect(viewer.scene.tilesets.size).toBe(0)
    expect(viewer.scene.models.size).toBe(0)
    expect(viewer.scene.entities.transparency.mode).toBe('sorted')
    expect(viewer.scene.entities.has('e1')).toBe(true)
    expect(viewer.scene.instances.size).toBe(0)
    expect(viewer.scene.anchors.has('a1')).toBe(true)
    expect(viewer.scene.raw.children).toContain(viewer.scene.anchors.anchorsRoot)
    expect(typeof viewer.scene.sampleHeight).toBe('function')
    expect(typeof viewer.scene.sampleHeightMostDetailed).toBe('function')

    // Single source of truth: legacy scene.atmosphere / scene.clouds removed
    expect('atmosphere' in viewer.scene).toBe(false)
    expect('clouds' in viewer.scene).toBe(false)

    // Legacy top-level Viewer facades removed
    for (const removedKey of [
      'overlays',
      'tilesets',
      'models',
      'entities',
      'hism',
      'globe',
      'terrain',
      'controls',
      'postProcess',
      'highlighter',
      'ready',
      'flyToTarget',
      'pickCartographic',
      'sampleHeight',
      'sampleHeightMostDetailed',
      'cartographicToVector3',
      'cartographicToMatrix4'
    ]) {
      expect(removedKey in viewer).toBe(false)
    }

    // Effects isomorphic init: parameter object enables bloom automatically
    expect(viewer.effects.bloom.enabled).toBe(true)
    expect(viewer.effects.bloom.intensity).toBe(0.4)
    expect(viewer.effects.exposure.value).toBe(4.5)
    expect(viewer.effects.exposure.current).toBe(4.5)

    // Camera controls & allowUnderground
    expect(viewer.camera.controls.minPitch).toBe(-80)
    expect(viewer.camera.controls.maxPitch).toBe(60)
    expect(viewer.camera.allowUnderground).toBe(true)

    // Coordinates & pipeline & highlight
    expect(viewer.coordinates.geoToWorld([116.391, 39.907, 0])).toBeInstanceOf(THREE.Vector3)
    expect(viewer.pipeline.backend).toBe('webgl')
    expect(viewer.highlight.get()).toBeNull()

    // Anchor binding & idempotent destroy restores layers and emits destroy once
    const device = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial()
    )
    const originalMask = device.layers.mask
    viewer.scene.anchors.get('a1')!.bind(device)
    expect(device.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)

    const destroyCalls = vi.fn()
    const unsub = viewer.on('destroy', destroyCalls)
    expect(typeof unsub).toBe('function')

    const firstRenderPromise = viewer.when('firstRender')
    viewer.render(100)
    await expect(firstRenderPromise).resolves.toBeUndefined()

    viewer.destroy()
    viewer.destroy()
    expect(viewer.destroyed).toBe(true)
    expect(destroyCalls).toHaveBeenCalledOnce()
    expect(device.layers.mask).toBe(originalMask)
    expect(container.children).toHaveLength(0)

    device.geometry.dispose()
    device.material.dispose()
  })

  it('rejects duplicate initial IDs before appending canvas to container', async () => {
    const container = createFakeDomElement(800, 600)
    await expect(Viewer.create(container as unknown as HTMLElement, {
      useDefaultRenderLoop: false,
      scene: {
        entities: {
          items: [
            { id: 'dup', position: [0, 0, 0] },
            { id: 'dup', position: [1, 1, 0] }
          ]
        }
      }
    })).rejects.toThrow(/duplicate id/i)
    expect(container.children).toHaveLength(0)
  })

  it('rejects unsupported explicit capability requests and rolls back resources', async () => {
    const container = createFakeDomElement(800, 600)
    await expect(Viewer.create(container as unknown as HTMLElement, {
      useDefaultRenderLoop: false,
      renderer: { backend: 'webgl' },
      effects: { antiAliasing: { mode: 'taa' } }
    })).rejects.toBeInstanceOf(UnsupportedCapabilityError)
    expect(container.children).toHaveLength(0)

    await expect(Viewer.create(container as unknown as HTMLElement, {
      useDefaultRenderLoop: false,
      renderer: { backend: 'webgpu' },
      effects: { dithering: true }
    })).rejects.toBeInstanceOf(UnsupportedCapabilityError)
    expect(container.children).toHaveLength(0)
  })

  it('cleans up DOM and destroys resources when rendererAdapter.ready rejects', async () => {
    const initError = new Error('GPU adapter unavailable')
    const rejectedReady = Promise.reject(initError)
    void rejectedReady.catch(() => undefined)
    mockCreateRendererAdapter.mockImplementationOnce(() => createFakeAdapter('webgpu', rejectedReady))

    const container = createFakeDomElement(800, 600)
    await expect(Viewer.create(container as unknown as HTMLElement, {
      useDefaultRenderLoop: false,
      renderer: { backend: 'webgpu' }
    })).rejects.toBe(initError)
    expect(container.children).toHaveLength(0)
  })
})
