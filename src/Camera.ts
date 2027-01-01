import * as THREE from 'three'
import { CAMERA_FRAME, DEFAULT_CAMERA, DEG2RAD } from './constants'
import type { ViewerControls } from './controls/ViewerControls'
import { hasExplicitHeight, readLonLat, readLonLatHeight } from './lonlat'
import type { FlyToHandleOptions, FlyToViewOptions } from './types/flights'
import type { LonLatHeight, LonLatHeightLike, LonLatLike, ScreenPosition } from './types/spatial'

/**
 * 相机飞行动画的缓动函数。
 *
 * Camera flight easing function.
 */
export type CameraFlightEasingFunction = (time: number) => number

/**
 * 相机飞行或立即定位的目标位置。
 *
 * 传 {@link LonLatLike}（无高度）时保持当前相机高度；传 {@link LonLatHeightLike}
 * 时使用给定高度。
 *
 * Camera destination for flight or an immediate view change.
 *
 * A {@link LonLatLike} value (no height) keeps the current camera height; a
 * {@link LonLatHeightLike} value uses the given height.
 */
export type CameraDestination = LonLatLike | LonLatHeightLike

/**
 * 透视投影参数。仅初始化可配置。
 *
 * Perspective projection parameters. Init-only.
 */
export interface CameraProjectionOptions {
  /** 透视相机垂直视场角（度）。Perspective camera vertical field of view in degrees. */
  fov?: number
  /** 透视相机近裁剪面（米）。Perspective camera near clipping plane in meters. */
  near?: number
  /** 透视相机远裁剪面（米）。Perspective camera far clipping plane in meters. */
  far?: number
}

/**
 * 相机姿态角。
 *
 * Camera orientation angles.
 */
export interface CameraOrientation {
  /** 航向角（度）。Heading in degrees. */
  heading?: number
  /** 俯仰角（度）。Pitch in degrees. */
  pitch?: number
  /** 翻滚角（度）。Roll in degrees. */
  roll?: number
}

/**
 * 相机飞行选项。
 *
 * Camera flight options.
 */
export interface CameraFlyToOptions {
  /**
   * 相机最终位置。传无高度的 {@link LonLatLike} 时保持当前相机高度。
   *
   * Final camera position. A {@link LonLatLike} value without height keeps the
   * current camera height.
   */
  destination: CameraDestination
  /** 相机最终姿态。Final camera orientation. */
  orientation?: CameraOrientation
  /** 飞行持续时间（秒）。Flight duration in seconds. */
  duration?: number
  /** 飞行最高高度（米），用于形成弧线飞行路径。Maximum flight height in meters, used to form an arced path. */
  maximumHeight?: number
  /** 飞行完成时调用。Called when the flight completes. */
  complete?: () => void
  /** 飞行被新飞行、立即定位或用户交互取消时调用。Called when the flight is cancelled by a new flight, immediate view change, or user input. */
  cancel?: () => void
  /** 控制飞行时间插值的缓动函数。Easing function that controls flight time interpolation. */
  easingFunction?: CameraFlightEasingFunction
  /** 外部取消信号；触发时飞行 Promise 以 `AbortError` 拒绝。External abort signal; rejects the flight promise with `AbortError`. */
  signal?: AbortSignal
}

/**
 * V2 同构相机视角快照，可用于查询与恢复视角。
 *
 * V2 isomorphic camera view snapshot, reusable for inspection and restoration.
 */
export interface CameraView {
  /** 相机经纬高对象。Camera longitude, latitude and height object. */
  position: LonLatHeight
  /** 航向角（度）。Heading in degrees. */
  heading: number
  /** 俯仰角（度）。Pitch in degrees. */
  pitch: number
  /** 翻滚角（度）。Roll in degrees. */
  roll: number
}

/**
 * V2 立即设置相机视角的选项。
 *
 * V2 options for setting the camera view immediately.
 */
export interface CameraViewOptions {
  /** 相机经纬高（度 / 米，高度必填）。Camera position (lon/lat in degrees, height required in meters). */
  position: LonLatHeightLike
  /** 航向角（度）。Heading in degrees. */
  heading?: number
  /** 俯仰角（度）。Pitch in degrees. */
  pitch?: number
  /** 翻滚角（度）。Roll in degrees. */
  roll?: number
}

/**
 * 屏幕投影使用的 CSS 像素视口尺寸。
 *
 * Viewport size in CSS pixels used for screen projection.
 */
export interface CameraViewport {
  /** 视口宽度（CSS 像素）。Viewport width in CSS pixels. */
  width: number
  /** 视口高度（CSS 像素）。Viewport height in CSS pixels. */
  height: number
}

/**
 * 完整相机视角快照，可用于初始化和恢复视角。
 *
 * Complete camera view snapshot, reusable for initialization and view restoration.
 */
export interface CameraState {
  /** 相机经纬高对象。Camera longitude, latitude and height object. */
  destination: LonLatHeight
  /** 完整相机姿态。Complete camera orientation. */
  orientation: Required<CameraOrientation>
}

/** 立即设置相机视角的选项。Options for setting the camera view immediately. */
export interface CameraSetViewOptions {
  /**
   * 相机位置。传无高度的 {@link LonLatLike} 时保持当前相机高度。
   *
   * Camera position. A {@link LonLatLike} value without height keeps the current
   * camera height.
   */
  destination: CameraDestination
  /** 相机姿态。Camera orientation. */
  orientation?: CameraOrientation
}

/**
 * 相机经纬高计算所需的地球椭球能力。
 *
 * Globe ellipsoid capabilities required by camera cartographic calculations.
 */
export interface CameraEllipsoid {
  radius: THREE.Vector3
  getCartographicToPosition?(
    lat: number,
    lon: number,
    height: number,
    target: THREE.Vector3
  ): THREE.Vector3
  getObjectFrame(
    lat: number,
    lon: number,
    height: number,
    az: number,
    el: number,
    roll: number,
    target: THREE.Matrix4,
    frame?: number
  ): THREE.Matrix4
  getCartographicFromObjectFrame(
    matrix: THREE.Matrix4,
    target: object,
    frame?: number
  ): {
    lat: number
    lon: number
    height: number
    azimuth: number
    elevation: number
    roll: number
  }
}

/**
 * 返回当前相机应使用的活动地球椭球。
 *
 * Returns the active globe ellipsoid used by camera calculations.
 */
export type CameraEllipsoidProvider = () => CameraEllipsoid | null

interface CameraViewState {
  latitude: number
  longitude: number
  height: number
  heading: number
  pitch: number
  roll: number
}

interface CameraFlight {
  frameId: number
  settled: boolean
  cancel?: () => void
  abortCleanup: (() => void) | null
  resolve: (arrived: boolean) => void
  reject: (reason: unknown) => void
}

const DEFAULT_FLIGHT_ABORT_MESSAGE = 'Tellux camera flight was aborted.'

/**
 * 创建相机飞行取消用的 `AbortError`。
 *
 * Creates an `AbortError` for aborted camera flights.
 */
export function createFlightAbortError(message = DEFAULT_FLIGHT_ABORT_MESSAGE): DOMException {
  return new DOMException(message, 'AbortError')
}

/**
 * 读取取消信号的原因；未提供时回退为 `AbortError`。
 *
 * Returns the abort reason from a signal, falling back to `AbortError`.
 */
export function getFlightAbortReason(signal: AbortSignal): unknown {
  return signal.reason ?? createFlightAbortError()
}

/**
 * 相机统一飞行委托接口，由 {@link TargetFlightController} 实现并通过包内辅助函数绑定。
 *
 * Internal flight delegate implemented by {@link TargetFlightController} and
 * bound via {@link bindCameraFlightDelegate}.
 */
export interface CameraFlightDelegate {
  flyTo(target: object | FlyToViewOptions, options?: FlyToHandleOptions): Promise<boolean>
}

export let createCamera: (
  camera: THREE.PerspectiveCamera,
  getActiveEllipsoid?: CameraEllipsoidProvider
) => Camera

const allowUndergroundListeners = new WeakMap<Camera, Set<(value: boolean) => void>>()
const viewportProviders = new WeakMap<Camera, () => CameraViewport | null>()
const flightAborters = new WeakMap<Camera, (reason?: unknown) => void>()
const cameraControlsMap = new WeakMap<Camera, ViewerControls>()
const cameraFlightDelegates = new WeakMap<Camera, CameraFlightDelegate>()

/**
 * 内部绑定 `camera.controls` 门面引用，保持初始化顺序解耦且与 V2 `viewer.camera.controls` 同构。
 *
 * Internally binds the `camera.controls` facade reference to match V2
 * `viewer.camera.controls` without creating constructor cycles.
 */
export function bindCameraControls(camera: Camera, controls: ViewerControls): () => void {
  cameraControlsMap.set(camera, controls)
  return () => {
    if (cameraControlsMap.get(camera) === controls) {
      cameraControlsMap.delete(camera)
    }
  }
}

/**
 * 内部绑定统一飞行控制器委托，使 `camera.flyTo(handle | view, options?)` 可直接路由到
 * {@link TargetFlightController}。返回幂等解绑函数。
 *
 * Internally binds the unified flight controller delegate so
 * `camera.flyTo(handle | view, options?)` routes through
 * {@link TargetFlightController}. Returns an idempotent unbind function.
 */
export function bindCameraFlightDelegate(
  camera: Camera,
  delegate: CameraFlightDelegate
): () => void {
  cameraFlightDelegates.set(camera, delegate)
  return () => {
    if (cameraFlightDelegates.get(camera) === delegate) {
      cameraFlightDelegates.delete(camera)
    }
  }
}

/**
 * 内部注册 `allowUnderground` 变更监听（替代对外暴露的 public 回调属性）。
 * 返回幂等退订函数。
 *
 * Registers an internal listener for `allowUnderground` changes without relying
 * on the legacy public callback field. Returns an idempotent unsubscribe function.
 */
export function registerAllowUndergroundListener(
  camera: Camera,
  listener: (value: boolean) => void
): () => void {
  let set = allowUndergroundListeners.get(camera)
  if (!set) {
    set = new Set()
    allowUndergroundListeners.set(camera, set)
  }
  set.add(listener)
  return () => {
    allowUndergroundListeners.get(camera)?.delete(listener)
  }
}

/**
 * 内部注册屏幕投影使用的默认 CSS 视口提供器。返回幂等退订函数。
 *
 * Registers an internal default CSS viewport provider for screen projection.
 * Returns an idempotent unsubscribe function.
 */
export function registerCameraViewportProvider(
  camera: Camera,
  provider: () => CameraViewport | null
): () => void {
  viewportProviders.set(camera, provider)
  return () => {
    if (viewportProviders.get(camera) === provider) {
      viewportProviders.delete(camera)
    }
  }
}

/**
 * 内部中止当前相机飞行并以 `AbortError`（或指定原因）拒绝其 Promise。
 *
 * Internally aborts the active camera flight and rejects its promise with
 * `AbortError` (or the provided reason).
 */
export function abortCameraFlight(
  camera: Camera,
  reason: unknown = createFlightAbortError()
): void {
  flightAborters.get(camera)?.(reason)
}

const DEFAULT_FLIGHT_DURATION = 3
const MIN_FLIGHT_DURATION = 1
const MAX_FLIGHT_DURATION = 6
const SCRATCH_CARTOGRAPHIC = {
  lat: 0,
  lon: 0,
  height: 0,
  azimuth: 0,
  elevation: 0,
  roll: 0
}
const SCRATCH_VIEW_POINT = new THREE.Vector3()
const SCRATCH_WORLD_POINT = new THREE.Vector3()
const SCRATCH_FRAME_MATRIX = new THREE.Matrix4()

/**
 * 相机控制器，提供 Cesium 风格的视角方法。
 *
 * Camera controller with Cesium-style view methods.
 */
export class Camera {
  static {
    createCamera = (camera, getActiveEllipsoid = () => null) =>
      new Camera(camera, getActiveEllipsoid)
  }

  /**
   * 底层 Three.js 透视相机。越过这条线后的修改由调用方自负。
   *
   * Underlying Three.js perspective camera. Changes past this line are the
   * caller's responsibility.
   */
  readonly raw: THREE.PerspectiveCamera

  private currentFlight: CameraFlight | null = null

  private _allowUnderground = false

  private constructor(
    camera: THREE.PerspectiveCamera,
    private readonly getActiveEllipsoid: CameraEllipsoidProvider = () => null
  ) {
    this.raw = camera
    flightAborters.set(this, (reason?: unknown) => {
      this.abortFlight(reason ?? createFlightAbortError())
    })
  }

  /**
   * 相机交互控制器门面，与 V2 `viewer.camera.controls` 同构。
   *
   * Camera interaction controls facade, matching V2 `viewer.camera.controls`.
   */
  get controls(): ViewerControls {
    const controls = cameraControlsMap.get(this)
    if (!controls) {
      throw new Error('Camera controls are not bound.')
    }
    return controls
  }

  /**
   * 是否允许相机穿过地形进入地下，默认 `false`。
   *
   * 默认（`false`）时，用户首次手动交互后启用相机离地约束，相机不会穿入地形下方；
   * 设为 `true` 立即关闭该约束，相机可自由穿入地下；设回 `false` 重新启用。
   *
   * Whether the camera can pass through the terrain underground. Defaults to `false`.
   *
   * When `false` (default), a minimum-height constraint is enabled after the first user
   * interaction so the camera won't clip below the terrain. Set to `true` to disable the
   * constraint immediately (camera can move underground); set back to `false` to re-enable.
   */
  get allowUnderground() {
    return this._allowUnderground
  }

  set allowUnderground(value: boolean) {
    if (this._allowUnderground === value) return
    this._allowUnderground = value
    allowUndergroundListeners.get(this)?.forEach((listener) => {
      listener(value)
    })
  }

  /**
   * 平滑飞行到目标视角或已注册场景句柄（Model / Tileset / Entity / Anchor）。
   *
   * 新的飞行会中断尚未完成的旧飞行（旧 Promise 解析为 `false`）。`duration`
   * 使用秒作为单位；未传入时会根据当前视角和目标视角估算一个飞行时间。
   * 正常抵达解析为 `true`；被用户输入、后续飞行、`setView` 或 `cancelFlight()`
   * 中断解析为 `false`；外部 `signal` 取消或销毁以 `AbortError` 拒绝。
   *
   * Smoothly flies the camera to a view destination or registered scene handle
   * (Model / Tileset / Entity / Anchor).
   *
   * A new flight interrupts any unfinished previous flight (resolving it to
   * `false`). `duration` is in seconds; when omitted, an estimated duration is
   * computed from the current and destination views. Resolves to `true` on
   * arrival, `false` when interrupted by user input, another flight, `setView`,
   * or `cancelFlight()`, and rejects with `AbortError` on `signal` abort or
   * disposal.
   */
  flyTo(target: object, options?: FlyToHandleOptions): Promise<boolean>
  flyTo(target: FlyToViewOptions): Promise<boolean>
  flyTo(options: CameraFlyToOptions): Promise<boolean>
  flyTo(
    target: CameraFlyToOptions | FlyToViewOptions | object,
    options?: FlyToHandleOptions
  ): Promise<boolean> {
    if (!target || typeof target !== 'object') {
      return Promise.reject(
        new Error('Invalid flyTo target: expected a registered handle or camera view options.')
      )
    }

    if ('destination' in target) {
      return this.#flyToDestination(target as CameraFlyToOptions)
    }

    const delegate = cameraFlightDelegates.get(this)
    if (delegate) {
      return delegate.flyTo(target, options)
    }

    const view = target as Partial<FlyToViewOptions>
    if (view.position !== undefined) {
      const signal = view.signal ?? options?.signal
      if (signal?.aborted) {
        return Promise.reject(getFlightAbortReason(signal))
      }
      let position: LonLatHeight
      try {
        position = readLonLatHeight(view.position)
      } catch (error) {
        return Promise.reject(
          error instanceof Error
            ? error
            : new Error('Invalid flyTo camera view position.')
        )
      }
      return this.#flyToDestination({
        destination: position,
        orientation: {
          heading: view.heading ?? options?.heading,
          pitch: view.pitch ?? options?.pitch,
          roll: view.roll ?? options?.roll
        },
        duration: view.duration ?? options?.duration,
        maximumHeight: view.maximumHeight ?? options?.maximumHeight,
        easingFunction: view.easing ?? options?.easing,
        signal
      })
    }

    return Promise.reject(
      new Error('Invalid flyTo target: unregistered handle or camera view missing position.')
    )
  }

  #flyToDestination(options: CameraFlyToOptions): Promise<boolean> {
    if (options.signal?.aborted) {
      return Promise.reject(getFlightAbortReason(options.signal))
    }

    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) {
      return Promise.reject(new Error('Camera is not bound to an ellipsoid.'))
    }

    const start = this.getCurrentView(ellipsoid)
    const target = this.resolveFlyToTarget(options, start)
    const duration = options.duration ?? this.computeFlightDuration(start, target, ellipsoid)

    this.cancelFlight()

    if (duration <= 0) {
      this.applyView(target)
      options.complete?.()
      return Promise.resolve(true)
    }

    const startedAt = performance.now()
    const durationMs = duration * 1000
    const easingFunction = options.easingFunction ?? easeInOutCubic
    const maximumHeight = options.maximumHeight ?? this.computeMaximumHeight(start, target, ellipsoid)

    return new Promise<boolean>((resolve, reject) => {
      const flight: CameraFlight = {
        frameId: 0,
        settled: false,
        cancel: options.cancel,
        abortCleanup: null,
        resolve,
        reject
      }

      const signal = options.signal
      if (signal) {
        const onAbort = () => {
          if (this.currentFlight !== flight || flight.settled) return
          const cancel = flight.cancel
          this.settleFlight(flight, {
            type: 'reject',
            reason: getFlightAbortReason(signal)
          })
          cancel?.()
        }
        signal.addEventListener('abort', onAbort, { once: true })
        flight.abortCleanup = () => {
          signal.removeEventListener('abort', onAbort)
        }
      }

      const updateFlight = (time: number) => {
        if (this.currentFlight !== flight || flight.settled) return

        const rawTime = clamp((time - startedAt) / durationMs, 0, 1)
        const easedTime = clamp(easingFunction(rawTime), 0, 1)

        this.applyView({
          latitude: lerp(start.latitude, target.latitude, easedTime),
          longitude: normalizeLongitude(lerp(start.longitude, target.longitude, easedTime)),
          height: interpolateHeight(start.height, target.height, maximumHeight, easedTime),
          heading: interpolateAngle(start.heading, target.heading, easedTime),
          pitch: interpolateAngle(start.pitch, target.pitch, easedTime),
          roll: interpolateAngle(start.roll, target.roll, easedTime)
        })

        if (rawTime < 1) {
          if (this.currentFlight === flight && !flight.settled) {
            flight.frameId = requestAnimationFrame(updateFlight)
          }
          return
        }

        this.applyView({
          ...target,
          longitude: normalizeLongitude(target.longitude)
        })
        this.settleFlight(flight, { type: 'resolve', value: true })
        options.complete?.()
      }

      this.currentFlight = flight
      flight.frameId = requestAnimationFrame(updateFlight)
    })
  }

  /**
   * 取消当前相机飞行。对应飞行 Promise 解析为 `false`。
   *
   * Cancels the current camera flight. Its promise resolves to `false`.
   */
  cancelFlight() {
    const flight = this.currentFlight
    if (!flight) return

    const cancel = flight.cancel
    this.settleFlight(flight, { type: 'resolve', value: false })
    cancel?.()
  }

  private abortFlight(reason: unknown) {
    const flight = this.currentFlight
    if (!flight) return

    const cancel = flight.cancel
    this.settleFlight(flight, { type: 'reject', reason })
    cancel?.()
  }

  private settleFlight(
    flight: CameraFlight,
    outcome: { type: 'resolve'; value: boolean } | { type: 'reject'; reason: unknown }
  ) {
    if (flight.settled) return
    flight.settled = true
    if (flight.frameId !== 0) {
      cancelAnimationFrame(flight.frameId)
      flight.frameId = 0
    }
    const abortCleanup = flight.abortCleanup
    flight.abortCleanup = null
    abortCleanup?.()
    if (this.currentFlight === flight) {
      this.currentFlight = null
    }
    if (outcome.type === 'resolve') {
      flight.resolve(outcome.value)
    } else {
      flight.reject(outcome.reason)
    }
  }

  /**
   * 立即设置相机视角。支持旧版 `{ destination, orientation }` 和 V2 同构
   * `{ position, heading?, pitch?, roll? }` 两种形式。
   *
   * Sets the camera view immediately. Accepts both legacy `{ destination, orientation }`
   * and V2 isomorphic `{ position, heading?, pitch?, roll? }`.
   */
  setView(options: CameraSetViewOptions | CameraViewOptions) {
    this.cancelFlight()
    if (!('destination' in options)) {
      const position = readLonLatHeight(options.position)
      this.applyView({
        latitude: position.latitude,
        longitude: position.longitude,
        height: position.height,
        heading: options.heading ?? DEFAULT_CAMERA.orientation.heading,
        pitch: options.pitch ?? DEFAULT_CAMERA.orientation.pitch,
        roll: options.roll ?? DEFAULT_CAMERA.orientation.roll
      })
      return
    }
    const destination = this.resolveDestination(options.destination)
    this.applyView({
      latitude: destination.latitude,
      longitude: destination.longitude,
      height: destination.height,
      heading: options.orientation?.heading ?? DEFAULT_CAMERA.orientation.heading,
      pitch: options.orientation?.pitch ?? DEFAULT_CAMERA.orientation.pitch,
      roll: options.orientation?.roll ?? DEFAULT_CAMERA.orientation.roll
    })
  }

  /**
   * 获取当前相机高度。
   *
   * 返回相机相对当前地球椭球的高度，单位为米；当相机尚未绑定地球渲染器时返回 `null`。
   *
   * Gets the current camera height.
   *
   * Returns the camera height above the current globe ellipsoid in meters, or
   * `null` when the camera is not yet bound to a globe renderer.
   */
  getCurrentHeight() {
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) return null

    return this.getCurrentView(ellipsoid).height
  }

  /**
   * 获取当前 V2 同构相机视角对象 `{ position, heading, pitch, roll }`。
   *
   * 返回值可直接传给 {@link Camera.setView} 或 `camera.flyTo`。
   *
   * Gets the current V2 isomorphic camera view `{ position, heading, pitch, roll }`.
   *
   * The returned object can be passed directly to {@link Camera.setView} or `camera.flyTo`.
   */
  getView(): CameraView {
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) {
      return {
        position: { ...DEFAULT_CAMERA.destination },
        heading: DEFAULT_CAMERA.orientation.heading,
        pitch: DEFAULT_CAMERA.orientation.pitch,
        roll: DEFAULT_CAMERA.orientation.roll
      }
    }

    const view = this.getCurrentView(ellipsoid)
    return {
      position: {
        longitude: view.longitude,
        latitude: view.latitude,
        height: view.height
      },
      heading: view.heading,
      pitch: view.pitch,
      roll: view.roll
    }
  }

  /**
   * 获取当前相机视角参数。
   *
   * 返回值可直接传给 {@link Camera.setView}。`destination` 始终带高度，也可作为
   * Viewer 初始化 `camera.destination` / `camera.orientation` 使用。
   *
   * Gets the current camera view parameters.
   *
   * The returned value can be passed directly to {@link Camera.setView}.
   * `destination` always includes height, so it can also be reused as Viewer
   * `camera.destination` / `camera.orientation`.
   */
  getState(): CameraState {
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) {
      return {
        destination: { ...DEFAULT_CAMERA.destination },
        orientation: { ...DEFAULT_CAMERA.orientation }
      }
    }

    const view = this.getCurrentView(ellipsoid)
    return {
      destination: {
        longitude: view.longitude,
        latitude: view.latitude,
        height: view.height
      },
      orientation: {
        heading: view.heading,
        pitch: view.pitch,
        roll: view.roll
      }
    }
  }

  /**
   * 将 ECEF 世界坐标投影到 canvas CSS 像素坐标。
   *
   * 无有效视口、点在相机背后或超出视锥时返回 `null`。默认不做遮挡检测。
   *
   * Projects an ECEF world point to canvas CSS pixel coordinates.
   *
   * Returns `null` when the viewport is invalid, the point is behind the camera,
   * or it lies outside the view frustum. Does not perform occlusion checks.
   */
  worldToScreen(point: THREE.Vector3, viewport?: CameraViewport): ScreenPosition | null {
    const resolvedViewport = viewport ?? viewportProviders.get(this)?.() ?? null
    if (
      !resolvedViewport ||
      !Number.isFinite(resolvedViewport.width) ||
      !Number.isFinite(resolvedViewport.height) ||
      resolvedViewport.width <= 0 ||
      resolvedViewport.height <= 0
    ) {
      return null
    }

    this.raw.updateMatrixWorld()
    this.raw.matrixWorldInverse.copy(this.raw.matrixWorld).invert()

    SCRATCH_VIEW_POINT.copy(point).applyMatrix4(this.raw.matrixWorldInverse)
    if (
      !Number.isFinite(SCRATCH_VIEW_POINT.x) ||
      !Number.isFinite(SCRATCH_VIEW_POINT.y) ||
      !Number.isFinite(SCRATCH_VIEW_POINT.z) ||
      SCRATCH_VIEW_POINT.z >= 0
    ) {
      return null
    }

    SCRATCH_VIEW_POINT.applyMatrix4(this.raw.projectionMatrix)
    if (
      !Number.isFinite(SCRATCH_VIEW_POINT.x) ||
      !Number.isFinite(SCRATCH_VIEW_POINT.y) ||
      !Number.isFinite(SCRATCH_VIEW_POINT.z) ||
      SCRATCH_VIEW_POINT.x < -1 ||
      SCRATCH_VIEW_POINT.x > 1 ||
      SCRATCH_VIEW_POINT.y < -1 ||
      SCRATCH_VIEW_POINT.y > 1 ||
      SCRATCH_VIEW_POINT.z < -1 ||
      SCRATCH_VIEW_POINT.z > 1
    ) {
      return null
    }

    return {
      x: (SCRATCH_VIEW_POINT.x + 1) * 0.5 * resolvedViewport.width,
      y: (-SCRATCH_VIEW_POINT.y + 1) * 0.5 * resolvedViewport.height
    }
  }

  /**
   * 将地理坐标（度 / 米，高度必填）投影到 canvas CSS 像素坐标。
   *
   * 无有效视口、未绑定椭球、点在相机背后或超出视锥时返回 `null`。默认不做遮挡检测。
   *
   * Projects a geographic position (degrees / meters, height required) to canvas
   * CSS pixel coordinates.
   *
   * Returns `null` when the viewport is invalid, no ellipsoid is bound, the point
   * is behind the camera, or it lies outside the view frustum. Does not perform
   * occlusion checks.
   */
  geoToScreen(point: LonLatHeightLike, viewport?: CameraViewport): ScreenPosition | null {
    const geo = readLonLatHeight(point)
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) return null

    if (ellipsoid.getCartographicToPosition) {
      ellipsoid.getCartographicToPosition(
        geo.latitude * DEG2RAD,
        geo.longitude * DEG2RAD,
        geo.height,
        SCRATCH_WORLD_POINT
      )
    } else {
      ellipsoid.getObjectFrame(
        geo.latitude * DEG2RAD,
        geo.longitude * DEG2RAD,
        geo.height,
        0,
        0,
        0,
        SCRATCH_FRAME_MATRIX,
        CAMERA_FRAME
      )
      SCRATCH_WORLD_POINT.setFromMatrixPosition(SCRATCH_FRAME_MATRIX)
    }

    return this.worldToScreen(SCRATCH_WORLD_POINT, viewport)
  }

  private applyView(options: CameraViewState) {
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) return

    ellipsoid.getObjectFrame(
      options.latitude * DEG2RAD,
      options.longitude * DEG2RAD,
      options.height,
      options.heading * DEG2RAD,
      options.pitch * DEG2RAD,
      options.roll * DEG2RAD,
      this.raw.matrix,
      CAMERA_FRAME
    )
    this.raw.matrix.decompose(this.raw.position, this.raw.quaternion, this.raw.scale)
    this.raw.updateMatrixWorld(true)
  }

  private getEllipsoid() {
    return this.getActiveEllipsoid()
  }

  /**
   * 是否正在执行 flyTo 飞行动画。
   *
   * Whether a flyTo flight animation is currently in progress.
   */
  get isFlying(): boolean {
    return this.currentFlight !== null
  }

  /**
   * 当前相机俯仰角（度，Cesium 约定：0=地平线，-90=朝下，+90=朝上）。未绑定地球时返回默认值。
   * 复用 {@link getCurrentView} 的底层换算但不分配返回对象，便于每帧调用。
   *
   * Current camera pitch in degrees (Cesium convention: 0=horizon, -90=down, +90=up). Returns the
   * default when not bound to a globe. Reuses the same conversion as {@link getCurrentView} but
   * allocates no return object, so it is cheap to call every frame.
   */
  getPitch(): number {
    const ellipsoid = this.getEllipsoid()
    if (!ellipsoid) return DEFAULT_CAMERA.orientation.pitch
    this.raw.updateMatrix()
    const cartographic = ellipsoid.getCartographicFromObjectFrame(
      this.raw.matrix,
      SCRATCH_CARTOGRAPHIC,
      CAMERA_FRAME
    )
    return cartographic.elevation / DEG2RAD
  }

  private getCurrentView(ellipsoid: CameraEllipsoid): CameraViewState {
    this.raw.updateMatrix()
    const cartographic = ellipsoid.getCartographicFromObjectFrame(this.raw.matrix, SCRATCH_CARTOGRAPHIC, CAMERA_FRAME)

    return {
      latitude: cartographic.lat / DEG2RAD,
      longitude: cartographic.lon / DEG2RAD,
      height: cartographic.height,
      heading: cartographic.azimuth / DEG2RAD,
      pitch: cartographic.elevation / DEG2RAD,
      roll: cartographic.roll / DEG2RAD
    }
  }
  private resolveFlyToTarget(options: CameraFlyToOptions, start: CameraViewState): CameraViewState {
    const destination = this.resolveDestination(options.destination, start.height)
    const { orientation } = options
    return {
      latitude: destination.latitude,
      longitude: start.longitude + shortestAngleDelta(start.longitude, destination.longitude),
      height: destination.height,
      heading: orientation?.heading ?? DEFAULT_CAMERA.orientation.heading,
      pitch: orientation?.pitch ?? DEFAULT_CAMERA.orientation.pitch,
      roll: orientation?.roll ?? DEFAULT_CAMERA.orientation.roll
    }
  }

  private resolveDestination(destination: CameraDestination, currentHeight?: number) {
    const { longitude, latitude } = readLonLat(destination)
    const height = hasExplicitHeight(destination)
      ? readLonLatHeight(destination).height
      : currentHeight ?? this.getCurrentHeight() ?? DEFAULT_CAMERA.destination.height
    return { longitude, latitude, height }
  }

  private computeFlightDuration(start: CameraViewState, target: CameraViewState, ellipsoid: CameraEllipsoid) {
    const radius = Math.max(ellipsoid.radius.x, ellipsoid.radius.y, ellipsoid.radius.z)
    const angularDistance = computeAngularDistance(start, target)
    const surfaceDistance = angularDistance * radius
    const heightDistance = Math.abs(target.height - start.height)
    const distanceRatio = (surfaceDistance + heightDistance) / radius

    return clamp(DEFAULT_FLIGHT_DURATION * Math.sqrt(distanceRatio), MIN_FLIGHT_DURATION, MAX_FLIGHT_DURATION)
  }

  private computeMaximumHeight(start: CameraViewState, target: CameraViewState, ellipsoid: CameraEllipsoid) {
    const radius = Math.max(ellipsoid.radius.x, ellipsoid.radius.y, ellipsoid.radius.z)
    const surfaceDistance = computeAngularDistance(start, target) * radius
    const baseHeight = Math.max(start.height, target.height)

    if (surfaceDistance <= 1) return baseHeight

    return baseHeight + clamp(surfaceDistance * 0.18, 0, radius * 0.35)
  }
}

function easeInOutCubic(time: number) {
  return time < 0.5 ? 4 * time * time * time : 1 - Math.pow(-2 * time + 2, 3) / 2
}

function interpolateHeight(start: number, end: number, maximumHeight: number, time: number) {
  if (maximumHeight <= Math.max(start, end)) return lerp(start, end, time)

  return lerp(lerp(start, maximumHeight, time), lerp(maximumHeight, end, time), time)
}

function interpolateAngle(start: number, end: number, time: number) {
  return start + shortestAngleDelta(start, end) * time
}

function computeAngularDistance(start: Pick<CameraViewState, 'latitude' | 'longitude'>, end: Pick<CameraViewState, 'latitude' | 'longitude'>) {
  const startLatitude = start.latitude * DEG2RAD
  const endLatitude = end.latitude * DEG2RAD
  const latitudeDelta = (end.latitude - start.latitude) * DEG2RAD
  const longitudeDelta = shortestAngleDelta(start.longitude, end.longitude) * DEG2RAD
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2

  return 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(Math.max(0, 1 - haversine)))
}

function shortestAngleDelta(start: number, end: number) {
  return normalizeLongitude(end - start)
}

function normalizeLongitude(longitude: number) {
  return ((((longitude + 180) % 360) + 360) % 360) - 180
}

function lerp(start: number, end: number, time: number) {
  return start + (end - start) * time
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}
