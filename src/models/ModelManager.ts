import type { Ellipsoid } from '3d-tiles-renderer'
import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  brandFlightHandle,
  registerFlightHandle,
  type TargetFlightController
} from '../controls/TargetFlightController'
import type { LocalLightingRegistry } from '../rendering/localLighting'
import { buildGeoFrameMatrix } from '../space/geoFrame'
import type { AddModelOptions, ModelLayer } from '../types'
import { GltfModelLayer, type ModelMaterialMode } from './GltfModelLayer'

/**
 * 使用 D2 右手系地理局部框架（`+X` 东、`+Y` 上、`-Z` 北）计算模型根矩阵。
 * glTF 资产固有 `+Z` 前向在 {@link GltfModelLayer} 内部单独修正，此处仅构建与
 * Anchor 零姿态和 `coordinates.getLocalToWorldMatrix` 一致的根框架矩阵。
 *
 * Computes a model root matrix in the D2 right-handed geographic frame (`+X`
 * East, `+Y` Up, `-Z` North). glTF intrinsic `+Z` forward is isolated inside
 * {@link GltfModelLayer}, keeping the root frame aligned with Anchor zero
 * attitude and `coordinates.getLocalToWorldMatrix`.
 */
function resolveModelPosition(options: Pick<AddModelOptions, 'position' | 'coordinates'>) {
  const position = options.position ?? options.coordinates
  if (position === undefined) {
    throw new Error('ModelManager: model options require "position" (LonLatHeightLike).')
  }
  return position
}

export function applyModelGeoFrameMatrix(
  ellipsoid: Ellipsoid,
  options: Pick<AddModelOptions, 'position' | 'coordinates' | 'heading' | 'pitch' | 'roll'>,
  target: THREE.Matrix4
): THREE.Matrix4 {
  return buildGeoFrameMatrix(
    ellipsoid,
    {
      position: resolveModelPosition(options),
      heading: options.heading,
      pitch: options.pitch,
      roll: options.roll
    },
    target
  )
}

export interface ModelManagerOptions {
  scene: THREE.Scene
  loader: GLTFLoader
  getMaterialMode: () => ModelMaterialMode
  /**
   * 活动椭球体 getter。与 `applyModelMatrix` 至少提供其一；未提供自定义
   * `applyModelMatrix` 时直接使用 D2 `buildGeoFrameMatrix` 构建模型根矩阵。
   */
  ellipsoid?: () => Ellipsoid | null
  applyModelMatrix?: (options: AddModelOptions, target: THREE.Matrix4) => void
  setPostProcessMaterialLights: (enabled: boolean) => void
  setHasLocalLighting?: (enabled: boolean) => void
  /**
   * 与 Anchor 共享的局部光照引用计数注册表。注入后模型与 Anchor 共同统计
   * 局部光照需求，移除任一来源不会误关闭另一来源的光照。
   *
   * Shared local-lighting reference-count registry co-owned with Anchors so
   * removing one source never turns off local lighting for another.
   */
  localLightingRegistry?: LocalLightingRegistry
  /**
   * 可选飞行控制器。传入后会自动将模型句柄注册为可飞行目标（同时仍打上品牌标记）。
   *
   * Optional flight controller used to register model handles for
   * `camera.flyTo(model)`.
   */
  flightController?: TargetFlightController
}

export let createModelManager: (options: ModelManagerOptions) => ModelManager
const runtime = new WeakMap<ModelManager, {
  update: (deltaTime: number) => void
  setMaterialMode: (mode: ModelMaterialMode) => void
  dispose: () => void
}>()
export function updateModelManager(manager: ModelManager, deltaTime: number) {
  runtime.get(manager)?.update(deltaTime)
}
export function setModelManagerMaterialMode(manager: ModelManager, mode: ModelMaterialMode) {
  runtime.get(manager)?.setMaterialMode(mode)
}
export function disposeModelManager(manager: ModelManager) {
  runtime.get(manager)?.dispose()
}

/**
 * glTF 模型集合。通过 `viewer.scene.models` 访问。
 *
 * glTF model collection. Access this through `viewer.scene.models`.
 */
export class ModelManager implements Iterable<ModelLayer> {
  static {
    createModelManager = options => new ModelManager(options)
  }

  private readonly models = new Map<string, GltfModelLayer>()
  private readonly flightUnregisters = new Map<string, () => void>()
  private readonly flightBox = new THREE.Box3()
  private nextModelId = 0

  private constructor(private readonly options: ModelManagerOptions) {
    runtime.set(this, {
      update: deltaTime => this.#update(deltaTime),
      setMaterialMode: mode => this.#setMaterialMode(mode),
      dispose: () => this.#dispose()
    })
  }

  /** 当前模型数量（含加载中与失败留存项）。Current number of models (including loading and failed entries). */
  get size(): number {
    return this.models.size
  }

  /**
   * 加载 glTF / GLB 模型并按经纬高加入场景。
   *
   * Loads a glTF / GLB model and adds it to the scene at cartographic coordinates.
   */
  add(options: AddModelOptions): ModelLayer {
    if (options.type !== 'gltf') {
      throw new Error(`Viewer: unsupported model type "${String(options.type)}".`)
    }

    resolveModelPosition(options)

    const id = options.id ?? this.createModelId()
    if (this.models.has(id)) {
      throw new Error(`Viewer: model "${id}" already exists.`)
    }

    const model = new GltfModelLayer(
      id,
      options,
      this.options.loader,
      this.options.getMaterialMode(),
      (target) => this.removeModel(target),
      (target) => {
        if (this.models.get(target.id) === target) {
          this.options.localLightingRegistry?.unregister(target)
          this.syncPostProcessMaterialLights()
          this.syncLocalLighting()
        }
      }
    )
    brandFlightHandle(model, 'model')
    if (this.options.flightController) {
      const unregister = registerFlightHandle(this.options.flightController, model, {
        kind: 'model',
        isRemoved: () => model.removed,
        isReady: () => model.status === 'ready',
        getBoundingSphere: (target) => {
          model.root.updateMatrixWorld(true)
          this.flightBox.setFromObject(model.root)
          if (this.flightBox.isEmpty()) return null
          return this.flightBox.getBoundingSphere(target)
        }
      })
      this.flightUnregisters.set(id, unregister)
    }
    if (this.options.applyModelMatrix) {
      this.options.applyModelMatrix(options, model.root.matrix)
    } else {
      const ellipsoid = this.options.ellipsoid?.()
      if (!ellipsoid) {
        this.flightUnregisters.get(id)?.()
        this.flightUnregisters.delete(id)
        throw new Error('ModelManager: either applyModelMatrix or an active ellipsoid must be provided.')
      }
      applyModelGeoFrameMatrix(ellipsoid, options, model.root.matrix)
    }
    model.root.matrixWorldNeedsUpdate = true
    this.models.set(id, model)
    this.options.scene.add(model.root)
    if (model.lighting === 'local') {
      this.options.localLightingRegistry?.register(model)
    }
    this.syncPostProcessMaterialLights()
    this.syncLocalLighting()
    void model.load()
    return model
  }

  /**
   * 根据 id 获取已加载的模型。
   *
   * Gets a loaded model by id.
   */
  get(id: string): ModelLayer | null {
    return this.models.get(id) ?? null
  }

  /**
   * 判断集合是否包含指定 id 的模型。
   *
   * Returns whether a model with the given id exists.
   */
  has(id: string): boolean {
    return this.models.has(id)
  }

  /**
   * 列出全部已加载的模型。
   *
   * Lists all loaded models.
   */
  list(): ModelLayer[] {
    return Array.from(this.models.values())
  }

  /** 按顺序迭代当前模型快照。Iterates over an ordered snapshot of current models. */
  [Symbol.iterator](): IterableIterator<ModelLayer> {
    return this.list()[Symbol.iterator]()
  }

  /**
   * 根据 id 或模型句柄移除已加载的模型。
   * 传入句柄时会校验所属集合与对象身份，防止跨集合或旧句柄误删新对象。
   *
   * Removes a model by id or handle. Validates ownership and identity when
   * given a handle so stale or foreign handles never remove a replacement.
   */
  remove(target: string | ModelLayer): boolean {
    if (typeof target === 'string') {
      const model = this.models.get(target)
      if (!model) return false
      return model.remove()
    }
    const existing = this.models.get(target.id)
    if (!existing || existing !== target) return false
    return existing.remove()
  }

  /** 移除集合内全部模型。Removes all models from the collection. */
  removeAll(): void {
    const allModels = Array.from(this.models.values())
    for (const model of allModels) {
      model.remove()
    }
  }

  #update(deltaTime: number) {
    this.models.forEach((model) => {
      model.update(deltaTime)
    })
  }

  #setMaterialMode(mode: ModelMaterialMode) {
    this.models.forEach((model) => {
      model.setMaterialMode(mode)
    })
  }

  #dispose() {
    Array.from(this.models.values()).forEach((model) => {
      model.remove()
    })
    this.models.clear()
    this.syncPostProcessMaterialLights()
    this.syncLocalLighting()
  }

  private removeModel(model: GltfModelLayer) {
    if (this.models.get(model.id) !== model) return
    this.models.delete(model.id)
    const unregisterFlight = this.flightUnregisters.get(model.id)
    if (unregisterFlight) {
      unregisterFlight()
      this.flightUnregisters.delete(model.id)
    }
    this.options.localLightingRegistry?.unregister(model)
    this.options.scene.remove(model.root)
    this.syncPostProcessMaterialLights()
    this.syncLocalLighting()
  }

  private syncPostProcessMaterialLights() {
    this.options.setPostProcessMaterialLights(
      Array.from(this.models.values()).some((model) => model.status !== 'error' && model.preservesMaterial)
    )
  }

  private syncLocalLighting() {
    if (this.options.localLightingRegistry) {
      this.options.setHasLocalLighting?.(this.options.localLightingRegistry.hasLocalLighting)
      return
    }
    this.options.setHasLocalLighting?.(
      Array.from(this.models.values()).some((model) => model.status !== 'error' && model.lighting === 'local')
    )
  }

  private createModelId() {
    do {
      this.nextModelId += 1
    } while (this.models.has(`model-${this.nextModelId}`))

    return `model-${this.nextModelId}`
  }
}
