import type { TilesRenderer } from '3d-tiles-renderer'
import type { LoadableStatus, StreamingWaitOptions } from '../lifecycle/ResourceLifecycle'
import type { PointCloudShading } from '../tiles/PointCloudShading'

/**
 * 已加载 3D Tiles 图层的控制句柄。
 *
 * Handle for a loaded 3D Tiles layer.
 */
export interface TilesetLayer {
  /** 图层 id。Layer id. */
  readonly id: string
  /** 底层 3D Tiles renderer。Underlying 3D Tiles renderer. */
  readonly tileset: TilesRenderer
  /**
   * 点云着色（Cesium 形 API）。非点云图层修改通常无可见效果。
   *
   * Point-cloud shading (Cesium-shaped API). Changes usually have no visible
   * effect on non-point-cloud layers.
   */
  readonly pointCloudShading: PointCloudShading
  /** 根 tileset.json 加载完成的 Promise；失败或加载中移除时拒绝。Promise settling when root metadata finishes loading. */
  readonly ready: Promise<TilesetLayer>
  /** 当前根加载状态。Current root load status. */
  readonly status: LoadableStatus
  /** 根加载失败时的原始错误；未失败时为 `null`。Original root load error, or `null` when not failed. */
  readonly error: Error | null
  /** 是否已被移除。Whether the layer has been removed. */
  readonly removed: boolean
  /** 当前视角瓦片队列是否仍在加载。Whether the current view tile queue is still loading. */
  readonly isLoading: boolean
  /**
   * 等待当前加载周期收敛；可通过 `signal` 仅取消本次等待。
   *
   * Waits for the current loading cycle to settle. Passing `signal` cancels
   * only this wait call.
   */
  whenLoaded(options?: StreamingWaitOptions): Promise<void>
  /** 是否显示该图层。Whether the layer is visible. */
  show: boolean
  /**
   * 从 Viewer 中移除该图层并释放资源。首次移除返回 `true`，重复或失效返回 `false`。
   *
   * Removes the layer from Viewer and releases its resources. Returns `true`
   * on first removal and `false` thereafter.
   */
  remove(): boolean
}
