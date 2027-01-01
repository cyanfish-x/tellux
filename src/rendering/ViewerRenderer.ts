import type { ViewerRendererType } from '../types'
import type { TelluxRenderer, TelluxRendererAdapter } from './RendererAdapter'

interface RendererHost {
  getResolutionScale: () => number
  setResolutionScale: (value: number) => void
}

export let createViewerRenderer: (adapter: TelluxRendererAdapter, host: RendererHost) => ViewerRenderer

/**
 * Viewer 渲染器门面。原生 Three.js renderer 走 {@link ViewerRenderer.raw}。
 *
 * canvas 透明背景（`alpha`）只能在 {@link ViewerRendererOptions.transparent} 构造时指定。
 *
 * Viewer renderer facade. The native Three.js renderer is {@link ViewerRenderer.raw}.
 *
 * Canvas transparency (`alpha`) can only be set at construction via
 * {@link ViewerRendererOptions.transparent}.
 */
export class ViewerRenderer {
  static {
    createViewerRenderer = (adapter, host) => new ViewerRenderer(adapter, host)
  }

  private constructor(
    private readonly adapter: TelluxRendererAdapter,
    private readonly host: RendererHost
  ) {}

  /**
   * 当前渲染后端类型（`'webgl' | 'webgpu'`）。只读，创建后不可更改。
   *
   * Active rendering backend (`'webgl' | 'webgpu'`). Read-only after creation.
   */
  get backend(): ViewerRendererType {
    return this.adapter.type
  }

  /**
   * Renderer 类型（与 {@link backend} 同义，保留兼容过渡）。
   *
   * Renderer type (alias of {@link backend} kept for transition compatibility).
   */
  get type(): ViewerRendererType {
    return this.adapter.type
  }

  /**
   * canvas 是否启用透明背景。创建期设置，运行时只读。
   *
   * Whether the canvas was created with a transparent background. Read-only at runtime.
   */
  get transparent(): boolean {
    return this.adapter.transparent
  }

  /**
   * 是否启用渲染器级抗锯齿（硬件 MSAA）。创建期设置，运行时只读。
   *
   * Whether renderer-level antialiasing (hardware MSAA) was requested at creation. Read-only at runtime.
   */
  get antialias(): boolean {
    return this.adapter.antialias
  }

  /**
   * 硬件多重采样数量。创建期设置，运行时只读。
   *
   * Hardware multisample count requested at creation. Read-only at runtime.
   */
  get samples(): number {
    return this.adapter.samples
  }

  /**
   * 渲染器像素比。
   *
   * 不要直接调用 {@link ViewerRenderer.raw}`.setPixelRatio()`：符号文字不会重排，
   * 3D Tiles LOD 分辨率也不会更新。
   *
   * Renderer pixel ratio.
   *
   * Do not call {@link ViewerRenderer.raw}`.setPixelRatio()` directly: glyph
   * layouts will not reflow and 3D Tiles LOD resolution will not update.
   */
  get resolutionScale() {
    return this.host.getResolutionScale()
  }

  set resolutionScale(value: number) {
    this.host.setResolutionScale(value)
  }

  /**
   * 底层 Three.js 渲染器。越过这条线后的修改由调用方自负。
   *
   * 下列属性由 Viewer 托管，请走对应入口，不要直接改原生对象：
   * - `setPixelRatio()` → {@link ViewerRenderer.resolutionScale}
   * - `toneMapping` / `toneMappingExposure` → `viewer.postProcess.toneMapping`
   * - `setSize()` → {@link Viewer.resize}（另有 ResizeObserver 自动维护）
   * - `setAnimationLoop()` → {@link Viewer.useDefaultRenderLoop}
   *
   * Underlying Three.js renderer. Changes past this line are the caller's
   * responsibility.
   *
   * Viewer hosts the following; use the matching entry instead of the native object:
   * - `setPixelRatio()` → {@link ViewerRenderer.resolutionScale}
   * - `toneMapping` / `toneMappingExposure` → `viewer.postProcess.toneMapping`
   * - `setSize()` → {@link Viewer.resize} (also maintained by ResizeObserver)
   * - `setAnimationLoop()` → {@link Viewer.useDefaultRenderLoop}
   */
  get raw(): TelluxRenderer {
    return this.adapter.renderer
  }
}
