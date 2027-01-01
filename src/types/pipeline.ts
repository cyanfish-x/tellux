import type * as THREE from 'three'
import type { ThreeEffectPass } from '../effects'
import type {
  WebGPUPostProcessNode,
  WebGPUPostProcessScenePass
} from '../rendering/WebGPUPostProcessingManager'

/**
 * 渲染管线后端标识。
 *
 * Rendering pipeline backend identifier.
 */
export type PipelineBackend = 'webgl' | 'webgpu'

/**
 * 首批已开放的管线逻辑挂点。
 *
 * - `'afterScene'`：场景、大气、云层与透明内容合成之后，Bloom / LensFlare 等 HDR 效果之前；
 * - `'beforeToneMapping'`：内置 HDR 效果链结束后、ToneMapping 与最终输出颜色空间转换之前。
 *
 * Initial logical hook phases supported by the pipeline:
 *
 * - `'afterScene'`: after scene, atmosphere, clouds and transparent submission,
 *   before built-in HDR effects such as Bloom and LensFlare;
 * - `'beforeToneMapping'`: after built-in HDR effects and before tone mapping
 *   and final output color conversion.
 */
export type PipelinePhase = 'afterScene' | 'beforeToneMapping'

/**
 * 首批已开放的管线输入资源需求。当前仅开放线性 HDR 颜色输入。
 *
 * Initial input resources supported by custom pipeline stages. Currently only
 * linear HDR color input is supported.
 */
export type PipelineResource = 'color'

/**
 * 管线阶段工作颜色空间标注。
 *
 * Working color space annotation for a pipeline stage.
 */
export type PipelineColorSpace = 'linear-hdr' | 'display'

/**
 * 抗锯齿模式配置。`'auto'` 在 WebGL 选择 SMAA，在 WebGPU 保持默认关闭 TAA；
 * `'none'` 仅关闭后处理抗锯齿且在双后端均合法。
 *
 * Anti-aliasing mode configuration. `'auto'` resolves to SMAA on WebGL and
 * keeps TAA disabled by default on WebGPU; `'none'` disables post-process
 * anti-aliasing on both backends without error.
 */
export type AntiAliasingMode = 'auto' | 'none' | 'smaa' | 'taa'

/**
 * 解析后的实际后处理抗锯齿模式。
 *
 * Resolved runtime post-processing anti-aliasing mode.
 */
export type ResolvedAntiAliasingMode = 'none' | 'smaa' | 'taa'

/**
 * 管线能力查询参数。
 *
 * Capability query options for `pipeline.supports(...)`.
 */
export interface PipelineSupportQuery {
  /**
   * 待查询的逻辑挂点名称。
   *
   * Logical hook phase to query.
   */
  readonly phase: string
  /**
   * 待查询的输入资源列表；省略时默认为 `['color']`。
   *
   * Input resources required by the stage; defaults to `['color']` when omitted.
   */
  readonly requires?: readonly string[]
}

/**
 * WebGL 自定义阶段工厂上下文。
 *
 * Context passed to a WebGL custom stage factory.
 */
export interface PipelineStageWebGLContext {
  /**
   * 当前渲染相机。
   *
   * Active rendering camera.
   */
  readonly camera: THREE.PerspectiveCamera
  /**
   * 当前 WebGL 渲染器。
   *
   * Active WebGL renderer.
   */
  readonly renderer: THREE.WebGLRenderer
  /**
   * 当前阶段挂载的逻辑挂点。
   *
   * Logical phase where the stage is mounted.
   */
  readonly phase: PipelinePhase
}

/**
 * WebGL 自定义阶段工厂返回的封装对象，支持附带独立的尺寸同步与清理函数。
 *
 * Wrapped WebGL pass instance returned by a stage factory, allowing dedicated
 * resize and disposal callbacks.
 */
export interface PipelineWebGLPassWrapper {
  /**
   * 实际参与 `setEffects` 执行的 Pass / Effect 适配器。
   *
   * Pass / effect adapter executed inside the WebGL `setEffects` chain.
   */
  readonly pass: ThreeEffectPass
  /**
   * 视口尺寸或像素比变更回调。
   *
   * Callback invoked when viewport size or pixel ratio changes.
   */
  setSize?(width: number, height: number, pixelRatio: number): void
  /**
   * 阶段私有资源清理函数（引擎保证恰好调用一次）。
   *
   * Private resource cleanup callback (guaranteed to be invoked once).
   */
  dispose?(): void
}

/**
 * WebGL 自定义阶段工厂返回值：既可直接返回 `ThreeEffectPass`，也可返回封装对象。
 *
 * Return value of a WebGL stage factory: either a `ThreeEffectPass` directly or
 * a wrapped object with optional lifecycle hooks.
 */
export type PipelineWebGLStageResult = ThreeEffectPass | PipelineWebGLPassWrapper

/**
 * WebGPU 自定义阶段节点构建上下文。
 *
 * Context passed to a WebGPU custom stage composer callback.
 */
export interface PipelineStageWebGPUContext {
  /**
   * 共享的场景渲染 Pass（只读访问颜色、深度等纹理节点）。
   *
   * Shared scene render pass providing read-only access to scene outputs.
   */
  readonly scenePass: WebGPUPostProcessScenePass
  /**
   * 当前渲染相机。
   *
   * Active rendering camera.
   */
  readonly camera: THREE.PerspectiveCamera
  /**
   * 当前阶段挂载的逻辑挂点。
   *
   * Logical phase where the stage is mounted.
   */
  readonly phase: PipelinePhase
}

/**
 * 自定义管线阶段的效果实现定义。可按需同时提供双后端实现，或仅提供当前后端实现。
 *
 * Effect implementation definition for a custom pipeline stage. May supply
 * implementations for both backends or only for the active backend.
 */
export interface PipelineStageEffect {
  /**
   * WebGL 后端的自定义 Effect / Pass 工厂。
   *
   * WebGL backend factory returning a custom pass or effect wrapper.
   */
  readonly webgl?: (context: PipelineStageWebGLContext) => PipelineWebGLStageResult
  /**
   * WebGPU 后端的自定义 TSL / 节点变换回调。
   *
   * WebGPU backend callback transforming an input linear HDR color node into an
   * output linear HDR color node.
   */
  readonly webgpu?: (
    inputColorNode: WebGPUPostProcessNode,
    context: PipelineStageWebGPUContext
  ) => WebGPUPostProcessNode
  /**
   * 可选的视口尺寸与像素比同步回调。
   *
   * Optional viewport size and pixel ratio synchronization callback.
   */
  setSize?(width: number, height: number, pixelRatio: number): void
  /**
   * 可选的阶段私有资源清理函数；引擎保证在移除、回滚或销毁时恰好释放一次。
   *
   * Optional private resource cleanup callback; guaranteed to be called once
   * on removal, rollback, or pipeline disposal.
   */
  dispose?(): void
}

/**
 * 注册自定义管线阶段的参数。
 *
 * Options for registering a custom stage on `pipeline.stages.add(...)`.
 */
export interface PipelineStageOptions {
  /**
   * 阶段唯一标识（在当前管线用户阶段集合内唯一）。
   *
   * Unique stage identifier within the pipeline's user stage collection.
   */
  readonly id: string
  /**
   * 阶段挂载的逻辑挂点。
   *
   * Logical hook phase for the stage.
   */
  readonly phase: PipelinePhase
  /**
   * 输入资源需求列表；省略时默认为 `['color']`。
   *
   * Required input resources; defaults to `['color']` when omitted.
   */
  readonly requires?: readonly PipelineResource[]
  /**
   * 初始启用状态；省略时默认为 `true`。
   *
   * Initial enabled state; defaults to `true` when omitted.
   */
  readonly enabled?: boolean
  /**
   * 阶段效果实现。
   *
   * Effect implementation for the stage.
   */
  readonly effect: PipelineStageEffect
}

/**
 * 已注册的自定义管线阶段句柄。
 *
 * Handle representing a registered custom pipeline stage.
 */
export interface PipelineStageHandle {
  /**
   * 阶段唯一标识。
   *
   * Unique stage identifier.
   */
  readonly id: string
  /**
   * 阶段所在的逻辑挂点。
   *
   * Logical phase where the stage is mounted.
   */
  readonly phase: PipelinePhase
  /**
   * 是否启用该阶段。设为 `false` 会停止该段绘制并释放额外附件需求，但保留句柄以便重新开启。
   *
   * Whether the stage is enabled. Setting `false` stops drawing this stage and
   * drops extra attachment demands while keeping the handle registered.
   */
  enabled: boolean
  /**
   * 句柄是否已从管线移除。
   *
   * Whether the handle has been removed from the pipeline.
   */
  readonly removed: boolean
  /**
   * 从管线移除该阶段并释放其私有资源（幂等）。
   *
   * Removes the stage from the pipeline and disposes its private resources (idempotent).
   */
  remove(): boolean
}

/**
 * 自定义管线阶段统一集合契约。
 *
 * Unified collection contract for user-registered pipeline stages.
 */
export interface PipelineStageCollection extends Iterable<PipelineStageHandle> {
  /**
   * 当前用户注册阶段数量。
   *
   * Number of user-registered stages currently in the collection.
   */
  readonly size: number
  /**
   * 注册新的自定义管线阶段并返回句柄。校验或构建失败时抛出错误并保持上一条可用管线。
   *
   * Registers a new custom stage and returns its handle. Throws on validation
   * or build failure while preserving the previous working pipeline.
   */
  add(options: PipelineStageOptions): PipelineStageHandle
  /**
   * 按 ID 获取阶段句柄，不存在时返回 `null`。
   *
   * Looks up a stage handle by ID, returning `null` if not found.
   */
  get(id: string): PipelineStageHandle | null
  /**
   * 判断集合中是否存在指定 ID 的阶段。
   *
   * Returns whether a stage with the given ID exists in the collection.
   */
  has(id: string): boolean
  /**
   * 返回当前用户阶段的有序只读快照数组。
   *
   * Returns an ordered snapshot array of user-registered stage handles.
   */
  list(): PipelineStageHandle[]
  /**
   * 按 ID 或句柄身份移除阶段；旧句柄或跨实例句柄返回 `false`。
   *
   * Removes a stage by ID or handle identity; stale or foreign handles return `false`.
   */
  remove(target: string | PipelineStageHandle): boolean
  /**
   * 移除全部用户注册阶段，不影响系统合成、内置效果与最终输出。
   *
   * Removes all user-registered stages without affecting system compositing,
   * built-in effects, or final output.
   */
  removeAll(): void
}

/**
 * 管线检查快照中的单个逻辑阶段条目。
 *
 * Read-only snapshot entry describing a single logical stage in the pipeline.
 */
export interface PipelineStageInspection {
  /**
   * 阶段标识。
   *
   * Stage identifier.
   */
  readonly id: string
  /**
   * 阶段归属：系统阶段或用户注册阶段。
   *
   * Stage ownership: built-in system stage or user-registered stage.
   */
  readonly kind: 'system' | 'user'
  /**
   * 所属逻辑挂点或管线位置名称。
   *
   * Logical hook phase or pipeline slot name.
   */
  readonly phase: string
  /**
   * 逻辑执行顺序索引（从小到大）。
   *
   * Logical execution order index (ascending).
   */
  readonly order: number
  /**
   * 当前是否启用。
   *
   * Whether the stage is currently enabled.
   */
  readonly enabled: boolean
  /**
   * 阶段工作的颜色空间。
   *
   * Working color space of the stage.
   */
  readonly colorSpace: PipelineColorSpace
  /**
   * 阶段声明的输入资源列表。
   *
   * Input resources declared by the stage.
   */
  readonly requires: readonly string[]
}

/**
 * 管线只读检查快照。
 *
 * Read-only inspection snapshot of the active pipeline.
 */
export interface PipelineInspection {
  /**
   * 当前运行后端。
   *
   * Active rendering backend.
   */
  readonly backend: PipelineBackend
  /**
   * 按执行顺序排列的全部系统阶段与用户阶段只读快照。
   *
   * Read-only ordered snapshot of all system and user stages.
   */
  readonly stages: readonly PipelineStageInspection[]
}

/**
 * 自定义阶段构建或执行失败事件。
 *
 * Error event emitted when a custom stage fails during build or render.
 */
export interface PipelineStageErrorEvent {
  /**
   * 发生错误的阶段标识。
   *
   * Identifier of the failing stage.
   */
  readonly stageId: string
  /**
   * 阶段所属逻辑挂点。
   *
   * Logical phase of the failing stage.
   */
  readonly phase: string
  /**
   * 当前运行后端。
   *
   * Active rendering backend.
   */
  readonly backend: PipelineBackend
  /**
   * 错误发生的时机：构建阶段或渲染执行阶段。
   *
   * Failure site: stage build or frame render execution.
   */
  readonly stage: 'build' | 'render'
  /**
   * 原始错误对象。
   *
   * Original thrown error.
   */
  readonly error: unknown
}

/**
 * 管线阶段错误回调签名。
 *
 * Callback invoked when a custom pipeline stage fails and is rolled back.
 */
export type PipelineErrorHandler = (event: PipelineStageErrorEvent) => void
