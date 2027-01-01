import type { Object3D, Vector3 } from 'three'
import type { Entity } from '../entities/Entity'
import type { PickedEntity } from './entities'
import type { HismPickResult } from './hism'
import type { LonLatHeight, Picked3DTilesFeature, PickedObject, ScreenPosition } from './spatial'

/**
 * 对象拾取图层（不含地表经纬高查询）。
 *
 * Object pick layers (excludes cartographic surface queries).
 */
export type ViewerPickLayer =
  | 'entity'
  | 'tilesFeature'
  | 'hismInstance'
  | 'object'

/**
 * 统一对象拾取选项。
 *
 * Unified object pick options.
 */
export interface ViewerPickOptions {
  /**
   * 参与拾取的图层。默认 `['entity', 'hismInstance', 'tilesFeature']`。
   * 传入 `root` 且未显式指定 `layers` 时，默认为 `['object']`。
   *
   * Layers to test. Defaults to `['entity', 'hismInstance', 'tilesFeature']`.
   * When `root` is set and `layers` is omitted, defaults to `['object']`.
   */
  layers?: ViewerPickLayer[]
  /**
   * Object 图层的拾取根节点；缺省为整棵 `scene.raw`。
   *
   * Root for the object layer; defaults to the whole `scene.raw`.
   */
  root?: Object3D
  /**
   * Object 图层是否递归子节点，默认 `true`。
   *
   * Whether the object layer traverses children. Defaults to `true`.
   */
  recursive?: boolean
  /**
   * 点 / 线实体的屏幕空间容差（CSS 像素）。
   *
   * Screen-space tolerance for point / polyline entities in CSS pixels.
   */
  tolerance?: number
  /**
   * `pickAll` 最多返回的命中数。先完成全局距离排序，再截取结果；默认不限制。
   *
   * Maximum number of hits returned by `pickAll`. Applied after global distance
   * sorting. Unlimited by default.
   */
  limit?: number
}

/**
 * 统一对象拾取结果（按距离可比）。
 *
 * Unified object pick hit (comparable by distance).
 */
export type ViewerPickResult =
  | {
      type: 'entity'
      distance: number
      entity: PickedEntity
    }
  | {
      type: 'tilesFeature'
      distance: number
      feature: Picked3DTilesFeature
    }
  | {
      type: 'hismInstance'
      distance: number
      instance: HismPickResult
    }
  | {
      type: 'object'
      distance: number
      object: PickedObject
    }

/**
 * V2 显式对象拾取图层（不含地表经纬高查询）。
 *
 * V2 explicit object pick layers (excludes cartographic surface queries).
 */
export type PickLayerV2 =
  | 'entity'
  | 'model'
  | 'tilesFeature'
  | 'instance'
  | 'object'

/**
 * V2 显式对象拾取选项。
 *
 * V2 explicit object pick options.
 */
export interface PickOptionsV2 {
  /**
   * 参与拾取的图层。未传 `root` 时默认 `['entity', 'instance', 'tilesFeature']`。
   * 传入 `root` 且未显式指定 `layers` 时默认为 `['object']`；若 `root` 与非 `'object'`
   * 图层同时传入则抛出参数错误。
   *
   * Layers to test. Defaults to `['entity', 'instance', 'tilesFeature']` when
   * `root` is omitted, or `['object']` when `root` is provided. Combining `root`
   * with any non-`'object'` layer throws a parameter error.
   */
  layers?: PickLayerV2[]
  /**
   * Object 子树拾取根节点；缺省为整棵 `scene.raw`。
   *
   * Root for subtree object picking; defaults to `scene.raw`.
   */
  root?: Object3D
  /**
   * Object 子树是否递归子节点，默认 `true`。
   *
   * Whether subtree object picking traverses children. Defaults to `true`.
   */
  recursive?: boolean
  /**
   * 点 / 线实体的屏幕空间容差（CSS 像素）。
   *
   * Screen-space tolerance for point / polyline entities in CSS pixels.
   */
  tolerance?: number
  /**
   * `pickAll` 最多返回的命中数。先完成全局距离排序，再截取结果；默认不限制。
   *
   * Maximum number of hits returned by `pickAll`. Applied after global distance
   * sorting. Unlimited by default.
   */
  limit?: number
}

/**
 * V2 统一拾取结果公共字段。
 *
 * Shared fields on every V2 pick result.
 */
export interface PickResultBase {
  /** 射线到命中点的距离。Distance from the ray origin to the hit point. */
  readonly distance: number
  /** 发起拾取的屏幕坐标（CSS 像素）。Screen position (CSS pixels) used for picking. */
  readonly screenPosition: ScreenPosition
  /** 精确交点的世界坐标；无法取得精确交点时为 `null`。Exact hit world position, or `null` when unavailable. */
  readonly worldPosition: Vector3 | null
  /** 精确交点的经纬高；无法由本次命中直接得到时为 `null`。Exact hit geographic position, or `null` when unavailable. */
  readonly position: LonLatHeight | null
}

/**
 * V2 统一判别拾取结果。
 *
 * V2 unified discriminated pick result.
 */
export type PickResult =
  | (PickResultBase & {
      readonly type: 'entity'
      readonly target: Entity
    })
  | (PickResultBase & {
      readonly type: 'model'
      readonly target: unknown
      readonly object: Object3D
    })
  | (PickResultBase & {
      readonly type: 'tilesFeature'
      readonly target: Picked3DTilesFeature
    })
  | (PickResultBase & {
      readonly type: 'instance'
      readonly target: HismPickResult
      readonly instanceId: number
    })
  | (PickResultBase & {
      readonly type: 'object'
      readonly target: Object3D
      readonly faceIndex: number | null
      readonly anchor?: unknown
    })
