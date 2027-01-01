import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { AddModelOptions, ModelLayer } from '../types'
import { GltfModelLayer, type ModelMaterialMode } from './GltfModelLayer'

export interface ModelManagerOptions {
  scene: THREE.Scene
  loader: GLTFLoader
  getMaterialMode: () => ModelMaterialMode
  applyModelMatrix: (options: AddModelOptions, target: THREE.Matrix4) => void
  setPostProcessMaterialLights: (enabled: boolean) => void
  setHasLocalLighting: (enabled: boolean) => void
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
 * glTF 模型集合。通过 {@link Viewer.models} 访问。
 *
 * glTF model collection. Access this through {@link Viewer.models}.
 */
export class ModelManager implements Iterable<ModelLayer> {
  static {
    createModelManager = options => new ModelManager(options)
  }

  private readonly models = new Map<string, GltfModelLayer>()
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
          this.syncPostProcessMaterialLights()
          this.syncLocalLighting()
        }
      }
    )
    this.options.applyModelMatrix(options, model.root.matrix)
    model.root.matrixWorldNeedsUpdate = true
    this.models.set(id, model)
    this.options.scene.add(model.root)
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
    this.options.setHasLocalLighting(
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
