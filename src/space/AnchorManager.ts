import { type Ellipsoid, WGS84_ELLIPSOID } from '3d-tiles-renderer'
import { Group } from 'three'
import { LocalLightingRegistry } from '../rendering/localLighting'
import type { LonLatHeightLike } from '../types/spatial'
import { Anchor, type AnchorLightingMode } from './Anchor'
import type { GeoFrameScaleInput } from './geoFrame'

/**
 * 构造 `AnchorManager` 的选项。
 *
 * Options for constructing an `AnchorManager`.
 */
export interface AnchorManagerOptions {
  /** 参考椭球体，默认 `WGS84_ELLIPSOID`。 Reference ellipsoid, defaults to `WGS84_ELLIPSOID`. */
  ellipsoid?: Ellipsoid
  /** 共享局部光照计数注册表（可选；缺省时内部自建）。 Optional shared local-lighting registry. */
  localLightingRegistry?: LocalLightingRegistry
  /** 自定义锚点根节点（可选）。 Optional root group hosting all anchor groups. */
  anchorsRoot?: Group
}

/**
 * 通过 `AnchorManager.add()` 创建锚点的参数。
 *
 * Parameters for creating an anchor via `AnchorManager.add()`.
 */
export interface AnchorManagerAddOptions {
  /** 可选唯一标识；缺省时自动生成。 Optional unique id; auto-generated when omitted. */
  id?: string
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
}

/**
 * 管理场景中所有 `Anchor` 实例的生命周期、唯一 ID 与共享局部光照计数。
 *
 * Manages the lifecycle, unique IDs, root scene group, and shared
 * local-lighting registration for all `Anchor` instances.
 */
export class AnchorManager implements Iterable<Anchor> {
  readonly anchorsRoot: Group
  readonly ellipsoid: Ellipsoid
  readonly localLightingRegistry: LocalLightingRegistry

  private readonly anchors = new Map<string, Anchor>()
  private nextId = 1

  constructor(options: AnchorManagerOptions = {}) {
    this.ellipsoid = options.ellipsoid ?? WGS84_ELLIPSOID
    this.localLightingRegistry = options.localLightingRegistry ?? new LocalLightingRegistry()
    this.anchorsRoot = options.anchorsRoot ?? new Group()
    this.anchorsRoot.name = 'tellux-anchors-root'
  }

  /** 当前锚点数量。Current number of anchors. */
  get size(): number {
    return this.anchors.size
  }

  /**
   * 创建并添加一个锚点。若显式指定的 `id` 已存在则抛出错误。
   *
   * Creates and registers an anchor. Throws if an explicitly supplied `id` is
   * already in use.
   */
  add(options: AnchorManagerAddOptions): Anchor {
    const id = options.id ?? this.generateId()
    if (this.anchors.has(id)) {
      throw new Error(`Tellux: Anchor with id "${id}" already exists.`)
    }

    const anchor = new Anchor({
      id,
      ellipsoid: this.ellipsoid,
      position: options.position,
      heading: options.heading,
      pitch: options.pitch,
      roll: options.roll,
      scale: options.scale,
      lighting: options.lighting,
      show: options.show,
      localLightingRegistry: this.localLightingRegistry,
      onRemove: (removed) => {
        if (this.anchors.get(removed.id) === removed) {
          this.anchors.delete(removed.id)
        }
      }
    })

    this.anchors.set(id, anchor)
    this.anchorsRoot.add(anchor.raw)
    return anchor
  }

  /**
   * 按 ID 获取锚点；不存在时返回 `null`。
   *
   * Looks up an anchor by ID; returns `null` when not found.
   */
  get(id: string): Anchor | null {
    return this.anchors.get(id) ?? null
  }

  /**
   * 判断集合是否包含指定 ID 的锚点。
   *
   * Returns whether an anchor with the given ID exists.
   */
  has(id: string): boolean {
    return this.anchors.has(id)
  }

  /**
   * 返回当前所有已登记锚点的快照列表。
   *
   * Returns a snapshot array of all currently registered anchors.
   */
  list(): Anchor[] {
    return Array.from(this.anchors.values())
  }

  /** 按顺序迭代当前锚点快照。Iterates over an ordered snapshot of current anchors. */
  [Symbol.iterator](): IterableIterator<Anchor> {
    return this.list()[Symbol.iterator]()
  }

  /**
   * 按 ID 或锚点句柄删除锚点。传入句柄时会校验身份，避免误删同 ID 重建的新锚点。
   *
   * Removes an anchor by ID or handle. When given a handle, checks identity so
   * a newer anchor recreated under the same ID is never accidentally removed.
   */
  remove(idOrHandle: string | Anchor): boolean {
    if (typeof idOrHandle === 'string') {
      const anchor = this.anchors.get(idOrHandle)
      if (!anchor) {
        return false
      }
      return anchor.remove()
    }

    const existing = this.anchors.get(idOrHandle.id)
    if (existing !== idOrHandle) {
      return false
    }
    return existing.remove()
  }

  /**
   * 移除管理器内的全部锚点并恢复所有绑定对象的原始 `layers.mask` 与监听器。
   *
   * Removes all managed anchors, restoring original `layers.mask` values and
   * removing listeners from all bound objects.
   */
  removeAll(): void {
    const allAnchors = Array.from(this.anchors.values())
    for (const anchor of allAnchors) {
      anchor.remove()
    }
    this.anchors.clear()
  }

  /**
   * 销毁管理器内的全部锚点并恢复所有绑定对象的原始 `layers.mask` 与监听器。
   *
   * Disposes all managed anchors, restoring original `layers.mask` values and
   * removing listeners from all bound objects.
   */
  dispose(): void {
    this.removeAll()
  }

  private generateId(): string {
    let candidate = `anchor-${this.nextId++}`
    while (this.anchors.has(candidate)) {
      candidate = `anchor-${this.nextId++}`
    }
    return candidate
  }
}
