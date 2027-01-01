import {
  bindAbortSignal,
  createAbortError,
  type StreamingWaitOptions
} from './lifecycle/ResourceLifecycle'
import type {
  TerrainEventListener,
  TerrainEventMap,
  TerrainOptions
} from './types'

export interface TerrainLoadErrorPayload {
  error: Error
  url: string
  isRoot: boolean
}

export interface TerrainControllerBindings {
  getOptions: () => TerrainOptions | undefined
  apply: (terrain: TerrainOptions | null) => void
  isLoading: () => boolean
  isLoaded: () => boolean
  getLoadProgress: () => number
}

export let createTerrain: (bindings: TerrainControllerBindings) => Terrain
export let notifyTerrainLoadStart: (terrain: Terrain) => void
export let notifyTerrainLoadEnd: (terrain: Terrain) => void
export let notifyTerrainLoadError: (terrain: Terrain, payload: TerrainLoadErrorPayload) => void
export let disposeTerrain: (terrain: Terrain) => void

interface PendingLoadedWaiter {
  generation: number
  resolve: () => void
  reject: (reason?: unknown) => void
  cleanup: () => void
}

/**
 * 地形门面。Viewer 中地形是单例，用 `set` / `clear` 而非集合动词。
 *
 * 流式地形会在相机移动时持续细化瓦片，因此 {@link isLoaded}、`loadend` 和
 * {@link whenLoaded} 表示**当前视角**的地形瓦片队列已空闲，而非全球瓦片已全部缓存。
 *
 * Terrain facade. Terrain is a singleton on Viewer, so it uses `set` / `clear`
 * instead of collection verbs.
 *
 * Streamed terrain keeps refining tiles as the camera moves, so {@link isLoaded},
 * `loadend`, and {@link whenLoaded} mean the **current view's** tile queue is
 * idle rather than the entire planet being cached.
 */
export class Terrain {
  private readonly loadStartListeners = new Set<TerrainEventListener<'loadstart'>>()
  private readonly loadEndListeners = new Set<TerrainEventListener<'loadend'>>()
  private readonly loadErrorListeners = new Set<TerrainEventListener<'loaderror'>>()
  private readonly pendingWaiters = new Set<PendingLoadedWaiter>()
  private generation = 0
  private awaitingFirstUpdate = false
  private lastCycleError: Error | null = null
  private disposed = false

  static {
    createTerrain = (bindings) => new Terrain(bindings)
    notifyTerrainLoadStart = (terrain) => terrain.emitLoadStart()
    notifyTerrainLoadEnd = (terrain) => terrain.emitLoadEnd()
    notifyTerrainLoadError = (terrain, payload) => terrain.emitLoadError(payload)
    disposeTerrain = (terrain) => terrain.handleDispose()
  }

  private constructor(private readonly bindings: TerrainControllerBindings) {}

  /**
   * 切换 Cesium quantized-mesh / Ion 或天地图地形，并保留当前影像、相机和控制器状态。
   *
   * 会取消此前地形上尚未完成的 {@link whenLoaded} 等待 Promise。
   *
   * Switches Cesium quantized-mesh / Ion or Tianditu terrain while preserving
   * the current imagery, camera, and controls.
   *
   * Cancels any pending {@link whenLoaded} promises from the previous terrain.
   */
  set(options: TerrainOptions): void {
    this.generation += 1
    this.lastCycleError = null
    this.awaitingFirstUpdate = true
    this.rejectPendingWaiters(createAbortError('Terrain load was cancelled because the terrain changed.'))
    this.bindings.apply(options)
  }

  /**
   * 移除当前地形并回到无地形模式。
   *
   * 会取消尚未完成的 {@link whenLoaded} 等待 Promise。
   *
   * Removes the current terrain and returns to the non-terrain globe.
   *
   * Cancels any pending {@link whenLoaded} promises.
   */
  clear(): void {
    this.generation += 1
    this.lastCycleError = null
    this.awaitingFirstUpdate = false
    this.rejectPendingWaiters(createAbortError('Terrain load was cancelled because the terrain was cleared.'))
    this.bindings.apply(null)
  }

  /**
   * 当前地形配置；未启用地形时为 `undefined`。
   *
   * Current terrain options, or `undefined` when terrain is not enabled.
   */
  get current(): TerrainOptions | undefined {
    return this.bindings.getOptions()
  }

  /**
   * 当前地形是否正在加载（包括等待根元数据或当前视角仍有排队/下载/解析中的瓦片）。
   *
   * 未启用地形或 Viewer 已销毁时为 `false`。
   *
   * Whether the active terrain is currently loading (waiting for root metadata
   * or with queued, downloading, or parsing tiles in the current view).
   *
   * Returns `false` when no terrain is active or after Viewer destruction.
   */
  get isLoading(): boolean {
    if (this.disposed) return false
    return this.bindings.isLoading()
  }

  /**
   * 当前视角的地形瓦片队列是否已加载完成并处于空闲状态。
   *
   * 流式地形在相机移动时会再次进入加载状态（`isLoaded` 变回 `false`），直到新视角
   * 的瓦片队列完成。未启用地形、加载失败或 Viewer 已销毁时为 `false`。
   *
   * Whether the active terrain's tile queue for the current view has finished
   * loading and is idle.
   *
   * Streamed terrain transitions back to loading (`isLoaded` becomes `false`)
   * when camera movement triggers refinement. Returns `false` when no terrain is
   * active, when root loading failed, or after Viewer destruction.
   */
  get isLoaded(): boolean {
    if (this.disposed) return false
    return this.bindings.isLoaded()
  }

  /**
   * 当前视角地形瓦片的加载进度，范围 `[0, 1]`。
   *
   * 未启用地形、尚未取得根元数据、根加载失败或 Viewer 已销毁时为 `0`；
   * {@link isLoaded} 为 `true` 时为 `1`。
   *
   * Terrain tile loading progress for the current view, in the range `[0, 1]`.
   *
   * Returns `0` when no terrain is active, before root metadata arrives, after
   * a root load failure, or after Viewer destruction; returns `1` when
   * {@link isLoaded} is `true`.
   */
  get loadProgress(): number {
    if (this.disposed) return 0
    return this.bindings.getLoadProgress()
  }

  /**
   * 注册地形加载事件监听器。
   *
   * - `loadstart`：地形开始加载或相机移动触发新的瓦片细化批次时触发。
   * - `loadend`：当前视角的地形瓦片队列空闲时触发（流式地形会在相机移动后再次触发）。
   * - `loaderror`：根元数据或单个瓦片加载失败时触发。
   *
   * Registers a terrain loading event listener.
   *
   * - `loadstart`: fires when terrain loading begins or camera movement triggers refinement.
   * - `loadend`: fires when the current view's terrain tile queue becomes idle (may fire again after camera movement).
   * - `loaderror`: fires when root metadata or an individual tile fails to load.
   */
  on<T extends keyof TerrainEventMap>(type: T, listener: TerrainEventListener<T>): this {
    if (type === 'loadstart') {
      this.loadStartListeners.add(listener as TerrainEventListener<'loadstart'>)
    } else if (type === 'loadend') {
      this.loadEndListeners.add(listener as TerrainEventListener<'loadend'>)
    } else {
      this.loadErrorListeners.add(listener as TerrainEventListener<'loaderror'>)
    }
    return this
  }

  /**
   * 移除地形加载事件监听器。
   *
   * Removes a terrain loading event listener.
   */
  off<T extends keyof TerrainEventMap>(type: T, listener: TerrainEventListener<T>): this {
    if (type === 'loadstart') {
      this.loadStartListeners.delete(listener as TerrainEventListener<'loadstart'>)
    } else if (type === 'loadend') {
      this.loadEndListeners.delete(listener as TerrainEventListener<'loadend'>)
    } else {
      this.loadErrorListeners.delete(listener as TerrainEventListener<'loaderror'>)
    }
    return this
  }

  /**
   * 返回一个在**当前视角**的地形瓦片队列空闲时 resolve 的 Promise。
   *
   * - 未启用地形或当前视角已空闲（{@link isLoaded} 为 `true` 且首轮更新已发生）时立即 resolve。
   * - 根元数据加载失败时以对应错误 reject；失败周期内的晚到等待同样得到该错误。
   * - 传入 `options.signal` 时仅取消本次等待并以 `AbortError` reject，不影响其他等待者。
   * - 等待期间若调用 {@link set}、{@link clear} 或销毁 Viewer，该 Promise 会以 `AbortError` 取消错误 reject。
   *
   * Returns a Promise that resolves once the **current view's** terrain tile
   * queue becomes idle.
   *
   * - Resolves immediately when no terrain is active or {@link isLoaded} is already `true` after first update.
   * - Rejects with the load error if the terrain root metadata fails to load (including late waiters in the failed cycle).
   * - Passing `options.signal` cancels only this wait call with `AbortError`, leaving other waiters unaffected.
   * - Rejects with an `AbortError` cancellation error if {@link set}, {@link clear}, or Viewer destruction occurs while pending.
   */
  whenLoaded(options?: StreamingWaitOptions): Promise<void> {
    if (options?.signal?.aborted) {
      return Promise.reject(createAbortError('Terrain whenLoaded was aborted.'))
    }
    if (this.disposed || !this.bindings.getOptions()) {
      return Promise.resolve()
    }
    if (this.lastCycleError && !this.bindings.isLoading() && !this.awaitingFirstUpdate) {
      return Promise.reject(this.lastCycleError)
    }
    if (!this.awaitingFirstUpdate && this.bindings.isLoaded() && !this.bindings.isLoading()) {
      return Promise.resolve()
    }

    const waiterGeneration = this.generation
    return new Promise<void>((resolve, reject) => {
      const waiter: PendingLoadedWaiter = {
        generation: waiterGeneration,
        resolve,
        reject,
        cleanup: () => undefined
      }
      waiter.cleanup = bindAbortSignal(options?.signal, () => {
        if (!this.pendingWaiters.delete(waiter)) return
        waiter.cleanup()
        reject(createAbortError('Terrain whenLoaded was aborted.'))
      })
      this.pendingWaiters.add(waiter)
    })
  }

  private emitLoadStart() {
    if (this.disposed) return
    this.awaitingFirstUpdate = false
    this.lastCycleError = null
    const event = {
      type: 'loadstart' as const,
      terrain: this,
      loadProgress: this.loadProgress
    }
    for (const listener of [...this.loadStartListeners]) listener(event)
  }

  private emitLoadEnd() {
    if (this.disposed) return
    this.awaitingFirstUpdate = false
    if (this.lastCycleError && !this.bindings.isLoaded()) {
      this.rejectPendingWaiters(this.lastCycleError)
    } else {
      this.lastCycleError = null
      this.resolvePendingWaiters()
    }
    const event = {
      type: 'loadend' as const,
      terrain: this,
      loadProgress: this.loadProgress
    }
    for (const listener of [...this.loadEndListeners]) listener(event)
  }

  private emitLoadError(payload: TerrainLoadErrorPayload) {
    if (this.disposed) return
    const event = {
      type: 'loaderror' as const,
      terrain: this,
      error: payload.error,
      url: payload.url,
      isRoot: payload.isRoot
    }
    if (payload.isRoot) {
      this.awaitingFirstUpdate = false
      this.lastCycleError = payload.error
      this.rejectPendingWaiters(payload.error)
    }
    for (const listener of [...this.loadErrorListeners]) listener(event)
  }

  private handleDispose() {
    if (this.disposed) return
    this.disposed = true
    this.generation += 1
    this.awaitingFirstUpdate = false
    this.lastCycleError = null
    this.rejectPendingWaiters(createAbortError('Terrain load was cancelled because the Viewer was destroyed.'))
    this.loadStartListeners.clear()
    this.loadEndListeners.clear()
    this.loadErrorListeners.clear()
  }

  private resolvePendingWaiters() {
    if (this.pendingWaiters.size === 0) return
    const waiters = [...this.pendingWaiters]
    this.pendingWaiters.clear()
    for (const waiter of waiters) {
      waiter.cleanup()
      waiter.resolve()
    }
  }

  private rejectPendingWaiters(reason: Error) {
    if (this.pendingWaiters.size === 0) return
    const waiters = [...this.pendingWaiters]
    this.pendingWaiters.clear()
    for (const waiter of waiters) {
      waiter.cleanup()
      waiter.reject(reason)
    }
  }
}
