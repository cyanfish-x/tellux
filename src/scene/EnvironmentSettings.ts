import * as THREE from 'three'
import type { AtmosphereRuntimeState, CloudRuntimeState } from '../rendering/AtmosphereRuntimeState'
import { assertEnvironmentCapability } from '../rendering/EnvironmentCapabilities'
import type {
  AtmosphereLightingMode,
  CloudQualityPreset,
  CloudShadowQuality
} from '../types'
import type { PipelineBackend } from '../types/pipeline'
import type { AtmosphereStateApplier, CloudStateApplier } from './SceneStateAppliers'
import { sceneValueNormalizers } from './SceneValueNormalization'
import { SceneToggle } from './SceneToggle'

const FALLBACK_AMBIENT_LIGHT_MIN_HEIGHT = 8000
const FALLBACK_AMBIENT_LIGHT_MAX_HEIGHT = 7600000

/**
 * `scene.environment` 内部状态结构（单一事实来源）。
 *
 * Internal resolved state structure backing `scene.environment` (single source of truth).
 */
export interface ResolvedEnvironmentOptions {
  atmosphere: {
    show: boolean
    scattering: {
      transmittance: boolean
      inscatter: boolean
      intensity: number
      horizonBlend: boolean
      horizonRange: [number, number]
      correctAltitude: boolean
      correctGeometricError: boolean
      solarIrradianceScale: number
      rayleighScatteringScale: number
      mieScatteringScale: number
      mieExtinctionScale: number
      miePhaseFunctionG: number
      absorptionExtinctionScale: number
      groundAlbedo: number
    }
    shadow: {
      radius: number
      sampleCount: number
    }
  }
  sky: {
    show: boolean
    sun: {
      show: boolean
      angularRadius: number
    }
    moon: {
      show: boolean
      angularRadius: number
      radianceScale: number
    }
    stars: {
      show: boolean
      intensity: number
      pointSize: number
    }
    ground: {
      show: boolean
    }
  }
  lighting: {
    mode: AtmosphereLightingMode
    albedoScale: number
    sun: {
      enabled: boolean
      intensity: number
    }
    sky: {
      enabled: boolean
      intensity: number
    }
    ambient: {
      enabled: boolean
      intensity: number
    }
    night: {
      enabled: boolean
      moonLight: boolean
      ambientLight: boolean
      color: THREE.ColorRepresentation
      moonLightIntensity: number
      ambientIntensity: number
      useMoonPhase: boolean
      transitionRange: [number, number]
    }
    photometric: {
      enabled: boolean
      sunIlluminance: number
    }
  }
  clouds: {
    show: boolean
    quality: CloudQualityPreset | undefined
    coverage: number
    speed: number
    lightShafts: boolean
    layer: {
      altitude: number
      height: number
    }
    look: {
      detail: boolean
      turbulence: boolean
      haze: boolean
    }
    shadow: {
      quality: CloudShadowQuality
    }
  }
}

/**
 * {@link EnvironmentSettings} 包内构造钩子。
 *
 * Package-internal hooks injected when creating {@link EnvironmentSettings}.
 */
export interface EnvironmentSettingsHooks {
  /** 可选的兜底环境光对象。Optional fallback ambient light instance. */
  fallbackAmbientLight?: THREE.AmbientLight
  /** 可选的实际运行后端，用于显式开启不支持功能时的能力校验。Optional active backend for capability checks. */
  getBackend?: () => PipelineBackend
  /** 同步底层大气管理器状态。Applies atmosphere runtime state to the active backend manager. */
  applyAtmosphereState?: AtmosphereStateApplier
  /** 同步底层体积云管理器状态。Applies volumetric cloud runtime state to the active backend manager. */
  applyCloudsState?: CloudStateApplier
  /** 影响后处理链结构（如显隐、光照模式、云质量等）变化回调。Callback when post-process graph structure changes. */
  onEffectsChange?: () => void
  /** 地表材质模式需要联动变化时的回调。Callback when surface material mode must refresh. */
  onSurfaceMaterialModeChange?: () => void
  /** 世界到 ECEF 变换矩阵更新回调。Callback when the world-to-ECEF matrix changes. */
  applyWorldToECEFMatrix?: (matrix: THREE.Matrix4) => void
}

interface EnvironmentInternalHooks {
  applyAtmosphere: () => void
  applyClouds: () => void
  setCloudsActive: (active: boolean) => void
  updateFallbackAmbient: (currentHeight: number) => void
  getAtmosphereRuntimeState: () => AtmosphereRuntimeState
  getCloudsRuntimeState: () => CloudRuntimeState
  setWorldToECEFMatrix: (matrix: THREE.Matrix4) => void
  getWorldToECEFMatrix: (target?: THREE.Matrix4) => THREE.Matrix4
}

const environmentHooks = new WeakMap<EnvironmentSettings, EnvironmentInternalHooks>()

/** 创建 {@link EnvironmentSettings} 的包内工厂。Package-internal factory for {@link EnvironmentSettings}. */
export let createEnvironmentSettings: (
  options: ResolvedEnvironmentOptions,
  hooks?: EnvironmentSettingsHooks
) => EnvironmentSettings

/** 包内钩子：同步大气状态到底层渲染器。Package-internal hook: apply atmosphere state. */
export function applyEnvironmentAtmosphere(settings: EnvironmentSettings): void {
  environmentHooks.get(settings)?.applyAtmosphere()
}

/** 包内钩子：同步体积云状态到底层渲染器。Package-internal hook: apply clouds state. */
export function applyEnvironmentClouds(settings: EnvironmentSettings): void {
  environmentHooks.get(settings)?.applyClouds()
}

/** 包内钩子：更新本帧体积云实际运行状态（`clouds.active`）。Package-internal hook: update `clouds.active`. */
export function setEnvironmentCloudsActive(settings: EnvironmentSettings, active: boolean): void {
  environmentHooks.get(settings)?.setCloudsActive(active)
}

/** 包内钩子：按相机高度更新夜间兜底环境光强度。Package-internal hook: update fallback ambient light. */
export function updateEnvironmentFallbackAmbient(
  settings: EnvironmentSettings,
  currentHeight: number
): void {
  environmentHooks.get(settings)?.updateFallbackAmbient(currentHeight)
}

/** 包内钩子：导出大气运行时快照。Package-internal hook: read atmosphere runtime state snapshot. */
export function getEnvironmentAtmosphereRuntimeState(
  settings: EnvironmentSettings
): AtmosphereRuntimeState | undefined {
  return environmentHooks.get(settings)?.getAtmosphereRuntimeState()
}

/** 包内钩子：导出体积云运行时快照。Package-internal hook: read clouds runtime state snapshot. */
export function getEnvironmentCloudsRuntimeState(
  settings: EnvironmentSettings
): CloudRuntimeState | undefined {
  return environmentHooks.get(settings)?.getCloudsRuntimeState()
}

/** 包内钩子：设置世界到 ECEF 变换矩阵。Package-internal hook: set world-to-ECEF matrix. */
export function setEnvironmentWorldToECEFMatrix(
  settings: EnvironmentSettings,
  matrix: THREE.Matrix4
): void {
  environmentHooks.get(settings)?.setWorldToECEFMatrix(matrix)
}

/** 包内钩子：读取世界到 ECEF 变换矩阵。Package-internal hook: read world-to-ECEF matrix. */
export function getEnvironmentWorldToECEFMatrix(
  settings: EnvironmentSettings,
  target = new THREE.Matrix4()
): THREE.Matrix4 {
  return environmentHooks.get(settings)?.getWorldToECEFMatrix(target) ?? target.identity()
}

/**
 * 大气散射设置。
 *
 * Atmospheric scattering settings.
 */
export class EnvironmentScatteringSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['atmosphere']['scattering'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否应用大气透射衰减。Applies atmospheric transmittance attenuation. */
  get transmittance(): boolean {
    return this.state.transmittance
  }

  set transmittance(value: boolean) {
    if (this.state.transmittance === value) return
    this.state.transmittance = value
    this.onStateChange()
  }

  /** 是否应用进入视线的空气散射光。Applies atmospheric in-scattered light. */
  get inscatter(): boolean {
    return this.state.inscatter
  }

  set inscatter(value: boolean) {
    if (this.state.inscatter === value) return
    this.state.inscatter = value
    this.onStateChange()
  }

  /** 空气散射强度，范围 `0` 到 `1`。Atmospheric in-scattering intensity from `0` to `1`. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    this.state.intensity = sceneValueNormalizers.inscatterIntensity(value)
    this.onStateChange()
  }

  /** 是否按地平线和球体边缘混合空气散射。Blends in-scattering by horizon and globe edge. */
  get horizonBlend(): boolean {
    return this.state.horizonBlend
  }

  set horizonBlend(value: boolean) {
    if (this.state.horizonBlend === value) return
    this.state.horizonBlend = value
    this.onStateChange()
  }

  /** 空气散射地平线混合范围。Horizon blend range for in-scattering. */
  get horizonRange(): [number, number] {
    return [...this.state.horizonRange]
  }

  set horizonRange(value: [number, number]) {
    this.state.horizonRange = sceneValueNormalizers.inscatterHorizonRange(value)
    this.onStateChange()
  }

  /** 是否修正相机高度和椭球高度误差。Corrects camera altitude against the atmosphere ellipsoid. */
  get correctAltitude(): boolean {
    return this.state.correctAltitude
  }

  set correctAltitude(value: boolean) {
    if (this.state.correctAltitude === value) return
    this.state.correctAltitude = value
    this.onStateChange()
  }

  /** 是否修正地表瓦片几何误差导致的光照伪影。Corrects lighting artifacts caused by surface tile geometric error. */
  get correctGeometricError(): boolean {
    return this.state.correctGeometricError
  }

  set correctGeometricError(value: boolean) {
    if (this.state.correctGeometricError === value) return
    this.state.correctGeometricError = value
    this.onStateChange()
  }

  /** 太阳入射光谱强度缩放。Scale for top-of-atmosphere solar spectral irradiance. */
  get solarIrradianceScale(): number {
    return this.state.solarIrradianceScale
  }

  set solarIrradianceScale(value: number) {
    this.state.solarIrradianceScale = sceneValueNormalizers.solarIrradianceScale(value)
    this.onStateChange()
  }

  /** 瑞利散射系数缩放。Scale for Rayleigh scattering coefficients. */
  get rayleighScatteringScale(): number {
    return this.state.rayleighScatteringScale
  }

  set rayleighScatteringScale(value: number) {
    this.state.rayleighScatteringScale = sceneValueNormalizers.rayleighScatteringScale(value)
    this.onStateChange()
  }

  /** 米氏散射系数缩放。Scale for Mie scattering coefficients. */
  get mieScatteringScale(): number {
    return this.state.mieScatteringScale
  }

  set mieScatteringScale(value: number) {
    this.state.mieScatteringScale = sceneValueNormalizers.mieScatteringScale(value)
    this.onStateChange()
  }

  /** 米氏消光系数缩放。Scale for Mie extinction coefficients. */
  get mieExtinctionScale(): number {
    return this.state.mieExtinctionScale
  }

  set mieExtinctionScale(value: number) {
    this.state.mieExtinctionScale = sceneValueNormalizers.mieExtinctionScale(value)
    this.onStateChange()
  }

  /** 米氏相函数不对称因子。Mie phase function asymmetry factor. */
  get miePhaseFunctionG(): number {
    return this.state.miePhaseFunctionG
  }

  set miePhaseFunctionG(value: number) {
    this.state.miePhaseFunctionG = sceneValueNormalizers.miePhaseFunctionG(value)
    this.onStateChange()
  }

  /** 臭氧等吸收介质的消光系数缩放。Scale for absorption extinction. */
  get absorptionExtinctionScale(): number {
    return this.state.absorptionExtinctionScale
  }

  set absorptionExtinctionScale(value: number) {
    this.state.absorptionExtinctionScale = sceneValueNormalizers.absorptionExtinctionScale(value)
    this.onStateChange()
  }

  /** 大气模型里的平均地表反照率。Average ground albedo in the atmosphere model. */
  get groundAlbedo(): number {
    return this.state.groundAlbedo
  }

  set groundAlbedo(value: number) {
    this.state.groundAlbedo = sceneValueNormalizers.groundAlbedo(value)
    this.onStateChange()
  }
}

/**
 * 大气阴影设置。
 *
 * Atmospheric shadow settings.
 */
export class EnvironmentAtmosphereShadowSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['atmosphere']['shadow'],
    private readonly onStateChange: () => void
  ) {}

  /** 云影采样的屏幕模糊半径。Screen-space blur radius for cloud shadow sampling. */
  get radius(): number {
    return this.state.radius
  }

  set radius(value: number) {
    this.state.radius = sceneValueNormalizers.shadowRadius(value)
    this.onStateChange()
  }

  /** 云影 PCF 采样数量，范围 `1` 到 `16`。Cloud shadow PCF sample count from `1` to `16`. */
  get sampleCount(): number {
    return this.state.sampleCount
  }

  set sampleCount(value: number) {
    this.state.sampleCount = sceneValueNormalizers.shadowSampleCount(value)
    this.onStateChange()
  }
}

/**
 * 大气子域设置（`scene.environment.atmosphere`）。
 *
 * Atmosphere subdomain settings (`scene.environment.atmosphere`).
 */
export class EnvironmentAtmosphereSettings {
  /** 大气散射设置。Atmospheric scattering settings. */
  readonly scattering: EnvironmentScatteringSettings
  /** 大气阴影设置。Atmospheric shadow settings. */
  readonly shadow: EnvironmentAtmosphereShadowSettings
  private readonly visibility: SceneToggle
  private readonly worldToECEFSetter: (matrix: THREE.Matrix4 | null) => void
  private readonly worldToECEFGetter: (target?: THREE.Matrix4) => THREE.Matrix4

  constructor(
    state: ResolvedEnvironmentOptions['atmosphere'],
    onStateChange: () => void,
    onEffectsChange: () => void,
    worldToECEFSetter: (matrix: THREE.Matrix4 | null) => void = () => {},
    worldToECEFGetter: (target?: THREE.Matrix4) => THREE.Matrix4 = (target = new THREE.Matrix4()) =>
      target.identity()
  ) {
    this.visibility = new SceneToggle(state.show, onEffectsChange)
    this.scattering = new EnvironmentScatteringSettings(state.scattering, onStateChange)
    this.shadow = new EnvironmentAtmosphereShadowSettings(state.shadow, onStateChange)
    this.worldToECEFSetter = worldToECEFSetter
    this.worldToECEFGetter = worldToECEFGetter
  }

  /** 大气天空与空气透视是否显示。Whether atmospheric sky and aerial perspective are shown. */
  get show(): boolean {
    return this.visibility.show
  }

  set show(value: boolean) {
    this.visibility.show = value
  }

  /**
   * 设置场景世界坐标到 ECEF 地球坐标系的变换矩阵（用于无球局部场景的大气对齐）。
   * 传 `null` 或单位阵可恢复默认 ECEF 世界系。
   *
   * Sets the transform matrix from scene world space to ECEF coordinates (used
   * to align atmosphere in non-globe local scenes). Pass `null` or an identity
   * matrix to restore the default ECEF world frame.
   */
  setWorldToECEFMatrix(matrix: THREE.Matrix4 | null): void {
    this.worldToECEFSetter(matrix)
  }

  /**
   * 获取当前世界坐标到 ECEF 地球坐标系的变换矩阵副本。
   *
   * Returns a copy of the active world-to-ECEF transform matrix.
   */
  getWorldToECEFMatrix(target = new THREE.Matrix4()): THREE.Matrix4 {
    return this.worldToECEFGetter(target)
  }
}

/**
 * 天空太阳盘设置（`scene.environment.sky.sun`）。
 *
 * Sky sun disc settings (`scene.environment.sky.sun`).
 */
export class EnvironmentSkySunSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['sky']['sun'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否在天空中绘制太阳盘。Whether to render the sun disc in the sky. */
  get show(): boolean {
    return this.state.show
  }

  set show(value: boolean) {
    if (this.state.show === value) return
    this.state.show = value
    this.onStateChange()
  }

  /** 太阳角半径（弧度）。Sun angular radius in radians. */
  get angularRadius(): number {
    return this.state.angularRadius
  }

  set angularRadius(value: number) {
    this.state.angularRadius = sceneValueNormalizers.sunAngularRadius(value)
    this.onStateChange()
  }
}

/**
 * 天空月亮盘设置（`scene.environment.sky.moon`）。
 *
 * Sky moon disc settings (`scene.environment.sky.moon`).
 */
export class EnvironmentSkyMoonSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['sky']['moon'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否在天空中绘制月亮盘。Whether to render the moon disc in the sky. */
  get show(): boolean {
    return this.state.show
  }

  set show(value: boolean) {
    if (this.state.show === value) return
    this.state.show = value
    this.onStateChange()
  }

  /** 月亮角半径（弧度）。Moon angular radius in radians. */
  get angularRadius(): number {
    return this.state.angularRadius
  }

  set angularRadius(value: number) {
    this.state.angularRadius = sceneValueNormalizers.moonAngularRadius(value)
    this.onStateChange()
  }

  /** 月光辐射亮度缩放。Lunar radiance scale. */
  get radianceScale(): number {
    return this.state.radianceScale
  }

  set radianceScale(value: number) {
    this.state.radianceScale = sceneValueNormalizers.lunarRadianceScale(value)
    this.onStateChange()
  }
}

/**
 * 星空设置（`scene.environment.sky.stars`）。
 *
 * Star field settings (`scene.environment.sky.stars`).
 */
export class EnvironmentSkyStarsSettings {
  private readonly visibility: SceneToggle

  constructor(
    private readonly state: ResolvedEnvironmentOptions['sky']['stars'],
    private readonly onStateChange: () => void
  ) {
    this.visibility = new SceneToggle(state.show, onStateChange)
  }

  /** 星空是否显示。Whether the star field is shown. */
  get show(): boolean {
    return this.visibility.show
  }

  set show(value: boolean) {
    this.visibility.show = value
  }

  /** 星空亮度缩放。Star field brightness scale. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    this.state.intensity = sceneValueNormalizers.starsIntensity(value)
    this.onStateChange()
  }

  /** 星点大小（像素）。Star point size in pixels. */
  get pointSize(): number {
    return this.state.pointSize
  }

  set pointSize(value: number) {
    this.state.pointSize = sceneValueNormalizers.starsPointSize(value)
    this.onStateChange()
  }
}

/**
 * 天空地面项设置（`scene.environment.sky.ground`）。
 *
 * Sky ground term settings (`scene.environment.sky.ground`).
 */
export class EnvironmentSkyGroundSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['sky']['ground'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否绘制大气天空里的地面项。Whether to render the ground term in the atmospheric sky. */
  get show(): boolean {
    return this.state.show
  }

  set show(value: boolean) {
    if (this.state.show === value) return
    this.state.show = value
    this.onStateChange()
  }
}

/**
 * 天空子域设置（`scene.environment.sky`）。
 *
 * Sky subdomain settings (`scene.environment.sky`).
 */
export class EnvironmentSkySettings {
  /** 太阳盘设置。Sun disc settings. */
  readonly sun: EnvironmentSkySunSettings
  /** 月亮盘设置。Moon disc settings. */
  readonly moon: EnvironmentSkyMoonSettings
  /** 星空设置。Star field settings. */
  readonly stars: EnvironmentSkyStarsSettings
  /** 天空地面项设置。Sky ground term settings. */
  readonly ground: EnvironmentSkyGroundSettings
  private readonly visibility: SceneToggle

  constructor(
    state: ResolvedEnvironmentOptions['sky'],
    onStateChange: () => void,
    onEffectsChange: () => void
  ) {
    this.visibility = new SceneToggle(state.show, () => {
      onStateChange()
      onEffectsChange()
    })
    this.sun = new EnvironmentSkySunSettings(state.sun, onStateChange)
    this.moon = new EnvironmentSkyMoonSettings(state.moon, onStateChange)
    this.stars = new EnvironmentSkyStarsSettings(state.stars, onStateChange)
    this.ground = new EnvironmentSkyGroundSettings(state.ground, onStateChange)
  }

  /** 是否显示天空元素。Whether sky elements are shown. */
  get show(): boolean {
    return this.visibility.show
  }

  set show(value: boolean) {
    this.visibility.show = value
  }
}

/**
 * 太阳光照设置（`scene.environment.lighting.sun`）。
 *
 * Direct sun lighting settings (`scene.environment.lighting.sun`).
 */
export class EnvironmentSunLightingSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting']['sun'],
    private readonly onStateChange: () => void,
    private readonly onEffectsChange: () => void
  ) {}

  /** 是否启用太阳直射光照。Whether direct sun irradiance is enabled. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onStateChange()
    this.onEffectsChange()
  }

  /** 太阳光照强度缩放。Direct sun irradiance intensity scale. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    this.state.intensity = sceneValueNormalizers.sunLightIntensity(value)
    this.onStateChange()
  }
}

/**
 * 天空环境光照设置（`scene.environment.lighting.sky`）。
 *
 * Sky irradiance lighting settings (`scene.environment.lighting.sky`).
 */
export class EnvironmentSkyLightingSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting']['sky'],
    private readonly onStateChange: () => void,
    private readonly onEffectsChange: () => void
  ) {}

  /** 是否启用天空环境光照。Whether sky irradiance is enabled. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onStateChange()
    this.onEffectsChange()
  }

  /** 天空环境光照强度缩放。Sky irradiance intensity scale. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    this.state.intensity = sceneValueNormalizers.skyLightIntensity(value)
    this.onStateChange()
  }
}

/**
 * 夜间兜底环境光设置（`scene.environment.lighting.ambient`）。
 *
 * Nighttime fallback ambient light settings (`scene.environment.lighting.ambient`).
 */
export class EnvironmentAmbientLightingSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting']['ambient'],
    private readonly lightSource?: THREE.AmbientLight
  ) {
    const normalizedIntensity = sceneValueNormalizers.fallbackAmbientLightIntensity(state.intensity)
    state.intensity = normalizedIntensity
    if (this.lightSource) {
      this.lightSource.visible = state.enabled
    }
  }

  /** 是否启用夜间兜底环境光。Whether fallback ambient light is enabled. */
  get enabled(): boolean {
    return this.lightSource ? this.lightSource.visible : this.state.enabled
  }

  set enabled(value: boolean) {
    this.state.enabled = value
    if (this.lightSource) {
      this.lightSource.visible = value
    }
  }

  /** 夜间兜底环境光最大强度。Maximum fallback ambient light intensity. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    this.state.intensity = sceneValueNormalizers.fallbackAmbientLightIntensity(value)
  }
}

/**
 * 夜间光照设置（`scene.environment.lighting.night`）。
 *
 * Nighttime lighting settings (`scene.environment.lighting.night`).
 */
export class EnvironmentNightLightingSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting']['night'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否启用自动夜间光照。Enables automatic nighttime lighting. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onStateChange()
  }

  /** 是否启用月光照明。Enables moonlight illumination. */
  get moonLight(): boolean {
    return this.state.moonLight
  }

  set moonLight(value: boolean) {
    if (this.state.moonLight === value) return
    this.state.moonLight = value
    this.onStateChange()
  }

  /** 是否启用夜间冷色环境补光。Enables cool ambient fill light at night. */
  get ambientLight(): boolean {
    return this.state.ambientLight
  }

  set ambientLight(value: boolean) {
    if (this.state.ambientLight === value) return
    this.state.ambientLight = value
    this.onStateChange()
  }

  /** 夜间光照颜色。Nighttime light color. */
  get color(): THREE.ColorRepresentation {
    return this.state.color
  }

  set color(value: THREE.ColorRepresentation) {
    this.state.color = value
    this.onStateChange()
  }

  /** 月光最大强度。Maximum moonlight intensity. */
  get moonLightIntensity(): number {
    return this.state.moonLightIntensity
  }

  set moonLightIntensity(value: number) {
    this.state.moonLightIntensity = sceneValueNormalizers.moonLightIntensity(value)
    this.onStateChange()
  }

  /** 夜间环境补光最大强度。Maximum nighttime ambient fill intensity. */
  get ambientIntensity(): number {
    return this.state.ambientIntensity
  }

  set ambientIntensity(value: number) {
    this.state.ambientIntensity = sceneValueNormalizers.nightAmbientIntensity(value)
    this.onStateChange()
  }

  /** 是否按月相衰减月光强度。Attenuates moonlight by moon phase. */
  get useMoonPhase(): boolean {
    return this.state.useMoonPhase
  }

  set useMoonPhase(value: boolean) {
    if (this.state.useMoonPhase === value) return
    this.state.useMoonPhase = value
    this.onStateChange()
  }

  /** 昼夜过渡范围。Day/night transition range. */
  get transitionRange(): [number, number] {
    return [...this.state.transitionRange]
  }

  set transitionRange(value: [number, number]) {
    this.state.transitionRange = sceneValueNormalizers.nightTransitionRange(value)
    this.onStateChange()
  }
}

/**
 * 光度单位设置（`scene.environment.lighting.photometric`）。
 *
 * Photometric unit settings (`scene.environment.lighting.photometric`).
 */
export class EnvironmentPhotometricSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting']['photometric'],
    private readonly onStateChange: () => void
  ) {}

  /** 是否启用光度单位。Whether photometric units are enabled. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onStateChange()
  }

  /** 正午太阳照度锚（lux）。Noon sun illuminance anchor in lux. */
  get sunIlluminance(): number {
    return this.state.sunIlluminance
  }

  set sunIlluminance(value: number) {
    this.state.sunIlluminance = sceneValueNormalizers.sunIlluminance(value)
    this.onStateChange()
  }
}

/**
 * 光照子域设置（`scene.environment.lighting`）。
 *
 * Lighting subdomain settings (`scene.environment.lighting`).
 */
export class EnvironmentLightingSettings {
  /** 太阳直射光设置。Direct sun lighting settings. */
  readonly sun: EnvironmentSunLightingSettings
  /** 天空环境光设置。Sky irradiance lighting settings. */
  readonly sky: EnvironmentSkyLightingSettings
  /** 夜间兜底环境光设置。Nighttime fallback ambient light settings. */
  readonly ambient: EnvironmentAmbientLightingSettings
  /** 夜间光照设置。Nighttime lighting settings. */
  readonly night: EnvironmentNightLightingSettings
  /** 光度单位设置。Photometric unit settings. */
  readonly photometric: EnvironmentPhotometricSettings

  constructor(
    private readonly state: ResolvedEnvironmentOptions['lighting'],
    fallbackAmbientLight: THREE.AmbientLight | undefined,
    private readonly onStateChange: () => void,
    private readonly onEffectsChange: () => void,
    private readonly onSurfaceMaterialModeChange: () => void
  ) {
    this.sun = new EnvironmentSunLightingSettings(state.sun, onStateChange, onEffectsChange)
    this.sky = new EnvironmentSkyLightingSettings(state.sky, onStateChange, onEffectsChange)
    this.ambient = new EnvironmentAmbientLightingSettings(state.ambient, fallbackAmbientLight)
    this.night = new EnvironmentNightLightingSettings(state.night, onStateChange)
    this.photometric = new EnvironmentPhotometricSettings(state.photometric, onStateChange)
  }

  /** 大气光照模式。Atmosphere lighting mode. */
  get mode(): AtmosphereLightingMode {
    return this.state.mode
  }

  set mode(value: AtmosphereLightingMode) {
    if (this.state.mode === value) return
    this.state.mode = value
    this.onStateChange()
    this.onEffectsChange()
    this.onSurfaceMaterialModeChange()
  }

  /** 后处理光照的反照率缩放。Albedo scale used by post-process lighting. */
  get albedoScale(): number {
    return this.state.albedoScale
  }

  set albedoScale(value: number) {
    this.state.albedoScale = sceneValueNormalizers.albedoScale(value)
    this.onStateChange()
  }
}

/**
 * 低云层组设置（`scene.environment.clouds.layer`）。
 *
 * Low cloud layer group settings (`scene.environment.clouds.layer`).
 */
export class EnvironmentCloudLayerSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['clouds']['layer'],
    private readonly onChange: () => void
  ) {}

  /** 低云层组云底高度（米）。Base altitude of the low cloud layer group in meters. */
  get altitude(): number {
    return this.state.altitude
  }

  set altitude(value: number) {
    const next = sceneValueNormalizers.cloudLayerAltitude(value)
    if (this.state.altitude === next) return
    this.state.altitude = next
    this.onChange()
  }

  /** 低云层组厚度（米）。Height of the low cloud layer group in meters. */
  get height(): number {
    return this.state.height
  }

  set height(value: number) {
    const next = sceneValueNormalizers.cloudLayerHeight(value)
    if (this.state.height === next) return
    this.state.height = next
    this.onChange()
  }
}

/**
 * 体积云外观设置（`scene.environment.clouds.look`）。
 *
 * Volumetric cloud look settings (`scene.environment.clouds.look`).
 */
export class EnvironmentCloudLookSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['clouds']['look'],
    private readonly onChange: () => void
  ) {}

  /** 是否启用 shape detail。Whether cloud shape detail is enabled. */
  get detail(): boolean {
    return this.state.detail
  }

  set detail(value: boolean) {
    if (this.state.detail === value) return
    this.state.detail = value
    this.onChange()
  }

  /** 是否启用湍流。Whether cloud turbulence is enabled. */
  get turbulence(): boolean {
    return this.state.turbulence
  }

  set turbulence(value: boolean) {
    if (this.state.turbulence === value) return
    this.state.turbulence = value
    this.onChange()
  }

  /** 是否启用雾霾。Whether cloud haze is enabled. */
  get haze(): boolean {
    return this.state.haze
  }

  set haze(value: boolean) {
    if (this.state.haze === value) return
    this.state.haze = value
    this.onChange()
  }
}

/**
 * 体积云云影设置（`scene.environment.clouds.shadow`）。
 *
 * Volumetric cloud shadow settings (`scene.environment.clouds.shadow`).
 */
export class EnvironmentCloudShadowSettings {
  constructor(
    private readonly state: ResolvedEnvironmentOptions['clouds']['shadow'],
    private readonly onChange: () => void
  ) {}

  /** 云影质量档位。Cloud shadow quality preset. */
  get quality(): CloudShadowQuality {
    return this.state.quality
  }

  set quality(value: CloudShadowQuality) {
    const next = sceneValueNormalizers.cloudShadowQuality(value)
    if (this.state.quality === next) return
    this.state.quality = next
    this.onChange()
  }
}

/**
 * 体积云子域设置（`scene.environment.clouds`）。
 *
 * Volumetric clouds subdomain settings (`scene.environment.clouds`).
 */
export class EnvironmentCloudsSettings {
  /** 低云层组设置。Low cloud layer group settings. */
  readonly layer: EnvironmentCloudLayerSettings
  /** 体积云外观设置。Volumetric cloud look settings. */
  readonly look: EnvironmentCloudLookSettings
  /** 体积云云影设置。Volumetric cloud shadow settings. */
  readonly shadow: EnvironmentCloudShadowSettings
  private readonly getBackend?: () => PipelineBackend
  private activeState = false

  constructor(
    private readonly state: ResolvedEnvironmentOptions['clouds'],
    private readonly onStateChange: () => void,
    private readonly onEffectsChange: () => void,
    getBackend?: () => PipelineBackend
  ) {
    this.getBackend = getBackend
    const onLookOrShadowChange = () => {
      this.onStateChange()
      this.onEffectsChange()
    }
    this.layer = new EnvironmentCloudLayerSettings(state.layer, onStateChange)
    this.look = new EnvironmentCloudLookSettings(state.look, onLookOrShadowChange)
    this.shadow = new EnvironmentCloudShadowSettings(state.shadow, onLookOrShadowChange)
  }

  /**
   * 体积云显示意图。临时缺少大气、纹理或不在高度范围时不会被重写；本帧实际运行状态请读 {@link active}。
   *
   * User visibility intent for volumetric clouds. Preserved when atmosphere,
   * textures, or altitude temporarily prevent rendering; read {@link active} for
   * the actual frame state.
   */
  get show(): boolean {
    return this.state.show
  }

  set show(value: boolean) {
    const next = Boolean(value)
    if (this.state.show === next) return
    if (next && this.getBackend) {
      assertEnvironmentCapability(this.getBackend(), 'clouds', true)
    }
    this.state.show = next
    this.onEffectsChange()
  }

  /**
   * 本帧体积云实际是否处于运行绘制状态（只读）。由引擎每帧通过内部钩子更新。
   *
   * Whether volumetric clouds are actually active in the current frame
   * (read-only). Updated each frame via an internal engine hook.
   */
  get active(): boolean {
    return this.activeState
  }

  /** 体积云质量档位。Volumetric cloud quality preset. */
  get quality(): CloudQualityPreset | undefined {
    return this.state.quality
  }

  set quality(value: CloudQualityPreset | undefined) {
    if (this.state.quality === value) return
    this.state.quality = value
    this.onStateChange()
    this.onEffectsChange()
  }

  /** 云覆盖率，范围 `0` 到 `1`。Cloud coverage from `0` to `1`. */
  get coverage(): number {
    return this.state.coverage
  }

  set coverage(value: number) {
    const next = sceneValueNormalizers.cloudCoverage(value)
    if (this.state.coverage === next) return
    this.state.coverage = next
    this.onStateChange()
  }

  /**
   * 体积云天气纹理的水平运动速度，单位为 UV 偏移/秒。
   *
   * Horizontal motion speed for the volumetric cloud weather texture in UV
   * offset per second.
   */
  get speed(): number {
    return this.state.speed
  }

  set speed(value: number) {
    const next = sceneValueNormalizers.cloudSpeed(value)
    if (this.state.speed === next) return
    this.state.speed = next
    this.onStateChange()
  }

  /** 是否启用体积云光柱。Whether volumetric cloud light shafts are enabled. */
  get lightShafts(): boolean {
    return this.state.lightShafts
  }

  set lightShafts(value: boolean) {
    if (this.state.lightShafts === value) return
    this.state.lightShafts = value
    this.onStateChange()
    this.onEffectsChange()
  }
}

const cloudActiveSetter = new WeakMap<EnvironmentCloudsSettings, (active: boolean) => void>()

/**
 * 自然环境单一事实来源门面（`scene.environment`）。
 *
 * 平级包含 `atmosphere`、`sky`、`lighting`、`clouds` 四大子域，不维护双份状态。
 *
 * Single-source-of-truth natural environment facade (`scene.environment`).
 *
 * Organizes `atmosphere`, `sky`, `lighting`, and `clouds` as peer subdomains
 * without duplicating state.
 */
export class EnvironmentSettings {
  static {
    createEnvironmentSettings = (options, hooks = {}) => new EnvironmentSettings(options, hooks)
  }

  /** 大气子域。Atmosphere subdomain. */
  readonly atmosphere: EnvironmentAtmosphereSettings
  /** 天空子域。Sky subdomain. */
  readonly sky: EnvironmentSkySettings
  /** 光照子域。Lighting subdomain. */
  readonly lighting: EnvironmentLightingSettings
  /** 体积云子域。Volumetric clouds subdomain. */
  readonly clouds: EnvironmentCloudsSettings

  private readonly worldToECEFMatrix = new THREE.Matrix4()

  private constructor(
    private readonly state: ResolvedEnvironmentOptions,
    hooks: EnvironmentSettingsHooks
  ) {
    const applyAtmosphereState = hooks.applyAtmosphereState ?? (() => {})
    const applyCloudsState = hooks.applyCloudsState ?? (() => {})
    const onEffectsChange = hooks.onEffectsChange ?? (() => {})
    const onSurfaceMaterialModeChange = hooks.onSurfaceMaterialModeChange ?? (() => {})
    const applyWorldToECEFMatrix = hooks.applyWorldToECEFMatrix ?? (() => {})

    const applyAtmosphere = () => {
      applyAtmosphereState(this.buildAtmosphereRuntimeState())
    }
    const applyClouds = () => {
      applyCloudsState(this.buildCloudsRuntimeState())
    }

    const setWorldToECEFMatrix = (matrix: THREE.Matrix4 | null) => {
      if (matrix) {
        this.worldToECEFMatrix.copy(matrix)
      } else {
        this.worldToECEFMatrix.identity()
      }
      applyWorldToECEFMatrix(this.worldToECEFMatrix)
    }
    const getWorldToECEFMatrix = (target = new THREE.Matrix4()) =>
      target.copy(this.worldToECEFMatrix)

    this.atmosphere = new EnvironmentAtmosphereSettings(
      state.atmosphere,
      applyAtmosphere,
      onEffectsChange,
      setWorldToECEFMatrix,
      getWorldToECEFMatrix
    )
    this.sky = new EnvironmentSkySettings(
      state.sky,
      applyAtmosphere,
      onEffectsChange
    )
    this.lighting = new EnvironmentLightingSettings(
      state.lighting,
      hooks.fallbackAmbientLight,
      applyAtmosphere,
      onEffectsChange,
      onSurfaceMaterialModeChange
    )
    this.clouds = new EnvironmentCloudsSettings(
      state.clouds,
      applyClouds,
      onEffectsChange,
      hooks.getBackend
    )

    // Wire internal active setter without exposing a public method on EnvironmentCloudsSettings.
    const cloudsRef = this.clouds as unknown as { activeState: boolean }
    const setCloudsActive = (active: boolean) => {
      cloudsRef.activeState = Boolean(active)
    }
    cloudActiveSetter.set(this.clouds, setCloudsActive)

    environmentHooks.set(this, {
      applyAtmosphere,
      applyClouds,
      setCloudsActive,
      updateFallbackAmbient: (currentHeight: number) => {
        const light = hooks.fallbackAmbientLight
        if (!light || !light.visible) return
        if (!Number.isFinite(currentHeight)) {
          light.intensity = 0
          return
        }
        const t = THREE.MathUtils.clamp(
          (FALLBACK_AMBIENT_LIGHT_MAX_HEIGHT - currentHeight) /
            (FALLBACK_AMBIENT_LIGHT_MAX_HEIGHT - FALLBACK_AMBIENT_LIGHT_MIN_HEIGHT),
          0,
          1
        )
        light.intensity = this.state.lighting.ambient.intensity * t
      },
      getAtmosphereRuntimeState: () => this.buildAtmosphereRuntimeState(),
      getCloudsRuntimeState: () => this.buildCloudsRuntimeState(),
      setWorldToECEFMatrix: (matrix: THREE.Matrix4) => {
        setWorldToECEFMatrix(matrix)
      },
      getWorldToECEFMatrix
    })
  }

  private buildAtmosphereRuntimeState(): AtmosphereRuntimeState {
    const { atmosphere, sky, lighting } = this.state
    return {
      inscatterIntensity: atmosphere.scattering.intensity,
      inscatterHorizonBlend: atmosphere.scattering.horizonBlend,
      inscatterHorizonRange: [...atmosphere.scattering.horizonRange],
      correctAltitude: atmosphere.scattering.correctAltitude,
      correctGeometricError: atmosphere.scattering.correctGeometricError,
      transmittance: atmosphere.scattering.transmittance,
      inscatter: atmosphere.scattering.inscatter,
      lightingMode: lighting.mode,
      sunLight: lighting.sun.enabled,
      skyLight: lighting.sky.enabled,
      sunLightIntensity: lighting.sun.intensity,
      skyLightIntensity: lighting.sky.intensity,
      photometric: {
        enabled: lighting.photometric.enabled,
        sunIlluminance: lighting.photometric.sunIlluminance
      },
      night: {
        enabled: lighting.night.enabled,
        moonLight: lighting.night.moonLight,
        ambientLight: lighting.night.ambientLight,
        color: lighting.night.color,
        moonLightIntensity: lighting.night.moonLightIntensity,
        ambientIntensity: lighting.night.ambientIntensity,
        useMoonPhase: lighting.night.useMoonPhase,
        transitionRange: [...lighting.night.transitionRange]
      },
      sun: sky.show && sky.sun.show,
      moon: sky.show && sky.moon.show,
      ground: sky.show && sky.ground.show,
      albedoScale: lighting.albedoScale,
      sunAngularRadius: sky.sun.angularRadius,
      moonAngularRadius: sky.moon.angularRadius,
      lunarRadianceScale: sky.moon.radianceScale,
      shadowRadius: atmosphere.shadow.radius,
      shadowSampleCount: atmosphere.shadow.sampleCount,
      starsVisible: sky.show && sky.stars.show,
      starsIntensity: sky.stars.intensity,
      starsPointSize: sky.stars.pointSize,
      solarIrradianceScale: atmosphere.scattering.solarIrradianceScale,
      rayleighScatteringScale: atmosphere.scattering.rayleighScatteringScale,
      mieScatteringScale: atmosphere.scattering.mieScatteringScale,
      mieExtinctionScale: atmosphere.scattering.mieExtinctionScale,
      miePhaseFunctionG: atmosphere.scattering.miePhaseFunctionG,
      absorptionExtinctionScale: atmosphere.scattering.absorptionExtinctionScale,
      groundAlbedo: atmosphere.scattering.groundAlbedo
    }
  }

  private buildCloudsRuntimeState(): CloudRuntimeState {
    const { clouds } = this.state
    return {
      quality: clouds.quality,
      lightShafts: clouds.lightShafts,
      coverage: clouds.coverage,
      speed: clouds.speed,
      layer: {
        altitude: clouds.layer.altitude,
        height: clouds.layer.height
      },
      look: {
        detail: clouds.look.detail,
        turbulence: clouds.look.turbulence,
        haze: clouds.look.haze
      },
      shadow: {
        quality: clouds.shadow.quality
      }
    }
  }
}
