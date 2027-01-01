import * as THREE from 'three'
import { highpVelocity } from '@takram/three-geospatial/webgpu'
import { mrt, normalView, output, pass } from 'three/tsl'
import { RenderPipeline, type Node } from 'three/webgpu'

import type { TelluxRendererAdapter, TelluxWebGPURenderer } from './RendererAdapter'
import type {
  PipelineStageErrorEvent,
  PipelineStageInspection
} from '../types/pipeline'

/** `afterScene` 用户阶段在 WebGPU 图中的默认排序值（位于场景合成之后、Bloom 90 之前）。 */
export const WEBGPU_AFTER_SCENE_ORDER = 50
/** `beforeToneMapping` 用户阶段在 WebGPU 图中的默认排序值（位于 LensFlare 100 之后、TAA 200 与最终输出之前）。 */
export const WEBGPU_BEFORE_TONE_MAPPING_ORDER = 150

export type WebGPUPostProcessNode = Node
export type WebGPUPostProcessScenePass = ReturnType<typeof pass>
export type WebGPUSceneAttachment = 'normal' | 'velocity'

/**
 * WebGPU 后处理阶段的内部契约。
 *
 * 每个阶段接收前一阶段的颜色节点，并返回新的颜色节点；场景颜色和深度仍统一从
 * `scenePass` 获取，避免效果各自创建渲染 pass。阶段按需声明法线或速度附件，
 * 并由图统一配置 MRT、转发尺寸和释放阶段专用资源。
 *
 * Internal contract for a WebGPU post-processing stage. Each stage receives
 * the previous color node and returns the next one. Scene color and depth stay
 * owned by the shared `scenePass`; the graph configures requested MRT attachments,
 * propagates viewport changes and disposes registered stages.
 */
export interface WebGPUPostProcessStage {
  readonly id: string
  /**
   * 阶段归属：系统阶段（默认）或用户自定义阶段。
   *
   * Stage ownership: built-in system stage (default) or user-registered stage.
   */
  readonly kind?: 'system' | 'user'
  /**
   * 逻辑挂点标识（用于检查快照与错误报告）。
   *
   * Logical hook phase name for inspection snapshots and error reporting.
   */
  readonly phase?: string
  /**
   * 阶段初始启用状态；省略时默认为 `true`。
   *
   * Initial enabled state; defaults to `true` when omitted.
   */
  readonly enabled?: boolean
  /**
   * 阶段声明的输入资源列表（用于检查快照）。
   *
   * Declared input resources for inspection snapshots.
   */
  readonly requires?: readonly string[]
  /**
   * 阶段执行顺序，数值越小越靠前；未指定时为 `0`。
   *
   * Stage execution order. Lower values run first; unspecified is `0`.
   */
  readonly order?: number
  readonly sceneAttachments?: readonly WebGPUSceneAttachment[]
  compose(input: WebGPUPostProcessNode, context: WebGPUPostProcessStageContext): WebGPUPostProcessNode
  setSize?(width: number, height: number, pixelRatio: number): void
  dispose?(): void
  onRenderError?(error: unknown): void
}

export interface WebGPUPostProcessStageContext {
  readonly scenePass: WebGPUPostProcessScenePass
  readonly camera: THREE.PerspectiveCamera
}

export interface WebGPUPostProcessingGraph {
  readonly scenePass: WebGPUPostProcessScenePass
  setSceneCompositor(node: WebGPUPostProcessNode | null): void
  invalidate(): void
}

/**
 * 可注册后处理阶段的 WebGPU 图内部契约。
 *
 * Internal WebGPU graph contract that accepts post-processing stages.
 */
export interface WebGPUPostProcessingStageGraph extends WebGPUPostProcessingGraph {
  addStage(stage: WebGPUPostProcessStage): () => void
}

/**
 * WebGPU 后处理图的组合根。
 *
 * 它是唯一设置 renderer delegate 和持有 `RenderPipeline` 的对象。大气、描边等
 * 子系统只提供节点，不能各自接管渲染循环。
 *
 * Composition root for the WebGPU post-processing graph. It exclusively owns
 * the renderer delegate and RenderPipeline; features contribute nodes only.
 */
export class WebGPUPostProcessingManager implements WebGPUPostProcessingStageGraph {
  readonly scenePass: WebGPUPostProcessScenePass

  private readonly renderPipeline: RenderPipeline
  private readonly stages = new Map<string, WebGPUPostProcessStage>()
  private readonly stageEnabled = new Map<string, boolean>()
  private readonly disposedStages = new WeakSet<WebGPUPostProcessStage>()
  private sceneCompositor: WebGPUPostProcessNode | null = null
  private lastValidOutputNode: WebGPUPostProcessNode
  private activeUserStageIds: string[] = []
  private stageErrorHandler: ((event: PipelineStageErrorEvent) => void) | null = null
  private width = 0
  private height = 0
  private pixelRatio = 1
  private isDisposed = false

  constructor(
    private readonly rendererAdapter: TelluxRendererAdapter,
    private readonly renderer: TelluxWebGPURenderer,
    threeScene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera
  ) {
    this.scenePass = pass(threeScene, camera)
    this.lastValidOutputNode = this.scenePass as unknown as WebGPUPostProcessNode
    this.renderPipeline = new RenderPipeline(renderer, this.lastValidOutputNode)
    this.rendererAdapter.setRenderDelegate(() => this.render())
  }

  /**
   * 注册自定义阶段构建或执行错误回调。
   *
   * Registers an error callback for custom stage build or render failures.
   */
  setStageErrorHandler(handler: ((event: PipelineStageErrorEvent) => void) | null) {
    this.stageErrorHandler = handler
  }

  setSceneCompositor(node: WebGPUPostProcessNode | null) {
    if (this.isDisposed || this.sceneCompositor === node) return

    const previous = this.sceneCompositor
    this.sceneCompositor = node
    try {
      this.rebuildGraph()
    } catch (error) {
      this.sceneCompositor = previous
      this.renderPipeline.outputNode = this.lastValidOutputNode
      this.renderPipeline.needsUpdate = true
      throw error
    }
  }

  addStage(stage: WebGPUPostProcessStage) {
    if (this.isDisposed) {
      throw new Error('Cannot add a WebGPU post-processing stage after disposal.')
    }
    if (!stage.id) {
      throw new Error('WebGPU post-processing stage id must not be empty.')
    }
    if (this.stages.has(stage.id)) {
      throw new Error(`WebGPU post-processing stage "${stage.id}" is already registered.`)
    }

    this.validateSceneAttachments(stage)
    this.stages.set(stage.id, stage)
    this.stageEnabled.set(stage.id, stage.enabled !== false)
    try {
      this.syncSceneAttachments()
      this.syncStageSize(stage)
      this.rebuildGraph()
    } catch (error) {
      this.stages.delete(stage.id)
      this.stageEnabled.delete(stage.id)
      this.disposeStageOnce(stage)
      this.syncSceneAttachments()
      this.renderPipeline.outputNode = this.lastValidOutputNode
      throw error
    }

    let removed = false
    return () => {
      if (removed || this.isDisposed || this.stages.get(stage.id) !== stage) return
      removed = true
      this.stages.delete(stage.id)
      this.stageEnabled.delete(stage.id)
      this.disposeStageOnce(stage)
      this.syncSceneAttachments()
      this.rebuildGraph()
    }
  }

  /**
   * 切换已注册阶段的启用状态；关闭时停止绘制并释放额外附件需求，但不销毁句柄或重复释放资源。
   *
   * Toggles a registered stage's enabled state. Disabling omits it from graph
   * composition and MRT attachment requests without removing or prematurely
   * disposing its handle.
   */
  setStageEnabled(id: string, enabled: boolean): boolean {
    if (this.isDisposed || !this.stages.has(id)) return false
    const previous = this.stageEnabled.get(id) ?? true
    if (previous === enabled) return true

    this.stageEnabled.set(id, enabled)
    try {
      this.syncSceneAttachments()
      this.rebuildGraph()
      return true
    } catch (error) {
      this.stageEnabled.set(id, previous)
      this.syncSceneAttachments()
      this.renderPipeline.outputNode = this.lastValidOutputNode
      throw error
    }
  }

  /**
   * 返回当前 WebGPU 管线的只读逻辑阶段快照（含系统阶段与用户阶段）。
   *
   * Returns a read-only logical stage snapshot of the WebGPU pipeline, including
   * both system stages and user-registered stages.
   */
  getLogicalStages(): readonly PipelineStageInspection[] {
    const result: PipelineStageInspection[] = []
    let order = 0
    const push = (
      id: string,
      kind: 'system' | 'user',
      phase: string,
      enabled: boolean,
      colorSpace: 'linear-hdr' | 'display',
      requires: readonly string[] = ['color']
    ) => {
      result.push(Object.freeze({
        id,
        kind,
        phase,
        order: order++,
        enabled,
        colorSpace,
        requires: Object.freeze([...requires])
      }))
    }

    push('scene', 'system', 'scene', true, 'linear-hdr', [])
    if (this.sceneCompositor) {
      push('atmosphere', 'system', 'atmosphere', true, 'linear-hdr')
    }
    for (const stage of this.getOrderedStages()) {
      const kind = stage.kind ?? 'system'
      const phase = stage.phase ?? (kind === 'user' ? 'afterScene' : 'system')
      const enabled = this.stageEnabled.get(stage.id) ?? true
      push(stage.id, kind, phase, enabled, 'linear-hdr', stage.requires ?? ['color'])
    }
    push(
      'tone-mapping',
      'system',
      'output',
      this.renderer.toneMapping !== THREE.NoToneMapping,
      'display'
    )
    push('output', 'system', 'output', true, 'display')
    return Object.freeze(result)
  }

  setSize(width: number, height: number) {
    if (this.isDisposed) return

    const pixelRatio = this.renderer.getPixelRatio()
    if (this.width === width && this.height === height && this.pixelRatio === pixelRatio) return

    this.width = width
    this.height = height
    this.pixelRatio = pixelRatio
    for (const stage of this.stages.values()) {
      this.syncStageSize(stage)
    }
  }

  invalidate() {
    if (this.isDisposed) return
    this.renderPipeline.needsUpdate = true
  }

  dispose() {
    if (this.isDisposed) return

    this.isDisposed = true
    this.rendererAdapter.setRenderDelegate(null)
    for (const stage of this.stages.values()) {
      this.disposeStageOnce(stage)
    }
    this.stages.clear()
    this.stageEnabled.clear()
    this.activeUserStageIds = []
    this.sceneCompositor = null
    this.renderPipeline.dispose()
    this.scenePass.dispose()
  }

  private disposeStageOnce(stage: WebGPUPostProcessStage) {
    if (this.disposedStages.has(stage)) return
    this.disposedStages.add(stage)
    stage.dispose?.()
  }

  private render() {
    try {
      this.renderPipeline.render()
    } catch (error) {
      if (this.activeUserStageIds.length === 0) {
        throw error
      }
      // Quarantine failing user stage(s) and rebuild back to the working system pipeline
      // so the next frame continues rendering cleanly.
      const failingId = this.activeUserStageIds[this.activeUserStageIds.length - 1]!
      const failingStage = this.stages.get(failingId)
      const isolatedIds = [...this.activeUserStageIds]
      for (const id of isolatedIds) {
        this.stageEnabled.set(id, false)
        this.stages.get(id)?.onRenderError?.(error)
      }
      this.syncSceneAttachments()
      try {
        this.rebuildGraph()
      } catch {
        this.renderPipeline.outputNode = this.lastValidOutputNode
      }
      this.stageErrorHandler?.({
        stageId: failingId,
        phase: failingStage?.phase ?? 'afterScene',
        backend: 'webgpu',
        stage: 'render',
        error
      })
    }
  }

  private rebuildGraph() {
    if (this.isDisposed) return

    let nextOutput = this.sceneCompositor ?? (this.scenePass as unknown as WebGPUPostProcessNode)
    const context: WebGPUPostProcessStageContext = {
      scenePass: this.scenePass,
      camera: this.camera
    }
    const nextUserStageIds: string[] = []
    for (const stage of this.getOrderedStages()) {
      if (this.stageEnabled.get(stage.id) === false) continue
      try {
        nextOutput = stage.compose(nextOutput, context)
      } catch (error) {
        if ((stage.kind ?? 'system') === 'user') {
          this.stageErrorHandler?.({
            stageId: stage.id,
            phase: stage.phase ?? 'afterScene',
            backend: 'webgpu',
            stage: 'build',
            error
          })
        }
        throw error
      }
      if ((stage.kind ?? 'system') === 'user') {
        nextUserStageIds.push(stage.id)
      }
    }

    this.lastValidOutputNode = nextOutput
    this.activeUserStageIds = nextUserStageIds
    this.renderPipeline.outputNode = nextOutput
    this.renderPipeline.needsUpdate = true
  }

  private syncSceneAttachments() {
    const attachments = new Set<WebGPUSceneAttachment>()
    for (const stage of this.stages.values()) {
      if (this.stageEnabled.get(stage.id) === false) continue
      for (const attachment of stage.sceneAttachments ?? []) {
        attachments.add(attachment)
      }
    }

    this.scenePass.setMRT(attachments.size === 0 ? null : mrt({
      output,
      ...(attachments.has('normal') ? { normal: normalView } : {}),
      // takram 0.9.1 is runtime-compatible with Three r184, but its Node
      // declaration still uses the pre-r184 update signature.
      ...(attachments.has('velocity') ? { velocity: highpVelocity as unknown as Node } : {})
    }))
  }

  private syncStageSize(stage: WebGPUPostProcessStage) {
    if (!stage.setSize || this.width === 0 || this.height === 0) return
    stage.setSize(this.width, this.height, this.pixelRatio)
  }

  private getOrderedStages() {
    return [...this.stages.values()].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
  }

  private validateSceneAttachments(stage: WebGPUPostProcessStage) {
    for (const attachment of stage.sceneAttachments ?? []) {
      if (attachment !== 'normal' && attachment !== 'velocity') {
        throw new Error(`Unsupported WebGPU scene attachment "${attachment}".`)
      }
    }
  }
}
