import * as THREE from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { AddModelOptions, GltfModelLightingMode, ModelLayer } from '../types'
import { LoadableController, type LoadableStatus } from '../lifecycle/ResourceLifecycle'
import { applyMaterialModeToObject, type RenderMaterialMode } from '../materials/materialMode'
import { setObjectLocalLighting } from '../rendering/localLighting'
import { resolveGltfModelLighting, shouldPreserveGltfModelMaterial } from './resolveGltfModelLighting'
import { disposeObject } from './disposeObject'

/**
 * glTF 资产固有前向（`+Z`）相对 D2 地理局部框架（`+X` 东、`+Y` 上、`-Z` 北）的偏航修正角（绕 `+Y` 旋转 π）。
 * 隔离在 `root` 下的中间节点上，使 `model.root` 与 Anchor 零姿态和 `coordinates.getLocalToWorldMatrix` 严格一致。
 *
 * Yaw correction (π around `+Y`) mapping glTF's intrinsic `+Z` forward onto the
 * D2 geographic frame's `-Z` North axis. Applied on an internal pivot under
 * `root` so `model.root` strictly matches Anchor zero attitude and
 * `coordinates.getLocalToWorldMatrix`.
 */
export const GLTF_FORWARD_CORRECTION_Y = Math.PI

export type ModelMaterialMode = RenderMaterialMode

export class GltfModelLayer implements ModelLayer {
  readonly root = new THREE.Group()
  readonly animations: THREE.AnimationClip[] = []
  readonly ready: Promise<ModelLayer>
  private readonly forwardOffset = new THREE.Group()
  private readonly loadable = new LoadableController<ModelLayer>()
  private currentModel: THREE.Object3D | null = null
  private currentMixer: THREE.AnimationMixer | null = null
  private currentAction: THREE.AnimationAction | null = null
  private currentAnimationChannel: number
  private currentShow: boolean
  private isRemoved = false
  readonly lighting: GltfModelLightingMode

  constructor(
    readonly id: string,
    private readonly options: AddModelOptions,
    private readonly loader: GLTFLoader,
    private currentMaterialMode: ModelMaterialMode,
    private readonly removeLayer: (layer: GltfModelLayer) => void,
    private readonly onError?: (layer: GltfModelLayer, error: Error) => void
  ) {
    this.root.name = id
    this.forwardOffset.name = `${id}-gltf-forward`
    this.forwardOffset.rotation.y = GLTF_FORWARD_CORRECTION_Y
    this.root.add(this.forwardOffset)
    this.currentShow = options.show ?? true
    this.root.visible = this.currentShow
    this.root.matrixAutoUpdate = false
    this.lighting = resolveGltfModelLighting(options)
    setObjectLocalLighting(this.root, this.lighting === 'local')
    this.currentAnimationChannel = options.animationChannel ?? 0
    this.ready = this.loadable.ready
  }

  get model() {
    return this.currentModel
  }

  get status(): LoadableStatus {
    return this.loadable.status
  }

  get error(): Error | null {
    return this.loadable.error
  }

  get removed(): boolean {
    return this.isRemoved
  }

  get preservesMaterial() {
    return this.shouldPreserveMaterial()
  }

  get show() {
    return this.currentShow
  }

  set show(value: boolean) {
    if (this.isRemoved) return
    this.currentShow = value
    this.root.visible = this.loadable.status === 'error' ? false : value
  }

  async load() {
    try {
      const gltf = await this.loader.loadAsync(this.options.url)
      if (this.isRemoved) {
        disposeObject(gltf.scene)
        return
      }

      const model = gltf.scene
      this.applyModelTransform(model)
      this.applyMaterialMode(model)
      setObjectLocalLighting(model, this.lighting === 'local')
      this.forwardOffset.add(model)
      this.currentModel = model
      this.animations.splice(0, this.animations.length, ...gltf.animations)

      if (gltf.animations.length > 0) {
        this.currentMixer = new THREE.AnimationMixer(model)
        if (this.options.animate) {
          this.playAnimation(this.currentAnimationChannel)
        }
      }

      this.loadable.resolve(this)
    } catch (error) {
      if (this.isRemoved) {
        return
      }
      // Failure retention: keep the handle in its collection (occupies ID, counts in size,
      // does not draw) so callers can inspect status/error and remove before retrying.
      this.root.visible = false
      if (this.loadable.reject(error) && this.loadable.error) {
        this.onError?.(this, this.loadable.error)
      }
    }
  }

  update(deltaTime: number) {
    if (!this.isRemoved) {
      this.currentMixer?.update(deltaTime)
    }
  }

  playAnimation(animationChannel = this.currentAnimationChannel) {
    if (this.isRemoved || !this.currentMixer || !this.currentModel) return false

    const clip = this.animations[animationChannel]
    if (!clip) return false

    if (this.currentAction && animationChannel === this.currentAnimationChannel && this.currentAction.paused) {
      this.currentAction.paused = false
      this.currentAction.enabled = true
      this.currentAction.play()
      return true
    }

    this.currentAnimationChannel = animationChannel
    this.currentAction?.stop()
    this.currentAction = this.currentMixer.clipAction(clip)
    this.currentAction.paused = false
    this.currentAction.reset().play()
    return true
  }

  pauseAnimation() {
    if (this.isRemoved || !this.currentAction) return false

    this.currentAction.paused = true
    return true
  }

  stopAnimation() {
    if (this.isRemoved) return
    this.currentAction?.stop()
    this.currentAction = null
  }

  setMaterialMode(mode: ModelMaterialMode) {
    if (this.isRemoved || this.currentMaterialMode === mode) return

    this.currentMaterialMode = mode
    if (this.shouldPreserveMaterial()) return

    if (this.currentModel) {
      this.applyMaterialMode(this.currentModel)
    }
  }

  remove(): boolean {
    if (this.isRemoved) return false

    this.isRemoved = true
    this.loadable.markRemoved(`Viewer: model "${this.id}" was removed before it finished loading.`)
    this.currentAction?.stop()
    this.currentAction = null
    this.currentMixer?.stopAllAction()
    this.currentMixer = null
    this.removeLayer(this)
    disposeObject(this.root)
    return true
  }

  private applyModelTransform(model: THREE.Object3D) {
    const { scale } = this.options
    if (Array.isArray(scale)) {
      model.scale.set(scale[0], scale[1], scale[2])
    } else if (scale !== undefined) {
      model.scale.setScalar(scale)
    }

    if (this.options.alignToGround) {
      const box = new THREE.Box3().setFromObject(model)
      if (!box.isEmpty()) {
        model.position.y -= box.min.y
      }
    }
  }

  private applyMaterialMode(model: THREE.Object3D) {
    if (this.shouldPreserveMaterial()) return

    applyMaterialModeToObject(model, this.currentMaterialMode)
  }

  private shouldPreserveMaterial() {
    return shouldPreserveGltfModelMaterial(this.options)
  }
}
