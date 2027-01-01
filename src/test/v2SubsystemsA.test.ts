import * as THREE from 'three'
import { Ellipsoid } from '3d-tiles-renderer'
import { describe, expect, it, vi } from 'vitest'
import { Clock } from '../Clock'
import { createTerrain, notifyTerrainLoadEnd, notifyTerrainLoadStart } from '../Terrain'
import { UnsupportedCapabilityError } from '../rendering/EnvironmentCapabilities'
import { createViewerRenderer } from '../rendering/ViewerRenderer'
import {
  createEffectsSettings,
  getEffectsResolvedAntiAliasingMode,
  setEffectsCurrentExposure
} from '../scene/EffectsSettings'
import {
  applyEnvironmentAtmosphere,
  applyEnvironmentClouds,
  createEnvironmentSettings,
  setEnvironmentCloudsActive,
  type ResolvedEnvironmentOptions
} from '../scene/EnvironmentSettings'
import { HeightSampler } from '../sampling/HeightSampler'
import { TilesetSamplingAdapter } from '../tiles/TilesetSamplingAdapter'
import { createCoordinates } from '../space/Coordinates'
import { buildGeoFrameMatrix } from '../space/geoFrame'
import type { ViewerControls } from '../controls/ViewerControls'
import { WidgetManager } from '../widgets/WidgetManager'
import type { TerrainOptions } from '../types'
import type { PipelineBackend } from '../types/pipeline'

function createDefaultEnvironmentState(): ResolvedEnvironmentOptions {
  return {
    atmosphere: {
      show: true,
      scattering: {
        transmittance: true,
        inscatter: true,
        intensity: 0.6,
        horizonBlend: true,
        horizonRange: [0, 0.6],
        correctAltitude: true,
        correctGeometricError: true,
        solarIrradianceScale: 1,
        rayleighScatteringScale: 1,
        mieScatteringScale: 1,
        mieExtinctionScale: 1,
        miePhaseFunctionG: 0.8,
        absorptionExtinctionScale: 1,
        groundAlbedo: 0.1
      },
      shadow: {
        radius: 3,
        sampleCount: 8
      }
    },
    sky: {
      show: true,
      sun: { show: true, angularRadius: 0.004675 },
      moon: { show: true, angularRadius: 0.0045, radianceScale: 1 },
      stars: { show: true, intensity: 1, pointSize: 1 },
      ground: { show: true }
    },
    lighting: {
      mode: 'post-process',
      albedoScale: 1,
      sun: { enabled: true, intensity: 1 },
      sky: { enabled: true, intensity: 1 },
      ambient: { enabled: true, intensity: 0.5 },
      night: {
        enabled: false,
        moonLight: true,
        ambientLight: true,
        color: 0x9bbcff,
        moonLightIntensity: 0.18,
        ambientIntensity: 0.08,
        useMoonPhase: true,
        transitionRange: [-0.08, 0.05]
      },
      photometric: {
        enabled: false,
        sunIlluminance: 111000
      }
    },
    clouds: {
      show: true,
      quality: undefined,
      coverage: 0.3,
      speed: 0.001,
      lightShafts: true,
      layer: { altitude: 1500, height: 650 },
      look: { detail: true, turbulence: true, haze: true },
      shadow: { quality: 'medium' }
    }
  }
}

describe('Coordinates facade', () => {
  const ellipsoid = new Ellipsoid(6378137, 6378137, 6356752.314245)

  it('converts geo/world coordinates, requires height, and reuses out objects', () => {
    const worldToScreen = vi.fn(() => ({ x: 10, y: 20 }))
    const geoToScreen = vi.fn(() => null)
    const coordinates = createCoordinates({
      getEllipsoid: () => ellipsoid,
      worldToScreen,
      geoToScreen
    })

    expect(() =>
      coordinates.geoToWorld([116.391, 39.907] as unknown as [number, number, number])
    ).toThrow()

    const outWorld = new THREE.Vector3()
    const returnedWorld = coordinates.geoToWorld([116.391, 39.907, 50], outWorld)
    expect(returnedWorld).toBe(outWorld)

    const roundTrip = coordinates.worldToGeo(outWorld)
    expect(roundTrip.longitude).toBeCloseTo(116.391, 5)
    expect(roundTrip.latitude).toBeCloseTo(39.907, 5)
    expect(roundTrip.height).toBeCloseTo(50, 3)

    expect(coordinates.worldToScreen(outWorld)).toEqual({ x: 10, y: 20 })
    expect(coordinates.geoToScreen([116.391, 39.907, 50])).toBeNull()
  })

  it('builds local-to-world matrix matching D2 right-handed frame (+X east, +Y up, -Z north)', () => {
    const coordinates = createCoordinates({
      getEllipsoid: () => ellipsoid,
      worldToScreen: () => null,
      geoToScreen: () => null
    })

    const outMat = new THREE.Matrix4()
    const returnedMat = coordinates.getLocalToWorldMatrix(
      [116.391, 39.907, 0],
      { heading: 15, pitch: 5, roll: -2 },
      outMat
    )
    expect(returnedMat).toBe(outMat)

    const expected = buildGeoFrameMatrix(ellipsoid, {
      position: [116.391, 39.907, 0],
      heading: 15,
      pitch: 5,
      roll: -2
    })
    for (let i = 0; i < 16; i += 1) {
      expect(outMat.elements[i]).toBeCloseTo(expected.elements[i], 6)
    }

    // At equator / prime meridian zero attitude: +X East (+Y ECEF), +Y Up (+X ECEF), -Z North (+Z ECEF)
    const zeroMat = coordinates.getLocalToWorldMatrix([0, 0, 0])
    const xAxis = new THREE.Vector3().setFromMatrixColumn(zeroMat, 0)
    const yAxis = new THREE.Vector3().setFromMatrixColumn(zeroMat, 1)
    const zAxis = new THREE.Vector3().setFromMatrixColumn(zeroMat, 2)
    expect(xAxis.distanceTo(new THREE.Vector3(0, 1, 0))).toBeLessThan(1e-6)
    expect(yAxis.distanceTo(new THREE.Vector3(1, 0, 0))).toBeLessThan(1e-6)
    expect(zAxis.distanceTo(new THREE.Vector3(0, 0, -1))).toBeLessThan(1e-6)
  })
})

describe('EnvironmentSettings facade', () => {
  it('exposes peer subdomains, normalizes values, and separates clouds.show from clouds.active', () => {
    const applyAtmosphereState = vi.fn()
    const applyCloudsState = vi.fn()
    const onEffectsChange = vi.fn()
    const onSurfaceMaterialModeChange = vi.fn()
    let backend: PipelineBackend = 'webgl'

    const env = createEnvironmentSettings(createDefaultEnvironmentState(), {
      getBackend: () => backend,
      applyAtmosphereState,
      applyCloudsState,
      onEffectsChange,
      onSurfaceMaterialModeChange
    })

    // Normalizes invalid/out-of-range inputs identically to AtmosphereSettings / CloudSettings
    env.atmosphere.scattering.intensity = 99
    expect(env.atmosphere.scattering.intensity).toBe(1)
    env.clouds.coverage = -2
    expect(env.clouds.coverage).toBe(0)
    env.clouds.speed = -0.5
    expect(env.clouds.speed).toBe(0)

    // Updating clouds.active via internal WeakMap hook never mutates user intent clouds.show
    expect(env.clouds.show).toBe(true)
    expect(env.clouds.active).toBe(false)
    setEnvironmentCloudsActive(env, true)
    expect(env.clouds.active).toBe(true)
    setEnvironmentCloudsActive(env, false)
    expect(env.clouds.show).toBe(true)
    expect(env.clouds.active).toBe(false)

    // Package-internal apply hooks sync underlying state without exposing public apply()
    expect('apply' in env).toBe(false)
    applyAtmosphereState.mockClear()
    applyCloudsState.mockClear()
    applyEnvironmentAtmosphere(env)
    applyEnvironmentClouds(env)
    expect(applyAtmosphereState).toHaveBeenCalledTimes(1)
    expect(applyCloudsState).toHaveBeenCalledTimes(1)

    // Lighting mode change notifies effects and surface material mode
    env.lighting.mode = 'light-source'
    expect(onSurfaceMaterialModeChange).toHaveBeenCalledTimes(1)

    // Turning sky.sun.show off hides sun disc without disabling lighting.sun.enabled
    env.sky.sun.show = false
    expect(env.lighting.sun.enabled).toBe(true)
    expect(applyAtmosphereState).toHaveBeenLastCalledWith(
      expect.objectContaining({ sun: false, sunLight: true })
    )

    // WebGPU rejects explicit clouds.show = true and preserves previous state
    env.clouds.show = false
    backend = 'webgpu'
    expect(() => {
      env.clouds.show = true
    }).toThrow(UnsupportedCapabilityError)
    expect(env.clouds.show).toBe(false)
  })
})

describe('EffectsSettings facade', () => {
  it('applies V2 default values and optional effect resolution rules', () => {
    const defaults = createEffectsSettings({}, { getBackend: () => 'webgl' })
    expect(defaults.toneMapping.enabled).toBe(true)
    expect(defaults.toneMapping.mode).toBe('agx')
    expect(defaults.exposure.mode).toBe('manual')
    expect(defaults.exposure.value).toBe(5)
    expect(defaults.exposure.current).toBe(5)
    expect(defaults.bloom.enabled).toBe(false)
    expect(defaults.lensFlare.enabled).toBe(true)
    expect(defaults.antiAliasing.mode).toBe('auto')
    expect(defaults.dithering.enabled).toBe(false)
    expect(getEffectsResolvedAntiAliasingMode(defaults)).toBe('smaa')

    // Object enables effect unless enabled: false is explicit
    const objEnabled = createEffectsSettings(
      { bloom: { intensity: 0.5 }, lensFlare: { enabled: false, intensity: 0.02 } },
      { getBackend: () => 'webgl' }
    )
    expect(objEnabled.bloom.enabled).toBe(true)
    expect(objEnabled.bloom.intensity).toBe(0.5)
    expect(objEnabled.lensFlare.enabled).toBe(false)
    expect(objEnabled.lensFlare.intensity).toBe(0.02)

    // Writing params at runtime never auto-enables bloom
    objEnabled.bloom.enabled = false
    objEnabled.bloom.intensity = 1.2
    expect(objEnabled.bloom.enabled).toBe(false)
    expect(objEnabled.bloom.intensity).toBe(1.2)
  })

  it('keeps manual exposure preset intact across auto exposure mode switches', () => {
    const effects = createEffectsSettings(
      { exposure: { mode: 'manual', value: 6.5 } },
      { getBackend: () => 'webgl' }
    )
    effects.exposure.mode = 'auto'
    setEffectsCurrentExposure(effects, 9.2)
    expect(effects.exposure.value).toBe(6.5)
    expect(effects.exposure.current).toBe(9.2)

    effects.exposure.mode = 'manual'
    expect(effects.exposure.value).toBe(6.5)
    expect(effects.exposure.current).toBe(6.5)
  })

  it('rejects unsupported backend capabilities and leaves state unchanged', () => {
    expect(() =>
      createEffectsSettings({ antiAliasing: { mode: 'taa' } }, { getBackend: () => 'webgl' })
    ).toThrow(UnsupportedCapabilityError)
    expect(() =>
      createEffectsSettings({ dithering: true }, { getBackend: () => 'webgpu' })
    ).toThrow(UnsupportedCapabilityError)

    const webgl = createEffectsSettings({}, { getBackend: () => 'webgl' })
    expect(() => {
      webgl.antiAliasing.mode = 'taa'
    }).toThrow(UnsupportedCapabilityError)
    expect(webgl.antiAliasing.mode).toBe('auto')

    const webgpu = createEffectsSettings({}, { getBackend: () => 'webgpu' })
    expect(getEffectsResolvedAntiAliasingMode(webgpu)).toBe('none')
    expect(() => {
      webgpu.antiAliasing.mode = 'smaa'
    }).toThrow(UnsupportedCapabilityError)
    expect(webgpu.antiAliasing.mode).toBe('auto')
    expect(() => {
      webgpu.dithering.enabled = true
    }).toThrow(UnsupportedCapabilityError)
    expect(webgpu.dithering.enabled).toBe(false)
  })
})

describe('Clock and Terrain D4 event contracts', () => {
  it('supports idempotent unsubscribe, once, off returning void, and AbortSignal on Clock', () => {
    const clock = new Clock({ shouldAnimate: true, currentTime: 0 })
    const controller = new AbortController()
    const calls: string[] = []

    const unsubOn = clock.on('tick', () => calls.push('on'))
    const unsubOnce = clock.once('tick', () => calls.push('once'))
    clock.on('tick', () => calls.push('signal'), { signal: controller.signal })

    clock.tick(1)
    expect(calls).toEqual(['on', 'once', 'signal'])

    calls.length = 0
    controller.abort()
    unsubOn()
    unsubOn() // idempotent
    unsubOnce()
    clock.tick(1)
    expect(calls).toEqual([])

    const offListener = () => calls.push('off')
    clock.on('change', offListener)
    const offReturn = clock.off('change', offListener)
    expect(offReturn).toBeUndefined()
    clock.multiplier = 3
    expect(calls).toEqual([])
  })

  it('returns null for Terrain.current when unset and supports D4 event subscriptions', () => {
    let options: TerrainOptions | null = null
    const terrain = createTerrain({
      getOptions: () => options,
      apply: (next) => {
        options = next
      },
      isLoading: () => false,
      isLoaded: () => options !== null,
      getLoadProgress: () => (options ? 1 : 0)
    })

    expect(terrain.current).toBeNull()

    const events: string[] = []
    const controller = new AbortController()
    const unsub = terrain.on('loadstart', () => events.push('start'))
    terrain.once('loadend', () => events.push('end-once'))
    terrain.on('loadend', () => events.push('end-signal'), { signal: controller.signal })

    notifyTerrainLoadStart(terrain)
    notifyTerrainLoadEnd(terrain)
    expect(events).toEqual(['start', 'end-once', 'end-signal'])

    events.length = 0
    controller.abort()
    unsub()
    unsub()
    notifyTerrainLoadStart(terrain)
    notifyTerrainLoadEnd(terrain)
    expect(events).toEqual([])
  })
})

describe('HeightSampler D4 null contract', () => {
  it('returns null on miss and keeps height 0 as a valid numeric result', async () => {
    const ellipsoid = {
      getCartographicToPosition: (_lat: number, _lon: number, _h: number, target: THREE.Vector3) =>
        target.set(1, 0, 0),
      getCartographicToNormal: (_lat: number, _lon: number, target: THREE.Vector3) =>
        target.set(1, 0, 0)
    }
    const surfaceTileset = {
      ellipsoid,
      group: { visible: true, matrixWorld: new THREE.Matrix4(), updateMatrixWorld: vi.fn() },
      raycast: vi.fn()
    }
    const sampler = new HeightSampler({
      terrainOptions: undefined,
      terrainTileset: null,
      loadedSceneTilesets: [],
      loadedSceneTilesetEntries: [],
      tileset: surfaceTileset,
      surfaceTileset,
      createSceneRegionHeightSamplingTilesets: () => [],
      createHeightSamplingTilesets: () => [],
      disposeHeightSamplingTilesets: () => {}
    } as never)

    expect(sampler.sampleHeight([116, 39])).toBeNull()
    expect(sampler.sampleHeight([[116, 39], [117, 40]])).toEqual([null, null])

    const spy = vi.spyOn(TilesetSamplingAdapter.prototype, 'sampleHeight')
      .mockReturnValueOnce({ height: 0, distance: 10 } as never)
      .mockReturnValueOnce(null)

    expect(sampler.sampleHeight([116, 39])).toBe(0)
    expect(sampler.sampleHeight([117, 40])).toBeNull()

    spy.mockRestore()
    const detailed = await sampler.sampleHeightMostDetailed([116, 39])
    expect(detailed).toBeNull()
    const detailedBatch = await sampler.sampleHeightMostDetailed([[116, 39], [117, 40]])
    expect(detailedBatch).toEqual([null, null])
  })
})

describe('ViewerRenderer, ViewerControls, and WidgetManager facades', () => {
  it('exposes readonly backend, transparent, antialias, and samples on ViewerRenderer', () => {
    const renderer = createViewerRenderer(
      {
        type: 'webgpu',
        transparent: true,
        antialias: true,
        samples: 4,
        renderer: {} as never,
        supportsWebGLEffects: false,
        ready: Promise.resolve(),
        hasInitialized: () => true,
        setPixelRatio: vi.fn(),
        getSize: vi.fn(),
        setSize: vi.fn(),
        getRenderTarget: vi.fn(),
        setRenderTarget: vi.fn(),
        clear: vi.fn(),
        setRenderDelegate: vi.fn(),
        render: vi.fn(),
        setAnimationLoop: vi.fn(),
        dispose: vi.fn()
      },
      { getResolutionScale: () => 1.5, setResolutionScale: vi.fn() }
    )

    expect(renderer.backend).toBe('webgpu')
    expect(renderer.transparent).toBe(true)
    expect(renderer.antialias).toBe(true)
    expect(renderer.samples).toBe(4)
    expect(renderer.resolutionScale).toBe(1.5)
  })

  it('includes minPitch and maxPitch on ViewerControls type', () => {
    const controls = {
      enabled: true,
      enableDamping: true,
      dampingFactor: 0.1,
      adjustHeight: true,
      minDistance: 1,
      maxDistance: 1000,
      minAltitude: 0,
      maxAltitude: Math.PI,
      minPitch: -90,
      maxPitch: 60,
      rotationSpeed: 1,
      zoomSpeed: 1
    } satisfies Partial<ViewerControls>

    expect(controls.minPitch).toBe(-90)
    expect(controls.maxPitch).toBe(60)
  })

  it('exposes dynamic timeline and debugPanel facades with lazy mounting', () => {
    const widgets = new WidgetManager({} as never, { debugPanel: false, timeline: false })
    expect(widgets.debugPanel.show).toBe(false)
    expect(widgets.timeline.show).toBe(false)

    // Toggling before mount only records intent without throwing
    widgets.debugPanel.show = true
    expect(widgets.debugPanel.show).toBe(true)
    widgets.debugPanel.show = false
    expect(widgets.debugPanel.show).toBe(false)
    widgets.dispose()
  })
})
