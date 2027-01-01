import type { Ellipsoid } from '3d-tiles-renderer'
import { Group, Matrix4, type Object3D, Vector3, type Vector3Like } from 'three'
import { DEG2RAD } from '../constants'
import { readLonLatHeight } from '../lonlat'
import { LayerMaskTracker, type LocalLightingRegistry } from '../rendering/localLighting'
import type { LonLatHeight, LonLatHeightLike } from '../types/spatial'
import {
  buildGeoFrameMatrix,
  type GeoFrameScaleInput,
  invertGeoFrameMatrix,
  localToGeoPoint,
  localToWorldPoint,
  normalizeScale
} from './geoFrame'

/**
 * 锚点光照模式。`'local'` 使用局部光照层，`'globe'` 沿用地球全局光照。
 *
 * Lighting mode for an Anchor. `'local'` opts bound subtrees into the local
 * lighting layer; `'globe'` leaves them on globe lighting.
 */
export type AnchorLightingMode = 'local' | 'globe'

/**
 * 构造 `Anchor` 的选项。
 *
 * Options for constructing an `Anchor`.
 */
export interface AnchorOptions {
  /** 锚点唯一标识。 Unique identifier for the anchor. */
  id: string
  /** 参考椭球体。 Reference ellipsoid. */
  ellipsoid: Ellipsoid
  /** 经纬高位置（度 / 米）。 Geographic position (degrees / meters). */
  position: LonLatHeightLike
  /** 航向角（度），从正北顺时针为正，默认 `0`。 Heading in degrees (clockwise from north), default `0`. */
  heading?: number
  /** 俯仰角（度），抬头为正，默认 `0`。 Pitch in degrees (nose up positive), default `0`. */
  pitch?: number
  /** 横滚角（度），右倾为正，默认 `0`。 Roll in degrees (right tilt positive), default `0`. */
  roll?: number
  /** 局部到世界的缩放，默认 `1`。 Local-to-world scale, default `1`. */
  scale?: GeoFrameScaleInput
  /** 光照模式，默认 `'local'`。 Lighting mode, default `'local'`. */
  lighting?: AnchorLightingMode
  /** 是否显示，默认 `true`。 Visibility flag, default `true`. */
  show?: boolean
  /** 共享局部光照计数注册表。 Shared local-lighting registry. */
  localLightingRegistry?: LocalLightingRegistry
  /** `remove()` 执行时通知管理器的内部回调。 Internal callback invoked on removal. */
  onRemove?: (anchor: Anchor) => void
}

/**
 * 地理局部坐标锚点。在椭球表面建立右手系局部框架（零姿态 `+X` 东、`+Y` 上、`-Z` 北），
 * 将原生 Three.js `Object3D` 子树挂载其下并管理局部光照层备份恢复。
 *
 * Geographic local-frame anchor. Establishes a right-handed frame on the
 * ellipsoid (`+X` East, `+Y` Up, `-Z` North at zero attitude), hosts native
 * Three.js `Object3D` subtrees, and manages local-lighting layer backup/restore.
 */
export class Anchor {
  readonly id: string
  readonly raw: Group

  private readonly ellipsoid: Ellipsoid
  private readonly localLightingRegistry?: LocalLightingRegistry
  private readonly onRemove?: (anchor: Anchor) => void
  private readonly boundObjects = new Set<Object3D>()
  private readonly layerTracker: LayerMaskTracker

  private _position: LonLatHeight
  private _heading: number
  private _pitch: number
  private _roll: number
  private _scale: Vector3
  private _lighting: AnchorLightingMode
  private _show: boolean
  private _removed = false

  private readonly worldMatrix = new Matrix4()
  private readonly inverseMatrix = new Matrix4()

  constructor(options: AnchorOptions) {
    this.id = options.id
    this.ellipsoid = options.ellipsoid
    this.localLightingRegistry = options.localLightingRegistry
    this.onRemove = options.onRemove

    this._position = readLonLatHeight(options.position)
    this._heading = options.heading ?? 0
    this._pitch = options.pitch ?? 0
    this._roll = options.roll ?? 0
    this._scale = normalizeScale(options.scale ?? 1)
    this._lighting = options.lighting ?? 'local'
    this._show = options.show ?? true

    this.raw = new Group()
    this.raw.name = `tellux-anchor:${this.id}`
    this.raw.matrixAutoUpdate = false
    this.raw.visible = this._show

    this.layerTracker = new LayerMaskTracker(this._lighting === 'local')
    this.updateFrameMatrix()
  }

  /** 是否已被移除。 Whether this anchor has been removed. */
  get removed(): boolean {
    return this._removed
  }

  /** 是否显示。 Whether this anchor is visible. */
  get show(): boolean {
    return this._show
  }

  set show(value: boolean) {
    if (this._removed) {
      return
    }
    this._show = value
    this.raw.visible = value
    this.syncLocalLightingRegistration()
  }

  /** 经纬高位置（返回副本以避免外部直接变异）。 Geographic position copy. */
  get position(): LonLatHeight {
    return { ...this._position }
  }

  set position(value: LonLatHeightLike) {
    this.assertNotRemoved()
    const next = readLonLatHeight(value)
    this._position = next
    this.updateFrameMatrix()
  }

  /** 航向角（度）。 Heading in degrees. */
  get heading(): number {
    return this._heading
  }

  set heading(value: number) {
    this.assertNotRemoved()
    this._heading = value
    this.updateFrameMatrix()
  }

  /** 俯仰角（度）。 Pitch in degrees. */
  get pitch(): number {
    return this._pitch
  }

  set pitch(value: number) {
    this.assertNotRemoved()
    this._pitch = value
    this.updateFrameMatrix()
  }

  /** 横滚角（度）。 Roll in degrees. */
  get roll(): number {
    return this._roll
  }

  set roll(value: number) {
    this.assertNotRemoved()
    this._roll = value
    this.updateFrameMatrix()
  }

  /** 局部到世界的缩放（返回副本）。 Local-to-world scale copy. */
  get scale(): Vector3 {
    return this._scale.clone()
  }

  set scale(value: GeoFrameScaleInput) {
    this.assertNotRemoved()
    // 先校验，避免非法缩放破坏现有状态
    const nextScale = normalizeScale(value)
    this._scale.copy(nextScale)
    this.updateFrameMatrix()
  }

  /** 光照模式（`'local'` 或 `'globe'`）。 Lighting mode. */
  get lighting(): AnchorLightingMode {
    return this._lighting
  }

  set lighting(value: AnchorLightingMode) {
    if (this._lighting === value) {
      return
    }
    this._lighting = value
    this.layerTracker.setEnabled(value === 'local')
    this.syncLocalLightingRegistration()
  }

  /**
   * 批量绑定原生 Three.js 对象到本锚点。
   * 会先对全部入参执行父级校验：任一对象已有其他父级时整批抛错且不会发生部分挂载。
   * 对已绑定到本锚点的对象重复调用为幂等操作；不会修改对象自身的局部变换。
   *
   * Binds native Three.js objects to this anchor. Validates every object
   * before attaching any so a foreign parent rejects the entire batch with no
   * partial mounts. Re-binding an already bound object is idempotent and leaves
   * its local transform untouched.
   */
  bind(...objects: Object3D[]): this {
    this.assertNotRemoved()

    for (const obj of objects) {
      if (obj === this.raw) {
        throw new Error(`Tellux: Cannot bind Anchor "${this.id}" raw group to itself.`)
      }
      if (obj.parent !== null && obj.parent !== this.raw) {
        throw new Error(
          `Tellux: Cannot bind Object3D "${obj.name || obj.uuid}" to Anchor "${this.id}" because it already has a different parent.`
        )
      }
    }

    for (const obj of objects) {
      if (this.boundObjects.has(obj)) {
        continue
      }
      this.boundObjects.add(obj)
      this.raw.add(obj)
      this.layerTracker.attach(obj)
    }

    this.syncLocalLightingRegistration()
    return this
  }

  /**
   * 解除指定对象与本锚点的绑定，恢复其子树原始 `layers.mask` 与监听器，
   * 不释放应用持有的几何体、材质或纹理。
   *
   * Unbinds the given objects from this anchor, restoring original subtree
   * `layers.mask` values and listeners without disposing application assets.
   */
  unbind(...objects: Object3D[]): this {
    for (const obj of objects) {
      if (!this.boundObjects.delete(obj)) {
        continue
      }
      this.layerTracker.detach(obj)
      if (obj.parent === this.raw) {
        this.raw.remove(obj)
      }
    }

    this.syncLocalLightingRegistration()
    return this
  }

  /**
   * 解除所有已绑定对象，恢复全部原始 `layers.mask` 与监听器，不释放应用资产。
   *
   * Unbinds all attached objects and restores all original `layers.mask`
   * values and listeners without disposing application assets.
   */
  unbindAll(): this {
    this.layerTracker.detachAll()
    for (const obj of this.boundObjects) {
      if (obj.parent === this.raw) {
        this.raw.remove(obj)
      }
    }
    this.boundObjects.clear()
    this.syncLocalLightingRegistration()
    return this
  }

  /**
   * 将锚点局部坐标转换到 ECEF 世界坐标（计入完整姿态与缩放）。
   *
   * Converts an anchor-local point into ECEF world coordinates.
   */
  localToWorld(point: Vector3Like, target: Vector3 = new Vector3()): Vector3 {
    return localToWorldPoint(this.worldMatrix, point, target)
  }

  /**
   * 将 ECEF 世界坐标转换到锚点局部坐标（计入完整姿态与缩放）。
   *
   * Converts an ECEF world-space point into anchor-local coordinates.
   */
  worldToLocal(point: Vector3Like, target: Vector3 = new Vector3()): Vector3 {
    return target.set(point.x, point.y, point.z).applyMatrix4(this.inverseMatrix)
  }

  /**
   * 将经纬高地理坐标转换到锚点局部坐标（计入完整姿态与缩放）。
   *
   * Converts a geographic coordinate into anchor-local coordinates.
   */
  geoToLocal(coord: LonLatHeightLike, target: Vector3 = new Vector3()): Vector3 {
    const { longitude, latitude, height } = readLonLatHeight(coord)
    this.ellipsoid.getCartographicToPosition(
      latitude * DEG2RAD,
      longitude * DEG2RAD,
      height,
      target
    )
    return this.worldToLocal(target, target)
  }

  /**
   * 将锚点局部坐标转换为经纬高地理坐标（度 / 米，计入完整姿态与缩放）。
   *
   * Converts an anchor-local point into geographic coordinates (degrees / meters).
   */
  localToGeo(point: Vector3Like): LonLatHeight {
    return localToGeoPoint(this.ellipsoid, this.worldMatrix, point)
  }

  /**
   * 移除锚点（幂等）：解绑全部对象、恢复原始 `layers.mask`、从父场景组移除并注销局部光照来源。
   * 首次移除返回 `true`，重复调用返回 `false`。
   *
   * Removes the anchor (idempotent): unbinds all objects, restores original
   * `layers.mask` values, detaches from the parent group, and unregisters from
   * local lighting. Returns `true` on first removal and `false` thereafter.
   */
  remove(): boolean {
    if (this._removed) {
      return false
    }
    this._removed = true
    this.unbindAll()
    if (this.raw.parent) {
      this.raw.parent.remove(this.raw)
    }
    this.localLightingRegistry?.unregister(this)
    this.onRemove?.(this)
    return true
  }

  private assertNotRemoved(): void {
    if (this._removed) {
      throw new Error(`Tellux: Anchor "${this.id}" has already been removed.`)
    }
  }

  private updateFrameMatrix(): void {
    buildGeoFrameMatrix(
      this.ellipsoid,
      {
        position: this._position,
        heading: this._heading,
        pitch: this._pitch,
        roll: this._roll,
        scale: this._scale
      },
      this.worldMatrix
    )
    invertGeoFrameMatrix(this.worldMatrix, this.inverseMatrix)
    this.raw.matrix.copy(this.worldMatrix)
    this.raw.updateMatrixWorld(true)
  }

  /**
   * 显式登记语义：仅当锚点未被移除、可见、光照模式为 `'local'` 且至少绑定了一个对象时，
   * 才向共享 `LocalLightingRegistry` 登记局部光照需求。
   *
   * Registration contract: registers with the shared `LocalLightingRegistry`
   * iff the anchor is not removed, is visible, uses `'local'` lighting, and
   * has at least one bound object.
   */
  private syncLocalLightingRegistration(): void {
    if (!this.localLightingRegistry) {
      return
    }
    const needsLocalLighting =
      !this._removed &&
      this._show &&
      this._lighting === 'local' &&
      this.boundObjects.size > 0

    if (needsLocalLighting) {
      this.localLightingRegistry.register(this)
    } else {
      this.localLightingRegistry.unregister(this)
    }
  }
}
