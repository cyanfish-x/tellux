import type { Object3D, Vector3 } from 'three'
import type { Entity } from '../entities/Entity'
import type { EntityPicker } from './EntityPicker'
import type { ObjectPicker } from './ObjectPicker'
import type { TilesetFeaturePicker } from './TilesetFeaturePicker'
import type { HismManager } from '../hism/core/HismManager'
import type {
  HismPickResult,
  LonLatHeight,
  Picked3DTilesFeature,
  PickLayerV2,
  PickOptionsV2,
  PickResult,
  ScreenPosition,
  ViewerPickLayer,
  ViewerPickOptions,
  ViewerPickResult
} from '../types'

const DEFAULT_LAYERS: ViewerPickLayer[] = [
  'entity',
  'hismInstance',
  'tilesFeature'
]

const DEFAULT_LAYERS_V2: PickLayerV2[] = [
  'entity',
  'instance',
  'tilesFeature'
]

export interface ScenePickerOptions {
  entityPicker: EntityPicker
  tilesetFeaturePicker: TilesetFeaturePicker
  objectPicker: ObjectPicker
  hismManager: HismManager
  getObjectRoot: () => Object3D
  /** 可选地理坐标拾取器，用于显式 `pickPosition`。Optional cartographic picker for explicit `pickPosition`. */
  cartographicPicker?: { pick(position: ScreenPosition): LonLatHeight | null }
  /** 可选模型根节点，供 `'model'` 图层使用；缺省回退 `getObjectRoot()`。Optional root for the `'model'` layer. */
  getModelRoot?: () => Object3D
  /** 将命中的子网格解析为所属模型句柄。Resolves a hit mesh to its owning model handle. */
  modelResolver?: (object: Object3D) => unknown | null
  /** 将命中的原生对象解析为所属 Anchor 句柄（如存在）。Resolves a hit native object to its owning anchor handle. */
  anchorResolver?: (object: Object3D) => unknown | null
  /** 将精确世界交点转为地理坐标（不发起二次射线）。Converts an exact hit world point to geographic coords without casting another ray. */
  worldToGeo?: (point: Vector3) => LonLatHeight | null
}

/**
 * 合并各子系统拾取结果，按距离排序。
 *
 * Merges subsystem pick hits and sorts by distance.
 */
export class ScenePicker {
  constructor(private readonly options: ScenePickerOptions) {}

  /**
   * 显式拾取屏幕像素对应的地理坐标；未命中或未配置地理拾取器时返回 `null`。
   *
   * Explicitly picks the geographic position under a screen pixel, or returns
   * `null` on miss or when no cartographic picker is configured.
   */
  pickPosition(position: ScreenPosition): LonLatHeight | null {
    return this.options.cartographicPicker?.pick(position) ?? null
  }

  /**
   * 每层只取最近命中，再取全局最近。
   *
   * Takes the nearest hit per layer, then the global nearest.
   */
  pick(
    position: ScreenPosition,
    pickOptions: ViewerPickOptions = {}
  ): ViewerPickResult | null {
    const layers = this.resolveActiveLayers(pickOptions)
    let nearest: ViewerPickResult | null = null

    if (layers.includes('entity')) {
      const entity = this.options.entityPicker.pick(position, {
        tolerance: pickOptions.tolerance
      })
      if (entity) {
        nearest = keepNearest(nearest, {
          type: 'entity',
          distance: entity.distance,
          entity
        })
      }
    }

    if (layers.includes('hismInstance')) {
      const instance = this.options.hismManager.pick(position)
      if (instance) {
        nearest = keepNearest(nearest, {
          type: 'hismInstance',
          distance: instance.distance,
          instance
        })
      }
    }

    if (layers.includes('tilesFeature')) {
      const feature = this.options.tilesetFeaturePicker.pick(position)
      if (feature) {
        nearest = keepNearest(nearest, {
          type: 'tilesFeature',
          distance: feature.distance,
          feature
        })
      }
    }

    if (layers.includes('object')) {
      const root = pickOptions.root ?? this.options.getObjectRoot()
      const object = this.options.objectPicker.pick(position, root, {
        recursive: pickOptions.recursive
      })
      if (object) {
        nearest = keepNearest(nearest, {
          type: 'object',
          distance: object.distance,
          object
        })
      }
    }

    return nearest
  }

  /**
   * 合并各层全部命中，由近到远。
   *
   * Merges all hits from each layer, nearest first.
   */
  pickAll(
    position: ScreenPosition,
    pickOptions: ViewerPickOptions = {}
  ): ViewerPickResult[] {
    const layers = this.resolveActiveLayers(pickOptions)
    const hits: ViewerPickResult[] = []

    if (layers.includes('entity')) {
      const entities = this.options.entityPicker.pickEntities(position, {
        tolerance: pickOptions.tolerance
      })
      for (const entity of entities) {
        hits.push({
          type: 'entity',
          distance: entity.distance,
          entity
        })
      }
    }

    if (layers.includes('hismInstance')) {
      const instances = this.options.hismManager.pickAll(position)
      for (const instance of instances) {
        hits.push({
          type: 'hismInstance',
          distance: instance.distance,
          instance
        })
      }
    }

    if (layers.includes('tilesFeature')) {
      const features = this.options.tilesetFeaturePicker.pickAll(position)
      for (const feature of features) {
        hits.push({
          type: 'tilesFeature',
          distance: feature.distance,
          feature
        })
      }
    }

    if (layers.includes('object')) {
      const root = pickOptions.root ?? this.options.getObjectRoot()
      const objects = this.options.objectPicker.pickObjects(position, root, {
        recursive: pickOptions.recursive
      })
      for (const object of objects) {
        hits.push({
          type: 'object',
          distance: object.distance,
          object
        })
      }
    }

    hits.sort((a, b) => a.distance - b.distance)
    if (pickOptions.limit === undefined) return hits
    return hits.slice(0, Math.max(0, Math.floor(pickOptions.limit)))
  }

  /**
   * V2 显式拾取：返回最近命中或 `null`，统一使用 `type` 判别联合且不执行额外求交。
   *
   * V2 explicit pick returning the nearest hit or `null` with the unified
   * discriminated union and zero extra raycasts.
   */
  pickV2(
    position: ScreenPosition,
    pickOptions: PickOptionsV2 = {}
  ): PickResult | null {
    const layers = this.resolveActiveLayersV2(pickOptions)
    const screenPosition: ScreenPosition = { x: position.x, y: position.y }
    let nearest: PickResult | null = null

    if (layers.includes('entity')) {
      const hit = this.options.entityPicker.pick(screenPosition, {
        tolerance: pickOptions.tolerance
      })
      if (hit) {
        nearest = keepNearestV2(nearest, this.toEntityResult(hit, screenPosition))
      }
    }

    if (layers.includes('instance')) {
      const hit = this.options.hismManager.pick(screenPosition)
      if (hit) {
        nearest = keepNearestV2(nearest, this.toInstanceResult(hit, screenPosition))
      }
    }

    if (layers.includes('tilesFeature')) {
      const hit = this.options.tilesetFeaturePicker.pick(screenPosition)
      if (hit) {
        nearest = keepNearestV2(nearest, this.toTilesFeatureResult(hit, screenPosition))
      }
    }

    const wantsModel = layers.includes('model') && Boolean(this.options.modelResolver)
    const wantsObject = layers.includes('object')
    if (wantsModel || wantsObject) {
      const modelRoot = wantsModel
        ? (this.options.getModelRoot?.() ?? this.options.getObjectRoot())
        : null
      const objectRoot = wantsObject
        ? (pickOptions.root ?? this.options.getObjectRoot())
        : null

      if (wantsModel && wantsObject && modelRoot === objectRoot && objectRoot) {
        const objects = this.options.objectPicker.pickObjects(screenPosition, objectRoot, {
          recursive: pickOptions.recursive
        })
        for (const hit of objects) {
          const model = this.resolveModel(hit.object)
          if (model !== null) {
            nearest = keepNearestV2(nearest, this.toModelResult(model, hit, screenPosition))
            break
          }
          nearest = keepNearestV2(nearest, this.toObjectResult(hit, screenPosition))
          break
        }
      } else {
        if (wantsModel && modelRoot) {
          const objects = this.options.objectPicker.pickObjects(screenPosition, modelRoot, {
            recursive: pickOptions.recursive
          })
          for (const hit of objects) {
            const model = this.resolveModel(hit.object)
            if (model !== null) {
              nearest = keepNearestV2(nearest, this.toModelResult(model, hit, screenPosition))
              break
            }
          }
        }
        if (wantsObject && objectRoot) {
          const hit = this.options.objectPicker.pick(screenPosition, objectRoot, {
            recursive: pickOptions.recursive
          })
          if (hit) {
            nearest = keepNearestV2(nearest, this.toObjectResult(hit, screenPosition))
          }
        }
      }
    }

    return nearest
  }

  /**
   * V2 显式全量拾取：按距离从近到远返回并去重，未命中返回 `[]`。
   *
   * V2 explicit pickAll returning deduplicated hits sorted nearest-first, or `[]`
   * on miss.
   */
  pickAllV2(
    position: ScreenPosition,
    pickOptions: PickOptionsV2 = {}
  ): PickResult[] {
    const layers = this.resolveActiveLayersV2(pickOptions)
    const screenPosition: ScreenPosition = { x: position.x, y: position.y }
    const hits: PickResult[] = []
    const seenEntities = new Set<string>()
    const seenModels = new Set<unknown>()
    const seenTilesFeatures = new Set<string>()
    const seenInstances = new Set<string>()
    const seenObjects = new Set<Object3D>()

    const pushDeduped = (result: PickResult) => {
      if (result.type === 'entity') {
        const key = result.target.id
        if (seenEntities.has(key)) return
        seenEntities.add(key)
      } else if (result.type === 'model') {
        if (seenModels.has(result.target)) return
        seenModels.add(result.target)
      } else if (result.type === 'tilesFeature') {
        const key = `${result.target.layerId}:${result.target.object.uuid}:${result.target.featureId ?? 'object'}`
        if (seenTilesFeatures.has(key)) return
        seenTilesFeatures.add(key)
      } else if (result.type === 'instance') {
        const p = result.target
        const key = `${p.layerId}:${p.clusterKey}:${p.archetypeIndex}:${p.lodIndex}:${p.instanceId}`
        if (seenInstances.has(key)) return
        seenInstances.add(key)
      } else {
        if (seenObjects.has(result.target)) return
        seenObjects.add(result.target)
      }
      hits.push(result)
    }

    if (layers.includes('entity')) {
      const entities = this.options.entityPicker.pickEntities(screenPosition, {
        tolerance: pickOptions.tolerance
      })
      for (const hit of entities) {
        pushDeduped(this.toEntityResult(hit, screenPosition))
      }
    }

    if (layers.includes('instance')) {
      const instances = this.options.hismManager.pickAll(screenPosition)
      for (const hit of instances) {
        pushDeduped(this.toInstanceResult(hit, screenPosition))
      }
    }

    if (layers.includes('tilesFeature')) {
      const features = this.options.tilesetFeaturePicker.pickAll(screenPosition)
      for (const hit of features) {
        pushDeduped(this.toTilesFeatureResult(hit, screenPosition))
      }
    }

    const wantsModel = layers.includes('model') && Boolean(this.options.modelResolver)
    const wantsObject = layers.includes('object')
    if (wantsModel || wantsObject) {
      const modelRoot = wantsModel
        ? (this.options.getModelRoot?.() ?? this.options.getObjectRoot())
        : null
      const objectRoot = wantsObject
        ? (pickOptions.root ?? this.options.getObjectRoot())
        : null

      if (wantsModel && wantsObject && modelRoot === objectRoot && objectRoot) {
        const objects = this.options.objectPicker.pickObjects(screenPosition, objectRoot, {
          recursive: pickOptions.recursive
        })
        for (const hit of objects) {
          const model = this.resolveModel(hit.object)
          if (model !== null) {
            pushDeduped(this.toModelResult(model, hit, screenPosition))
          } else {
            pushDeduped(this.toObjectResult(hit, screenPosition))
          }
        }
      } else {
        if (wantsModel && modelRoot) {
          const objects = this.options.objectPicker.pickObjects(screenPosition, modelRoot, {
            recursive: pickOptions.recursive
          })
          for (const hit of objects) {
            const model = this.resolveModel(hit.object)
            if (model !== null) {
              pushDeduped(this.toModelResult(model, hit, screenPosition))
            }
          }
        }
        if (wantsObject && objectRoot) {
          const objects = this.options.objectPicker.pickObjects(screenPosition, objectRoot, {
            recursive: pickOptions.recursive
          })
          for (const hit of objects) {
            if (wantsModel) {
              const model = this.resolveModel(hit.object)
              if (model !== null) {
                pushDeduped(this.toModelResult(model, hit, screenPosition))
                continue
              }
            }
            pushDeduped(this.toObjectResult(hit, screenPosition))
          }
        }
      }
    }

    hits.sort((a, b) => a.distance - b.distance)
    if (pickOptions.limit === undefined) return hits
    return hits.slice(0, Math.max(0, Math.floor(pickOptions.limit)))
  }

  private resolveActiveLayers(options: ViewerPickOptions): ViewerPickLayer[] {
    const layers = resolveLayers(options)
    if (
      layers.includes('hismInstance') &&
      this.options.hismManager.list().length === 0
    ) {
      return layers.filter((layer) => layer !== 'hismInstance')
    }
    return layers
  }

  private resolveActiveLayersV2(options: PickOptionsV2): PickLayerV2[] {
    const layers = resolveLayersV2(options)
    if (
      layers.includes('instance') &&
      this.options.hismManager.list().length === 0
    ) {
      return layers.filter((layer) => layer !== 'instance')
    }
    return layers
  }

  private resolveModel(object: Object3D): unknown | null {
    const resolver = this.options.modelResolver
    if (!resolver) return null
    let current: Object3D | null = object
    while (current) {
      const model = resolver(current)
      if (model !== null && model !== undefined) return model
      current = current.parent
    }
    return null
  }

  private resolveAnchor(object: Object3D): unknown | undefined {
    const resolver = this.options.anchorResolver
    if (!resolver) return undefined
    let current: Object3D | null = object
    while (current) {
      const anchor = resolver(current)
      if (anchor !== null && anchor !== undefined) return anchor
      current = current.parent
    }
    return undefined
  }

  private toGeoOrNull(worldPosition: Vector3 | null): LonLatHeight | null {
    if (!worldPosition || !this.options.worldToGeo) return null
    return this.options.worldToGeo(worldPosition) ?? null
  }

  private toEntityResult(
    hit: { entity: Entity; point: Vector3; distance: number },
    screenPosition: ScreenPosition
  ): PickResult {
    const worldPosition = hit.point ?? null
    return {
      type: 'entity',
      target: hit.entity,
      distance: hit.distance,
      screenPosition,
      worldPosition,
      position: this.toGeoOrNull(worldPosition)
    }
  }

  private toInstanceResult(
    hit: HismPickResult,
    screenPosition: ScreenPosition
  ): PickResult {
    const worldPosition = hit.point ?? null
    return {
      type: 'instance',
      target: hit,
      instanceId: hit.instanceId,
      distance: hit.distance,
      screenPosition,
      worldPosition,
      position: this.toGeoOrNull(worldPosition)
    }
  }

  private toTilesFeatureResult(
    hit: Picked3DTilesFeature,
    screenPosition: ScreenPosition
  ): PickResult {
    return {
      type: 'tilesFeature',
      target: hit,
      distance: hit.distance,
      screenPosition,
      worldPosition: hit.point ?? null,
      position: hit.cartographic ?? null
    }
  }

  private toModelResult(
    model: unknown,
    hit: { object: Object3D; point: Vector3; distance: number },
    screenPosition: ScreenPosition
  ): PickResult {
    const worldPosition = hit.point ?? null
    return {
      type: 'model',
      target: model,
      object: hit.object,
      distance: hit.distance,
      screenPosition,
      worldPosition,
      position: this.toGeoOrNull(worldPosition)
    }
  }

  private toObjectResult(
    hit: { object: Object3D; point: Vector3; distance: number; faceIndex: number | null },
    screenPosition: ScreenPosition
  ): PickResult {
    const worldPosition = hit.point ?? null
    const anchor = this.resolveAnchor(hit.object)
    return {
      type: 'object',
      target: hit.object,
      faceIndex: hit.faceIndex ?? null,
      ...(anchor !== undefined ? { anchor } : {}),
      distance: hit.distance,
      screenPosition,
      worldPosition,
      position: this.toGeoOrNull(worldPosition)
    }
  }
}

function resolveLayers(options: ViewerPickOptions): ViewerPickLayer[] {
  if (options.root !== undefined && options.layers && options.layers.length > 0) {
    const conflicting = options.layers.filter((layer) => layer !== 'object')
    if (conflicting.length > 0) {
      throw new Error(
        `Invalid pick options: 'root' cannot be combined with non-'object' layers (${conflicting.join(', ')}).`
      )
    }
  }
  if (options.layers && options.layers.length > 0) {
    return options.layers
  }
  if (options.root) {
    return ['object']
  }
  return DEFAULT_LAYERS
}

function resolveLayersV2(options: PickOptionsV2): PickLayerV2[] {
  if (options.root !== undefined && options.layers && options.layers.length > 0) {
    const conflicting = options.layers.filter((layer) => layer !== 'object')
    if (conflicting.length > 0) {
      throw new Error(
        `Invalid pick options: 'root' cannot be combined with non-'object' layers (${conflicting.join(', ')}).`
      )
    }
  }
  if (options.layers && options.layers.length > 0) {
    return options.layers
  }
  if (options.root) {
    return ['object']
  }
  return DEFAULT_LAYERS_V2
}

function keepNearest(
  current: ViewerPickResult | null,
  next: ViewerPickResult
): ViewerPickResult {
  if (!current || next.distance < current.distance) return next
  return current
}

function keepNearestV2(
  current: PickResult | null,
  next: PickResult
): PickResult {
  if (!current || next.distance < current.distance) return next
  return current
}
