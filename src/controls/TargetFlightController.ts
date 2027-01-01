import * as THREE from 'three'
import { TilesRenderer } from '3d-tiles-renderer'
import {
  abortCameraFlight,
  bindCameraFlightDelegate,
  Camera,
  createFlightAbortError,
  getFlightAbortReason
} from '../Camera'
import { CAMERA_FRAME, DEG2RAD, RAD2DEG } from '../constants'
import { readLonLatHeight } from '../lonlat'
import type { TilesetManager } from '../tiles/TilesetManager'
import type {
  FlyToHandleKind,
  FlyToHandleOptions,
  FlyToTargetOptions,
  FlyToTargetTarget,
  FlyToViewOptions
} from '../types'

export interface TargetFlightControllerOptions {
  camera: Camera
  tilesets: TilesetManager
}

/**
 * 内部注册的飞行目标句柄描述。
 *
 * Internal descriptor for a registered flight target handle.
 */
export interface FlightHandleRegistration {
  readonly kind: FlyToHandleKind
  readonly isRemoved: () => boolean
  readonly isReady: () => boolean
  /**
   * 计算目标在世界坐标（ECEF）下的包围球；无可用包围体时返回 `null`。
   *
   * Computes the target bounding sphere in world (ECEF) space, or `null` when
   * no valid bounding volume is available (e.g., an empty Anchor).
   */
  readonly getBoundingSphere: (target: THREE.Sphere) => THREE.Sphere | null
}

const FLIGHT_HANDLE_BRAND = Symbol('tellux.flightHandleBrand')

type BrandedFlightHandle = object & {
  [FLIGHT_HANDLE_BRAND]?: FlyToHandleKind
}

const globalFlightHandles = new WeakMap<
  object,
  { kind: FlyToHandleKind; owner: TargetFlightController }
>()
const controllerHandleMaps = new WeakMap<
  TargetFlightController,
  WeakMap<object, FlightHandleRegistration>
>()

/**
 * 为句柄打上内部飞行目标品牌标记，确保即使句柄被移除或跨实例传入也不会被误判为相机位置配置。
 *
 * Marks a handle with the internal flight-target brand so removed or
 * cross-instance handles are never mistaken for camera view options.
 */
export function brandFlightHandle(handle: object, kind: FlyToHandleKind): void {
  Object.defineProperty(handle, FLIGHT_HANDLE_BRAND, {
    value: kind,
    enumerable: false,
    configurable: true
  })
}

function hasFlightHandleBrand(value: object): boolean {
  return FLIGHT_HANDLE_BRAND in (value as BrandedFlightHandle)
}

/**
 * 将 Model / Tileset / Entity / Anchor 句柄注册到指定 {@link TargetFlightController}。
 * 返回幂等注销函数。
 *
 * Registers a Model / Tileset / Entity / Anchor handle with a
 * {@link TargetFlightController}. Returns an idempotent unregister function.
 */
export function registerFlightHandle(
  controller: TargetFlightController,
  handle: object,
  registration: FlightHandleRegistration
): () => void {
  let map = controllerHandleMaps.get(controller)
  if (!map) {
    map = new WeakMap()
    controllerHandleMaps.set(controller, map)
  }
  brandFlightHandle(handle, registration.kind)
  map.set(handle, registration)
  globalFlightHandles.set(handle, { kind: registration.kind, owner: controller })
  return () => {
    const currentMap = controllerHandleMaps.get(controller)
    if (currentMap?.get(handle) === registration) {
      currentMap.delete(handle)
    }
    const globalEntry = globalFlightHandles.get(handle)
    if (globalEntry?.owner === controller) {
      globalFlightHandles.delete(handle)
    }
  }
}

type PendingRootLoadFlight = {
  target: TilesRenderer
  listener: () => void
}

export class TargetFlightController {
  private readonly targetSphere = new THREE.Sphere()
  private readonly targetBox = new THREE.Box3()
  private readonly targetCenter = new THREE.Vector3()
  private readonly targetDirection = new THREE.Vector3()
  private readonly targetEast = new THREE.Vector3()
  private readonly targetNorth = new THREE.Vector3()
  private readonly targetUp = new THREE.Vector3()
  private readonly targetCamera = new THREE.PerspectiveCamera()
  private readonly targetCartographicScratch = { lat: 0, lon: 0, height: 0, azimuth: 0, elevation: 0, roll: 0 }
  private pendingRootLoadFlight: PendingRootLoadFlight | null = null
  private unbindCameraDelegate: (() => void) | null = null
  private isDisposed = false

  constructor(private readonly options: TargetFlightControllerOptions) {
    if (!controllerHandleMaps.has(this)) {
      controllerHandleMaps.set(this, new WeakMap())
    }
    this.unbindCameraDelegate = bindCameraFlightDelegate(options.camera, this)
  }

  /**
   * V2 统一飞行入口：按内部品牌与注册表区分「本 Viewer 注册句柄」与「相机位置配置」。
   *
   * 正常抵达解析为 `true`；用户输入、后续飞行、`setView` 或 `cancelFlight()` 中断解析为
   * `false`；外部 `signal` 取消或销毁以 `AbortError` 拒绝；旧句柄、跨实例目标、未就绪
   * 或无可用包围体目标明确拒绝 `Error`，绝不把目标原点当作相机位置。
   *
   * V2 unified flight entry point: distinguishes handles registered on this
   * Viewer from camera view configurations via internal branding and registries.
   */
  flyTo(target: FlyToViewOptions): Promise<boolean>
  flyTo(target: object, options?: FlyToHandleOptions): Promise<boolean>
  flyTo(
    target: object | FlyToViewOptions,
    options: FlyToHandleOptions = {}
  ): Promise<boolean> {
    if (this.isDisposed) {
      return Promise.reject(
        createFlightAbortError('Tellux camera flight cannot start after disposal.')
      )
    }

    if (!target || typeof target !== 'object') {
      return Promise.reject(
        new Error('Invalid flyTo target: expected a registered handle or camera view options.')
      )
    }

    const handleMap = controllerHandleMaps.get(this)
    const registered = handleMap?.get(target)
    if (registered) {
      if (options.signal?.aborted) {
        return Promise.reject(getFlightAbortReason(options.signal))
      }
      if (registered.isRemoved()) {
        return Promise.reject(
          new Error(`Cannot flyTo removed ${registered.kind} handle.`)
        )
      }
      if (!registered.isReady()) {
        return Promise.reject(
          new Error(`Cannot flyTo ${registered.kind} handle before it is ready.`)
        )
      }
      const sphere = registered.getBoundingSphere(this.targetSphere)
      if (
        !sphere ||
        !Number.isFinite(sphere.radius) ||
        !Number.isFinite(sphere.center.x) ||
        !Number.isFinite(sphere.center.y) ||
        !Number.isFinite(sphere.center.z) ||
        sphere.radius < 0
      ) {
        return Promise.reject(
          new Error(`Cannot flyTo ${registered.kind} handle without a valid bounding volume.`)
        )
      }
      this.clearPendingRootLoadFlight()
      return this.flyToBoundingSphere(sphere.center, Math.max(sphere.radius, 1), {
        distance: options.distance,
        heading: options.heading,
        pitch: options.pitch,
        roll: options.roll,
        duration: options.duration,
        maximumHeight: options.maximumHeight,
        easingFunction: options.easing,
        signal: options.signal
      })
    }

    const globalEntry = globalFlightHandles.get(target)
    if (globalEntry && globalEntry.owner !== this) {
      return Promise.reject(
        new Error(`Cannot flyTo cross-instance ${globalEntry.kind} handle.`)
      )
    }

    if (hasFlightHandleBrand(target)) {
      return Promise.reject(
        new Error('Cannot flyTo unregistered or removed target handle.')
      )
    }

    const view = target as Partial<FlyToViewOptions>
    const signal = view.signal ?? options.signal
    if (signal?.aborted) {
      return Promise.reject(getFlightAbortReason(signal))
    }

    if (view.position === undefined) {
      return Promise.reject(
        new Error('Invalid flyTo target: unregistered handle or camera view missing position.')
      )
    }

    let position: { longitude: number; latitude: number; height: number }
    try {
      position = readLonLatHeight(view.position)
    } catch (error) {
      return Promise.reject(
        error instanceof Error
          ? error
          : new Error('Invalid flyTo camera view position.')
      )
    }

    this.clearPendingRootLoadFlight()
    return this.options.camera.flyTo({
      destination: position,
      orientation: {
        heading: view.heading ?? options.heading,
        pitch: view.pitch ?? options.pitch,
        roll: view.roll ?? options.roll
      },
      duration: view.duration ?? options.duration,
      maximumHeight: view.maximumHeight ?? options.maximumHeight,
      easingFunction: view.easing ?? options.easing,
      signal
    })
  }

  flyToTarget(target: FlyToTargetTarget, options: FlyToTargetOptions) {
    if (this.isDisposed) return

    this.clearPendingRootLoadFlight()
    if (this.applyTargetFlight(target, options)) return

    if (target instanceof TilesRenderer) {
      let pending: PendingRootLoadFlight
      const handleRootLoaded = () => {
        if (this.pendingRootLoadFlight !== pending) return

        this.clearPendingRootLoadFlight()
        if (this.isDisposed) return

        this.applyTargetFlight(target, options)
      }

      pending = {
        target,
        listener: handleRootLoaded
      }
      this.pendingRootLoadFlight = pending
      target.addEventListener('load-root-tileset', handleRootLoaded)
    }
  }

  dispose() {
    if (this.isDisposed) return

    this.isDisposed = true
    this.unbindCameraDelegate?.()
    this.unbindCameraDelegate = null
    this.clearPendingRootLoadFlight()
    abortCameraFlight(
      this.options.camera,
      createFlightAbortError('Tellux camera flight was aborted because the Viewer was destroyed.')
    )
  }

  private clearPendingRootLoadFlight() {
    const pending = this.pendingRootLoadFlight
    if (!pending) return

    pending.target.removeEventListener('load-root-tileset', pending.listener)
    this.pendingRootLoadFlight = null
  }

  private flyToBoundingSphere(
    center: THREE.Vector3,
    radius: number,
    options: {
      distance?: number
      heading?: number
      pitch?: number
      roll?: number
      duration?: number
      maximumHeight?: number
      complete?: () => void
      cancel?: () => void
      easingFunction?: FlyToTargetOptions['easingFunction']
      signal?: AbortSignal
    }
  ): Promise<boolean> {
    const ellipsoid = this.options.tilesets.tileset.ellipsoid
    const targetCartographic = ellipsoid.getPositionToCartographic(
      center,
      this.targetCartographicScratch
    )
    const distance = options.distance ?? Math.max(radius * 2.8, 500)
    const heading = options.heading ?? 0
    const pitch = options.pitch ?? -30
    const roll = options.roll ?? 0

    ellipsoid.getEastNorthUpAxes(
      targetCartographic.lat,
      targetCartographic.lon,
      this.targetEast,
      this.targetNorth,
      this.targetUp
    )

    this.targetDirection
      .copy(this.targetEast)
      .multiplyScalar(Math.sin(heading * DEG2RAD) * Math.cos(pitch * DEG2RAD))
      .addScaledVector(this.targetNorth, Math.cos(heading * DEG2RAD) * Math.cos(pitch * DEG2RAD))
      .addScaledVector(this.targetUp, Math.sin(pitch * DEG2RAD))
      .normalize()

    this.targetCamera.position
      .copy(center)
      .addScaledVector(this.targetDirection, -Math.max(distance, 1))
    this.targetCamera.up.copy(this.targetUp)
    this.targetCamera.lookAt(center)
    this.targetCamera.rotateZ(roll * DEG2RAD)
    this.targetCamera.updateMatrixWorld(true)

    const cameraCartographic = ellipsoid.getCartographicFromObjectFrame(
      this.targetCamera.matrixWorld,
      this.targetCartographicScratch,
      CAMERA_FRAME
    )

    return this.options.camera.flyTo({
      destination: {
        latitude: cameraCartographic.lat * RAD2DEG,
        longitude: cameraCartographic.lon * RAD2DEG,
        height: cameraCartographic.height
      },
      orientation: {
        heading: cameraCartographic.azimuth * RAD2DEG,
        pitch: cameraCartographic.elevation * RAD2DEG,
        roll: cameraCartographic.roll * RAD2DEG
      },
      duration: options.duration,
      maximumHeight: options.maximumHeight,
      complete: options.complete,
      cancel: options.cancel,
      easingFunction: options.easingFunction,
      signal: options.signal
    })
  }

  private applyTargetFlight(target: FlyToTargetTarget, options: FlyToTargetOptions) {
    const resolvedTarget = this.resolveFlyToTarget(target)
    if (!resolvedTarget) return false

    const offset = options.offset ?? {}
    void this.flyToBoundingSphere(resolvedTarget.center, resolvedTarget.radius, {
      distance: offset.distance,
      heading: offset.heading,
      pitch: offset.pitch,
      roll: offset.roll,
      duration: options.duration,
      maximumHeight: options.maximumHeight,
      complete: options.complete,
      cancel: options.cancel,
      easingFunction: options.easingFunction,
      signal: options.signal
    }).catch(() => {})
    return true
  }

  private resolveFlyToTarget(target: FlyToTargetTarget) {
    if (target instanceof TilesRenderer) {
      target.group.updateMatrixWorld(true)
      if (!target.getBoundingBox(this.targetBox)) return null

      this.targetCenter
        .copy(this.targetBox.getCenter(this.targetCenter))
        .applyMatrix4(target.group.matrixWorld)
      this.targetBox.getBoundingSphere(this.targetSphere)
      return {
        center: this.targetCenter,
        radius: Math.max(this.targetSphere.radius * target.group.matrixWorld.getMaxScaleOnAxis(), 1)
      }
    }

    if (target instanceof THREE.Object3D) {
      target.updateMatrixWorld(true)
      this.targetBox.setFromObject(target)
      if (this.targetBox.isEmpty()) return null

      this.targetBox.getCenter(this.targetCenter)
      this.targetBox.getBoundingSphere(this.targetSphere)
      return {
        center: this.targetCenter,
        radius: Math.max(this.targetSphere.radius, 1)
      }
    }

    const point = readLonLatHeight(target)
    this.options.tilesets.tileset.ellipsoid.getCartographicToPosition(
      point.latitude * DEG2RAD,
      point.longitude * DEG2RAD,
      point.height,
      this.targetCenter
    )
    return {
      center: this.targetCenter,
      radius: 1
    }
  }
}
