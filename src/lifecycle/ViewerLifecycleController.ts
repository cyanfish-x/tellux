import type {
  EventListenerOptions,
  Unsubscribe,
  ViewerErrorStage,
  ViewerLifecycleEventMap,
  ViewerMilestone,
  ViewerWaitOptions,
  ViewportLayoutSize
} from '../types/events'
import { bindAbortSignal, createAbortError } from './ResourceLifecycle'
import { TypedEventBus } from './TypedEventBus'

const NOOP_UNSUBSCRIBE: Unsubscribe = () => undefined

type FirstRenderState = 'pending' | 'resolved' | 'rejected'

interface MilestoneWaiter {
  readonly resolve: () => void
  readonly reject: (reason: unknown) => void
  readonly detachAbort: () => void
  settled: boolean
}

/**
 * 帧执行阶段回调集合。
 *
 * Callbacks executed during a single unified frame pass.
 */
export interface LifecycleFrameCallbacks {
  /**
   * 场景更新步骤（Clock / Controls / Animation / Tiles）。
   *
   * Scene update step (Clock / Controls / Animation / Tiles).
   */
  update?: (deltaTime: number, time: number) => void
  /**
   * 渲染与合成步骤；显式返回 `false` 表示该帧未提交（跳过 `postRender` 与 `firstRender`）。
   *
   * Render and composite step; returning `false` skips `postRender` and `firstRender`.
   */
  render: (deltaTime: number, time: number) => boolean | void
  /** 可选 `preUpdate` 内部钩子（在公开事件派发之后、场景更新之前执行）。 */
  beforeUpdate?: (deltaTime: number, time: number) => void
  /** 可选 `postUpdate` 内部钩子（在场景更新之后、公开事件派发之前执行）。 */
  afterUpdate?: (deltaTime: number, time: number) => void
  /** 可选 `preRender` 内部钩子（在公开事件派发之后、渲染之前执行）。 */
  beforeRender?: (deltaTime: number, time: number) => void
  /** 可选 `postRender` 内部钩子（在渲染提交之后、公开事件派发之前执行）。 */
  afterRender?: (deltaTime: number, time: number, hasValidViewport: boolean) => void
  /** 可选视口有效性校验覆盖；返回 `false` 时本帧不触发 `firstRender`。 */
  hasValidViewportSize?: () => boolean
  /**
   * 可选致命错误判定函数；未提供时默认 `stage === 'render'` 为致命错误。
   *
   * Optional fatal-error classifier; defaults to treating `stage === 'render'` as fatal.
   */
  isFatalError?: (error: unknown, stage: 'update' | 'render') => boolean
}

/**
 * {@link ViewerLifecycleController} 错误上报选项。
 *
 * Options for {@link ViewerLifecycleController.reportError}.
 */
export interface ReportErrorOptions {
  /** 错误发生阶段。Stage where the error occurred. */
  stage: ViewerErrorStage
  /** 可选关联资源标识或句柄。Optional associated resource identifier or handle. */
  resource?: unknown
  /** 是否为致命错误；默认 `false`。Whether the error is fatal; defaults to `false`. */
  fatal?: boolean
}

/**
 * {@link ViewerLifecycleController} 构造选项。
 *
 * Options for constructing a {@link ViewerLifecycleController}.
 */
export interface ViewerLifecycleControllerOptions<TViewer> {
  /** 所属 Viewer 实例引用。Owning Viewer instance reference. */
  viewer: TViewer
  /**
   * 获取容器真实布局宽高（CSS 像素）。零尺寸容器内部 `1×1` 占位必须返回 `{ width: 0, height: 0 }`。
   *
   * Returns the container's real layout size in CSS pixels. Zero-sized containers
   * using an internal `1×1` placeholder must return `{ width: 0, height: 0 }`.
   */
  getViewportSize?: () => ViewportLayoutSize
  /**
   * `destroy()` 时执行的资源清理回调（在发出 `destroy` 事件之前执行）。
   *
   * Cleanup callback invoked during `destroy()` before emitting the `destroy` event.
   */
  onDestroy?: () => void
  /**
   * 可选致命错误判定函数；未提供时默认 `stage === 'render'` 为致命错误。
   *
   * Optional fatal-error classifier; defaults to treating `stage === 'render'` as fatal.
   */
  isFatalError?: (error: unknown, stage: 'update' | 'render') => boolean
}

/**
 * Viewer 生命周期与可重放首帧控制器。
 *
 * 统一编排帧阶段事件顺序：
 * `preUpdate` → 场景更新 → `postUpdate` → `preRender` → 渲染与合成 → `postRender` → 首次合格帧 `firstRender`。
 *
 * Manages Viewer lifecycle events, replayable `firstRender` milestone,
 * non-recursive `error` reporting, and idempotent `destroy()`.
 */
export class ViewerLifecycleController<TViewer = unknown> {
  private readonly viewer: TViewer
  private readonly bus: TypedEventBus<ViewerLifecycleEventMap<TViewer>>
  private readonly getViewportSize: () => ViewportLayoutSize
  private readonly onDestroyCallback?: () => void
  private readonly defaultIsFatalError: (error: unknown, stage: 'update' | 'render') => boolean

  private _destroyed = false
  private destroyEmitted = false
  private errorDispatchDepth = 0

  private firstRenderState: FirstRenderState = 'pending'
  private firstRenderError: unknown = undefined
  private readonly firstRenderWaiters = new Set<MilestoneWaiter>()

  constructor(options: ViewerLifecycleControllerOptions<TViewer>) {
    this.viewer = options.viewer
    this.getViewportSize = options.getViewportSize ?? (() => ({ width: 0, height: 0 }))
    this.onDestroyCallback = options.onDestroy
    this.defaultIsFatalError = options.isFatalError ?? ((_error, stage) => stage === 'render')
    this.bus = new TypedEventBus<ViewerLifecycleEventMap<TViewer>>({
      onError: (error, type) => {
        if (type === 'error' || this.errorDispatchDepth > 0) {
          return
        }
        this.reportError(error, { stage: 'listener', fatal: false })
      }
    })
  }

  /**
   * 实例是否已销毁。
   *
   * Whether the lifecycle controller has been destroyed.
   */
  get destroyed(): boolean {
    return this._destroyed
  }

  /**
   * 注册生命周期事件监听器并返回幂等退订函数；销毁后注册直接返回空函数。
   *
   * Registers a lifecycle event listener and returns an idempotent unsubscribe
   * function. Returns a no-op after destruction.
   */
  on<K extends keyof ViewerLifecycleEventMap<TViewer>>(
    type: K,
    listener: (event: ViewerLifecycleEventMap<TViewer>[K]) => void,
    options?: EventListenerOptions
  ): Unsubscribe {
    if (this._destroyed) return NOOP_UNSUBSCRIBE
    return this.bus.on(type, listener, options)
  }

  /**
   * 注册单次生命周期事件监听器并返回幂等退订函数；销毁后注册直接返回空函数。
   *
   * Registers a one-shot lifecycle event listener and returns an idempotent
   * unsubscribe function. Returns a no-op after destruction.
   */
  once<K extends keyof ViewerLifecycleEventMap<TViewer>>(
    type: K,
    listener: (event: ViewerLifecycleEventMap<TViewer>[K]) => void,
    options?: EventListenerOptions
  ): Unsubscribe {
    if (this._destroyed) return NOOP_UNSUBSCRIBE
    return this.bus.once(type, listener, options)
  }

  /**
   * 移除生命周期事件监听器。
   *
   * Removes a lifecycle event listener.
   */
  off<K extends keyof ViewerLifecycleEventMap<TViewer>>(
    type: K,
    listener: (event: ViewerLifecycleEventMap<TViewer>[K]) => void
  ): void {
    this.bus.off(type, listener)
  }

  /**
   * 返回指定生命周期事件的当前监听器数量。
   *
   * Returns the current listener count for the specified lifecycle event.
   */
  listenerCount<K extends keyof ViewerLifecycleEventMap<TViewer>>(type: K): number {
    return this.bus.listenerCount(type)
  }

  /**
   * 等待可重放里程碑（目前支持 `'firstRender'`）。
   * 仅观察状态，绝不启动渲染循环；`signal` 仅取消本次等待，不影响共享里程碑。
   *
   * Waits for a replayable milestone (currently `'firstRender'`). Observes state
   * only and never starts the render loop. Aborting `signal` cancels only this
   * wait call without affecting the shared milestone.
   */
  when(milestone: ViewerMilestone, options?: ViewerWaitOptions): Promise<void> {
    if (milestone !== 'firstRender') {
      return Promise.reject(new RangeError(`Unsupported viewer milestone: "${String(milestone)}".`))
    }

    if (this._destroyed) {
      return Promise.reject(createAbortError('Viewer has been destroyed.'))
    }

    const signal = options?.signal
    if (signal?.aborted) {
      return Promise.reject(createAbortError('Wait for firstRender was aborted.'))
    }

    if (this.firstRenderState === 'resolved') {
      return Promise.resolve()
    }

    if (this.firstRenderState === 'rejected') {
      return Promise.reject(this.firstRenderError)
    }

    return new Promise<void>((resolve, reject) => {
      const waiter: MilestoneWaiter = {
        resolve: () => {
          if (waiter.settled) return
          waiter.settled = true
          waiter.detachAbort()
          this.firstRenderWaiters.delete(waiter)
          resolve()
        },
        reject: (reason: unknown) => {
          if (waiter.settled) return
          waiter.settled = true
          waiter.detachAbort()
          this.firstRenderWaiters.delete(waiter)
          reject(reason)
        },
        detachAbort: NOOP_UNSUBSCRIBE,
        settled: false
      }

      const detachAbort = bindAbortSignal(signal, () => {
        waiter.reject(createAbortError('Wait for firstRender was aborted.'))
      })
      ;(waiter as { detachAbort: () => void }).detachAbort = detachAbort
      this.firstRenderWaiters.add(waiter)
    })
  }

  /**
   * 执行完整的一帧生命周期编排（自动循环与手动渲染共用同一路径）。
   * 顺序：`preUpdate` → 更新 → `postUpdate` → `preRender` → 渲染 → `postRender` → 首次合格帧 `firstRender`。
   *
   * Executes one unified frame lifecycle pass shared by automatic and manual rendering:
   * `preUpdate` → update → `postUpdate` → `preRender` → render → `postRender` → `firstRender`.
   *
   * @returns Whether the frame committed successfully.
   */
  executeFrame(deltaTime: number, time: number, callbacks: LifecycleFrameCallbacks): boolean {
    if (this._destroyed) return false

    const classifyFatal = callbacks.isFatalError ?? this.defaultIsFatalError

    this.emit('preUpdate', {
      type: 'preUpdate',
      viewer: this.viewer,
      deltaTime,
      time
    })
    callbacks.beforeUpdate?.(deltaTime, time)

    try {
      callbacks.update?.(deltaTime, time)
    } catch (error) {
      const fatal = classifyFatal(error, 'update')
      this.reportError(error, { stage: 'update', fatal })
      return false
    }

    callbacks.afterUpdate?.(deltaTime, time)
    this.emit('postUpdate', {
      type: 'postUpdate',
      viewer: this.viewer,
      deltaTime,
      time
    })

    if (this._destroyed) return false

    this.emit('preRender', {
      type: 'preRender',
      viewer: this.viewer,
      deltaTime,
      time
    })
    callbacks.beforeRender?.(deltaTime, time)

    let committed = true
    try {
      const result = callbacks.render(deltaTime, time)
      if (result === false) {
        committed = false
      }
    } catch (error) {
      const fatal = classifyFatal(error, 'render')
      this.reportError(error, { stage: 'render', fatal })
      return false
    }

    if (!committed || this._destroyed) return false

    const viewport = this.getViewportSize()
    const overrideValid = callbacks.hasValidViewportSize?.()
    const hasValidViewport =
      overrideValid !== undefined ? overrideValid && viewport.width > 0 && viewport.height > 0 : viewport.width > 0 && viewport.height > 0

    // If caller supplied hasValidViewportSize() but no real getViewportSize(), honor positive layout check strictly:
    // internal 1x1 placeholders must report width/height as 0 from getViewportSize().
    callbacks.afterRender?.(deltaTime, time, hasValidViewport)

    this.emit('postRender', {
      type: 'postRender',
      viewer: this.viewer,
      deltaTime,
      time
    })

    if (!this._destroyed && this.firstRenderState === 'pending' && hasValidViewport) {
      this.settleFirstRenderResolved(deltaTime, time, viewport.width, viewport.height)
    }

    return true
  }

  /**
   * 上报错误事件并防递归无限循环。
   * 首次合格帧提交前若上报 `fatal: true` 错误，将记住原错误并使当前与后续 `when('firstRender')` 以同一错误拒绝。
   *
   * Reports an error event with recursion protection. A `fatal: true` error
   * reported before the first qualified frame commits is remembered and replayed
   * to current and future `when('firstRender')` waiters.
   */
  reportError(error: unknown, options: ReportErrorOptions): void {
    if (this._destroyed) return

    const fatal = options.fatal ?? false
    if (fatal && this.firstRenderState === 'pending') {
      this.settleFirstRenderRejected(error)
    }

    if (this.errorDispatchDepth > 0) {
      return
    }

    this.errorDispatchDepth += 1
    try {
      this.bus.emit('error', {
        type: 'error',
        viewer: this.viewer,
        error,
        stage: options.stage,
        ...(options.resource !== undefined ? { resource: options.resource } : {}),
        fatal
      })
    } finally {
      this.errorDispatchDepth -= 1
    }
  }

  /**
   * 幂等销毁：标记 `destroyed = true`、拒绝未结算的 `firstRender` 等待者、
   * 执行清理回调、恰好发出一次 `destroy` 事件并清空全部监听器。
   *
   * Idempotently destroys the lifecycle controller: marks `destroyed = true`,
   * rejects pending `firstRender` waiters with `AbortError`, runs cleanup,
   * emits `destroy` exactly once, and clears all listeners.
   */
  destroy(): void {
    if (this._destroyed) return
    this._destroyed = true

    const destroyAbortError = createAbortError('Viewer has been destroyed.')
    const pendingWaiters = Array.from(this.firstRenderWaiters)
    for (let index = 0; index < pendingWaiters.length; index += 1) {
      pendingWaiters[index].reject(destroyAbortError)
    }

    try {
      this.onDestroyCallback?.()
    } finally {
      if (!this.destroyEmitted) {
        this.destroyEmitted = true
        this.bus.emit('destroy', {
          type: 'destroy',
          viewer: this.viewer
        })
      }
      this.bus.clear()
    }
  }

  private emit<K extends keyof ViewerLifecycleEventMap<TViewer>>(
    type: K,
    event: ViewerLifecycleEventMap<TViewer>[K]
  ): void {
    if (this._destroyed) return
    this.bus.emit(type, event)
  }

  private settleFirstRenderResolved(
    deltaTime: number,
    time: number,
    width: number,
    height: number
  ): void {
    if (this.firstRenderState !== 'pending') return
    this.firstRenderState = 'resolved'

    const pendingWaiters = Array.from(this.firstRenderWaiters)
    for (let index = 0; index < pendingWaiters.length; index += 1) {
      pendingWaiters[index].resolve()
    }

    this.emit('firstRender', {
      type: 'firstRender',
      viewer: this.viewer,
      deltaTime,
      time,
      width,
      height
    })
  }

  private settleFirstRenderRejected(error: unknown): void {
    if (this.firstRenderState !== 'pending') return
    this.firstRenderState = 'rejected'
    this.firstRenderError = error

    const pendingWaiters = Array.from(this.firstRenderWaiters)
    for (let index = 0; index < pendingWaiters.length; index += 1) {
      pendingWaiters[index].reject(error)
    }
  }
}
