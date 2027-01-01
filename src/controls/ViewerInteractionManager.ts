import type { GlobeControls } from '3d-tiles-renderer'
import type { Camera } from '../Camera'
import type { Viewer } from '../Viewer'
import type {
  AnyViewerEventListener,
  ScreenPosition,
  ViewerEventListener,
  ViewerEventMap,
  ViewerMouseEvent,
  ViewerPickOptions,
  ViewerPickResult
} from '../types'

/**
 * V2 零隐式拾取鼠标事件负载。不包含自动求交的 `pick` / `picks` / `cartographic` 字段。
 *
 * V2 zero-implicit-pick mouse event payload. Contains no automatically raycast
 * `pick`, `picks`, or `cartographic` fields.
 */
export interface ViewerMouseEventV2 {
  /** 事件类型。Event type. */
  readonly type: 'click' | 'mousemove'
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  readonly viewer: Viewer
  /** 相对于 canvas 左上角的像素坐标。Pixel position relative to the top-left corner of the canvas. */
  readonly screenPosition: ScreenPosition
  /** 原始 DOM 鼠标事件。Original DOM mouse event. */
  readonly originalEvent: MouseEvent
}

export interface ViewerInteractionManagerOptions {
  viewer: Viewer
  camera: Camera
  controls: GlobeControls
  domElement: HTMLElement
  pickCartographic: (position: ScreenPosition) => ViewerMouseEvent['cartographic']
  pickNearest: (
    position: ScreenPosition,
    options?: ViewerPickOptions
  ) => ViewerPickResult | null
  pickAll: (
    position: ScreenPosition,
    options?: ViewerPickOptions
  ) => ViewerPickResult[]
  /**
   * 是否在鼠标事件中自动执行隐式拾取。默认 `false`（V2 零隐式拾取模式），事件仅携带
   * `type`、`viewer`、`screenPosition`、`originalEvent`；显式设为 `true` 时保留 0.3
   * 兼容的自动求交负载。
   *
   * Whether mouse events run implicit picking automatically. Defaults to `false`
   * (V2 zero-implicit-pick mode); pass `true` for legacy 0.3 implicit picking.
   */
  implicitPick?: boolean
  scheduleAnimationFrame?: (callback: FrameRequestCallback) => number
  cancelAnimationFrame?: (handle: number) => void
}

const ENTITY_CLICK_PICK_TOLERANCE = 6
const ENTITY_MOUSEMOVE_PICK_TOLERANCE = 4

export class ViewerInteractionManager {
  private readonly eventListeners = new Map<keyof ViewerEventMap, Set<AnyViewerEventListener>>()
  private pendingMouseMove: MouseEvent | null = null
  private mouseMoveFrameHandle: number | null = null
  private isDisposed = false

  constructor(private readonly options: ViewerInteractionManagerOptions) {
    this.options.domElement.addEventListener('pointerdown', this.handleCameraInteraction)
    this.options.domElement.addEventListener('wheel', this.handleCameraInteraction)
    this.options.domElement.addEventListener('pointerdown', this.enableAdjustHeight)
    this.options.domElement.addEventListener('wheel', this.enableAdjustHeight)
    this.options.domElement.addEventListener('click', this.handleCanvasClick)
    this.options.domElement.addEventListener('mousemove', this.handleCanvasMouseMove)
  }

  on<T extends keyof ViewerEventMap>(type: T, listener: ViewerEventListener<T>): () => void {
    let listeners = this.eventListeners.get(type)
    if (!listeners) {
      listeners = new Set()
      this.eventListeners.set(type, listeners)
    }

    const entry = listener as AnyViewerEventListener
    listeners.add(entry)
    return () => {
      this.off(type, listener)
    }
  }

  /**
   * 在 V2 零隐式拾取模式下订阅 `click` / `mousemove` 事件。返回幂等退订函数。
   *
   * Subscribes to `click` / `mousemove` events in V2 zero-implicit-pick mode.
   * Returns an idempotent unsubscribe function.
   */
  onV2(
    type: 'click' | 'mousemove',
    listener: (event: ViewerMouseEventV2) => void
  ): () => void {
    return this.on(type, listener as unknown as ViewerEventListener<typeof type>)
  }

  off<T extends keyof ViewerEventMap>(type: T, listener: ViewerEventListener<T>) {
    const listeners = this.eventListeners.get(type)
    listeners?.delete(listener as AnyViewerEventListener)
    if (type === 'mousemove' && listeners?.size === 0) {
      this.cancelPendingMouseMove()
    }
  }

  dispose() {
    if (this.isDisposed) return
    this.isDisposed = true
    this.cancelPendingMouseMove()
    this.options.domElement.removeEventListener('pointerdown', this.handleCameraInteraction)
    this.options.domElement.removeEventListener('wheel', this.handleCameraInteraction)
    this.options.domElement.removeEventListener('pointerdown', this.enableAdjustHeight)
    this.options.domElement.removeEventListener('wheel', this.enableAdjustHeight)
    this.options.domElement.removeEventListener('click', this.handleCanvasClick)
    this.options.domElement.removeEventListener('mousemove', this.handleCanvasMouseMove)
    this.clearEventListeners()
  }

  private readonly handleCameraInteraction = () => {
    // controls.enabled === false 时禁止用户输入打断程序飞行。
    // Do not let user pointer/wheel input cancel programmatic flights when controls are disabled.
    if (this.options.controls.enabled === false) return
    this.options.camera.cancelFlight()
  }

  private readonly enableAdjustHeight = () => {
    if (this.options.controls.enabled === false) return
    // 允许穿地时不启用离地约束；保留监听器以便开关切回 false 时仍能在下次交互生效。
    // Skip the ground-clamp constraint when underground movement is allowed. Keep the
    // listener attached so flipping back to false still takes effect on next interaction.
    if (this.options.camera.allowUnderground) return
    this.options.controls.adjustHeight = true
    this.options.domElement.removeEventListener('pointerdown', this.enableAdjustHeight)
    this.options.domElement.removeEventListener('wheel', this.enableAdjustHeight)
  }

  private getScreenPosition(originalEvent: MouseEvent): ScreenPosition {
    const rect = this.options.domElement.getBoundingClientRect()
    return {
      x: originalEvent.clientX - rect.left,
      y: originalEvent.clientY - rect.top
    }
  }

  private createMouseEventV2(
    type: 'click' | 'mousemove',
    originalEvent: MouseEvent
  ): ViewerMouseEventV2 {
    return {
      type,
      viewer: this.options.viewer,
      screenPosition: this.getScreenPosition(originalEvent),
      originalEvent
    }
  }

  private createMouseEvent(type: 'click', originalEvent: MouseEvent): ViewerEventMap['click']
  private createMouseEvent(type: 'mousemove', originalEvent: MouseEvent): ViewerEventMap['mousemove']
  private createMouseEvent(type: ViewerMouseEvent['type'], originalEvent: MouseEvent): ViewerMouseEvent {
    const position = this.getScreenPosition(originalEvent)
    const tolerance =
      type === 'click' ? ENTITY_CLICK_PICK_TOLERANCE : ENTITY_MOUSEMOVE_PICK_TOLERANCE
    const pickOptions: ViewerPickOptions = { tolerance }

    const picks =
      type === 'click'
        ? this.options.pickAll(position, pickOptions)
        : (() => {
            const nearest = this.options.pickNearest(position, pickOptions)
            return nearest ? [nearest] : []
          })()
    const pick = picks[0] ?? null
    const cartographicFromPick =
      pick?.type === 'tilesFeature' ? pick.feature.cartographic : null

    return {
      type,
      viewer: this.options.viewer,
      originalEvent,
      position,
      cartographic: cartographicFromPick ?? this.options.pickCartographic(position),
      pick,
      picks
    }
  }

  private hasEventListeners(type: keyof ViewerEventMap) {
    return Boolean(this.eventListeners.get(type)?.size)
  }

  private readonly handleCanvasClick = (originalEvent: MouseEvent) => {
    if (this.options.implicitPick !== true) {
      if (!this.hasEventListeners('click')) return
      this.dispatchEvent(
        'click',
        this.createMouseEventV2('click', originalEvent) as unknown as ViewerEventMap['click']
      )
      return
    }
    this.dispatchEvent('click', this.createMouseEvent('click', originalEvent))
  }

  private readonly handleCanvasMouseMove = (originalEvent: MouseEvent) => {
    if (!this.hasEventListeners('mousemove')) return

    this.pendingMouseMove = originalEvent
    if (this.mouseMoveFrameHandle !== null) return

    const schedule = this.options.scheduleAnimationFrame ?? globalThis.requestAnimationFrame
    this.mouseMoveFrameHandle = schedule(this.dispatchPendingMouseMove)
  }

  private readonly dispatchPendingMouseMove = () => {
    this.mouseMoveFrameHandle = null
    const originalEvent = this.pendingMouseMove
    this.pendingMouseMove = null
    if (this.isDisposed || !originalEvent || !this.hasEventListeners('mousemove')) return

    if (this.options.implicitPick !== true) {
      this.dispatchEvent(
        'mousemove',
        this.createMouseEventV2('mousemove', originalEvent) as unknown as ViewerEventMap['mousemove']
      )
      return
    }
    this.dispatchEvent('mousemove', this.createMouseEvent('mousemove', originalEvent))
  }

  private dispatchEvent<T extends keyof ViewerEventMap>(type: T, event: ViewerEventMap[T]) {
    this.eventListeners.get(type)?.forEach((listener) => {
      listener(event)
    })
  }

  private clearEventListeners() {
    this.eventListeners.clear()
  }

  private cancelPendingMouseMove() {
    if (this.mouseMoveFrameHandle !== null) {
      const cancel = this.options.cancelAnimationFrame ?? globalThis.cancelAnimationFrame
      cancel(this.mouseMoveFrameHandle)
      this.mouseMoveFrameHandle = null
    }
    this.pendingMouseMove = null
  }
}
