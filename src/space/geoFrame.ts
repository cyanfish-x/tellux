import type { Ellipsoid } from '3d-tiles-renderer'
import { Matrix4, Vector3, type Vector3Like } from 'three'
import { CAMERA_FRAME, DEG2RAD, RAD2DEG } from '../constants'
import { readLonLatHeight } from '../lonlat'
import type { LonLatHeight, LonLatHeightLike } from '../types/spatial'

const MIN_ABS_SCALE = 1e-12

/**
 * 锚点缩放输入：标量、`[x, y, z]` 元组或 `{ x, y, z }` 对象。
 *
 * Scale input for a geographic frame: scalar, `[x, y, z]` tuple, or `{ x, y, z }` object.
 */
export type GeoFrameScaleInput = number | readonly [number, number, number] | Vector3Like

/**
 * 地理参考框架构造参数（右手系，零姿态 `+X` 东、`+Y` 上、`-Z` 北）。
 *
 * Parameters describing a geographic reference frame (right-handed; at zero
 * attitude `+X` is East, `+Y` is Up, `-Z` is North).
 */
export interface GeoFrameParams {
  /** 经纬高位置（度 / 米）。 Geographic position (degrees / meters). */
  position: LonLatHeightLike
  /** 航向角（度），从正北顺时针为正。 Heading in degrees, clockwise from north. */
  heading?: number
  /** 俯仰角（度），抬头为正。 Pitch in degrees, nose up is positive. */
  pitch?: number
  /** 横滚角（度），右倾为正。 Roll in degrees, right wing down is positive. */
  roll?: number
  /** 局部到世界的缩放，默认 `1`（一单位一米）。 Scale from local to world units, defaults to `1` (1 unit = 1 m). */
  scale?: GeoFrameScaleInput
}

const _scaleScratch = new Vector3()
const _inverseScratch = new Matrix4()
const _worldPointScratch = new Vector3()
const _cartographicScratch = { lat: 0, lon: 0, height: 0 }

function validateScaleComponent(value: number, axis: 'x' | 'y' | 'z'): number {
  if (!Number.isFinite(value) || Math.abs(value) <= MIN_ABS_SCALE) {
    throw new RangeError(
      `Tellux: Anchor scale.${axis} must be finite and have |scale| > ${MIN_ABS_SCALE}, received ${value}.`
    )
  }
  return value
}

/**
 * 规范化并校验缩放输入为 `Vector3`。任一分量非有限数或 `|s| <= 1e-12` 时抛出 `RangeError`。
 *
 * Normalizes and validates a scale input into a `Vector3`. Throws `RangeError`
 * when any component is non-finite or satisfies `|s| <= 1e-12`.
 */
export function normalizeScale(
  scale: GeoFrameScaleInput = 1,
  target: Vector3 = new Vector3()
): Vector3 {
  let x: number
  let y: number
  let z: number

  if (typeof scale === 'number') {
    x = scale
    y = scale
    z = scale
  } else if (Array.isArray(scale)) {
    if (scale.length !== 3) {
      throw new RangeError(`Tellux: Anchor scale tuple must have length 3, received ${scale.length}.`)
    }
    x = scale[0]
    y = scale[1]
    z = scale[2]
  } else {
    const vectorScale = scale as Vector3Like
    x = vectorScale.x
    y = vectorScale.y
    z = vectorScale.z
  }

  return target.set(
    validateScaleComponent(x, 'x'),
    validateScaleComponent(y, 'y'),
    validateScaleComponent(z, 'z')
  )
}

/**
 * 基于椭球体构造地理局部框架的世界矩阵。
 * 复用 `ellipsoid.getObjectFrame(..., CAMERA_FRAME)`（`CAMERA_FRAME = 1`），
 * 约定右手系零姿态 `+X` 东、`+Y` 上、`-Z` 北，再后乘局部缩放。
 *
 * Builds the world matrix of a geographic local frame on the given ellipsoid.
 * Reuses `ellipsoid.getObjectFrame(..., CAMERA_FRAME)` (`CAMERA_FRAME = 1`)
 * with right-handed zero-attitude axes (`+X` East, `+Y` Up, `-Z` North), then
 * applies local scale.
 */
export function buildGeoFrameMatrix(
  ellipsoid: Ellipsoid,
  params: GeoFrameParams,
  target: Matrix4 = new Matrix4()
): Matrix4 {
  const position = readLonLatHeight(params.position)
  const scale = normalizeScale(params.scale, _scaleScratch)
  const headingRad = (params.heading ?? 0) * DEG2RAD
  const pitchRad = (params.pitch ?? 0) * DEG2RAD
  const rollRad = (params.roll ?? 0) * DEG2RAD

  ellipsoid.getObjectFrame(
    position.latitude * DEG2RAD,
    position.longitude * DEG2RAD,
    position.height,
    headingRad,
    pitchRad,
    rollRad,
    target,
    CAMERA_FRAME
  )
  target.scale(scale)
  return target
}

/**
 * 计算地理框架矩阵的逆矩阵。若矩阵不可逆（行列式非有限或绝对值不大于 0）则抛出 `RangeError`。
 *
 * Computes the inverse of a geographic frame matrix. Throws `RangeError` if the
 * matrix is singular (non-finite determinant or `|det| <= 0`).
 */
export function invertGeoFrameMatrix(
  matrix: Matrix4,
  target: Matrix4 = new Matrix4()
): Matrix4 {
  const det = matrix.determinant()
  if (!Number.isFinite(det) || Math.abs(det) <= 0) {
    throw new RangeError('Tellux: Geo frame matrix is singular and cannot be inverted.')
  }
  return target.copy(matrix).invert()
}

/**
 * 将局部坐标点转换到 ECEF 世界坐标。
 *
 * Transforms a local-frame point into ECEF world coordinates.
 */
export function localToWorldPoint(
  worldMatrix: Matrix4,
  point: Vector3Like,
  target: Vector3 = new Vector3()
): Vector3 {
  return target.set(point.x, point.y, point.z).applyMatrix4(worldMatrix)
}

/**
 * 将 ECEF 世界坐标点转换到局部框架坐标（会校验框架矩阵可逆）。
 *
 * Transforms an ECEF world-space point into local-frame coordinates (validates
 * that the frame matrix is invertible).
 */
export function worldToLocalPoint(
  worldMatrix: Matrix4,
  point: Vector3Like,
  target: Vector3 = new Vector3()
): Vector3 {
  const inverse = invertGeoFrameMatrix(worldMatrix, _inverseScratch)
  return target.set(point.x, point.y, point.z).applyMatrix4(inverse)
}

/**
 * 将经纬高地理坐标转换到局部框架坐标。
 *
 * Transforms a geographic coordinate (`LonLatHeightLike`) into local-frame coordinates.
 */
export function geoToLocalPoint(
  ellipsoid: Ellipsoid,
  worldMatrix: Matrix4,
  coord: LonLatHeightLike,
  target: Vector3 = new Vector3()
): Vector3 {
  const { longitude, latitude, height } = readLonLatHeight(coord)
  ellipsoid.getCartographicToPosition(
    latitude * DEG2RAD,
    longitude * DEG2RAD,
    height,
    _worldPointScratch
  )
  return worldToLocalPoint(worldMatrix, _worldPointScratch, target)
}

/**
 * 将局部框架坐标点转换为经纬高地理坐标（度 / 米）。
 *
 * Transforms a local-frame point into geographic coordinates (degrees / meters).
 */
export function localToGeoPoint(
  ellipsoid: Ellipsoid,
  worldMatrix: Matrix4,
  point: Vector3Like
): LonLatHeight {
  localToWorldPoint(worldMatrix, point, _worldPointScratch)
  const cartographic = ellipsoid.getPositionToCartographic(
    _worldPointScratch,
    _cartographicScratch
  )
  return {
    longitude: cartographic.lon * RAD2DEG,
    latitude: cartographic.lat * RAD2DEG,
    height: cartographic.height
  }
}
