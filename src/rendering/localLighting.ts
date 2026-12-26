import type { Object3D } from 'three'

/**
 * 局部光照模型使用的 Three.js layer。主相机仍渲染 layer 0，mask pass 只画本层。
 *
 * Three.js layer used by locally lit models. The main camera still renders
 * layer 0; the lighting-mask pass draws only this layer.
 */
export const LOCAL_LIGHTING_LAYER = 2

export function setObjectLocalLighting(object: Object3D, enabled: boolean) {
  object.traverse((child) => {
    if (enabled) {
      child.layers.enable(LOCAL_LIGHTING_LAYER)
      return
    }
    child.layers.disable(LOCAL_LIGHTING_LAYER)
  })
}

/**
 * 局部光照来源引用计数注册表。由 Model 与 Anchor 等子系统共享，
 * 仅在来源数量于 `0` 与 `> 0` 之间切换时触发 `onChange`。
 *
 * Reference-counted registry for local-lighting sources shared by subsystems
 * such as Model and Anchor. Fires `onChange` only when the source count
 * transitions between `0` and `> 0`.
 */
export class LocalLightingRegistry {
  private readonly sources = new Set<object>()
  private readonly onChange?: (hasLocalLighting: boolean) => void

  constructor(onChange?: (hasLocalLighting: boolean) => void) {
    this.onChange = onChange
  }

  /**
   * 当前是否存在至少一个需要局部光照的来源。
   *
   * Whether at least one source currently requires local lighting.
   */
  get hasLocalLighting(): boolean {
    return this.sources.size > 0
  }

  /**
   * 当前已登记的来源数量。
   *
   * Number of currently registered sources.
   */
  get size(): number {
    return this.sources.size
  }

  /**
   * 登记一个局部光照来源（幂等）。
   *
   * Registers a local-lighting source (idempotent).
   */
  register(source: object): void {
    const wasEmpty = this.sources.size === 0
    this.sources.add(source)
    if (wasEmpty && this.sources.size > 0) {
      this.onChange?.(true)
    }
  }

  /**
   * 取消登记一个局部光照来源（幂等）。
   *
   * Unregisters a local-lighting source (idempotent).
   */
  unregister(source: object): void {
    if (!this.sources.delete(source)) {
      return
    }
    if (this.sources.size === 0) {
      this.onChange?.(false)
    }
  }
}

type ChildEvent = { child: Object3D }

/**
 * 跟踪并备份受管 `Object3D` 子树的原始 `layers.mask`。
 * 自动监听 `'childadded'` 与 `'childremoved'` 事件以覆盖动态增删的子节点与后代节点；
 * 解绑时精确恢复所有节点的原始 `layers.mask`，绝不 dispose 应用的几何体、材质或纹理。
 *
 * Tracks and backs up original `layers.mask` values for managed `Object3D`
 * subtrees. Listens to `'childadded'` and `'childremoved'` events to handle
 * dynamically added/removed children and descendants; restores every node's
 * original `layers.mask` on detach without disposing application assets.
 */
export class LayerMaskTracker {
  private readonly originalMasks = new Map<Object3D, number>()
  private readonly childAddedListeners = new Map<Object3D, (event: ChildEvent) => void>()
  private readonly childRemovedListeners = new Map<Object3D, (event: ChildEvent) => void>()
  private readonly roots = new Set<Object3D>()
  private enabled: boolean

  constructor(enabled = true) {
    this.enabled = enabled
  }

  /**
   * 当前是否启用局部光照层标记。
   *
   * Whether the local-lighting layer bit is currently enabled on tracked nodes.
   */
  get isEnabled(): boolean {
    return this.enabled
  }

  /**
   * 切换受管节点的局部光照层状态。启用时在原始 mask 基础上置位 `LOCAL_LIGHTING_LAYER`；
   * 关闭时精确恢复原始 `layers.mask`。
   *
   * Toggles the local-lighting layer on all tracked nodes. Enables
   * `LOCAL_LIGHTING_LAYER` over the original mask when enabled, or restores
   * the exact original `layers.mask` when disabled.
   */
  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return
    }
    this.enabled = enabled
    for (const [node, originalMask] of this.originalMasks) {
      this.applyLayerState(node, originalMask)
    }
  }

  /**
   * 接管一个对象及其当前所有后代节点（幂等）。
   *
   * Starts tracking an object and all of its current descendants (idempotent).
   */
  attach(object: Object3D): void {
    this.roots.add(object)
    this.trackSubtree(object)
  }

  /**
   * 解除一个对象及其所有后代节点的跟踪，解绑事件监听器并恢复原始 `layers.mask`。
   *
   * Stops tracking an object and all of its descendants, removes event
   * listeners, and restores original `layers.mask` values.
   */
  detach(object: Object3D): void {
    this.roots.delete(object)
    this.untrackSubtree(object)
  }

  /**
   * 解除所有受管对象的跟踪，解绑全部监听器并恢复所有原始 `layers.mask`。
   *
   * Detaches all tracked objects, removes all listeners, and restores all
   * original `layers.mask` values.
   */
  detachAll(): void {
    const trackedRoots = Array.from(this.roots)
    for (const root of trackedRoots) {
      this.detach(root)
    }
    // 兜底清理任何已脱离根节点的残留跟踪项
    const remainingNodes = Array.from(this.originalMasks.keys())
    for (const node of remainingNodes) {
      this.untrackNode(node)
    }
  }

  private applyLayerState(node: Object3D, originalMask: number): void {
    node.layers.mask = originalMask
    if (this.enabled) {
      node.layers.enable(LOCAL_LIGHTING_LAYER)
    }
  }

  private trackSubtree(node: Object3D): void {
    this.trackNode(node)
    for (const child of node.children) {
      this.trackSubtree(child)
    }
  }

  private trackNode(node: Object3D): void {
    if (this.originalMasks.has(node)) {
      return
    }
    const originalMask = node.layers.mask
    this.originalMasks.set(node, originalMask)
    this.applyLayerState(node, originalMask)

    const onChildAdded = (event: ChildEvent) => {
      this.trackSubtree(event.child)
    }
    const onChildRemoved = (event: ChildEvent) => {
      if (this.originalMasks.has(event.child)) {
        this.untrackSubtree(event.child)
      }
    }

    this.childAddedListeners.set(node, onChildAdded)
    this.childRemovedListeners.set(node, onChildRemoved)
    node.addEventListener('childadded', onChildAdded)
    node.addEventListener('childremoved', onChildRemoved)
  }

  private untrackSubtree(node: Object3D): void {
    for (const child of node.children) {
      this.untrackSubtree(child)
    }
    this.untrackNode(node)
  }

  private untrackNode(node: Object3D): void {
    const onChildAdded = this.childAddedListeners.get(node)
    if (onChildAdded) {
      node.removeEventListener('childadded', onChildAdded)
      this.childAddedListeners.delete(node)
    }
    const onChildRemoved = this.childRemovedListeners.get(node)
    if (onChildRemoved) {
      node.removeEventListener('childremoved', onChildRemoved)
      this.childRemovedListeners.delete(node)
    }
    const originalMask = this.originalMasks.get(node)
    if (originalMask !== undefined) {
      node.layers.mask = originalMask
      this.originalMasks.delete(node)
    }
  }
}
