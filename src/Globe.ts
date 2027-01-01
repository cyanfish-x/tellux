import type { TilesRenderer } from '3d-tiles-renderer'
import type { Terrain } from './Terrain'
import type { TilesetManager } from './tiles/TilesetManager'
import type { GlobeTileLoadingOptions } from './types'
import { SurfaceMaterialSettings, clamp01 } from './scene/SurfaceSettings'

export let createGlobe: (
  manager: TilesetManager,
  onMaterialChange?: () => void,
  terrain?: Terrain
) => Globe

const DEFAULT_GLOBE_MATERIAL = {
  roughness: 1,
  metalness: 0,
  useRoughnessMap: false
} as const

/**
 * 裸球瓦片加载参数门面（`scene.globe.tileLoading`）。
 *
 * 与初始化配置 {@link GlobeTileLoadingOptions} 同构；修改后实时同步至裸球瓦片集，
 * 并在退出地形、替换主影像或重建裸球时保留用户配置。
 *
 * Base globe tile loading facade (`scene.globe.tileLoading`).
 *
 * Isomorphic with {@link GlobeTileLoadingOptions}. Updates are applied to the
 * base globe tileset and preserved across terrain clears, primary imagery
 * swaps, and base globe rebuilds.
 */
export class GlobeTileLoadingSettings {
  constructor(private readonly tilesetManager: TilesetManager) {}

  /**
   * 裸球瓦片目标屏幕空间误差，默认 `1`（与 `GeneratedSurfacePlugin` 默认行为一致）。
   *
   * Target screen-space error for base globe tiles. Defaults to `1`.
   */
  get errorTarget(): number {
    return this.tilesetManager.getGlobeTileLoading().errorTarget
  }

  set errorTarget(value: number) {
    if (!Number.isFinite(value) || value < 0) return
    if (this.tilesetManager.getGlobeTileLoading().errorTarget === value) return
    this.tilesetManager.setGlobeTileLoading({ errorTarget: value })
  }

  /**
   * 每个裸球瓦片合成影像纹理的画布分辨率，默认 `256`。
   *
   * Canvas resolution used to composite imagery textures for each base globe
   * tile. Defaults to `256`.
   */
  get imageryResolution(): number {
    return this.tilesetManager.getGlobeTileLoading().imageryResolution
  }

  set imageryResolution(value: number) {
    if (!Number.isFinite(value) || value < 1) return
    const next = Math.round(value)
    if (this.tilesetManager.getGlobeTileLoading().imageryResolution === next) return
    this.tilesetManager.setGlobeTileLoading({ imageryResolution: next })
  }

  /**
   * 是否允许影像插件拆分裸球瓦片以贴合影像瓦片边界，默认 `true`。
   *
   * Allows the imagery plugin to split base globe tiles so they better match
   * imagery tile boundaries. Defaults to `true`.
   */
  get enableTileSplitting(): boolean {
    return this.tilesetManager.getGlobeTileLoading().enableTileSplitting
  }

  set enableTileSplitting(value: boolean) {
    const next = Boolean(value)
    if (this.tilesetManager.getGlobeTileLoading().enableTileSplitting === next) return
    this.tilesetManager.setGlobeTileLoading({ enableTileSplitting: next })
  }
}

/**
 * 地球表面门面：裸球或当前地形，不含场景 3D Tiles。
 *
 * Globe surface facade: the base ellipsoid or current terrain, not scene 3D Tiles.
 */
export class Globe {
  static {
    createGlobe = (manager, onMaterialChange = () => {}, terrain) =>
      new Globe(manager, onMaterialChange, terrain)
  }

  private userShow = true
  private userOpacity = 1
  /**
   * 地球皮肤着色。不是 Three.js `Material`，没有 `color` / `map`。
   *
   * Globe skin shading. This is not a Three.js `Material` and has no
   * `color` / `map`.
   */
  readonly material: SurfaceMaterialSettings
  /**
   * 裸球瓦片加载参数。切换地形时地形使用自身配置；关闭地形、替换主影像或重建裸球时
   * 保留此处用户配置。
   *
   * Base globe tile loading options. Active terrain uses its own configuration;
   * these values are restored after clearing terrain, replacing the primary
   * imagery layer, or rebuilding the base globe.
   */
  readonly tileLoading: GlobeTileLoadingSettings
  /**
   * 唯一地形源门面（`scene.globe.terrain`）。
   *
   * Singleton terrain source facade (`scene.globe.terrain`).
   */
  readonly terrain: Terrain

  private constructor(
    private readonly tilesetManager: TilesetManager,
    onMaterialChange: () => void,
    terrain?: Terrain
  ) {
    this.material = new SurfaceMaterialSettings(
      { ...DEFAULT_GLOBE_MATERIAL },
      'auto',
      onMaterialChange
    )
    this.tileLoading = new GlobeTileLoadingSettings(tilesetManager)
    this.terrain = terrain as Terrain
    this.tilesetManager.applyGlobeShow(this.userShow)
    this.tilesetManager.applyGlobeOpacity(this.userOpacity)
  }

  /**
   * 地球表面是否显示。切换地形后仍保持该意图。
   *
   * 不要直接写 {@link Globe.raw}`.group.visible`：地形重建会覆盖该值。
   *
   * Whether the globe surface is shown. The intent survives terrain switches.
   *
   * Do not write {@link Globe.raw}`.group.visible` directly; terrain rebuilds
   * overwrite that field.
   */
  get show() {
    return this.userShow
  }

  set show(value: boolean) {
    if (this.userShow === value) return
    this.userShow = value
    this.tilesetManager.applyGlobeShow(value)
  }

  /**
   * 地球皮肤整体透明度，范围 `0` 到 `1`，默认 `1`。
   *
   * `opacity === 0` 仍加载瓦片且可拾取 / 采样，不等于 {@link Globe.show}` = false`。
   *
   * Globe skin opacity from `0` to `1`. Defaults to `1`.
   *
   * `opacity === 0` still loads tiles and remains pickable / sampleable; it is
   * not the same as {@link Globe.show}` = false`.
   */
  get opacity() {
    return this.userOpacity
  }

  set opacity(value: number) {
    const nextValue = clamp01(value, 1)
    if (this.userOpacity === nextValue) return
    this.userOpacity = nextValue
    this.tilesetManager.applyGlobeOpacity(nextValue)
  }

  /**
   * 当前地球椭球，用于经纬高换算。
   *
   * Active globe ellipsoid for cartographic conversion.
   */
  get ellipsoid() {
    return this.tilesetManager.tileset.ellipsoid
  }

  /**
   * 底层 3D Tiles renderer（启用地形时为地形，否则为裸球）。
   *
   * 托管属性：`group.visible` 请改用 {@link Globe.show}。直接改可见性会在
   * 切换地形后丢失，并与内部「有地形时隐藏裸球」规则互相覆盖。
   *
   * Underlying 3D Tiles renderer (terrain when enabled, otherwise the base globe).
   *
   * Hosted property: use {@link Globe.show} instead of `group.visible`. Writing
   * visibility on this object is lost after a terrain switch and fights the
   * internal rule that hides the base globe while terrain is present.
   */
  get raw(): TilesRenderer {
    return this.tilesetManager.tileset
  }
}

export type { GlobeTileLoadingOptions }
