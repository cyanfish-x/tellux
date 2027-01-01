import type {
  AntiAliasingMode,
  PipelineBackend,
  PipelinePhase,
  PipelineResource,
  ResolvedAntiAliasingMode
} from '../types/pipeline'
import { cloudAltitudeFade, shouldRenderCloudPass } from './cloudAltitudeFade'

/**
 * 按后端划分的能力矩阵描述。
 *
 * Capability matrix describing what a specific rendering backend supports.
 */
export interface BackendCapabilityMatrix {
  /**
   * 渲染后端名称。
   *
   * Rendering backend identifier.
   */
  readonly backend: PipelineBackend
  /**
   * 后处理抗锯齿能力描述。
   *
   * Post-processing anti-aliasing capabilities.
   */
  readonly antiAliasing: {
    /**
     * `mode: 'auto'` 时的默认解析结果。
     *
     * Default resolved mode when `antiAliasing.mode` is `'auto'`.
     */
    readonly defaultMode: ResolvedAntiAliasingMode
    /**
     * 后端合法的抗锯齿模式集合。
     *
     * Valid anti-aliasing modes for this backend.
     */
    readonly supportedModes: readonly AntiAliasingMode[]
    /**
     * 是否支持 SMAA 后处理抗锯齿。
     *
     * Whether SMAA post-process anti-aliasing is supported.
     */
    readonly smaa: boolean
    /**
     * 是否支持 TAA 时间抗锯齿。
     *
     * Whether TAA temporal anti-aliasing is supported.
     */
    readonly taa: boolean
  }
  /**
   * 内置画面效果支持情况。
   *
   * Built-in visual effect support flags.
   */
  readonly effects: {
    /** 是否支持 Bloom 泛光。Whether Bloom is supported. */
    readonly bloom: boolean
    /** 是否支持镜头光晕。Whether Lens Flare is supported. */
    readonly lensFlare: boolean
    /** 是否支持抖动防色带。Whether Dithering is supported. */
    readonly dithering: boolean
    /** 是否支持描边高亮。Whether Outline highlight effect is supported. */
    readonly outline: boolean
  }
  /**
   * 自然环境子系统支持情况。
   *
   * Environment subsystem support flags.
   */
  readonly environment: {
    /** 是否支持大气渲染。Whether atmosphere rendering is supported. */
    readonly atmosphere: boolean
    /** 关闭大气后是否承诺独立天空绘制。Whether independent sky without atmosphere is supported. */
    readonly independentSkyWithoutAtmosphere: boolean
    /** 是否支持体积云渲染。Whether volumetric clouds are supported. */
    readonly clouds: boolean
    /** 是否支持像素级局部光照遮罩 Pass。Whether per-pixel LightingMaskPass is supported. */
    readonly lightingMaskPass: boolean
  }
  /**
   * 自定义渲染管线挂点与资源能力。
   *
   * Custom rendering pipeline hook and resource capabilities.
   */
  readonly pipeline: {
    /** 已开放的逻辑挂点列表。Supported logical hook phases. */
    readonly supportedPhases: readonly PipelinePhase[]
    /** 已开放的输入资源列表。Supported input resource identifiers. */
    readonly supportedResources: readonly PipelineResource[]
  }
}

/**
 * 显式请求了当前后端不支持的能力时抛出的结构化错误。
 *
 * Structured error thrown when a caller explicitly requests a capability that
 * is unsupported by the active rendering backend.
 */
export class UnsupportedCapabilityError extends Error {
  /**
   * 被拒绝的能力标识符。
   *
   * Identifier of the unsupported capability.
   */
  readonly capability: string
  /**
   * 当前实际运行后端。
   *
   * Active rendering backend.
   */
  readonly backend: PipelineBackend
  /**
   * 当前后端或跨后端的可选替代路径。
   *
   * Alternative options or paths available to the caller.
   */
  readonly alternatives: readonly string[]

  constructor(
    capability: string,
    backend: PipelineBackend,
    alternatives: readonly string[],
    detail?: string
  ) {
    const suffix = alternatives.length > 0
      ? ` Available options: ${alternatives.join(', ')}.`
      : ''
    const extra = detail ? ` ${detail}` : ''
    super(
      `Tellux capability "${capability}" is not supported on backend "${backend}".${extra}${suffix}`
    )
    this.name = 'UnsupportedCapabilityError'
    this.capability = capability
    this.backend = backend
    this.alternatives = Object.freeze([...alternatives])
  }
}

/**
 * 云层运行态不可用原因。
 *
 * Reason why volumetric clouds are currently inactive.
 */
export type CloudInactiveReason =
  | 'backend-unsupported'
  | 'hidden-by-user'
  | 'atmosphere-disabled'
  | 'textures-not-ready'
  | 'altitude-out-of-range'

/**
 * 评估云层本帧运行状态的输入参数。
 *
 * Inputs used to evaluate whether volumetric clouds are active for the current frame.
 */
export interface CloudStateEvaluationInput {
  /** 当前实际运行后端。Active rendering backend. */
  readonly backend: PipelineBackend
  /** 用户意图（`clouds.show`）。User visibility intent (`clouds.show`). */
  readonly show: boolean
  /** 大气是否开启（`atmosphere.show`）。Whether atmosphere is enabled. */
  readonly atmosphereShow: boolean
  /** 云层纹理是否已就绪。Whether cloud textures are loaded and ready. */
  readonly texturesReady: boolean
  /** 当前相机椭球高（米），缺失时为 `null`。Current camera ellipsoid height in meters, or `null`. */
  readonly cameraHeight: number | null
  /** 上一帧云层是否处于绘制态，用于高度回差。Previous active state for altitude hysteresis. */
  readonly wasActive?: boolean
}

/**
 * 云层意图与实际运行态的分离评估结果。
 *
 * Evaluated cloud state separating user intent (`show`) from actual runtime activity (`active`).
 */
export interface CloudRuntimeEvaluation {
  /** 用户意图，原样保留不被篡改。Preserved user intent (`clouds.show`). */
  readonly show: boolean
  /** 本帧实际是否绘制体积云。Whether volumetric clouds are actually active this frame. */
  readonly active: boolean
  /** 高度淡出系数（`0`–`1`）。Altitude fade multiplier (`0`–`1`). */
  readonly fade: number
  /** 未激活原因；激活时为 `null`。Reason when inactive, or `null` when active. */
  readonly reason: CloudInactiveReason | null
}

/**
 * 评估天空与大气依赖状态的输入参数。
 *
 * Inputs used to evaluate sky visibility dependency on atmosphere.
 */
export interface SkyStateEvaluationInput {
  /** 当前实际运行后端。Active rendering backend. */
  readonly backend: PipelineBackend
  /** 用户意图（`sky.show`）。User sky visibility intent (`sky.show`). */
  readonly skyShow: boolean
  /** 大气是否开启（`atmosphere.show`）。Whether atmosphere is enabled. */
  readonly atmosphereShow: boolean
}

/**
 * 天空与大气依赖状态评估结果。
 *
 * Evaluated sky runtime status expressing the current atmosphere dependency boundary.
 */
export interface SkyRuntimeEvaluation {
  /** 用户意图（`sky.show`）。Preserved user intent (`sky.show`). */
  readonly show: boolean
  /** 本帧实际是否绘制天空。Whether the sky is actually rendered this frame. */
  readonly active: boolean
  /** 当前后端是否支持关闭大气后的独立天空。Whether independent sky without atmosphere is supported. */
  readonly independentSkySupported: boolean
  /** 未激活原因；激活时为 `null`。Reason when inactive, or `null` when active. */
  readonly reason: 'hidden-by-user' | 'requires-atmosphere' | null
}

/**
 * 可校验的环境与内置效果选项子集。
 *
 * Subset of environment and built-in effect options validated against backend capabilities.
 */
export interface EnvironmentCapabilityValidationInput {
  /** 抗锯齿配置。Anti-aliasing options. */
  readonly antiAliasing?: { readonly mode?: AntiAliasingMode }
  /** 是否显式开启/关闭抖动。Explicit dithering flag. */
  readonly dithering?: boolean | { readonly enabled?: boolean }
  /** 是否显式开启/关闭描边高亮。Explicit outline highlight flag. */
  readonly outline?: boolean | { readonly enabled?: boolean }
  /** 体积云显式开关。Explicit volumetric clouds flag. */
  readonly clouds?: boolean | { readonly show?: boolean }
  /** 大气显式开关。Explicit atmosphere flag. */
  readonly atmosphere?: boolean | { readonly show?: boolean }
  /** 天空显式开关。Explicit sky flag. */
  readonly sky?: boolean | { readonly show?: boolean }
}

const WEBGL_CAPABILITIES: BackendCapabilityMatrix = Object.freeze({
  backend: 'webgl',
  antiAliasing: Object.freeze({
    defaultMode: 'smaa',
    supportedModes: Object.freeze(['auto', 'none', 'smaa'] as const),
    smaa: true,
    taa: false
  }),
  effects: Object.freeze({
    bloom: true,
    lensFlare: true,
    dithering: true,
    outline: true
  }),
  environment: Object.freeze({
    atmosphere: true,
    independentSkyWithoutAtmosphere: false,
    clouds: true,
    lightingMaskPass: true
  }),
  pipeline: Object.freeze({
    supportedPhases: Object.freeze(['afterScene', 'beforeToneMapping'] as const),
    supportedResources: Object.freeze(['color'] as const)
  })
})

const WEBGPU_CAPABILITIES: BackendCapabilityMatrix = Object.freeze({
  backend: 'webgpu',
  antiAliasing: Object.freeze({
    defaultMode: 'none',
    supportedModes: Object.freeze(['auto', 'none', 'taa'] as const),
    smaa: false,
    taa: true
  }),
  effects: Object.freeze({
    bloom: true,
    lensFlare: true,
    dithering: false,
    outline: false
  }),
  environment: Object.freeze({
    atmosphere: true,
    independentSkyWithoutAtmosphere: false,
    clouds: false,
    lightingMaskPass: false
  }),
  pipeline: Object.freeze({
    supportedPhases: Object.freeze(['afterScene', 'beforeToneMapping'] as const),
    supportedResources: Object.freeze(['color'] as const)
  })
})

/**
 * 获取指定渲染后端的只读能力矩阵。
 *
 * Returns the frozen capability matrix for the given rendering backend.
 */
export function getBackendCapabilities(backend: PipelineBackend): BackendCapabilityMatrix {
  return backend === 'webgpu' ? WEBGPU_CAPABILITIES : WEBGL_CAPABILITIES
}

/**
 * 按实际运行后端解析抗锯齿模式。
 *
 * - `'auto'` 或省略：WebGL 返回 `'smaa'`，WebGPU 返回 `'none'`；
 * - `'none'`：双后端均返回 `'none'` 且不报错；
 * - 显式指定当前后端不支持的模式时抛出 {@link UnsupportedCapabilityError}。
 *
 * Resolves the requested anti-aliasing mode for the active backend.
 */
export function resolveAntiAliasingMode(
  backend: PipelineBackend,
  mode: AntiAliasingMode = 'auto'
): ResolvedAntiAliasingMode {
  const matrix = getBackendCapabilities(backend)
  if (mode === 'auto') {
    return matrix.antiAliasing.defaultMode
  }
  if (mode === 'none') {
    return 'none'
  }
  if (mode === 'smaa') {
    if (matrix.antiAliasing.smaa) return 'smaa'
    throw new UnsupportedCapabilityError(
      'antiAliasing.smaa',
      backend,
      ['"auto" (resolves to "none")', '"none"', '"taa"', 'switch renderer backend to "webgl"']
    )
  }
  if (mode === 'taa') {
    if (matrix.antiAliasing.taa) return 'taa'
    throw new UnsupportedCapabilityError(
      'antiAliasing.taa',
      backend,
      ['"auto" (resolves to "smaa")', '"none"', '"smaa"', 'switch renderer backend to "webgpu"']
    )
  }
  throw new UnsupportedCapabilityError(
    `antiAliasing.${String(mode)}`,
    backend,
    matrix.antiAliasing.supportedModes.map((item) => `"${item}"`)
  )
}

/**
 * 校验内置效果能力请求；显式关闭（`false`）或未指定（`undefined`）绝不报错。
 *
 * Validates a built-in effect capability request. Explicit `false` or
 * `undefined` never throws.
 */
export function assertEffectCapability(
  backend: PipelineBackend,
  effect: keyof BackendCapabilityMatrix['effects'],
  enabled: boolean | undefined
): void {
  if (enabled !== true) return
  const matrix = getBackendCapabilities(backend)
  if (matrix.effects[effect]) return
  const alternatives = [
    `set ${effect} to false`,
    'switch renderer backend to "webgl"'
  ]
  throw new UnsupportedCapabilityError(`effects.${effect}`, backend, alternatives)
}

/**
 * 校验自然环境能力请求；显式关闭（`false`）或未指定（`undefined`）绝不报错。
 *
 * Validates an environment capability request. Explicit `false` or
 * `undefined` never throws.
 */
export function assertEnvironmentCapability(
  backend: PipelineBackend,
  capability: 'clouds' | 'atmosphere' | 'lightingMaskPass',
  enabled: boolean | undefined
): void {
  if (enabled !== true) return
  const matrix = getBackendCapabilities(backend)
  if (matrix.environment[capability]) return
  const alternatives = [
    `set ${capability} to false`,
    'switch renderer backend to "webgl"'
  ]
  throw new UnsupportedCapabilityError(`environment.${capability}`, backend, alternatives)
}

function readBooleanFlag(
  value: boolean | { readonly enabled?: boolean } | { readonly show?: boolean } | undefined,
  key: 'enabled' | 'show'
): boolean | undefined {
  if (typeof value === 'boolean') return value
  if (value && typeof value === 'object' && key in value) {
    return (value as Record<string, boolean | undefined>)[key]
  }
  return undefined
}

/**
 * 批量校验环境与内置效果选项；仅当显式开启当前后端不支持的功能时抛出错误。
 *
 * Validates a batch of environment and effect options against the active
 * backend capability matrix. Only explicit enablement of unsupported features throws.
 */
export function assertEnvironmentOptions(
  backend: PipelineBackend,
  options: EnvironmentCapabilityValidationInput
): void {
  if (options.antiAliasing?.mode !== undefined) {
    resolveAntiAliasingMode(backend, options.antiAliasing.mode)
  }
  assertEffectCapability(backend, 'dithering', readBooleanFlag(options.dithering, 'enabled'))
  assertEffectCapability(backend, 'outline', readBooleanFlag(options.outline, 'enabled'))
  assertEnvironmentCapability(backend, 'clouds', readBooleanFlag(options.clouds, 'show'))
  assertEnvironmentCapability(backend, 'atmosphere', readBooleanFlag(options.atmosphere, 'show'))
}

/**
 * 评估体积云本帧实际运行状态（`active`），同时原样保留用户意图（`show`）。
 *
 * 当后端支持云层且用户意图为 `true` 时，只有大气开启、云纹理就绪且相机高度在绘制范围内
 * 才返回 `active: true`；条件恢复后自动重新变为 `true`，不会篡改 `show`。
 *
 * Evaluates actual volumetric cloud runtime activity (`active`) while keeping
 * user intent (`show`) untouched.
 */
export function evaluateCloudRuntimeState(
  input: CloudStateEvaluationInput
): CloudRuntimeEvaluation {
  const matrix = getBackendCapabilities(input.backend)
  const { show } = input

  if (!matrix.environment.clouds) {
    return Object.freeze({
      show,
      active: false,
      fade: 0,
      reason: 'backend-unsupported'
    })
  }
  if (!show) {
    return Object.freeze({
      show,
      active: false,
      fade: 0,
      reason: 'hidden-by-user'
    })
  }
  if (!input.atmosphereShow) {
    return Object.freeze({
      show,
      active: false,
      fade: 0,
      reason: 'atmosphere-disabled'
    })
  }
  if (!input.texturesReady) {
    return Object.freeze({
      show,
      active: false,
      fade: 0,
      reason: 'textures-not-ready'
    })
  }

  const fade = cloudAltitudeFade(input.cameraHeight)
  const active = shouldRenderCloudPass(input.cameraHeight, input.wasActive ?? false)
  return Object.freeze({
    show,
    active,
    fade: active ? fade : 0,
    reason: active ? null : 'altitude-out-of-range'
  })
}

/**
 * 评估天空可见性与大气开关的依赖关系。当前双后端均不承诺关闭大气后仍可独立保留天空。
 *
 * Evaluates sky visibility against its atmosphere dependency. Neither backend
 * currently promises independent sky rendering when atmosphere is disabled.
 */
export function evaluateSkyRuntimeState(
  input: SkyStateEvaluationInput
): SkyRuntimeEvaluation {
  const matrix = getBackendCapabilities(input.backend)
  const independentSkySupported = matrix.environment.independentSkyWithoutAtmosphere

  if (!input.skyShow) {
    return Object.freeze({
      show: false,
      active: false,
      independentSkySupported,
      reason: 'hidden-by-user'
    })
  }
  if (!input.atmosphereShow && !independentSkySupported) {
    return Object.freeze({
      show: true,
      active: false,
      independentSkySupported,
      reason: 'requires-atmosphere'
    })
  }
  return Object.freeze({
    show: true,
    active: true,
    independentSkySupported,
    reason: null
  })
}
