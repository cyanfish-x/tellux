import {
  LoadableController,
  runBatchCreate,
  type LoadableStatus
} from './lifecycle/ResourceLifecycle'
import type { ImageryLayerOptions, ImageryLayerSourceOptions, ImageryLayerStyleOptions } from './types'

export type ImageryLayerChange =
  | { type: 'structure' }
  | { type: 'order' }
  | { type: 'visibility'; layer: ImageryLayer }
  | { type: 'style'; layer: ImageryLayer }
  | { type: 'metadata'; layer: ImageryLayer }

export type LayersChangedCallback = (layers: ImageryLayer[], change: ImageryLayerChange) => void
export type ImageryLayerOwner = {
  manager?: LayerManager
  remove(id: string): boolean
  move(id: string, index: number): boolean
  update(change: Omit<ImageryLayerChange, 'layer'>): void
}

export type ImageryLayerCreateOptions =
  Required<Pick<ImageryLayerOptions, 'id' | 'source'>> &
  Omit<ImageryLayerOptions, 'id' | 'source'>

export let createImageryLayer: (
  options: ImageryLayerCreateOptions,
  owner: ImageryLayerOwner
) => ImageryLayer

export let createLayerManager: (
  initialLayers: ImageryLayerOptions[] | undefined,
  onLayersChanged: LayersChangedCallback
) => LayerManager

type ImageryLayerLifecycle = {
  resolve: () => boolean
  reject: (reason: unknown) => boolean
}

const imageryLayerOwners = new WeakMap<ImageryLayer, ImageryLayerOwner>()
const imageryLayerLifecycles = new WeakMap<ImageryLayer, ImageryLayerLifecycle>()

function isAsyncImagerySource(source: ImageryLayerSourceOptions): boolean {
  return source.type === 'geojson' && !source.geojson && Boolean(source.url)
}

export function resolveImageryLayerReady(layer: ImageryLayer): boolean {
  return imageryLayerLifecycles.get(layer)?.resolve() ?? false
}

export function rejectImageryLayerReady(layer: ImageryLayer, reason: unknown): boolean {
  return imageryLayerLifecycles.get(layer)?.reject(reason) ?? false
}

/**
 * 影像图层控制句柄。
 * 图层被移除后句柄会失效：写操作不再改变句柄快照或 Viewer，重复移除返回 `false`。
 *
 * Imagery layer control handle.
 * Once removed, the handle becomes inactive: writes no longer change its
 * snapshot or Viewer, and repeated removal returns `false`.
 */
export class ImageryLayer {
  static {
    createImageryLayer = (options, owner) => new ImageryLayer(options, owner)
  }

  /** 图层 id。Layer id. */
  readonly id: string
  /** 图层数据源。Layer data source. */
  readonly source: ImageryLayerSourceOptions
  /** 初始化完成 Promise；异步源加载失败或加载中移除时拒绝。Promise settling with layer initialization outcome. */
  readonly ready: Promise<ImageryLayer>
  private readonly loadable: LoadableController<ImageryLayer>
  private currentName: string | null
  private currentVisible: boolean
  private currentStyle: ImageryLayerStyleOptions
  private _removed = false

  private constructor(
    options: ImageryLayerCreateOptions,
    owner: ImageryLayerOwner
  ) {
    this.id = options.id
    this.source = options.source
    this.currentName = options.name ?? null
    this.currentVisible = options.show ?? true
    this.currentStyle = {
      opacity: 1,
      ...options.style
    }
    this.loadable = isAsyncImagerySource(options.source)
      ? new LoadableController<ImageryLayer>()
      : new LoadableController<ImageryLayer>(this)
    this.ready = this.loadable.ready
    imageryLayerOwners.set(this, owner)
    imageryLayerRemovers.set(this, () => {
      this._removed = true
      imageryLayerOwners.delete(this)
      this.loadable.markRemoved(`LayerManager: imagery layer "${this.id}" was removed before it finished loading.`)
    })
    imageryLayerLifecycles.set(this, {
      resolve: () => {
        if (this._removed || !imageryLayerOwners.has(this)) return false
        return this.loadable.resolve(this)
      },
      reject: (reason) => {
        if (this._removed || !imageryLayerOwners.has(this)) return false
        const transitioned = this.loadable.reject(reason)
        if (transitioned) {
          imageryLayerOwners.get(this)?.update({ type: 'visibility' })
        }
        return transitioned
      }
    })
  }

  /** 是否已被移除。Whether this layer has been removed. */
  get removed(): boolean {
    return this._removed
  }

  /** 当前加载状态。Current load status. */
  get status(): LoadableStatus {
    return this.loadable.status
  }

  /** 加载失败时的原始错误；未失败时为 `null`。Original load error, or `null` when not failed. */
  get error(): Error | null {
    return this.loadable.error
  }

  /** 获取图层名称；未设置名称时返回 `null`。Gets the layer name, or `null` when unset. */
  getName(): string | null {
    return this.currentName
  }

  /** 设置图层名称。Sets the layer name. */
  setName(name: string | null | undefined) {
    const owner = imageryLayerOwners.get(this)
    const next = name ?? null
    if (!owner || this.currentName === next) return this

    this.currentName = next
    owner.update({ type: 'metadata' })
    return this
  }

  /** 获取图层是否可见。Gets whether the layer is visible. */
  isVisible() {
    return this.currentVisible
  }

  /**
   * 获取或设置图层是否显示。
   *
   * Gets or sets whether the layer is shown.
   */
  get show() {
    return this.currentVisible
  }

  set show(visible: boolean) {
    this.setVisible(visible)
  }

  /** 设置图层是否可见，并立即应用到 Viewer。Sets whether the layer is visible and applies it to Viewer. */
  setVisible(visible: boolean) {
    const owner = imageryLayerOwners.get(this)
    if (!owner || this.currentVisible === visible) return this

    this.currentVisible = visible
    owner.update({ type: 'visibility' })
    return this
  }

  /** 获取图层样式。Gets the layer style. */
  getStyle(): ImageryLayerStyleOptions {
    return { ...this.currentStyle }
  }

  /** 设置图层样式，并立即应用到 Viewer。Sets the layer style and applies it to Viewer. */
  setStyle(style: ImageryLayerStyleOptions) {
    const owner = imageryLayerOwners.get(this)
    if (!owner) return this

    this.currentStyle = {
      ...this.currentStyle,
      ...style
    }
    owner.update({ type: 'style' })
    return this
  }

  /** 移动图层到指定顺序。Moves the layer to a target order. */
  moveTo(index: number) {
    imageryLayerOwners.get(this)?.move(this.id, index)
    return this
  }

  /** 从 Viewer 中移除图层。Removes the layer from Viewer. */
  remove(): boolean {
    return imageryLayerOwners.get(this)?.remove(this.id) ?? false
  }
}

const imageryLayerRemovers = new WeakMap<ImageryLayer, () => void>()

/**
 * 表面叠加图层管理器（栅格与矢量 overlay）。
 *
 * Surface overlay layer manager (raster and vector overlays).
 */
export class LayerManager implements Iterable<ImageryLayer> {
  static {
    createLayerManager = (initialLayers = [], onLayersChanged) =>
      new LayerManager(initialLayers, onLayersChanged)
  }

  private readonly layers: ImageryLayer[] = []
  private nextLayerId = 0

  private constructor(
    initialLayers: ImageryLayerOptions[] = [],
    private readonly onLayersChanged: LayersChangedCallback
  ) {
    runBatchCreate(initialLayers, {
      label: 'LayerManager',
      getId: (item) => item.id,
      create: (item) => {
        const layer = this.createLayer(item)
        this.layers.push(layer)
        return layer
      },
      rollback: (layer) => {
        const index = this.layers.indexOf(layer)
        if (index !== -1) {
          this.layers.splice(index, 1)
        }
        imageryLayerRemovers.get(layer)?.()
      }
    })
    if (this.layers.length > 0) {
      this.notifyLayersChanged({ type: 'structure' })
    }
  }

  /** 当前图层数量。Current number of layers. */
  get size(): number {
    return this.layers.length
  }

  /** 添加影像图层。Adds an imagery layer. */
  add(options: ImageryLayerOptions) {
    const id = options.id ?? this.createLayerId()
    if (this.layers.some((layer) => layer.id === id)) {
      throw new Error(`LayerManager: imagery layer "${id}" already exists.`)
    }

    const layer = this.createLayer({ ...options, id })
    this.layers.push(layer)
    this.notifyLayersChanged({ type: 'structure' })
    return layer
  }

  /** 判断集合是否包含指定 id 的图层。Returns whether a layer with the given id exists. */
  has(id: string): boolean {
    return this.layers.some((layer) => layer.id === id)
  }

  /**
   * 根据 id 或图层句柄移除影像图层。
   * 传入句柄时会校验所属集合与对象身份，防止跨集合或旧句柄误删新对象。
   *
   * Removes an imagery layer by id or handle. Validates ownership and identity
   * when given a handle so stale or foreign handles never remove a replacement.
   */
  remove(target: string | ImageryLayer): boolean {
    let index = -1
    if (typeof target === 'string') {
      index = this.layers.findIndex((layer) => layer.id === target)
    } else {
      const owner = imageryLayerOwners.get(target)
      if (!owner || owner.manager !== this) return false
      const current = this.layers.findIndex((layer) => layer.id === target.id)
      if (current === -1 || this.layers[current] !== target) return false
      index = current
    }
    if (index === -1) return false

    const [layer] = this.layers.splice(index, 1)
    imageryLayerRemovers.get(layer)?.()
    this.notifyLayersChanged({ type: 'structure' })
    return true
  }

  /** 移除全部影像图层。Removes all imagery layers. */
  removeAll(): void {
    if (this.layers.length === 0) return

    const removed = [...this.layers]
    this.layers.length = 0
    for (const layer of removed) {
      imageryLayerRemovers.get(layer)?.()
    }
    this.notifyLayersChanged({ type: 'structure' })
  }

  /** 移动影像图层到指定顺序。Moves an imagery layer to a target order. */
  move(id: string, index: number) {
    const currentIndex = this.layers.findIndex((layer) => layer.id === id)
    if (currentIndex === -1) return false

    const [layer] = this.layers.splice(currentIndex, 1)
    this.layers.splice(this.clampLayerIndex(index), 0, layer)
    this.notifyLayersChanged({ type: 'order' })
    return true
  }

  /** 根据 id 获取影像图层。Gets an imagery layer by id. */
  get(id: string): ImageryLayer | null {
    return this.layers.find((layer) => layer.id === id) ?? null
  }

  /** 列出全部影像图层。Lists all imagery layers. */
  list(): ImageryLayer[] {
    return [...this.layers]
  }

  /** 按顺序迭代当前图层快照。Iterates over an ordered snapshot of current layers. */
  [Symbol.iterator](): IterableIterator<ImageryLayer> {
    return this.list()[Symbol.iterator]()
  }

  private createLayer(options: ImageryLayerOptions & { id?: string }) {
    const id = options.id ?? this.createLayerId()
    if (this.layers.some((layer) => layer.id === id)) {
      throw new Error(`LayerManager: imagery layer "${id}" already exists.`)
    }

    const layer: ImageryLayer = createImageryLayer({
      ...options,
      id
    }, {
      manager: this,
      remove: (layerId) => (
        this.isManagedLayer(layer) && layer.id === layerId
          ? this.remove(layer)
          : false
      ),
      move: (layerId, index) => (
        this.isManagedLayer(layer) && layer.id === layerId
          ? this.move(layerId, index)
          : false
      ),
      update: (change) => {
        if (!this.isManagedLayer(layer)) return
        this.notifyLayersChanged({ ...change, layer })
      }
    })

    return layer
  }

  private isManagedLayer(layer: ImageryLayer) {
    return this.layers.includes(layer)
  }

  private notifyLayersChanged(change: ImageryLayerChange) {
    this.onLayersChanged(this.list(), change)
  }

  private createLayerId() {
    do {
      this.nextLayerId += 1
    } while (this.layers.some((layer) => layer.id === `imagery-layer-${this.nextLayerId}`))

    return `imagery-layer-${this.nextLayerId}`
  }

  private clampLayerIndex(index: number) {
    return Math.min(Math.max(0, index), this.layers.length)
  }
}
