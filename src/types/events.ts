import type { Viewer } from '../Viewer'
import type { LonLatHeight, ScreenPosition } from './spatial'
import type { ViewerPickResult } from './pick'

/**
 * Viewer 事件的基础信息。
 *
 * Base information for Viewer events.
 */
export interface ViewerEvent {
  /** 事件类型。Event type. */
  type: keyof ViewerEventMap
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  viewer: Viewer
}

/**
 * Viewer canvas 上的鼠标事件。
 *
 * Mouse event on the Viewer canvas.
 */
export interface ViewerMouseEvent extends ViewerEvent {
  /** 事件类型。Event type. */
  type: 'click' | 'mousemove'
  /** 原始 DOM 鼠标事件。Original DOM mouse event. */
  originalEvent: MouseEvent
  /** 相对于 canvas 左上角的像素坐标。Pixel position relative to the top-left corner of the canvas. */
  position: ScreenPosition
  /**
   * 鼠标位置对应的经纬高；未命中 3D Tiles 或椭球时为 `null`。
   *
   * Cartographic coordinates for the clicked position, or `null` when neither
   * 3D Tiles nor the ellipsoid is hit.
   */
  cartographic: LonLatHeight | null
  /**
   * 最近的可选中对象命中；未命中时为 `null`。
   *
   * `click` 来自完整 `pickAll`；`mousemove` 来自 nearest-only（`picks` 至多一项）。
   *
   * Nearest selectable hit, or `null` when nothing is hit.
   *
   * For `click` this comes from full `pickAll`; for `mousemove` it comes from
   * nearest-only picking (`picks` has at most one entry).
   */
  pick: ViewerPickResult | null
  /**
   * 可选中对象命中列表，由近到远。
   *
   * `click` 为完整 drill 结果；`mousemove` 默认仅含最近一项。
   *
   * Selectable hits nearest first.
   *
   * For `click` this is the full drill result; for `mousemove` it defaults to
   * at most the nearest hit.
   */
  picks: ViewerPickResult[]
}

/**
 * Viewer canvas 上的点击事件。
 *
 * Click event on the Viewer canvas.
 */
export interface ViewerClickEvent extends ViewerMouseEvent {
  /** 事件类型。Event type. */
  type: 'click'
}

/**
 * Viewer canvas 上的鼠标移动事件。
 *
 * Mouse move event on the Viewer canvas.
 */
export interface ViewerMouseMoveEvent extends ViewerMouseEvent {
  /** 事件类型。Event type. */
  type: 'mousemove'
}

/**
 * Viewer 支持的事件映射。
 *
 * Event map supported by Viewer.
 */
export interface ViewerEventMap {
  click: ViewerClickEvent
  mousemove: ViewerMouseMoveEvent
}

/**
 * Viewer 事件监听函数。
 *
 * Viewer event listener.
 */
export type ViewerEventListener<T extends keyof ViewerEventMap> = (event: ViewerEventMap[T]) => void

export type AnyViewerEventListener = (event: ViewerEventMap[keyof ViewerEventMap]) => void

/**
 * 幂等事件退订函数。
 *
 * Idempotent event unsubscribe callback.
 */
export type Unsubscribe = () => void

/**
 * 事件订阅选项。
 *
 * Options for registering an event listener.
 */
export interface EventListenerOptions {
  /**
   * 仅取消本次订阅的中止信号；提前中止时不会注册监听器。
   *
   * Abort signal that cancels only this subscription. Already-aborted signals
   * skip registration and return an idempotent no-op unsubscribe function.
   */
  signal?: AbortSignal
}

/**
 * `viewer.when()` 支持的一次性里程碑名称。
 *
 * One-shot milestone names supported by `viewer.when()`.
 */
export type ViewerMilestone = 'firstRender'

/**
 * 生命周期错误上报阶段。
 *
 * Stage at which a lifecycle error was reported.
 */
export type ViewerErrorStage = 'init' | 'update' | 'render' | 'resource' | 'listener'

/**
 * 生命周期等待选项。
 *
 * Options for waiting on a Viewer milestone.
 */
export interface ViewerWaitOptions {
  /**
   * 仅取消本次等待的中止信号（以 `AbortError` 拒绝），不影响共享里程碑。
   *
   * Abort signal that cancels only this wait call (rejecting with
   * `AbortError`) without affecting the shared milestone.
   */
  signal?: AbortSignal
}

/**
 * Viewer 帧阶段事件公共结构。
 *
 * Common payload shared by Viewer frame phase events.
 */
export interface ViewerFrameEvent<TViewer = Viewer> {
  /** 帧阶段事件类型。Frame phase event type. */
  readonly type: 'preUpdate' | 'postUpdate' | 'preRender' | 'postRender'
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  readonly viewer: TViewer
  /** 距离上一帧的经过时间（秒）。Elapsed time since the previous frame in seconds. */
  readonly deltaTime: number
  /** 当前帧时间戳（毫秒）。Current frame timestamp in milliseconds. */
  readonly time: number
}

/**
 * 场景更新前事件（`preUpdate`）。
 *
 * Event emitted before scene update (`preUpdate`).
 */
export interface ViewerPreUpdateEvent<TViewer = Viewer> extends ViewerFrameEvent<TViewer> {
  /** 事件类型。Event type. */
  readonly type: 'preUpdate'
}

/**
 * 场景更新后事件（`postUpdate`）。
 *
 * Event emitted after scene update (`postUpdate`).
 */
export interface ViewerPostUpdateEvent<TViewer = Viewer> extends ViewerFrameEvent<TViewer> {
  /** 事件类型。Event type. */
  readonly type: 'postUpdate'
}

/**
 * 渲染提交前事件（`preRender`）。
 *
 * Event emitted before rendering begins (`preRender`).
 */
export interface ViewerPreRenderEvent<TViewer = Viewer> extends ViewerFrameEvent<TViewer> {
  /** 事件类型。Event type. */
  readonly type: 'preRender'
}

/**
 * 渲染提交后事件（`postRender`）。
 *
 * Event emitted after rendering has been committed (`postRender`).
 */
export interface ViewerPostRenderEvent<TViewer = Viewer> extends ViewerFrameEvent<TViewer> {
  /** 事件类型。Event type. */
  readonly type: 'postRender'
}

/**
 * 首次有效非零尺寸帧提交里程碑事件（`firstRender`）。
 *
 * Milestone event emitted once after the first valid non-zero viewport frame
 * commits (`firstRender`).
 */
export interface ViewerFirstRenderEvent<TViewer = Viewer> {
  /** 事件类型。Event type. */
  readonly type: 'firstRender'
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  readonly viewer: TViewer
  /** 距离上一帧的经过时间（秒）。Elapsed time since the previous frame in seconds. */
  readonly deltaTime: number
  /** 首帧时间戳（毫秒）。Timestamp of the first committed frame in milliseconds. */
  readonly time: number
  /** 提交首帧时的真实布局宽度（CSS 像素）。Real layout width in CSS pixels when the frame committed. */
  readonly width: number
  /** 提交首帧时的真实布局高度（CSS 像素）。Real layout height in CSS pixels when the frame committed. */
  readonly height: number
}

/**
 * Viewer 生命周期错误事件（`error`）。
 *
 * Viewer lifecycle error event (`error`).
 */
export interface ViewerErrorEvent<TViewer = Viewer> {
  /** 事件类型。Event type. */
  readonly type: 'error'
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  readonly viewer: TViewer
  /** 原始错误值。Original thrown or reported error value. */
  readonly error: unknown
  /** 发生错误的阶段。Stage where the error occurred. */
  readonly stage: ViewerErrorStage
  /** 可选的关联资源标识或句柄。Optional associated resource identifier or handle. */
  readonly resource?: unknown
  /** 是否为致命错误。Whether the error is fatal. */
  readonly fatal: boolean
}

/**
 * Viewer 销毁事件（`destroy`）。
 *
 * Viewer destruction event (`destroy`).
 */
export interface ViewerDestroyEvent<TViewer = Viewer> {
  /** 事件类型。Event type. */
  readonly type: 'destroy'
  /** 触发事件的 Viewer 实例。Viewer instance that emitted the event. */
  readonly viewer: TViewer
}

/**
 * V2 Viewer 生命周期事件映射。
 *
 * V2 Viewer lifecycle event map.
 */
export interface ViewerLifecycleEventMap<TViewer = Viewer> {
  preUpdate: ViewerPreUpdateEvent<TViewer>
  postUpdate: ViewerPostUpdateEvent<TViewer>
  preRender: ViewerPreRenderEvent<TViewer>
  postRender: ViewerPostRenderEvent<TViewer>
  firstRender: ViewerFirstRenderEvent<TViewer>
  error: ViewerErrorEvent<TViewer>
  destroy: ViewerDestroyEvent<TViewer>
}

/**
 * 视口真实布局尺寸（CSS 像素）。
 *
 * Real container layout viewport dimensions in CSS pixels.
 */
export interface ViewportLayoutSize {
  /** 真实布局宽度。Real layout width. */
  readonly width: number
  /** 真实布局高度。Real layout height. */
  readonly height: number
}
