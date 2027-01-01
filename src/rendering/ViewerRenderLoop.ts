import type { TelluxRendererAdapter } from './RendererAdapter'
import type { HeightSampler } from '../sampling/HeightSampler'
import type { ViewerLifecycleController } from '../lifecycle/ViewerLifecycleController'

export interface ViewerRenderLoopOptions<TViewer = unknown> {
  renderer: TelluxRendererAdapter
  heightSampler: HeightSampler
  renderFrame: (deltaTime: number, time: number) => boolean | void
  /**
   * 可选场景更新步骤；提供时将在 `preUpdate` 与 `postUpdate` 之间执行。
   *
   * Optional scene update step executed between `preUpdate` and `postUpdate`.
   */
  updateFrame?: (deltaTime: number, time: number) => void
  /** 可选 `preUpdate` 回调。Optional callback invoked before scene update. */
  onBeforeUpdate?: (deltaTime: number, time: number) => void
  /** 可选 `postUpdate` 回调。Optional callback invoked after scene update. */
  onAfterUpdate?: (deltaTime: number, time: number) => void
  /** 可选 `preRender` 回调。Optional callback invoked before rendering. */
  onBeforeRender?: (deltaTime: number, time: number) => void
  /** 可选 `postRender` 回调。Optional callback invoked after rendering commits. */
  onAfterRender?: (deltaTime: number, time: number, hasValidViewport: boolean) => void
  /**
   * 判断容器是否具有真实非零布局尺寸（内部 `1×1` 占位应返回 `false`）。
   *
   * Returns whether the container has real non-zero layout dimensions
   * (internal `1×1` placeholders must return `false`).
   */
  hasValidViewportSize?: () => boolean
  /**
   * 可选帧错误回调；提供时捕获 `updateFrame` / `renderFrame` 抛出的错误。
   *
   * Optional error callback invoked when `updateFrame` or `renderFrame` throws.
   */
  onFrameError?: (error: unknown, stage: 'update' | 'render') => void
  /**
   * 可选生命周期控制器；提供时自动循环与手动渲染均通过同一帧阶段编排入口执行。
   *
   * Optional lifecycle controller routing both automatic and manual renders
   * through the same frame phase orchestration.
   */
  lifecycle?: ViewerLifecycleController<TViewer>
}

export class ViewerRenderLoop<TViewer = unknown> {
  private previousTime = 0
  private hasPreviousTime = false
  private isDestroyed = false
  private isUsingDefaultRenderLoop = false
  private isHeightSamplingUpdateScheduled = false
  private heightSamplingUpdateFrameId = 0

  constructor(private readonly options: ViewerRenderLoopOptions<TViewer>) {}

  get useDefaultRenderLoop() {
    return this.isUsingDefaultRenderLoop
  }

  set useDefaultRenderLoop(value: boolean) {
    if (this.isDestroyed && value) return
    this.isUsingDefaultRenderLoop = value
    this.options.renderer.setAnimationLoop(value ? (time) => this.render(time) : null)
  }

  render(time = performance.now()) {
    return this.executeFrame(time)
  }

  /**
   * 手动执行单帧渲染，与自动循环共享完全一致的帧阶段边界与 `deltaTime`（秒）计算。
   *
   * Manually executes a single frame using the exact same phase boundaries and
   * `deltaTime` (seconds) calculation as the automatic render loop.
   */
  renderOnce(time = performance.now()) {
    return this.executeFrame(time)
  }

  dispose() {
    if (this.isDestroyed) return

    this.isDestroyed = true
    this.useDefaultRenderLoop = false
    if (this.heightSamplingUpdateFrameId !== 0) {
      cancelAnimationFrame(this.heightSamplingUpdateFrameId)
      this.heightSamplingUpdateFrameId = 0
      this.isHeightSamplingUpdateScheduled = false
    }
  }

  private executeFrame(time: number): number {
    if (this.isDestroyed) return 0

    const deltaTime = this.hasPreviousTime ? Math.max(0, (time - this.previousTime) / 1000) : 0
    this.hasPreviousTime = true
    this.previousTime = time

    let committed = false

    if (this.options.lifecycle) {
      committed = this.options.lifecycle.executeFrame(deltaTime, time, {
        beforeUpdate: this.options.onBeforeUpdate,
        update: this.options.updateFrame,
        afterUpdate: this.options.onAfterUpdate,
        beforeRender: this.options.onBeforeRender,
        render: this.options.renderFrame,
        afterRender: this.options.onAfterRender,
        hasValidViewportSize: this.options.hasValidViewportSize
      })
    } else {
      committed = this.executeDirectFrame(deltaTime, time)
    }

    if (committed && !this.isDestroyed) {
      this.scheduleHeightSamplingUpdate()
    }
    return deltaTime
  }

  private executeDirectFrame(deltaTime: number, time: number): boolean {
    this.options.onBeforeUpdate?.(deltaTime, time)

    if (this.options.updateFrame) {
      try {
        this.options.updateFrame(deltaTime, time)
      } catch (error) {
        if (this.options.onFrameError) {
          this.options.onFrameError(error, 'update')
          return false
        }
        throw error
      }
    }

    this.options.onAfterUpdate?.(deltaTime, time)
    this.options.onBeforeRender?.(deltaTime, time)

    let committed = true
    try {
      const result = this.options.renderFrame(deltaTime, time)
      if (result === false) {
        committed = false
      }
    } catch (error) {
      if (this.options.onFrameError) {
        this.options.onFrameError(error, 'render')
        return false
      }
      throw error
    }

    if (!committed) return false

    const hasValidViewport = this.options.hasValidViewportSize?.() ?? true
    this.options.onAfterRender?.(deltaTime, time, hasValidViewport)
    return true
  }

  private scheduleHeightSamplingUpdate() {
    if (
      this.isDestroyed ||
      this.isHeightSamplingUpdateScheduled ||
      !this.options.heightSampler.hasPendingMostDetailedSampling
    ) {
      return
    }

    this.isHeightSamplingUpdateScheduled = true
    this.heightSamplingUpdateFrameId = requestAnimationFrame(() => {
      this.isHeightSamplingUpdateScheduled = false
      this.heightSamplingUpdateFrameId = 0
      if (this.isDestroyed) return

      this.options.heightSampler.updateMostDetailedSampling()
    })
  }
}
