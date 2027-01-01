import {
  assertEffectCapability,
  resolveAntiAliasingMode
} from '../rendering/EnvironmentCapabilities'
import type { LensFlareQuality, ToneMappingMode } from '../types'
import type {
  AntiAliasingMode,
  PipelineBackend,
  ResolvedAntiAliasingMode
} from '../types/pipeline'
import { sceneValueNormalizers } from './SceneValueNormalization'

/**
 * 曝光模式。
 *
 * Exposure control mode.
 */
export type ExposureMode = 'manual' | 'auto'

/**
 * `viewer.effects.exposure` 初始化配置。
 *
 * Initialization options for `viewer.effects.exposure`.
 */
export interface EffectsExposureOptions {
  /** 曝光模式，默认 `'manual'`。Exposure mode. Defaults to `'manual'`. */
  mode?: ExposureMode
  /** 手动曝光预设值，默认 `5`。Manual exposure preset. Defaults to `5`. */
  value?: number
  /** 自动曝光白天最小下限，默认 `2`。Minimum daytime auto-exposure value. Defaults to `2`. */
  min?: number
  /** 自动曝光夜晚最大上限，默认 `10`。Maximum nighttime auto-exposure value. Defaults to `10`. */
  max?: number
  /** 自动曝光适应速度，默认 `1.5`。Auto-exposure adaptation speed. Defaults to `1.5`. */
  speed?: number
}

/**
 * `viewer.effects.toneMapping` 初始化配置。
 *
 * Initialization options for `viewer.effects.toneMapping`.
 */
export interface EffectsToneMappingOptions {
  /** 是否启用色调映射；参数对象未显式指定时默认开启，默认整体开启。Whether tone mapping is enabled. Defaults to `true`. */
  enabled?: boolean
  /** 色调映射算子，默认 `'agx'`。Tone-mapping operator. Defaults to `'agx'`. */
  mode?: ToneMappingMode
}

/**
 * `viewer.effects.bloom` 初始化配置。
 *
 * Initialization options for `viewer.effects.bloom`.
 */
export interface EffectsBloomOptions {
  /** 是否启用 Bloom；省略整体配置时默认关闭，传入参数对象时默认开启（显式 `false` 优先）。Whether bloom is enabled. */
  enabled?: boolean
  /** Bloom 强度，默认 `1`。Bloom intensity. Defaults to `1`. */
  intensity?: number
  /** Bloom 扩散半径，范围 `0` 到 `1`，默认 `0.85`。Bloom radius from `0` to `1`. Defaults to `0.85`. */
  radius?: number
  /** 线性 HDR 亮度阈值，默认 `1`。Linear HDR luminance threshold. Defaults to `1`. */
  luminanceThreshold?: number
  /** 亮度阈值过渡宽度，范围 `0` 到 `1`，默认 `0.03`。Luminance threshold smoothing from `0` to `1`. Defaults to `0.03`. */
  luminanceSmoothing?: number
}

/**
 * `viewer.effects.lensFlare` 初始化配置。
 *
 * Initialization options for `viewer.effects.lensFlare`.
 */
export interface EffectsLensFlareOptions {
  /** 是否启用镜头光晕；默认开启，传入参数对象时默认开启（显式 `false` 优先）。Whether lens flare is enabled. */
  enabled?: boolean
  /** 光晕强度，默认 `0.005`。Lens flare intensity. Defaults to `0.005`. */
  intensity?: number
  /** 光晕质量档位，默认 `'medium'`。Lens flare quality preset. Defaults to `'medium'`. */
  quality?: LensFlareQuality
  /** 亮部提取阈值配置。Bright-pass threshold options. */
  threshold?: {
    /** 阈值高度，默认 `10`。Threshold level. Defaults to `10`. */
    level?: number
    /** 过渡宽度，默认 `1`。Threshold range. Defaults to `1`. */
    range?: number
  }
}

/**
 * `viewer.effects.antiAliasing` 初始化配置。
 *
 * Initialization options for `viewer.effects.antiAliasing`.
 */
export interface EffectsAntiAliasingOptions {
  /** 抗锯齿模式，默认 `'auto'`。Anti-aliasing mode. Defaults to `'auto'`. */
  mode?: AntiAliasingMode
}

/**
 * `viewer.effects.dithering` 初始化配置。
 *
 * Initialization options for `viewer.effects.dithering`.
 */
export interface EffectsDitheringOptions {
  /** 是否启用抖动防色带；省略整体配置时默认关闭，传入参数对象时默认开启（显式 `false` 优先）。Whether dithering is enabled. */
  enabled?: boolean
}

/**
 * `viewer.effects` 初始化配置（与运行时同构）。
 *
 * Initialization options for `viewer.effects` (isomorphic with runtime).
 */
export interface EffectsOptions {
  /** 曝光设置。Exposure options. */
  exposure?: EffectsExposureOptions
  /** 色调映射设置。Tone-mapping options. */
  toneMapping?: boolean | EffectsToneMappingOptions
  /** Bloom 泛光设置。Bloom options. */
  bloom?: boolean | EffectsBloomOptions
  /** 镜头光晕设置。Lens flare options. */
  lensFlare?: boolean | EffectsLensFlareOptions
  /** 抗锯齿设置。Anti-aliasing options. */
  antiAliasing?: EffectsAntiAliasingOptions
  /** 抖动防色带设置。Dithering options. */
  dithering?: boolean | EffectsDitheringOptions
}

/**
 * 解析后的 `viewer.effects` 内部状态。
 *
 * Resolved internal state backing `viewer.effects`.
 */
export interface ResolvedEffectsOptions {
  exposure: {
    mode: ExposureMode
    value: number
    min: number
    max: number
    speed: number
  }
  toneMapping: {
    enabled: boolean
    mode: ToneMappingMode
  }
  bloom: {
    enabled: boolean
    intensity: number
    radius: number
    luminanceThreshold: number
    luminanceSmoothing: number
  }
  lensFlare: {
    enabled: boolean
    intensity: number
    quality: LensFlareQuality
    threshold: {
      level: number
      range: number
    }
  }
  antiAliasing: {
    mode: AntiAliasingMode
  }
  dithering: {
    enabled: boolean
  }
}

/**
 * {@link EffectsSettings} 包内构造钩子。
 *
 * Package-internal hooks injected when creating {@link EffectsSettings}.
 */
export interface EffectsSettingsHooks {
  /** 获取当前实际运行后端，用于能力校验。Returns the active rendering backend for capability checks. */
  getBackend?: () => PipelineBackend
  /** 后处理效果变化回调。Callback fired when post-processing options change. */
  onChange?: () => void
  /** 色调映射/曝光变化回调。Callback fired when tone mapping or exposure settings change. */
  onToneMappingChange?: () => void
}

interface EffectsInternalHooks {
  setCurrentExposure: (value: number) => void
  getResolvedAntiAliasingMode: () => ResolvedAntiAliasingMode
}

const effectsHooks = new WeakMap<EffectsSettings, EffectsInternalHooks>()

/** 创建 {@link EffectsSettings} 的包内工厂。Package-internal factory for {@link EffectsSettings}. */
export let createEffectsSettings: (
  options?: EffectsOptions | ResolvedEffectsOptions,
  hooks?: EffectsSettingsHooks
) => EffectsSettings

/** 包内钩子：更新 `effects.exposure.current` 当帧实际曝光值。Package-internal hook: update current frame exposure. */
export function setEffectsCurrentExposure(settings: EffectsSettings, value: number): void {
  effectsHooks.get(settings)?.setCurrentExposure(value)
}

/** 包内钩子：读取按当前后端解析后的实际抗锯齿模式。Package-internal hook: read resolved AA mode. */
export function getEffectsResolvedAntiAliasingMode(
  settings: EffectsSettings
): ResolvedAntiAliasingMode {
  return effectsHooks.get(settings)?.getResolvedAntiAliasingMode() ?? 'none'
}

/**
 * 按 V2 第 7.2 节规则解析含 `enabled` 的可选效果开关：
 * - 省略使用默认值；
 * - 布尔值显式开关；
 * - 参数对象默认开启，显式 `enabled: false` 优先。
 */
function resolveEnabledFlag(
  input: boolean | { enabled?: boolean } | undefined,
  defaultEnabled: boolean
): boolean {
  if (input === undefined) return defaultEnabled
  if (typeof input === 'boolean') return input
  return input.enabled ?? true
}

/**
 * 将用户 `EffectsOptions` 解析为完整规范化的 {@link ResolvedEffectsOptions}。
 *
 * Resolves user-supplied {@link EffectsOptions} into normalized
 * {@link ResolvedEffectsOptions}.
 */
export function resolveEffectsOptions(
  options: EffectsOptions = {},
  backend?: PipelineBackend
): ResolvedEffectsOptions {
  const toneMappingObj =
    options.toneMapping && typeof options.toneMapping === 'object'
      ? options.toneMapping
      : undefined
  const bloomObj =
    options.bloom && typeof options.bloom === 'object' ? options.bloom : undefined
  const lensFlareObj =
    options.lensFlare && typeof options.lensFlare === 'object'
      ? options.lensFlare
      : undefined
  const ditheringEnabled = resolveEnabledFlag(options.dithering, false)
  const antiAliasingMode: AntiAliasingMode = options.antiAliasing?.mode ?? 'auto'

  if (backend) {
    resolveAntiAliasingMode(backend, antiAliasingMode)
    assertEffectCapability(backend, 'dithering', ditheringEnabled)
  }

  const normalize = sceneValueNormalizers
  const exposureMode: ExposureMode =
    options.exposure?.mode === 'auto' ? 'auto' : 'manual'

  return {
    exposure: {
      mode: exposureMode,
      value: normalize.toneMappingExposure(options.exposure?.value ?? 5),
      min: normalize.autoExposureMin(options.exposure?.min ?? 2),
      max: normalize.autoExposureMax(options.exposure?.max ?? 10),
      speed: normalize.autoExposureSpeed(options.exposure?.speed ?? 1.5)
    },
    toneMapping: {
      enabled: resolveEnabledFlag(options.toneMapping, true),
      mode: normalize.toneMappingMode(toneMappingObj?.mode)
    },
    bloom: {
      enabled: resolveEnabledFlag(options.bloom, false),
      intensity: normalize.bloomIntensity(bloomObj?.intensity ?? 1),
      radius: normalize.bloomRadius(bloomObj?.radius ?? 0.85),
      luminanceThreshold: normalize.bloomLuminanceThreshold(
        bloomObj?.luminanceThreshold ?? 1
      ),
      luminanceSmoothing: normalize.bloomLuminanceSmoothing(
        bloomObj?.luminanceSmoothing ?? 0.03
      )
    },
    lensFlare: {
      enabled: resolveEnabledFlag(options.lensFlare, true),
      intensity: normalize.lensFlareIntensity(lensFlareObj?.intensity ?? 0.005),
      quality: normalize.lensFlareQuality(lensFlareObj?.quality),
      threshold: {
        level: normalize.lensFlareThresholdLevel(lensFlareObj?.threshold?.level ?? 10),
        range: normalize.lensFlareThresholdRange(lensFlareObj?.threshold?.range ?? 1)
      }
    },
    antiAliasing: {
      mode: antiAliasingMode
    },
    dithering: {
      enabled: ditheringEnabled
    }
  }
}

/**
 * 曝光设置（`viewer.effects.exposure`）。
 *
 * Exposure settings (`viewer.effects.exposure`).
 */
export class EffectsExposureSettings {
  private currentExposure: number

  constructor(
    private readonly state: ResolvedEffectsOptions['exposure'],
    private readonly onToneMappingChange: () => void,
    setCurrentHook: (setter: (value: number) => void) => void
  ) {
    this.currentExposure = state.value
    setCurrentHook((value) => {
      this.currentExposure = sceneValueNormalizers.toneMappingExposure(value)
    })
  }

  /**
   * 曝光模式：`'manual'` 手动或 `'auto'` 自动。
   * 自动模式不会覆盖手动预设 {@link value}，切回 `'manual'` 后自动恢复。
   *
   * Exposure mode: `'manual'` or `'auto'`. Auto mode never overwrites the
   * manual preset {@link value}; switching back to `'manual'` restores it.
   */
  get mode(): ExposureMode {
    return this.state.mode
  }

  set mode(value: ExposureMode) {
    const next: ExposureMode = value === 'auto' ? 'auto' : 'manual'
    if (this.state.mode === next) return
    this.state.mode = next
    if (next === 'manual') {
      this.currentExposure = this.state.value
    }
    this.onToneMappingChange()
  }

  /**
   * 手动曝光预设值，默认 `5`。自动模式下读取仍返回该预设值，不会被当帧自动值覆盖。
   *
   * Manual exposure preset. Defaults to `5`. Preserved while auto exposure is active.
   */
  get value(): number {
    return this.state.value
  }

  set value(nextValue: number) {
    const normalized = sceneValueNormalizers.toneMappingExposure(nextValue)
    if (this.state.value === normalized) return
    this.state.value = normalized
    if (this.state.mode === 'manual') {
      this.currentExposure = normalized
    }
    this.onToneMappingChange()
  }

  /**
   * 当帧实际生效的曝光值（只读）。
   *
   * Actual exposure value applied in the current frame (read-only).
   */
  get current(): number {
    return this.currentExposure
  }

  /** 自动曝光白天最小下限。Minimum daytime auto-exposure value. */
  get min(): number {
    return this.state.min
  }

  set min(value: number) {
    this.state.min = sceneValueNormalizers.autoExposureMin(value)
  }

  /** 自动曝光夜晚最大上限。Maximum nighttime auto-exposure value. */
  get max(): number {
    return this.state.max
  }

  set max(value: number) {
    this.state.max = sceneValueNormalizers.autoExposureMax(value)
  }

  /** 自动曝光适应速度。Auto-exposure adaptation speed. */
  get speed(): number {
    return this.state.speed
  }

  set speed(value: number) {
    this.state.speed = sceneValueNormalizers.autoExposureSpeed(value)
  }
}

/**
 * 色调映射设置（`viewer.effects.toneMapping`）。
 *
 * Tone-mapping settings (`viewer.effects.toneMapping`).
 */
export class EffectsToneMappingSettings {
  constructor(
    private readonly state: ResolvedEffectsOptions['toneMapping'],
    private readonly onToneMappingChange: () => void
  ) {}

  /** 是否启用色调映射，默认 `true`。Whether tone mapping is enabled. Defaults to `true`. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onToneMappingChange()
  }

  /** 色调映射算子，默认 `'agx'`。Tone-mapping operator. Defaults to `'agx'`. */
  get mode(): ToneMappingMode {
    return this.state.mode
  }

  set mode(value: ToneMappingMode) {
    const next = sceneValueNormalizers.toneMappingMode(value)
    if (this.state.mode === next) return
    this.state.mode = next
    this.onToneMappingChange()
  }
}

/**
 * Bloom 泛光设置（`viewer.effects.bloom`）。运行时修改参数不会自动开启 {@link enabled}。
 *
 * Bloom settings (`viewer.effects.bloom`). Writing parameters at runtime never
 * implicitly enables {@link enabled}.
 */
export class EffectsBloomSettings {
  constructor(
    private readonly state: ResolvedEffectsOptions['bloom'],
    private readonly onChange: () => void
  ) {}

  /** 是否启用 Bloom，默认 `false`。Whether bloom is enabled. Defaults to `false`. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onChange()
  }

  /** Bloom 强度。Bloom intensity. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    const next = sceneValueNormalizers.bloomIntensity(value)
    if (this.state.intensity === next) return
    this.state.intensity = next
    this.onChange()
  }

  /** Bloom 扩散半径。Bloom radius. */
  get radius(): number {
    return this.state.radius
  }

  set radius(value: number) {
    const next = sceneValueNormalizers.bloomRadius(value)
    if (this.state.radius === next) return
    this.state.radius = next
    this.onChange()
  }

  /** 线性 HDR 亮度提取阈值。Linear HDR luminance threshold. */
  get luminanceThreshold(): number {
    return this.state.luminanceThreshold
  }

  set luminanceThreshold(value: number) {
    const next = sceneValueNormalizers.bloomLuminanceThreshold(value)
    if (this.state.luminanceThreshold === next) return
    this.state.luminanceThreshold = next
    this.onChange()
  }

  /** 亮度阈值过渡宽度。Luminance threshold smoothing. */
  get luminanceSmoothing(): number {
    return this.state.luminanceSmoothing
  }

  set luminanceSmoothing(value: number) {
    const next = sceneValueNormalizers.bloomLuminanceSmoothing(value)
    if (this.state.luminanceSmoothing === next) return
    this.state.luminanceSmoothing = next
    this.onChange()
  }
}

/**
 * 镜头光晕阈值设置（`viewer.effects.lensFlare.threshold`）。
 *
 * Lens flare threshold settings (`viewer.effects.lensFlare.threshold`).
 */
export class EffectsLensFlareThresholdSettings {
  constructor(
    private readonly state: ResolvedEffectsOptions['lensFlare']['threshold'],
    private readonly onChange: () => void
  ) {}

  /** 亮部提取阈值。Bright-pass threshold level. */
  get level(): number {
    return this.state.level
  }

  set level(value: number) {
    const next = sceneValueNormalizers.lensFlareThresholdLevel(value)
    if (this.state.level === next) return
    this.state.level = next
    this.onChange()
  }

  /** 亮部提取过渡宽度。Bright-pass threshold range. */
  get range(): number {
    return this.state.range
  }

  set range(value: number) {
    const next = sceneValueNormalizers.lensFlareThresholdRange(value)
    if (this.state.range === next) return
    this.state.range = next
    this.onChange()
  }
}

/**
 * 镜头光晕设置（`viewer.effects.lensFlare`）。运行时修改参数不会自动开启 {@link enabled}。
 *
 * Lens flare settings (`viewer.effects.lensFlare`). Writing parameters at
 * runtime never implicitly enables {@link enabled}.
 */
export class EffectsLensFlareSettings {
  /** 亮部提取阈值。Bright-pass threshold options. */
  readonly threshold: EffectsLensFlareThresholdSettings

  constructor(
    private readonly state: ResolvedEffectsOptions['lensFlare'],
    private readonly onChange: () => void
  ) {
    this.threshold = new EffectsLensFlareThresholdSettings(state.threshold, onChange)
  }

  /** 是否启用镜头光晕，默认 `true`。Whether lens flare is enabled. Defaults to `true`. */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    if (this.state.enabled === value) return
    this.state.enabled = value
    this.onChange()
  }

  /** 光晕强度。Lens flare intensity. */
  get intensity(): number {
    return this.state.intensity
  }

  set intensity(value: number) {
    const next = sceneValueNormalizers.lensFlareIntensity(value)
    if (this.state.intensity === next) return
    this.state.intensity = next
    this.onChange()
  }

  /** 光晕质量档位。Lens flare quality preset. */
  get quality(): LensFlareQuality {
    return this.state.quality
  }

  set quality(value: LensFlareQuality) {
    const next = sceneValueNormalizers.lensFlareQuality(value)
    if (this.state.quality === next) return
    this.state.quality = next
    this.onChange()
  }
}

/**
 * 后处理抗锯齿设置（`viewer.effects.antiAliasing`）。
 *
 * Post-process anti-aliasing settings (`viewer.effects.antiAliasing`).
 */
export class EffectsAntiAliasingSettings {
  constructor(
    private readonly state: ResolvedEffectsOptions['antiAliasing'],
    private readonly onChange: () => void,
    private readonly getBackend?: () => PipelineBackend
  ) {}

  /**
   * 抗锯齿模式：`'auto' | 'none' | 'smaa' | 'taa'`，默认 `'auto'`。
   * 显式设置当前后端不支持的模式时抛出 `UnsupportedCapabilityError` 且保持原状态不变。
   *
   * Anti-aliasing mode: `'auto' | 'none' | 'smaa' | 'taa'`. Defaults to `'auto'`.
   * Throws `UnsupportedCapabilityError` without modifying state if unsupported
   * by the active backend.
   */
  get mode(): AntiAliasingMode {
    return this.state.mode
  }

  set mode(value: AntiAliasingMode) {
    if (this.getBackend) {
      resolveAntiAliasingMode(this.getBackend(), value)
    }
    if (this.state.mode === value) return
    this.state.mode = value
    this.onChange()
  }
}

/**
 * 抖动防色带设置（`viewer.effects.dithering`）。
 *
 * Dithering settings (`viewer.effects.dithering`).
 */
export class EffectsDitheringSettings {
  constructor(
    private readonly state: ResolvedEffectsOptions['dithering'],
    private readonly onChange: () => void,
    private readonly getBackend?: () => PipelineBackend
  ) {}

  /**
   * 是否启用抖动防色带，默认 `false`。
   * 在不支持的后端显式设为 `true` 时抛出 `UnsupportedCapabilityError` 且保持原状态不变。
   *
   * Whether dithering is enabled. Defaults to `false`. Throws
   * `UnsupportedCapabilityError` without modifying state when explicitly enabled
   * on an unsupported backend.
   */
  get enabled(): boolean {
    return this.state.enabled
  }

  set enabled(value: boolean) {
    const next = Boolean(value)
    if (next && this.getBackend) {
      assertEffectCapability(this.getBackend(), 'dithering', true)
    }
    if (this.state.enabled === next) return
    this.state.enabled = next
    this.onChange()
  }
}

/**
 * 内置画面效果单一事实来源门面（`viewer.effects`）。
 *
 * Single-source-of-truth built-in visual effects facade (`viewer.effects`).
 */
export class EffectsSettings {
  static {
    createEffectsSettings = (options = {}, hooks = {}) => new EffectsSettings(options, hooks)
  }

  /** 曝光设置。Exposure settings. */
  readonly exposure: EffectsExposureSettings
  /** 色调映射设置。Tone-mapping settings. */
  readonly toneMapping: EffectsToneMappingSettings
  /** Bloom 泛光设置。Bloom settings. */
  readonly bloom: EffectsBloomSettings
  /** 镜头光晕设置。Lens flare settings. */
  readonly lensFlare: EffectsLensFlareSettings
  /** 后处理抗锯齿设置。Post-process anti-aliasing settings. */
  readonly antiAliasing: EffectsAntiAliasingSettings
  /** 抖动防色带设置。Dithering settings. */
  readonly dithering: EffectsDitheringSettings

  private constructor(
    options: EffectsOptions | ResolvedEffectsOptions,
    hooks: EffectsSettingsHooks
  ) {
    const backend = hooks.getBackend?.()
    const state = resolveEffectsOptions(options, backend)
    const onChange = hooks.onChange ?? (() => {})
    const onToneMappingChange = hooks.onToneMappingChange ?? (() => {})

    let setCurrentExposure: (value: number) => void = () => {}
    this.exposure = new EffectsExposureSettings(state.exposure, onToneMappingChange, (setter) => {
      setCurrentExposure = setter
    })
    this.toneMapping = new EffectsToneMappingSettings(state.toneMapping, onToneMappingChange)
    this.bloom = new EffectsBloomSettings(state.bloom, onChange)
    this.lensFlare = new EffectsLensFlareSettings(state.lensFlare, onChange)
    this.antiAliasing = new EffectsAntiAliasingSettings(
      state.antiAliasing,
      onChange,
      hooks.getBackend
    )
    this.dithering = new EffectsDitheringSettings(
      state.dithering,
      onChange,
      hooks.getBackend
    )

    effectsHooks.set(this, {
      setCurrentExposure,
      getResolvedAntiAliasingMode: () => {
        const activeBackend = hooks.getBackend?.()
        if (!activeBackend) {
          return state.antiAliasing.mode === 'auto' ? 'smaa' : state.antiAliasing.mode
        }
        return resolveAntiAliasingMode(activeBackend, state.antiAliasing.mode)
      }
    })
  }
}
