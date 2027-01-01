import type { Ellipsoid } from '3d-tiles-renderer'
import { Matrix4, Vector3 } from 'three'
import { DEG2RAD, RAD2DEG } from '../constants'
import { readLonLatHeight } from '../lonlat'
import type {
  CartographicFrameOptions,
  LonLatHeight,
  LonLatHeightLike,
  ScreenPosition
} from '../types/spatial'
import { buildGeoFrameMatrix } from './geoFrame'

/**
 * 局部坐标框架选项。
 *
 * Options describing a local geographic reference frame.
 */
export type FrameOptions = CartographicFrameOptions

/**
 * {@link Coordinates} 门面的内部宿主绑定。
 *
 * Internal host bindings for the {@link Coordinates} facade.
 */
export interface CoordinatesBindings {
  /** 获取当前活跃地球椭球体。Returns the active globe ellipsoid. */
  getEllipsoid: () => Ellipsoid
  /** 将世界坐标投影到屏幕像素坐标。Projects a world position to screen pixel coordinates. */
  worldToScreen: (point: Vector3) => ScreenPosition | null
  /** 将地理坐标投影到屏幕像素坐标。Projects a geographic position to screen pixel coordinates. */
  geoToScreen: (point: LonLatHeightLike) => ScreenPosition | null
}

/** 包内工厂，用于创建 {@link Coordinates} 实例。Package-internal factory for {@link Coordinates}. */
export let createCoordinates: (bindings: CoordinatesBindings) => Coordinates

const _cartographicScratch = { lat: 0, lon: 0, height: 0 }

/**
 * 全局空间坐标转换门面。
 *
 * 约定经度在前、纬度在后（度），高度为椭球高（米），世界坐标为 ECEF（米）。
 * 局部框架遵循右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北。
 *
 * Global spatial coordinate conversion facade.
 *
 * Uses longitude-first degrees and ellipsoid height in meters; world coordinates
 * are ECEF meters. Local frames use a right-handed basis where zero attitude
 * aligns `+X` East, `+Y` Up, and `-Z` North.
 */
export class Coordinates {
  static {
    createCoordinates = (bindings) => new Coordinates(bindings)
  }

  private constructor(private readonly bindings: CoordinatesBindings) {}

  /**
   * 将经纬高地理坐标转换为 ECEF 世界坐标（米）。
   *
   * 高度必填（不会补 `0`）。传入 `out` 时写入并返回同一个 `THREE.Vector3` 对象。
   *
   * Converts geographic coordinates (`LonLatHeightLike`) into ECEF world
   * coordinates (meters).
   *
   * Height is required and never defaults to `0`. When `out` is provided, writes
   * into and returns the exact same `THREE.Vector3` instance.
   */
  geoToWorld(p: LonLatHeightLike, out: Vector3 = new Vector3()): Vector3 {
    const geo = readLonLatHeight(p)
    const ellipsoid = this.bindings.getEllipsoid()
    ellipsoid.getCartographicToPosition(
      geo.latitude * DEG2RAD,
      geo.longitude * DEG2RAD,
      geo.height,
      out
    )
    return out
  }

  /**
   * 将 ECEF 世界坐标（米）转换为经纬高地理坐标（度 / 米）。
   *
   * Converts an ECEF world coordinate (meters) into geographic coordinates
   * (`LonLatHeight` in degrees / meters).
   */
  worldToGeo(p: Vector3): LonLatHeight {
    const ellipsoid = this.bindings.getEllipsoid()
    const cartographic = ellipsoid.getPositionToCartographic(p, _cartographicScratch)
    return {
      longitude: cartographic.lon * RAD2DEG,
      latitude: cartographic.lat * RAD2DEG,
      height: cartographic.height
    }
  }

  /**
   * 将经纬高地理坐标投影到 canvas 左上角为原点的 CSS 像素坐标。
   *
   * 高度必填。无有效视口、点在相机背后或超出视锥时返回 `null`。默认不做遮挡检测。
   *
   * Projects geographic coordinates (`LonLatHeightLike`) to CSS pixel
   * coordinates relative to the top-left corner of the canvas.
   *
   * Height is required. Returns `null` when the viewport is invalid, the point
   * is behind the camera, or it lies outside the view frustum. Does not perform
   * occlusion checks.
   */
  geoToScreen(p: LonLatHeightLike): ScreenPosition | null {
    readLonLatHeight(p)
    return this.bindings.geoToScreen(p)
  }

  /**
   * 将 ECEF 世界坐标投影到 canvas 左上角为原点的 CSS 像素坐标。
   *
   * 无有效视口、点在相机背后或超出视锥时返回 `null`。默认不做遮挡检测。
   *
   * Projects an ECEF world position to CSS pixel coordinates relative to the
   * top-left corner of the canvas.
   *
   * Returns `null` when the viewport is invalid, the point is behind the camera,
   * or it lies outside the view frustum. Does not perform occlusion checks.
   */
  worldToScreen(p: Vector3): ScreenPosition | null {
    return this.bindings.worldToScreen(p)
  }

  /**
   * 计算给定地理位置的局部到世界（ECEF）变换矩阵。
   *
   * 采用右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北，航向角从正北顺时针为正。
   * 高度必填；传入 `out` 时写入并返回同一个 `THREE.Matrix4` 对象。
   *
   * Computes the local-to-world (ECEF) transform matrix at a geographic position.
   *
   * Uses a right-handed basis where zero attitude aligns `+X` East, `+Y` Up,
   * and `-Z` North, with heading positive clockwise from north. Height is
   * required. When `out` is provided, writes into and returns the exact same
   * `THREE.Matrix4` instance.
   */
  getLocalToWorldMatrix(
    p: LonLatHeightLike,
    frame: FrameOptions = {},
    out: Matrix4 = new Matrix4()
  ): Matrix4 {
    const ellipsoid = this.bindings.getEllipsoid()
    return buildGeoFrameMatrix(
      ellipsoid,
      {
        position: p,
        heading: frame.heading,
        pitch: frame.pitch,
        roll: frame.roll
      },
      out
    )
  }
}
