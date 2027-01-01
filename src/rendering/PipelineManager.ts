import type * as THREE from 'three'
import type { ThreeEffectPass } from '../effects'
import type {
  PipelineBackend,
  PipelineErrorHandler,
  PipelineInspection,
  PipelinePhase,
  PipelineResource,
  PipelineStageCollection,
  PipelineStageErrorEvent,
  PipelineStageHandle,
  PipelineStageOptions,
  PipelineSupportQuery,
  PipelineWebGLPassWrapper,
  PipelineWebGLStageResult
} from '../types/pipeline'
import {
  UnsupportedCapabilityError,
  getBackendCapabilities
} from './EnvironmentCapabilities'
import type {
  PostProcessingManager,
  WebGLCustomStageEntry
} from './PostProcessingManager'
import {
  WEBGPU_AFTER_SCENE_ORDER,
  WEBGPU_BEFORE_TONE_MAPPING_ORDER,
  type WebGPUPostProcessingManager
} from './WebGPUPostProcessingManager'

/**
 * WebGL 后端管线目标适配器参数。
 *
 * Target configuration binding `PipelineManager` to a WebGL post-processing manager.
 */
export interface WebGLPipelineTarget {
  /** 后端标识。Backend identifier. */
  readonly backend: 'webgl'
  /** WebGL 后处理管理器。WebGL post-processing manager. */
  readonly postProcessing: PostProcessingManager
  /** 当前渲染相机。Active rendering camera. */
  readonly camera: THREE.PerspectiveCamera
  /** 当前 WebGL 渲染器。Active WebGL renderer. */
  readonly renderer: THREE.WebGLRenderer
}

/**
 * WebGPU 后端管线目标适配器参数。
 *
 * Target configuration binding `PipelineManager` to a WebGPU post-processing manager.
 */
export interface WebGPUPipelineTarget {
  /** 后端标识。Backend identifier. */
  readonly backend: 'webgpu'
  /** WebGPU 后处理管理器。WebGPU post-processing manager. */
  readonly postProcessing: WebGPUPostProcessingManager
}

/**
 * `PipelineManager` 可绑定的双后端目标联合类型。
 *
 * Discriminated union of backend targets supported by `PipelineManager`.
 */
export type PipelineTarget = WebGLPipelineTarget | WebGPUPipelineTarget

/**
 * `PipelineManager` 初始化选项。
 *
 * Options for constructing a `PipelineManager`.
 */
export interface PipelineManagerOptions {
  /**
   * 自定义阶段构建或执行出错时的回调。
   *
   * Callback invoked when a custom stage fails during build or frame render.
   */
  readonly onError?: PipelineErrorHandler
}

interface InternalStageRecord {
  readonly id: string
  readonly phase: PipelinePhase
  readonly requires: readonly PipelineResource[]
  readonly handle: PipelineStageHandle
  readonly disposeOnce: () => void
  readonly webglEntry?: WebGLCustomStageEntry
  removeWebGPU?: () => void
  enabled: boolean
  removed: boolean
}

function normalizeWebGLStageResult(result: PipelineWebGLStageResult): {
  pass: ThreeEffectPass
  setSize?: (width: number, height: number, pixelRatio: number) => void
  disposePass: () => void
} {
  if (result && typeof result === 'object' && 'pass' in result && result.pass) {
    const wrapper = result as PipelineWebGLPassWrapper
    if (typeof wrapper.pass.render !== 'function') {
      throw new TypeError('WebGL stage wrapper.pass must implement render().')
    }
    return {
      pass: wrapper.pass,
      setSize: wrapper.setSize ? (w, h, pr) => wrapper.setSize!(w, h, pr) : undefined,
      disposePass: () => {
        if (wrapper.dispose) {
          wrapper.dispose()
        } else {
          wrapper.pass.dispose?.()
        }
      }
    }
  }

  const pass = result as ThreeEffectPass
  if (!pass || typeof pass.render !== 'function') {
    throw new TypeError('WebGL stage factory must return a pass with render() or { pass }.')
  }
  return {
    pass,
    disposePass: () => {
      pass.dispose?.()
    }
  }
}

function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function createStageError(message: string, cause: unknown): Error {
  const err = new Error(message) as Error & { cause?: unknown }
  err.cause = cause
  return err
}

/**
 * 双后端统一的逻辑渲染管线门面。
 *
 * 屏蔽 WebGL Pass 链与 WebGPU TSL 节点图的差异，首批开放 `afterScene` 与
 * `beforeToneMapping` 两个线性 HDR 颜色挂点，提供能力查询、统一集合操作、
 * 只读检查快照、故障回滚与恰好一次的资源释放保证。
 *
 * Unified dual-backend logical rendering pipeline facade. Abstracts over the
 * WebGL effect chain and WebGPU TSL node graph with verified linear-HDR hook
 * phases (`afterScene` and `beforeToneMapping`), capability checks, unified
 * collection management, read-only inspection, failure rollback, and
 * exactly-once resource disposal.
 */
export class PipelineManager {
  /** 当前实际运行后端。Active rendering backend. */
  readonly backend: PipelineBackend
  /** 用户注册的自定义阶段集合。Collection of user-registered custom stages. */
  readonly stages: PipelineStageCollection

  private readonly target: PipelineTarget
  private readonly records = new Map<string, InternalStageRecord>()
  private errorHandler: PipelineErrorHandler | null
  private _lastError: PipelineStageErrorEvent | null = null
  private isDisposed = false

  constructor(target: PipelineTarget, options: PipelineManagerOptions = {}) {
    this.target = target
    this.backend = target.backend
    this.errorHandler = options.onError ?? null

    if (this.target.backend === 'webgl') {
      this.target.postProcessing.setCustomStageErrorHandler((event) => {
        this.recordError(event)
      })
    } else {
      this.target.postProcessing.setStageErrorHandler((event) => {
        this.recordError(event)
      })
    }

    const owner = this
    this.stages = {
      get size() {
        return owner.records.size
      },
      add(stageOptions: PipelineStageOptions) {
        return owner.addStage(stageOptions)
      },
      get(id: string) {
        return owner.records.get(id)?.handle ?? null
      },
      has(id: string) {
        return owner.records.has(id)
      },
      list() {
        return [...owner.records.values()].map((record) => record.handle)
      },
      remove(targetStage: string | PipelineStageHandle) {
        return owner.removeStage(targetStage)
      },
      removeAll() {
        owner.removeAllStages()
      },
      [Symbol.iterator]() {
        return owner.stages.list()[Symbol.iterator]()
      }
    }
  }

  /**
   * 最近一次自定义阶段构建或执行错误事件；无错误时为 `null`。
   *
   * Most recent custom stage build or render error event, or `null` if none.
   */
  get lastError(): PipelineStageErrorEvent | null {
    return this._lastError
  }

  /**
   * 设置或清除自定义阶段错误回调。
   *
   * Sets or clears the callback notified on custom stage failures.
   */
  setErrorHandler(handler: PipelineErrorHandler | null): void {
    this.errorHandler = handler
  }

  /**
   * 查询当前实际后端是否支持指定逻辑挂点与输入资源组合。
   *
   * Queries whether the active backend supports the given logical hook phase
   * and input resource requirements.
   */
  supports(query: PipelineSupportQuery): boolean {
    if (!query || typeof query.phase !== 'string') return false
    const matrix = getBackendCapabilities(this.backend)
    if (!matrix.pipeline.supportedPhases.includes(query.phase as PipelinePhase)) {
      return false
    }
    const requires = query.requires ?? ['color']
    if (!Array.isArray(requires)) return false
    return requires.every((resource) =>
      matrix.pipeline.supportedResources.includes(resource as PipelineResource)
    )
  }

  /**
   * 返回当前管线的只读检查快照，包含后端名、系统阶段、用户阶段、顺序、启用状态与颜色空间。
   *
   * Returns a deeply frozen inspection snapshot of the active pipeline including
   * backend name, system and user logical stages, ordering, enabled state, and
   * color space annotations.
   */
  inspect(): PipelineInspection {
    const stages = this.target.postProcessing.getLogicalStages()
    return Object.freeze({
      backend: this.backend,
      stages: Object.freeze(stages.map((stage) => Object.freeze({
        ...stage,
        requires: Object.freeze([...stage.requires])
      })))
    })
  }

  /**
   * 销毁管线管理器并恰好释放一次所有用户阶段私有资源（幂等）。
   *
   * Disposes the pipeline manager and disposes every user stage resource once
   * (idempotent).
   */
  dispose(): void {
    if (this.isDisposed) return
    this.isDisposed = true
    this.removeAllStages()
    if (this.target.backend === 'webgl') {
      this.target.postProcessing.setCustomStageErrorHandler(null)
    } else {
      this.target.postProcessing.setStageErrorHandler(null)
    }
  }

  private addStage(options: PipelineStageOptions): PipelineStageHandle {
    if (this.isDisposed) {
      throw new Error(`Tellux pipeline on backend "${this.backend}" has been disposed.`)
    }
    if (!options || typeof options.id !== 'string' || options.id.trim().length === 0) {
      throw new Error(`Tellux pipeline stage id must be a non-empty string on backend "${this.backend}".`)
    }
    const { id, phase } = options
    if (this.records.has(id)) {
      throw new Error(
        `Tellux pipeline stage "${id}" is already registered on backend "${this.backend}". Remove the existing stage before re-adding.`
      )
    }

    const matrix = getBackendCapabilities(this.backend)
    if (!matrix.pipeline.supportedPhases.includes(phase)) {
      throw new UnsupportedCapabilityError(
        `pipeline.phase.${String(phase)}`,
        this.backend,
        matrix.pipeline.supportedPhases.map((item) => `"${item}"`)
      )
    }

    const rawRequires = options.requires ?? ['color']
    for (const resource of rawRequires) {
      if (!matrix.pipeline.supportedResources.includes(resource)) {
        throw new UnsupportedCapabilityError(
          `pipeline.resource.${String(resource)}`,
          this.backend,
          matrix.pipeline.supportedResources.map((item) => `"${item}"`)
        )
      }
    }
    const requires = Object.freeze([...rawRequires]) as readonly PipelineResource[]

    const initialEnabled = options.enabled ?? true
    if (this.backend === 'webgl' && typeof options.effect?.webgl !== 'function') {
      throw new UnsupportedCapabilityError(
        'pipeline.effect.webgl',
        'webgl',
        ['provide effect.webgl(context)', 'switch renderer backend to "webgpu"'],
        `Stage "${id}" at phase "${phase}" is missing a WebGL implementation.`
      )
    }
    if (this.backend === 'webgpu' && typeof options.effect?.webgpu !== 'function') {
      throw new UnsupportedCapabilityError(
        'pipeline.effect.webgpu',
        'webgpu',
        ['provide effect.webgpu(inputColorNode, context)', 'switch renderer backend to "webgl"'],
        `Stage "${id}" at phase "${phase}" is missing a WebGPU implementation.`
      )
    }

    let disposed = false
    let disposePass: (() => void) | null = null
    const disposeOnce = () => {
      if (disposed) return
      disposed = true
      try {
        disposePass?.()
      } finally {
        options.effect.dispose?.()
      }
    }

    let record!: InternalStageRecord
    const owner = this
    const handle: PipelineStageHandle = {
      get id() {
        return id
      },
      get phase() {
        return phase
      },
      get enabled() {
        return record.enabled
      },
      set enabled(value: boolean) {
        if (record.removed) return
        const next = Boolean(value)
        if (record.enabled === next) return
        owner.setStageEnabled(record, next)
      },
      get removed() {
        return record.removed
      },
      remove() {
        return owner.removeStage(handle)
      }
    }

    if (this.target.backend === 'webgl') {
      const webglTarget = this.target
      let passInstance: ThreeEffectPass
      let passSetSize: ((width: number, height: number, pixelRatio: number) => void) | undefined
      try {
        const result = options.effect.webgl!({
          camera: webglTarget.camera,
          renderer: webglTarget.renderer,
          phase
        })
        const normalized = normalizeWebGLStageResult(result)
        passInstance = normalized.pass
        passSetSize = normalized.setSize
        disposePass = normalized.disposePass
      } catch (error) {
        disposeOnce()
        this.recordError({
          stageId: id,
          phase,
          backend: 'webgl',
          stage: 'build',
          error
        })
        throw createStageError(
          `Tellux pipeline failed to build WebGL stage "${id}" at phase "${phase}": ${formatErrorMessage(error)}`,
          error
        )
      }

      const webglEntry: WebGLCustomStageEntry = {
        id,
        phase,
        get enabled() {
          return record.enabled
        },
        pass: passInstance,
        requires,
        setSize(width: number, height: number, pixelRatio: number) {
          passSetSize?.(width, height, pixelRatio)
          if (!passSetSize) {
            passInstance.setSize?.(width, height)
          }
          options.effect.setSize?.(width, height, pixelRatio)
        },
        dispose: disposeOnce,
        onRenderError() {
          record.enabled = false
        }
      }

      record = {
        id,
        phase,
        requires,
        handle,
        disposeOnce,
        webglEntry,
        enabled: initialEnabled,
        removed: false
      }

      this.records.set(id, record)
      try {
        this.syncWebGLStages()
      } catch (error) {
        this.records.delete(id)
        record.removed = true
        disposeOnce()
        this.recordError({
          stageId: id,
          phase,
          backend: 'webgl',
          stage: 'build',
          error
        })
        throw createStageError(
          `Tellux pipeline failed to attach WebGL stage "${id}" at phase "${phase}": ${formatErrorMessage(error)}`,
          error
        )
      }
      return handle
    }

    // WebGPU path
    const webgpuTarget = this.target
    const order = phase === 'afterScene'
      ? WEBGPU_AFTER_SCENE_ORDER
      : WEBGPU_BEFORE_TONE_MAPPING_ORDER

    record = {
      id,
      phase,
      requires,
      handle,
      disposeOnce,
      enabled: initialEnabled,
      removed: false
    }

    const previousError = this._lastError
    let removeWebGPU: () => void
    try {
      removeWebGPU = webgpuTarget.postProcessing.addStage({
        id,
        kind: 'user',
        phase,
        enabled: initialEnabled,
        requires,
        order,
        compose: (inputColorNode, context) => options.effect.webgpu!(inputColorNode, {
          scenePass: context.scenePass,
          camera: context.camera,
          phase
        }),
        setSize: options.effect.setSize
          ? (width, height, pixelRatio) => options.effect.setSize!(width, height, pixelRatio)
          : undefined,
        dispose: disposeOnce,
        onRenderError() {
          record.enabled = false
        }
      })
    } catch (error) {
      record.removed = true
      disposeOnce()
      // Ensure error is recorded exactly once even if WebGPUPostProcessingManager emitted it.
      if (this._lastError === previousError) {
        this.recordError({
          stageId: id,
          phase,
          backend: 'webgpu',
          stage: 'build',
          error
        })
      }
      throw createStageError(
        `Tellux pipeline failed to build WebGPU stage "${id}" at phase "${phase}": ${formatErrorMessage(error)}`,
        error
      )
    }

    record.removeWebGPU = removeWebGPU
    this.records.set(id, record)
    return handle
  }

  private setStageEnabled(record: InternalStageRecord, enabled: boolean): void {
    const previous = record.enabled
    record.enabled = enabled
    try {
      if (this.target.backend === 'webgl') {
        this.syncWebGLStages()
      } else {
        this.target.postProcessing.setStageEnabled(record.id, enabled)
      }
    } catch (error) {
      record.enabled = previous
      if (this.target.backend === 'webgl') {
        try {
          this.syncWebGLStages()
        } catch {
          // Previous working pipeline already restored by PostProcessingManager.
        }
        this.recordError({
          stageId: record.id,
          phase: record.phase,
          backend: 'webgl',
          stage: 'build',
          error
        })
      }
      throw createStageError(
        `Tellux pipeline failed to toggle stage "${record.id}" on backend "${this.backend}": ${formatErrorMessage(error)}`,
        error
      )
    }
  }

  private removeStage(target: string | PipelineStageHandle): boolean {
    let record: InternalStageRecord | undefined
    if (typeof target === 'string') {
      record = this.records.get(target)
    } else if (target && typeof target === 'object') {
      const candidate = this.records.get(target.id)
      if (candidate && candidate.handle === target) {
        record = candidate
      }
    }
    if (!record || record.removed) return false

    record.removed = true
    this.records.delete(record.id)
    if (this.target.backend === 'webgl') {
      this.syncWebGLStages()
    } else {
      record.removeWebGPU?.()
    }
    record.disposeOnce()
    return true
  }

  private removeAllStages(): void {
    if (this.records.size === 0) return
    const all = [...this.records.values()]
    this.records.clear()
    for (const record of all) {
      record.removed = true
    }
    if (this.target.backend === 'webgl') {
      this.syncWebGLStages()
    } else {
      for (const record of all) {
        record.removeWebGPU?.()
      }
    }
    for (const record of all) {
      record.disposeOnce()
    }
  }

  private syncWebGLStages(): void {
    if (this.target.backend !== 'webgl') return
    const entries: WebGLCustomStageEntry[] = []
    for (const record of this.records.values()) {
      if (record.webglEntry && !record.removed) {
        entries.push(record.webglEntry)
      }
    }
    this.target.postProcessing.setCustomStages(entries)
  }

  private recordError(event: PipelineStageErrorEvent): void {
    this._lastError = event
    this.errorHandler?.(event)
  }
}
