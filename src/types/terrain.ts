import type { Terrain } from '../Terrain'
import type { PointCloudShadingOptions } from './pointCloudShading'

/**
 * 裸球瓦片加载参数，用于调整裸球 LOD 和影像合成分辨率（与地形 {@link TerrainTileLoadingOptions} 同构）。
 *
 * Base globe tile loading options used to tune base globe LOD and imagery
 * compositing quality (isomorphic with {@link TerrainTileLoadingOptions}).
 */
export interface GlobeTileLoadingOptions {
  /**
   * 裸球瓦片目标屏幕空间误差，默认 `1`（与 `GeneratedSurfacePlugin` 默认行为一致）。
   *
   * 值越小越倾向加载更高层级瓦片，但会增加请求、解析和渲染成本。
   *
   * Target screen-space error for base globe tiles. Defaults to `1`.
   *
   * Lower values prefer higher-detail tiles, but increase request, parsing, and
   * rendering cost.
   */
  errorTarget?: number
  /**
   * 每个裸球瓦片合成影像纹理的画布分辨率，默认 `256`。
   *
   * 提高该值可改善影像贴到较大裸球瓦片时的清晰度，但会增加 GPU 内存和合成成本。
   *
   * Canvas resolution used to composite imagery textures for each base globe
   * tile. Defaults to `256`.
   *
   * Higher values can improve imagery clarity on larger base globe tiles, but
   * increase GPU memory and compositing cost.
   */
  imageryResolution?: number
  /**
   * 是否允许影像插件拆分裸球瓦片以贴合影像瓦片边界，默认 `true`。
   *
   * 开启后可提升影像边界和高层级贴图清晰度，但会生成额外虚拟瓦片。
   *
   * Allows the imagery plugin to split base globe tiles so they better match
   * imagery tile boundaries. Defaults to `true`.
   *
   * Enabling this can improve imagery boundary alignment and high-level texture
   * clarity, but creates additional virtual tiles.
   */
  enableTileSplitting?: boolean
}

/**
 * 地形瓦片加载参数，用于调整地形 LOD 和影像贴图质量。
 *
 * Terrain tile loading options used to tune terrain LOD and imagery texture quality.
 */
export interface TerrainTileLoadingOptions {
  /**
   * 地形瓦片目标屏幕空间误差，默认 `1`。
   *
   * 值越小越倾向加载更高层级瓦片，但会增加请求、解析和渲染成本。
   *
   * Target screen-space error for terrain tiles. Defaults to `1`.
   *
   * Lower values prefer higher-detail tiles, but increase request, parsing, and
   * rendering cost.
   */
  errorTarget?: number
  /**
   * 每个地形瓦片合成影像纹理的画布分辨率，默认 `256`。
   *
   * 提高该值可改善影像贴到较大地形瓦片时的清晰度，但会增加 GPU 内存和合成成本。
   *
   * Canvas resolution used to composite imagery textures for each terrain tile.
   * Defaults to `256`.
   *
   * Higher values can improve imagery clarity on larger terrain tiles, but
   * increase GPU memory and compositing cost.
   */
  imageryResolution?: number
  /**
   * 是否允许影像插件拆分地形瓦片以贴合影像瓦片边界，默认 `true`。
   *
   * 开启后可提升影像边界和高层级贴图清晰度，但会生成额外虚拟瓦片。
   *
   * Allows the imagery plugin to split terrain tiles so they better match imagery
   * tile boundaries. Defaults to `true`.
   *
   * Enabling this can improve imagery boundary alignment and high-level texture
   * clarity, but creates additional virtual tiles.
   */
  enableTileSplitting?: boolean
}

/**
 * Cesium quantized-mesh 地形通用渲染配置。
 *
 * Shared Cesium quantized-mesh terrain rendering options.
 */
export interface TerrainRenderOptions {
  /**
   * 地形瓦片加载参数。
   *
   * 用于调节地形 LOD、地形上的影像合成分辨率和影像瓦片拆分。
   *
   * Terrain tile loading options.
   *
   * Tunes terrain LOD, imagery compositing resolution on terrain, and imagery
   * tile splitting.
   */
  tileLoading?: TerrainTileLoadingOptions
  /**
   * 是否应用 3d-tiles-renderer 推荐的地形加载设置，默认 `true`。
   *
   * Applies the terrain loading settings recommended by 3d-tiles-renderer.
   * Defaults to `true`.
   */
  useRecommendedSettings?: boolean
  /**
   * 地形裙边长度（米）。不传时使用瓦片 geometric error。
   *
   * Terrain skirt length in meters. When omitted, the tile geometric error is used.
   */
  skirtLength?: number | null
  /**
   * 是否混合裙边法线以平滑瓦片边缘，默认 `true`。
   *
   * Blends skirt normals for smoother tile edges. Defaults to `true`.
   */
  smoothSkirtNormals?: boolean
  /**
   * 是否为地形网格生成法线，默认 `true`。
   *
   * Generates normals for terrain meshes. Defaults to `true`.
   */
  generateNormals?: boolean
  /**
   * 是否生成封闭实体网格，默认 `false`。
   *
   * Generates a solid closed mesh. Defaults to `false`.
   */
  solid?: boolean
}

/**
 * URL 形式的 Cesium quantized-mesh 地形配置，用于 {@link ViewerOptions.terrain}。
 *
 * URL-based Cesium quantized-mesh terrain options used by
 * {@link ViewerOptions.terrain}.
 */
export interface UrlTerrainOptions extends TerrainRenderOptions {
  /** 数据源类型。Data source type. */
  type: 'url'
  /**
   * 地形根 URL 或 `layer.json` URL。
   *
   * Terrain root URL or `layer.json` URL.
   */
  url: string
}

/**
 * Cesium Ion quantized-mesh 地形配置，用于 {@link ViewerOptions.terrain}。
 *
 * Cesium Ion quantized-mesh terrain options used by
 * {@link ViewerOptions.terrain}.
 */
export interface CesiumIonTerrainOptions extends TerrainRenderOptions {
  /** 数据源类型。Data source type. */
  type: 'cesium-ion'
  /** Cesium Ion 访问令牌。Cesium Ion access token. */
  apiToken: string
  /** Cesium Ion 地形资源 id。Cesium Ion terrain asset id. */
  assetId: string | number
  /** 是否自动刷新 Cesium Ion endpoint 授权，默认 `true`。Refreshes Cesium Ion endpoint authorization automatically. Defaults to `true`. */
  autoRefreshToken?: boolean
}

/**
 * 天地图 swdx elv_c 高程地形配置，用于 {@link ViewerOptions.terrain}。
 *
 * Tianditu swdx `elv_c` heightmap terrain options used by
 * {@link ViewerOptions.terrain}.
 */
export interface TiandituTerrainOptions extends TerrainRenderOptions {
  /** 数据源类型。Data source type. */
  type: 'tianditu'
  /**
   * 天地图 API 令牌（`tk`）。
   *
   * 传单个 key 时行为与旧版一致；传数组时，Tellux 会按瓦片坐标确定性
   * 分片到不同 key 上做负载均衡，避免单 key 额度被快速耗尽。同一瓦片
   * 始终命中同一 key，不会破坏浏览器缓存。
   *
   * Tianditu API token (`tk`).
   *
   * A single key keeps the legacy behavior. When an array is provided, Tellux
   * shards deterministically by tile coordinates across the keys for load
   * balancing, so a single key's quota is not exhausted quickly. The same tile
   * always resolves to the same key, preserving browser caching.
   */
  apiToken: string | string[]
  /**
   * swdx 服务 URL 列表（多子域负载均衡）。
   *
   * 不传时使用 `t0`–`t7` 默认地址。
   *
   * swdx service URLs for subdomain load balancing.
   *
   * When omitted, Tellux uses the default `t0`–`t7` endpoints.
   */
  urls?: string[]
  /**
   * 子域编号，默认 `['0',…,'7']`。
   *
   * Subdomain ids. Defaults to `['0',…,'7']`.
   */
  subdomains?: string[]
  /**
   * 开始请求真实 elv_c 数据的层级，默认 `5`。
   *
   * First level that requests real `elv_c` tiles. Defaults to `5`.
   */
  topLevel?: number
  /**
   * 停止继续细分的层级（不含），默认 `12`。
   *
   * Level at which refinement stops (exclusive). Defaults to `12`.
   */
  bottomLevel?: number
}

/**
 * Viewer 支持的地形配置。
 *
 * Terrain options supported by Viewer.
 */
export type TerrainOptions = UrlTerrainOptions | CesiumIonTerrainOptions | TiandituTerrainOptions

/**
 * 场景 3D Tiles 图层瓦片加载参数，用于调整 LOD 和细化策略。
 *
 * Scene 3D Tiles layer loading options used to tune LOD and refinement behavior.
 */
export interface Scene3DTileLoadingOptions {
  /**
   * 3D Tiles 目标屏幕空间误差（像素），默认 `16`。
   *
   * 值越小越倾向加载更高层级瓦片，但会增加请求、解析和渲染成本。
   *
   * Target screen-space error for 3D Tiles in pixels. Defaults to `16`.
   *
   * Lower values prefer higher-detail tiles, but increase request, parsing, and
   * rendering cost.
   */
  errorTarget?: number
  /**
   * 是否在细化某个瓦片时一并加载其兄弟瓦片，默认 `true`。
   *
   * 开启后可减少相机移动时的空洞，但会增加并发下载量。
   *
   * Whether to load sibling tiles while refining a tile. Defaults to `true`.
   *
   * Enabling this can reduce holes while the camera moves, but increases
   * concurrent downloads.
   */
  loadSiblings?: boolean
}

/**
 * 3D Tiles 图层渲染选项。
 *
 * Rendering options shared by 3D Tiles layers.
 */
export interface ThreeDTilesRenderOptions {
  /**
   * 3D Tiles 材质模式。默认根据 Viewer 大气光照模式自动选择：`post-process` 使用 unlit，`light-source` 使用 standard。
   *
   * `unlit` 会把瓦片网格转换为不受 Three.js 光源影响的材质，适合把瓦片颜色作为 Takram 后处理光照的 albedo 输入。
   *
   * 3D Tiles material mode. By default, this follows the Viewer atmosphere
   * lighting mode: `post-process` uses unlit materials, while `light-source`
   * uses standard materials.
   *
   * `unlit` converts tile meshes to materials unaffected by Three.js light
   * sources, suitable for using tile colors as albedo input for Takram
   * post-process lighting.
   */
  materialMode?: 'unlit'
  /**
   * 是否为当前 3D Tiles 图层重新生成折痕法线，默认 `false`。
   *
   * 该处理适合摄影测量等法线缺失或不稳定的瓦片，可改善基于 NormalPass 的后处理光照边缘，但会增加瓦片加载时的 CPU 和内存成本。
   *
   * Regenerates creased normals for this 3D Tiles layer. Defaults to `false`.
   *
   * This is useful for photogrammetry tiles with missing or unstable normals and
   * can improve NormalPass-based post-process lighting edges, but adds CPU and
   * memory cost while tiles load.
   */
  creasedNormals?: boolean
  /**
   * 点云着色（Cesium 形字段）。默认关闭 attenuation / EDL；示例中可显式打开。
   *
   * Point-cloud shading (Cesium-shaped fields). Attenuation and EDL default off;
   * examples may enable them explicitly.
   */
  pointCloudShading?: PointCloudShadingOptions
  /**
   * 3D Tiles 瓦片加载参数。
   *
   * 用于调节场景 3D Tiles 图层的 LOD 和细化策略。
   *
   * 3D Tiles tile loading options.
   *
   * Tunes LOD and refinement behavior for scene 3D Tiles layers.
   */
  tileLoading?: Scene3DTileLoadingOptions
}

export interface Url3DTilesetOptions {
  /** 数据源类型。Data source type. */
  type: 'url'
  /**
   * `tileset.json` 的 URL。
   *
   * URL of the `tileset.json`.
   */
  url: string
}

/**
 * 通过 Cesium Ion 资源加载 3D Tiles 的数据源。
 *
 * Cesium Ion data source for loading 3D Tiles.
 */
export interface CesiumIon3DTilesetOptions {
  /** 数据源类型。Data source type. */
  type: 'cesium-ion'
  /** Cesium Ion 访问令牌。Cesium Ion access token. */
  apiToken: string
  /** Cesium Ion 3D Tiles 资源 id。Cesium Ion 3D Tiles asset id. */
  assetId: string | number
  /** 是否自动刷新 Cesium Ion endpoint 授权，默认 `true`。Refreshes Cesium Ion endpoint authorization automatically. Defaults to `true`. */
  autoRefreshToken?: boolean
}

/**
 * Viewer 支持的 3D Tiles 加载配置。
 *
 * 带图层级属性（id / show）的资源使用 `{ source }` 两层结构，与影像 overlay 对齐。
 * 3D Tiles 会作为独立场景数据加载，不参与影像 overlay 管线。
 *
 * 3D Tiles loading options supported by Viewer.
 *
 * Layer-level resources use a `{ source }` envelope, matching imagery overlays.
 * 3D Tiles are loaded as independent scene data and do not participate in the
 * imagery overlay pipeline.
 */
export interface Load3DTilesetOptions extends ThreeDTilesRenderOptions {
  /**
   * 图层 id。不传时 Tellux 会自动生成。
   *
   * Layer id. Tellux generates one when omitted.
   */
  id?: string
  /**
   * 图层是否显示，默认 `true`。与句柄 {@link TilesetLayer.show} 同构。
   *
   * Whether the layer is shown. Defaults to `true`. Isomorphic with
   * {@link TilesetLayer.show}.
   */
  show?: boolean
  /**
   * 图层数据源。
   *
   * Layer data source.
   */
  source: Url3DTilesetOptions | CesiumIon3DTilesetOptions
}

/**
 * 地形加载状态事件（`loadstart` / `loadend`）。
 *
 * 流式地形会在相机移动时持续细化瓦片，因此 `loadend` 表示**当前视角**的瓦片队列已空闲。
 *
 * Terrain loading state event (`loadstart` / `loadend`).
 *
 * Streamed terrain keeps refining tiles as the camera moves, so `loadend`
 * indicates the **current view's** tile queue is idle.
 */
export interface TerrainLoadEvent {
  /** 事件类型。Event type. */
  readonly type: 'loadstart' | 'loadend'
  /** 触发事件的地形门面实例。Terrain facade that emitted the event. */
  readonly terrain: Terrain
  /** 事件触发时的加载进度，范围 `[0, 1]`。Loading progress in `[0, 1]` when emitted. */
  readonly loadProgress: number
}

/**
 * 地形加载错误事件（`loaderror`）。
 *
 * Terrain loading error event (`loaderror`).
 */
export interface TerrainLoadErrorEvent {
  /** 事件类型。Event type. */
  readonly type: 'loaderror'
  /** 触发事件的地形门面实例。Terrain facade that emitted the event. */
  readonly terrain: Terrain
  /** 加载错误对象。Error object describing the failure. */
  readonly error: Error
  /** 失败的资源 URL。URL that failed to load. */
  readonly url: string
  /** 是否为根元数据加载失败。Whether the failure occurred while loading root metadata. */
  readonly isRoot: boolean
}

/**
 * 地形门面事件映射。
 *
 * Event map supported by {@link Terrain}.
 */
export interface TerrainEventMap {
  loadstart: TerrainLoadEvent
  loadend: TerrainLoadEvent
  loaderror: TerrainLoadErrorEvent
}

/**
 * 地形门面事件监听函数。
 *
 * Event listener for {@link Terrain}.
 */
export type TerrainEventListener<T extends keyof TerrainEventMap> = (event: TerrainEventMap[T]) => void
