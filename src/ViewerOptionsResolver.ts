import { DEFAULT_CAMERA } from './constants'
import { readLonLatHeight } from './lonlat'
import type { ClockOptions } from './Clock'
import type { SurfaceMaterialOptions } from './materials/materialMode'
import type { ModelMaterialMode } from './models/GltfModelLayer'
import type { ResolvedSceneOptions } from './Scene'
import type { ResolvedEnvironmentOptions } from './scene/EnvironmentSettings'
import type { ResolvedHighlightOptions, ResolvedPostProcessOptions } from './scene/SceneOptions'
import { sceneValueNormalizers } from './scene/SceneValueNormalization'
import { assertEnvironmentCapability } from './rendering/EnvironmentCapabilities'
import type { PipelineBackend } from './types/pipeline'
import type { LonLatHeight } from './types/spatial'
import type {
  AtmosphereLightingMode,
  EnvironmentLightSourceOptions,
  EnvironmentOptions,
  EnvironmentSkyMoonOptions,
  EnvironmentSkySunOptions,
  SurfaceMaterialMode,
  ViewerAtmospherePhotometricOptions,
  ViewerAtmosphereStarsOptions,
  ViewerAutoExposureOptions,
  ViewerBloomOptions,
  ViewerHighlightOptions,
  ViewerLensFlareOptions,
  ViewerOptions,
  ViewerPostProcessOptions,
  ViewerPostProcessStageOptions,
  ViewerSceneOptions,
  ViewerSurfaceMaterialOptions,
  ViewerToneMappingOptions
} from './types'

export type ResolvedSurfaceMaterialMode = Exclude<SurfaceMaterialMode, 'auto'>
export type SceneTilesetMaterialMode = 'basic' | 'standard'

export function resolveViewerClockOptions(options: ViewerOptions): ClockOptions {
  return {
    ...options.clock,
    shouldAnimate:
      options.clock?.shouldAnimate ?? Boolean(options.widgets?.timeline)
  }
}

export function resolveViewerCameraOptions(options: ViewerOptions['camera']) {
  return {
    position: options?.position
      ? readLonLatHeight(options.position)
      : { ...DEFAULT_CAMERA.destination } satisfies LonLatHeight,
    heading: options?.heading ?? DEFAULT_CAMERA.orientation.heading,
    pitch: options?.pitch ?? DEFAULT_CAMERA.orientation.pitch,
    roll: options?.roll ?? DEFAULT_CAMERA.orientation.roll,
    projection: {
      fov: options?.projection?.fov ?? DEFAULT_CAMERA.projection.fov,
      near: options?.projection?.near ?? DEFAULT_CAMERA.projection.near,
      far: options?.projection?.far ?? DEFAULT_CAMERA.projection.far
    },
    controls: {
      enabled: options?.controls?.enabled ?? true,
      enableDamping: options?.controls?.enableDamping ?? true,
      dampingFactor: options?.controls?.dampingFactor,
      minDistance: options?.controls?.minDistance,
      maxDistance: options?.controls?.maxDistance,
      minPitch: options?.controls?.minPitch,
      maxPitch: options?.controls?.maxPitch,
      rotationSpeed: options?.controls?.rotationSpeed,
      zoomSpeed: options?.controls?.zoomSpeed
    },
    allowUnderground: options?.allowUnderground ?? false
  }
}

export function resolveViewerEnvironmentOptions(
  options: EnvironmentOptions | undefined,
  backend?: PipelineBackend
): ResolvedEnvironmentOptions {
  const normalize = sceneValueNormalizers
  const atmosphereShow = options?.atmosphere?.show ?? true
  const cloudsShowExplicit = options?.clouds?.show

  if (backend) {
    assertEnvironmentCapability(backend, 'atmosphere', options?.atmosphere?.show)
    assertEnvironmentCapability(backend, 'clouds', cloudsShowExplicit)
  }

  const sunSky = resolveSkySunOptions(options?.sky?.sun)
  const moonSky = resolveSkyMoonOptions(options?.sky?.moon)
  const stars = resolveStarsOptions(options?.sky?.stars)
  const groundShow =
    typeof options?.sky?.ground === 'boolean'
      ? options.sky.ground
      : options?.sky?.ground?.show ?? true

  const sunLighting = resolveLightSourceOptions(options?.lighting?.sun, true, 1)
  const skyLighting = resolveLightSourceOptions(options?.lighting?.sky, true, 1)
  const ambientLighting = resolveLightSourceOptions(options?.lighting?.ambient, true, 0.5)

  return {
    atmosphere: {
      show: atmosphereShow,
      scattering: {
        transmittance: options?.atmosphere?.scattering?.transmittance ?? true,
        inscatter: options?.atmosphere?.scattering?.inscatter ?? true,
        intensity: normalize.inscatterIntensity(
          options?.atmosphere?.scattering?.intensity ?? 0.6
        ),
        horizonBlend: options?.atmosphere?.scattering?.horizonBlend ?? true,
        horizonRange: normalize.inscatterHorizonRange(
          options?.atmosphere?.scattering?.horizonRange ?? [0, 0.6]
        ),
        correctAltitude: options?.atmosphere?.scattering?.correctAltitude ?? true,
        correctGeometricError: options?.atmosphere?.scattering?.correctGeometricError ?? true,
        solarIrradianceScale: normalize.solarIrradianceScale(
          options?.atmosphere?.scattering?.solarIrradianceScale ?? 1
        ),
        rayleighScatteringScale: normalize.rayleighScatteringScale(
          options?.atmosphere?.scattering?.rayleighScatteringScale ?? 1
        ),
        mieScatteringScale: normalize.mieScatteringScale(
          options?.atmosphere?.scattering?.mieScatteringScale ?? 1
        ),
        mieExtinctionScale: normalize.mieExtinctionScale(
          options?.atmosphere?.scattering?.mieExtinctionScale ?? 1
        ),
        miePhaseFunctionG: normalize.miePhaseFunctionG(
          options?.atmosphere?.scattering?.miePhaseFunctionG ?? 0.8
        ),
        absorptionExtinctionScale: normalize.absorptionExtinctionScale(
          options?.atmosphere?.scattering?.absorptionExtinctionScale ?? 1
        ),
        groundAlbedo: normalize.groundAlbedo(
          options?.atmosphere?.scattering?.groundAlbedo ?? 0.1
        )
      },
      shadow: {
        radius: normalize.shadowRadius(options?.atmosphere?.shadow?.radius ?? 3),
        sampleCount: normalize.shadowSampleCount(
          options?.atmosphere?.shadow?.sampleCount ?? 8
        )
      }
    },
    sky: {
      show: options?.sky?.show ?? true,
      sun: sunSky,
      moon: moonSky,
      stars,
      ground: { show: groundShow }
    },
    lighting: {
      mode: options?.lighting?.mode ?? 'post-process',
      albedoScale: normalize.albedoScale(options?.lighting?.albedoScale ?? 1),
      sun: {
        enabled: sunLighting.enabled,
        intensity: normalize.sunLightIntensity(sunLighting.intensity)
      },
      sky: {
        enabled: skyLighting.enabled,
        intensity: normalize.skyLightIntensity(skyLighting.intensity)
      },
      ambient: {
        enabled: ambientLighting.enabled,
        intensity: normalize.fallbackAmbientLightIntensity(ambientLighting.intensity)
      },
      night: {
        enabled: options?.lighting?.night?.enabled ?? false,
        moonLight: options?.lighting?.night?.moonLight ?? true,
        ambientLight: options?.lighting?.night?.ambientLight ?? true,
        color: options?.lighting?.night?.color ?? 0x9bbcff,
        moonLightIntensity: normalize.moonLightIntensity(
          options?.lighting?.night?.moonLightIntensity ?? 0.18
        ),
        ambientIntensity: normalize.nightAmbientIntensity(
          options?.lighting?.night?.ambientIntensity ?? 0.08
        ),
        useMoonPhase: options?.lighting?.night?.useMoonPhase ?? true,
        transitionRange: normalize.nightTransitionRange(
          options?.lighting?.night?.transitionRange ?? [-0.08, 0.05]
        )
      },
      photometric: resolvePhotometricOptions(options?.lighting?.photometric)
    },
    clouds: {
      show: cloudsShowExplicit ?? (backend === 'webgpu' ? false : true),
      quality: options?.clouds?.quality,
      lightShafts: options?.clouds?.lightShafts ?? true,
      coverage: normalize.cloudCoverage(options?.clouds?.coverage ?? 0.3),
      speed: normalize.cloudSpeed(options?.clouds?.speed ?? 0.001),
      layer: {
        altitude: normalize.cloudLayerAltitude(options?.clouds?.layer?.altitude ?? 1500),
        height: normalize.cloudLayerHeight(options?.clouds?.layer?.height ?? 650)
      },
      look: {
        detail: options?.clouds?.look?.detail ?? true,
        turbulence: options?.clouds?.look?.turbulence ?? true,
        haze: options?.clouds?.look?.haze ?? true
      },
      shadow: {
        quality: normalize.cloudShadowQuality(options?.clouds?.shadow?.quality)
      }
    }
  }
}

export function resolveViewerResolutionScale(options: ViewerOptions) {
  return options.renderer?.resolutionScale ?? Math.min(window.devicePixelRatio, 2)
}

export function resolveViewerSceneOptions(options: ViewerSceneOptions | undefined): ResolvedSceneOptions {
  const atmosphereLightingMode = options?.atmosphere?.lighting?.mode ?? 'post-process'
  const normalize = sceneValueNormalizers
  const stars = resolveStarsOptions(options?.atmosphere?.sky?.stars)

  return {
    atmosphere: {
      show: options?.atmosphere?.show ?? true,
      lighting: {
        mode: atmosphereLightingMode,
        sunLight: options?.atmosphere?.lighting?.sunLight ?? true,
        skyLight: options?.atmosphere?.lighting?.skyLight ?? true,
        sunLightIntensity: normalize.sunLightIntensity(
          options?.atmosphere?.lighting?.sunLightIntensity ?? 1
        ),
        skyLightIntensity: normalize.skyLightIntensity(
          options?.atmosphere?.lighting?.skyLightIntensity ?? 1
        ),
        albedoScale: normalize.albedoScale(options?.atmosphere?.lighting?.albedoScale ?? 1),
        photometric: resolvePhotometricOptions(options?.atmosphere?.lighting?.photometric)
      },
      night: {
        enabled: options?.atmosphere?.night?.enabled ?? false,
        moonLight: options?.atmosphere?.night?.moonLight ?? true,
        ambientLight: options?.atmosphere?.night?.ambientLight ?? true,
        color: options?.atmosphere?.night?.color ?? 0x9bbcff,
        moonLightIntensity: normalize.moonLightIntensity(
          options?.atmosphere?.night?.moonLightIntensity ?? 0.18
        ),
        ambientIntensity: normalize.nightAmbientIntensity(
          options?.atmosphere?.night?.ambientIntensity ?? 0.08
        ),
        useMoonPhase: options?.atmosphere?.night?.useMoonPhase ?? true,
        transitionRange: normalize.nightTransitionRange(
          options?.atmosphere?.night?.transitionRange ?? [-0.08, 0.05]
        )
      },
      scattering: {
        transmittance: options?.atmosphere?.scattering?.transmittance ?? true,
        inscatter: options?.atmosphere?.scattering?.inscatter ?? true,
        intensity: normalize.inscatterIntensity(
          options?.atmosphere?.scattering?.intensity ?? 0.6
        ),
        horizonBlend: options?.atmosphere?.scattering?.horizonBlend ?? true,
        horizonRange: normalize.inscatterHorizonRange(
          options?.atmosphere?.scattering?.horizonRange ?? [0, 0.6]
        ),
        correctAltitude: options?.atmosphere?.scattering?.correctAltitude ?? true,
        correctGeometricError: options?.atmosphere?.scattering?.correctGeometricError ?? true,
        solarIrradianceScale: normalize.solarIrradianceScale(
          options?.atmosphere?.scattering?.solarIrradianceScale ?? 1
        ),
        rayleighScatteringScale: normalize.rayleighScatteringScale(
          options?.atmosphere?.scattering?.rayleighScatteringScale ?? 1
        ),
        mieScatteringScale: normalize.mieScatteringScale(
          options?.atmosphere?.scattering?.mieScatteringScale ?? 1
        ),
        mieExtinctionScale: normalize.mieExtinctionScale(
          options?.atmosphere?.scattering?.mieExtinctionScale ?? 1
        ),
        miePhaseFunctionG: normalize.miePhaseFunctionG(
          options?.atmosphere?.scattering?.miePhaseFunctionG ?? 0.8
        ),
        absorptionExtinctionScale: normalize.absorptionExtinctionScale(
          options?.atmosphere?.scattering?.absorptionExtinctionScale ?? 1
        ),
        groundAlbedo: normalize.groundAlbedo(
          options?.atmosphere?.scattering?.groundAlbedo ?? 0.1
        )
      },
      sky: {
        stars,
        sun: options?.atmosphere?.sky?.sun ?? true,
        moon: options?.atmosphere?.sky?.moon ?? true,
        ground: options?.atmosphere?.sky?.ground ?? true,
        sunAngularRadius: normalize.sunAngularRadius(
          options?.atmosphere?.sky?.sunAngularRadius ?? 0.004675
        ),
        moonAngularRadius: normalize.moonAngularRadius(
          options?.atmosphere?.sky?.moonAngularRadius ?? 0.0045
        ),
        lunarRadianceScale: normalize.lunarRadianceScale(
          options?.atmosphere?.sky?.lunarRadianceScale ?? 1
        )
      },
      shadow: {
        radius: normalize.shadowRadius(options?.atmosphere?.shadow?.radius ?? 3),
        sampleCount: normalize.shadowSampleCount(
          options?.atmosphere?.shadow?.sampleCount ?? 8
        )
      },
      fallbackAmbientLight: {
        enabled: options?.atmosphere?.fallbackAmbientLight?.enabled ?? true,
        intensity: normalize.fallbackAmbientLightIntensity(
          options?.atmosphere?.fallbackAmbientLight?.intensity ?? 0.5
        )
      }
    },
    clouds: {
      show: options?.clouds?.show ?? true,
      quality: options?.clouds?.quality,
      lightShafts: options?.clouds?.lightShafts ?? true,
      coverage: normalize.cloudCoverage(options?.clouds?.coverage ?? 0.3),
      speed: normalize.cloudSpeed(options?.clouds?.speed ?? 0.001),
      layer: {
        altitude: normalize.cloudLayerAltitude(options?.clouds?.layer?.altitude ?? 1500),
        height: normalize.cloudLayerHeight(options?.clouds?.layer?.height ?? 650)
      },
      look: {
        detail: options?.clouds?.look?.detail ?? true,
        turbulence: options?.clouds?.look?.turbulence ?? true,
        haze: options?.clouds?.look?.haze ?? true
      },
      shadow: {
        quality: normalize.cloudShadowQuality(options?.clouds?.shadow?.quality)
      }
    },
    entities: {
      transparency: {
        mode: options?.entities?.transparency?.mode ?? 'auto'
      }
    }
  }
}

export function resolveViewerPostProcessOptions(
  options: ViewerPostProcessOptions | undefined
): ResolvedPostProcessOptions {
  return {
    bloom: resolveBloomOptions(options?.bloom),
    lensFlare: resolveLensFlareOptions(options?.lensFlare),
    smaa: resolvePostProcessStageOptions(options?.smaa, true),
    taa: resolvePostProcessStageOptions(options?.taa, false),
    dithering: resolvePostProcessStageOptions(options?.dithering, false),
    autoExposure: resolveAutoExposureOptions(options?.autoExposure),
    toneMapping: resolveToneMappingOptions(options?.toneMapping)
  }
}

export function resolveViewerHighlightOptions(
  options: ViewerHighlightOptions | undefined
): ResolvedHighlightOptions {
  return {
    outline: {
      enabled: options?.outline?.enabled ?? true,
      color: options?.outline?.color ?? '#7cff5b',
      hiddenColor:
        options?.outline?.hiddenColor ??
        options?.outline?.color ??
        '#7cff5b',
      edgeStrength: options?.outline?.edgeStrength ?? 1.5,
      xray: options?.outline?.xray ?? true
    },
    overlay: {
      enabled: options?.overlay?.enabled ?? true,
      color: options?.overlay?.color ?? '#7cff5b',
      opacity: options?.overlay?.opacity ?? 0.55,
      hoverColor: options?.overlay?.hoverColor ?? '#38bdf8',
      hoverOpacity: options?.overlay?.hoverOpacity ?? 0.42
    }
  }
}

export function resolveSurfaceMaterialMode(
  surfaceMaterialMode: SurfaceMaterialMode,
  atmosphereLightingMode: AtmosphereLightingMode
): ResolvedSurfaceMaterialMode {
  if (surfaceMaterialMode !== 'auto') return surfaceMaterialMode
  return atmosphereLightingMode === 'light-source' ? 'standard' : 'basic'
}

export function resolveSurfaceMaterialOptions(
  options: ViewerSurfaceMaterialOptions | undefined
): SurfaceMaterialOptions {
  return {
    roughness: clamp01(options?.roughness, 1),
    metalness: clamp01(options?.metalness, 0),
    useRoughnessMap: options?.useRoughnessMap ?? false
  }
}

export function resolveSceneContentMaterialMode(
  atmosphereLightingMode: AtmosphereLightingMode
): SceneTilesetMaterialMode {
  return atmosphereLightingMode === 'post-process' ? 'basic' : 'standard'
}

export function resolveModelMaterialMode(atmosphereLightingMode: AtmosphereLightingMode): ModelMaterialMode {
  return atmosphereLightingMode === 'post-process' ? 'basic' : 'standard'
}

function resolveSkySunOptions(
  options: boolean | EnvironmentSkySunOptions | undefined
): ResolvedEnvironmentOptions['sky']['sun'] {
  const normalize = sceneValueNormalizers
  if (typeof options === 'boolean') {
    return { show: options, angularRadius: normalize.sunAngularRadius(0.004675) }
  }
  return {
    show: options?.show ?? true,
    angularRadius: normalize.sunAngularRadius(options?.angularRadius ?? 0.004675)
  }
}

function resolveSkyMoonOptions(
  options: boolean | EnvironmentSkyMoonOptions | undefined
): ResolvedEnvironmentOptions['sky']['moon'] {
  const normalize = sceneValueNormalizers
  if (typeof options === 'boolean') {
    return {
      show: options,
      angularRadius: normalize.moonAngularRadius(0.0045),
      radianceScale: normalize.lunarRadianceScale(1)
    }
  }
  return {
    show: options?.show ?? true,
    angularRadius: normalize.moonAngularRadius(options?.angularRadius ?? 0.0045),
    radianceScale: normalize.lunarRadianceScale(options?.radianceScale ?? 1)
  }
}

function resolveLightSourceOptions(
  options: boolean | EnvironmentLightSourceOptions | undefined,
  defaultEnabled: boolean,
  defaultIntensity: number
): { enabled: boolean; intensity: number } {
  if (typeof options === 'boolean') {
    return { enabled: options, intensity: defaultIntensity }
  }
  return {
    enabled: options?.enabled ?? defaultEnabled,
    intensity: options?.intensity ?? defaultIntensity
  }
}

function resolveStarsOptions(
  options: boolean | ViewerAtmosphereStarsOptions | undefined
): ResolvedSceneOptions['atmosphere']['sky']['stars'] {
  const normalize = sceneValueNormalizers
  if (typeof options === 'boolean') {
    return {
      show: options,
      intensity: normalize.starsIntensity(1),
      pointSize: normalize.starsPointSize(1)
    }
  }

  return {
    show: options?.show ?? true,
    intensity: normalize.starsIntensity(options?.intensity ?? 1),
    pointSize: normalize.starsPointSize(options?.pointSize ?? 1)
  }
}

function resolvePostProcessStageOptions(
  options: boolean | ViewerPostProcessStageOptions | undefined,
  defaultEnabled: boolean
): { enabled: boolean } {
  if (typeof options === 'boolean') return { enabled: options }
  return { enabled: options?.enabled ?? defaultEnabled }
}

function resolveBloomOptions(
  options: boolean | ViewerBloomOptions | undefined
): ResolvedPostProcessOptions['bloom'] {
  const values = typeof options === 'boolean' || options === undefined ? {} : options
  return {
    enabled: typeof options === 'boolean' ? options : options?.enabled ?? false,
    intensity: sceneValueNormalizers.bloomIntensity(values.intensity ?? 1),
    luminanceThreshold: sceneValueNormalizers.bloomLuminanceThreshold(
      values.luminanceThreshold ?? 1
    ),
    luminanceSmoothing: sceneValueNormalizers.bloomLuminanceSmoothing(
      values.luminanceSmoothing ?? 0.03
    ),
    radius: sceneValueNormalizers.bloomRadius(values.radius ?? 0.85)
  }
}

function resolveLensFlareOptions(
  options: boolean | ViewerLensFlareOptions | undefined
): ResolvedPostProcessOptions['lensFlare'] {
  const normalize = sceneValueNormalizers
  if (typeof options === 'boolean' || options === undefined) {
    return {
      enabled: options ?? true,
      intensity: normalize.lensFlareIntensity(0.005),
      threshold: {
        level: normalize.lensFlareThresholdLevel(10),
        range: normalize.lensFlareThresholdRange(1)
      },
      quality: 'medium'
    }
  }

  const quality = normalize.lensFlareQuality(options.quality)
  return {
    enabled: options.enabled ?? true,
    intensity: normalize.lensFlareIntensity(options.intensity ?? 0.005),
    threshold: {
      level: normalize.lensFlareThresholdLevel(options.threshold?.level ?? 10),
      range: normalize.lensFlareThresholdRange(options.threshold?.range ?? 1)
    },
    quality
  }
}

function resolvePhotometricOptions(
  options: boolean | ViewerAtmospherePhotometricOptions | undefined
): ResolvedSceneOptions['atmosphere']['lighting']['photometric'] {
  const values = typeof options === 'boolean' || options === undefined ? {} : options
  return {
    enabled: typeof options === 'boolean' ? options : options?.enabled ?? false,
    sunIlluminance: sceneValueNormalizers.sunIlluminance(values.sunIlluminance ?? 111000)
  }
}

function resolveAutoExposureOptions(
  options: boolean | ViewerAutoExposureOptions | undefined
): ResolvedPostProcessOptions['autoExposure'] {
  const values = typeof options === 'boolean' || options === undefined ? {} : options
  const min = sceneValueNormalizers.autoExposureMin(values.min ?? 2)
  const max = sceneValueNormalizers.autoExposureMax(values.max ?? 10)
  return {
    enabled: typeof options === 'boolean' ? options : options?.enabled ?? false,
    min: Math.min(min, max),
    max: Math.max(min, max),
    speed: sceneValueNormalizers.autoExposureSpeed(values.speed ?? 1.5)
  }
}

function resolveToneMappingOptions(
  options: boolean | ViewerToneMappingOptions | undefined
): ResolvedPostProcessOptions['toneMapping'] {
  const values = typeof options === 'boolean' || options === undefined ? {} : options
  return {
    enabled: typeof options === 'boolean' ? options : options?.enabled ?? true,
    mode: sceneValueNormalizers.toneMappingMode(values.mode),
    exposure: sceneValueNormalizers.toneMappingExposure(values.exposure ?? 5)
  }
}

function clamp01(value: number | undefined, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : fallback
}
