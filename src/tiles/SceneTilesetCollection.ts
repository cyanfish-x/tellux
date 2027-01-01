import {
  LoadableController,
  bindAbortSignal,
  createAbortError,
  toError,
  type StreamingWaitOptions
} from '../lifecycle/ResourceLifecycle'
import type { Load3DTilesetOptions, TilesetLayer } from '../types'
import type { TilesetManager } from './TilesetManager'

export let createSceneTilesetCollection: (
  manager: TilesetManager, cancelSampling: () => void
) => SceneTilesetCollection

interface TilesetEventEmitterLike {
  group?: { visible: boolean }
  isLoading?: boolean
  addEventListener?: (type: string, listener: (event: Record<string, unknown>) => void) => void
  removeEventListener?: (type: string, listener: (event: Record<string, unknown>) => void) => void
}

interface PendingWaiter {
  resolve: () => void
  reject: (reason: Error) => void
  cleanup: () => void
}

interface TilesetEntry {
  handle: TilesetLayer
  cleanup: () => void
}

/**
 * 场景 3D Tiles 集合。只转发独立场景 tileset 的增删查，不暴露地形 / 裸球。
 *
 * Scene 3D Tiles collection. Forwards CRUD for independent scene tilesets
 * only; terrain and the base globe stay behind {@link Globe}.
 */
export class SceneTilesetCollection implements Iterable<TilesetLayer> {
  static {
    createSceneTilesetCollection = (manager, cancelSampling) => new SceneTilesetCollection(manager, cancelSampling)
  }

  private readonly entries = new Map<string, TilesetEntry>()

  private constructor(
    private readonly tilesetManager: TilesetManager,
    private readonly cancelSampling: () => void
  ) {}

  /** 当前 3D Tiles 图层数量（含加载中与失败留存项）。Current number of 3D Tiles layers (including loading and failed entries). */
  get size(): number {
    return this.entries.size
  }

  /**
   * 加载独立的 3D Tiles 场景数据。
   *
   * 支持直接传入 `tileset.json` URL，或传入 Cesium Ion 3D Tiles 资源。
   * 该方法加载的是场景 3D Tiles，不参与影像 overlay 管线。
   *
   * Loads an independent 3D Tiles scene dataset.
   *
   * Supports either a direct `tileset.json` URL or a Cesium Ion 3D Tiles asset.
   * The loaded dataset is scene 3D Tiles data and does not participate in the
   * imagery overlay pipeline.
   */
  add(options: Load3DTilesetOptions): TilesetLayer {
    this.cancelSampling()
    const entry = this.wrap(this.tilesetManager.load3DTileset(options))
    this.entries.set(entry.handle.id, entry)
    return entry.handle
  }

  /**
   * 根据 id 获取已加载的 3D Tiles 图层。
   *
   * Gets a loaded 3D Tiles layer by id.
   */
  get(id: string): TilesetLayer | null {
    return this.entries.get(id)?.handle ?? null
  }

  /**
   * 判断集合是否包含指定 id 的 3D Tiles 图层。
   *
   * Returns whether a 3D Tiles layer with the given id exists.
   */
  has(id: string): boolean {
    return this.entries.has(id)
  }

  /**
   * 列出全部已加载的 3D Tiles 图层。
   *
   * Lists all loaded 3D Tiles layers.
   */
  list(): TilesetLayer[] {
    return Array.from(this.entries.values(), (entry) => entry.handle)
  }

  /** 按顺序迭代当前 3D Tiles 图层快照。Iterates over an ordered snapshot of current 3D Tiles layers. */
  [Symbol.iterator](): IterableIterator<TilesetLayer> {
    return this.list()[Symbol.iterator]()
  }

  /**
   * 根据 id 或图层句柄移除已加载的 3D Tiles 图层。
   * 传入句柄时会校验所属集合与对象身份，防止跨集合或旧句柄误删新对象。
   *
   * Removes a loaded 3D Tiles layer by id or handle. Validates ownership and
   * identity when given a handle so stale or foreign handles never remove a
   * replacement.
   */
  remove(target: string | TilesetLayer): boolean {
    const id = typeof target === 'string' ? target : target.id
    const entry = this.entries.get(id)
    if (!entry) return false
    if (typeof target !== 'string' && entry.handle !== target) return false

    this.cancelSampling()
    this.entries.delete(id)
    entry.cleanup()
    return this.tilesetManager.remove3DTileset(id)
  }

  /** 移除集合内全部 3D Tiles 图层。Removes all 3D Tiles layers from the collection. */
  removeAll(): void {
    const handles = this.list()
    for (const handle of handles) {
      this.remove(handle)
    }
  }

  private wrap(layer: TilesetLayer): TilesetEntry {
    const collection = this
    const loadable = new LoadableController<TilesetLayer>()
    const pendingWaiters = new Set<PendingWaiter>()
    const emitter = layer.tileset as unknown as TilesetEventEmitterLike

    let removed = false
    let currentShow = layer.show
    let rootLoaded = false
    let loading = true
    let lastCycleError: Error | null = null

    const resolveWaiters = () => {
      if (pendingWaiters.size === 0) return
      const waiters = [...pendingWaiters]
      pendingWaiters.clear()
      for (const waiter of waiters) {
        waiter.cleanup()
        waiter.resolve()
      }
    }

    const rejectWaiters = (error: Error) => {
      if (pendingWaiters.size === 0) return
      const waiters = [...pendingWaiters]
      pendingWaiters.clear()
      for (const waiter of waiters) {
        waiter.cleanup()
        waiter.reject(error)
      }
    }

    const onLoadTileset = () => {
      if (removed) return
      rootLoaded = true
      loadable.resolve(handle)
    }

    const onTilesLoadStart = () => {
      if (removed) return
      loading = true
      lastCycleError = null
    }

    const onTilesLoadEnd = () => {
      if (removed) return
      rootLoaded = true
      loading = false
      loadable.resolve(handle)
      if (lastCycleError) {
        rejectWaiters(lastCycleError)
      } else {
        resolveWaiters()
      }
    }

    const onUpdateAfter = () => {
      if (removed || !rootLoaded || !loading) return
      if (emitter.isLoading) return
      loading = false
      if (lastCycleError) {
        rejectWaiters(lastCycleError)
      } else {
        resolveWaiters()
      }
    }

    const onLoadError = (event: Record<string, unknown>) => {
      if (removed) return
      const isRoot = event?.tile === null
      if (!isRoot) return
      const error = toError(event.error)
      loading = false
      lastCycleError = error
      if (loadable.status === 'loading') {
        if (emitter.group) {
          emitter.group.visible = false
        }
        loadable.reject(error)
      }
      rejectWaiters(error)
    }

    emitter.addEventListener?.('load-tileset', onLoadTileset)
    emitter.addEventListener?.('tiles-load-start', onTilesLoadStart)
    emitter.addEventListener?.('tiles-load-end', onTilesLoadEnd)
    emitter.addEventListener?.('update-after', onUpdateAfter)
    emitter.addEventListener?.('load-error', onLoadError)

    const handle: TilesetLayer = {
      id: layer.id,
      tileset: layer.tileset,
      pointCloudShading: layer.pointCloudShading,
      ready: loadable.ready,
      get status() {
        return loadable.status
      },
      get error() {
        return loadable.error
      },
      get removed() {
        return removed
      },
      get isLoading() {
        if (removed) return false
        return loading
      },
      whenLoaded(options?: StreamingWaitOptions): Promise<void> {
        if (options?.signal?.aborted) {
          return Promise.reject(createAbortError(`Tileset "${layer.id}" whenLoaded was aborted.`))
        }
        if (removed) {
          return Promise.reject(createAbortError(`Tileset "${layer.id}" was removed.`))
        }
        if (loadable.status === 'error' && loadable.error) {
          return Promise.reject(loadable.error)
        }
        if (lastCycleError && !loading) {
          return Promise.reject(lastCycleError)
        }
        if (rootLoaded && !loading) {
          return Promise.resolve()
        }

        return new Promise<void>((resolve, reject) => {
          const waiter: PendingWaiter = {
            resolve,
            reject,
            cleanup: () => undefined
          }
          waiter.cleanup = bindAbortSignal(options?.signal, () => {
            if (!pendingWaiters.delete(waiter)) return
            waiter.cleanup()
            reject(createAbortError(`Tileset "${layer.id}" whenLoaded was aborted.`))
          })
          pendingWaiters.add(waiter)
        })
      },
      get show() {
        return currentShow
      },
      set show(value: boolean) {
        if (removed) return
        if (currentShow === value) return
        currentShow = value
        collection.cancelSampling()
        layer.show = loadable.status === 'error' ? false : value
      },
      remove: () => collection.remove(handle)
    }

    const cleanup = () => {
      if (removed) return
      removed = true
      loading = false
      emitter.removeEventListener?.('load-tileset', onLoadTileset)
      emitter.removeEventListener?.('tiles-load-start', onTilesLoadStart)
      emitter.removeEventListener?.('tiles-load-end', onTilesLoadEnd)
      emitter.removeEventListener?.('update-after', onUpdateAfter)
      emitter.removeEventListener?.('load-error', onLoadError)
      loadable.markRemoved(`Tileset "${layer.id}" was removed before it finished loading.`)
      rejectWaiters(createAbortError(`Tileset "${layer.id}" was removed while loading.`))
    }

    return { handle, cleanup }
  }
}
