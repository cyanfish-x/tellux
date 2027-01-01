export type ResourceDisposer = () => void

/**
 * 异步加载资源的生命周期状态。
 *
 * Lifecycle status of an asynchronously loaded resource.
 */
export type LoadableStatus = 'loading' | 'ready' | 'error' | 'removed'

/**
 * 集合句柄最小契约。
 *
 * Minimal contract shared by collection resource handles.
 */
export interface ResourceHandle {
  /** 资源唯一标识。Resource identifier. */
  readonly id: string
  /** 是否已被移除。Whether the resource has been removed. */
  readonly removed: boolean
  /** 是否显示。Whether the resource is visible. */
  show: boolean
  /** 从所属集合移除该资源；首次移除返回 `true`，重复或失效返回 `false`。Removes the resource; returns `true` only once. */
  remove(): boolean
}

/**
 * 六个场景集合共用的最小契约。
 *
 * Minimal contract shared across the six scene collections.
 */
export interface Collection<T extends ResourceHandle, O> extends Iterable<T> {
  /** 当前集合内句柄数量。Current number of handles in the collection. */
  readonly size: number
  /** 添加资源并同步返回句柄。Adds a resource and synchronously returns its handle. */
  add(options: O): T
  /** 按 ID 查询句柄；不存在时返回 `null`。Looks up a handle by ID, returning `null` if absent. */
  get(id: string): T | null
  /** 判断集合是否包含指定 ID。Returns whether the collection contains the given ID. */
  has(id: string): boolean
  /** 返回当前句柄的有序快照数组。Returns an ordered snapshot array of current handles. */
  list(): T[]
  /** 按 ID 或句柄移除资源（句柄需通过归属与身份校验）。Removes by ID or handle (identity-checked). */
  remove(target: string | T): boolean
  /** 移除集合内全部资源。Removes all resources from the collection. */
  removeAll(): void
}

/**
 * 支持异步初始化就绪与失败留存的句柄契约。
 *
 * Contract for handles that load asynchronously and retain failed entries.
 */
export interface Loadable<T> {
  /** 初始化完成 Promise；加载失败或加载中移除时会拒绝。Promise settling with initialization outcome. */
  readonly ready: Promise<T>
  /** 当前加载状态。Current load status. */
  readonly status: LoadableStatus
  /** 加载失败时的原始错误；未失败时为 `null`。Original load error, or `null` when not failed. */
  readonly error: Error | null
}

/**
 * 流式资源等待选项。
 *
 * Options for waiting on a streaming resource cycle.
 */
export interface StreamingWaitOptions {
  /** 仅取消本次等待的中止信号。Abort signal that cancels only this wait call. */
  signal?: AbortSignal
}

/**
 * 流式资源最小契约。
 *
 * Minimal contract for streaming resources.
 */
export interface StreamingResource {
  /** 当前视角/周期是否仍在加载。Whether the current cycle is still loading. */
  readonly isLoading: boolean
  /** 等待当前加载周期收敛。Waits for the current loading cycle to settle. */
  whenLoaded(options?: StreamingWaitOptions): Promise<void>
}

/**
 * 创建 `name === 'AbortError'` 的标准取消错误。
 *
 * Creates a standard cancellation error with `name === 'AbortError'`.
 */
export function createAbortError(message: string): Error {
  const error = new Error(message)
  error.name = 'AbortError'
  return error
}

/**
 * 判断错误是否为 `AbortError`。
 *
 * Returns whether the given error is an `AbortError`.
 */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

/**
 * 将未知异常规整为 `Error` 实例，已有 `Error` 原样保留。
 *
 * Normalizes an unknown rejection reason into an `Error`, preserving existing
 * `Error` instances.
 */
export function toError(reason: unknown): Error {
  return reason instanceof Error ? reason : new Error(String(reason))
}

/**
 * 管理单个异步加载句柄的 `status`、`error` 与 `ready` 状态机。
 * 内部始终附着错误观测，避免未读取 `ready` 时产生 unhandled rejection。
 *
 * Manages `status`, `error`, and `ready` for a single asynchronously loaded
 * handle. Always attaches an internal rejection handler so unread `ready`
 * promises never trigger unhandled rejections.
 */
export class LoadableController<T> implements Loadable<T> {
  readonly ready: Promise<T>
  private _status: LoadableStatus
  private _error: Error | null = null
  private settled = false
  private resolveFn!: (value: T) => void
  private rejectFn!: (reason?: unknown) => void

  constructor(initialResolvedValue?: T) {
    if (arguments.length > 0 && initialResolvedValue !== undefined) {
      this._status = 'ready'
      this.settled = true
      this.ready = Promise.resolve(initialResolvedValue)
      return
    }

    this._status = 'loading'
    this.ready = new Promise<T>((resolve, reject) => {
      this.resolveFn = resolve
      this.rejectFn = reject
    })
    void this.ready.catch(() => undefined)
  }

  get status(): LoadableStatus {
    return this._status
  }

  get error(): Error | null {
    return this._error
  }

  get isSettled(): boolean {
    return this.settled
  }

  resolve(value: T): boolean {
    if (this.settled || this._status === 'removed') return false
    this.settled = true
    this._status = 'ready'
    this._error = null
    this.resolveFn(value)
    return true
  }

  reject(reason: unknown): boolean {
    if (this.settled || this._status === 'removed') return false
    const error = toError(reason)
    this.settled = true
    this._status = 'error'
    this._error = error
    this.rejectFn(error)
    return true
  }

  markRemoved(abortMessage: string): void {
    if (this._status === 'removed') return
    const wasLoading = !this.settled
    this._status = 'removed'
    if (wasLoading) {
      this.settled = true
      this.rejectFn(createAbortError(abortMessage))
    }
  }
}

export interface BatchCreateOptions<O, T> {
  /** 提取显式 ID；返回 `undefined` 表示将由集合自动生成。 */
  getId?: (item: O) => string | undefined
  /** 判断集合当前是否已包含指定 ID。 */
  hasId?: (id: string) => boolean
  /** 逐项额外校验；在任何资源创建前执行。 */
  validate?: (item: O, index: number) => void
  /** 创建单个资源。 */
  create: (item: O, index: number) => T
  /** 同步失败时回滚已创建的资源（按逆序调用）。 */
  rollback: (created: T) => void
  /** 错误消息前缀。 */
  label?: string
}

/**
 * 批量初始化原子性辅助函数：先校验全部输入（重复 ID 与自定义校验），再逐项创建。
 * 若创建阶段发生同步错误，按逆序回滚本批已创建的全部项并原样重抛错误。
 *
 * Atomic batch initialization helper: validates all items (duplicate IDs and
 * optional custom checks) before creating any resource. On synchronous failure,
 * rolls back already-created items in reverse order and rethrows the error.
 */
export function runBatchCreate<O, T>(
  items: readonly O[],
  options: BatchCreateOptions<O, T>
): T[] {
  const label = options.label ?? 'Collection'
  const seenIds = new Set<string>()

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    const id = options.getId?.(item)
    if (id !== undefined) {
      if (options.hasId?.(id) || seenIds.has(id)) {
        throw new Error(`${label}: duplicate id "${id}".`)
      }
      seenIds.add(id)
    }
    options.validate?.(item, index)
  }

  const created: T[] = []
  try {
    for (let index = 0; index < items.length; index += 1) {
      created.push(options.create(items[index], index))
    }
    return created
  } catch (error) {
    for (let index = created.length - 1; index >= 0; index -= 1) {
      try {
        options.rollback(created[index])
      } catch {
        // Preserve the original initialization error.
      }
    }
    throw error
  }
}

/**
 * 为单个等待 Promise 绑定 `AbortSignal`：中止时仅拒绝本次等待，不影响共享来源。
 *
 * Attaches an `AbortSignal` to a single waiter registration so aborting only
 * cancels that caller without affecting other waiters.
 */
export function bindAbortSignal(
  signal: AbortSignal | undefined,
  onAbort: () => void
): () => void {
  if (!signal) return () => undefined
  const listener = () => {
    onAbort()
  }
  signal.addEventListener('abort', listener, { once: true })
  return () => {
    signal.removeEventListener('abort', listener)
  }
}

/**
 * Tracks resources created during a synchronous construction phase.
 *
 * Call {@link commit} after construction succeeds, or {@link rollback} to
 * dispose registered resources in reverse order after a failure.
 */
export class ResourceScope {
  private readonly disposers: ResourceDisposer[] = []
  private active = true

  defer(disposer: ResourceDisposer) {
    if (!this.active) {
      throw new Error('ResourceScope is no longer active.')
    }

    this.disposers.push(disposer)
  }

  commit() {
    if (!this.active) return

    this.active = false
    this.disposers.length = 0
  }

  rollback() {
    if (!this.active) return []

    this.active = false
    const errors: unknown[] = []

    for (let index = this.disposers.length - 1; index >= 0; index -= 1) {
      try {
        this.disposers[index]()
      } catch (error) {
        errors.push(error)
      }
    }

    this.disposers.length = 0
    return errors
  }
}

interface ReadyDestroyable {
  readonly ready: PromiseLike<unknown>
  destroy(): void
}

/**
 * Waits for an owned resource to initialize and destroys it if initialization
 * fails. Cleanup failures never replace the original initialization error.
 */
export async function awaitReadyOrDestroy<T extends ReadyDestroyable>(resource: T): Promise<T> {
  try {
    await resource.ready
    return resource
  } catch (error) {
    try {
      resource.destroy()
    } catch {
      // Preserve the initialization error as the public failure.
    }
    throw error
  }
}
