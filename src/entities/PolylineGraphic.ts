import * as THREE from 'three'
import { Line2 } from 'three/addons/lines/Line2.js'
import { LineGeometry } from 'three/addons/lines/LineGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import type { ColorInput, PolylineOptions } from '../types'
import type { ResolveColor } from './invertToneMapping'

interface PolylineGraphicOptions {
  worldPositions: THREE.Vector3[]
  options: PolylineOptions
  resolveColor: ResolveColor
}

/**
 * 折线图形。用 Line2 + LineMaterial 渲染像素级恒定宽度的粗线。
 *
 * Polyline graphics. Renders constant-pixel-width lines with Line2 and
 * LineMaterial.
 */
export class PolylineGraphic {
  readonly object3D: Line2
  private readonly material: LineMaterial
  private readonly geometry: LineGeometry
  private readonly resolveColor: ResolveColor
  private readonly currentColor: THREE.Color
  private readonly localOrigin = new THREE.Vector3()
  private worldPositions: THREE.Vector3[]

  constructor({ worldPositions, options, resolveColor }: PolylineGraphicOptions) {
    const width = options.width ?? 2
    this.resolveColor = resolveColor
    this.currentColor = new THREE.Color(options.color ?? 0xffffff)
    this.worldPositions = clonePositions(worldPositions)
    this.geometry = new LineGeometry()

    this.material = new LineMaterial({
      color: this.resolveColor(this.currentColor),
      linewidth: width,
      worldUnits: false,
      transparent: true,
      opacity: options.opacity ?? 1,
      depthWrite: false,
      resolution: new THREE.Vector2(1, 1)
    })

    this.object3D = new Line2(this.geometry, this.material)
    this.object3D.matrixAutoUpdate = false
    this.applyPositions()
  }

  get color(): number {
    return this.currentColor.getHex()
  }

  get width(): number {
    return this.material.linewidth
  }

  get opacity(): number {
    return this.material.opacity
  }

  setPositions(worldPositions: THREE.Vector3[]) {
    this.worldPositions = clonePositions(worldPositions)
    this.applyPositions()
  }

  private applyPositions() {
    // 局部原点 RTC：把包围盒中心挂到 object3D.position，LineGeometry 仅存相对偏移，
    // 避免 6.37e6 米量级 ECEF 坐标直接落入 Float32 顶点缓冲导致近地抖动。
    computeOrigin(this.worldPositions, this.localOrigin)
    this.geometry.setPositions(toRelativeFlatArray(this.worldPositions, this.localOrigin))
    this.object3D.position.copy(this.localOrigin)
    this.object3D.updateMatrix()
    this.object3D.computeLineDistances()
  }

  setColor(color: ColorInput) {
    this.currentColor.set(color)
    this.material.color.copy(this.resolveColor(this.currentColor))
  }

  refreshColors() {
    this.material.color.copy(this.resolveColor(this.currentColor))
  }

  setWidth(width: number) {
    this.material.linewidth = width
  }

  setOpacity(opacity: number) {
    this.material.opacity = Math.max(0, Math.min(1, opacity))
  }

  syncResolution(width: number, height: number) {
    this.material.resolution.set(width, height)
  }

  forEachSegment(callback: (start: THREE.Vector3, end: THREE.Vector3) => void) {
    for (let i = 0; i < this.worldPositions.length - 1; i += 1) {
      callback(this.worldPositions[i], this.worldPositions[i + 1])
    }
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}

function clonePositions(positions: THREE.Vector3[]) {
  return positions.map((position) => position.clone())
}

function computeOrigin(positions: THREE.Vector3[], target: THREE.Vector3): THREE.Vector3 {
  if (positions.length === 0) return target.set(0, 0, 0)
  let minX = Infinity
  let minY = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxZ = -Infinity
  for (const p of positions) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.z < minZ) minZ = p.z
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
    if (p.z > maxZ) maxZ = p.z
  }
  return target.set(
    (minX + maxX) * 0.5,
    (minY + maxY) * 0.5,
    (minZ + maxZ) * 0.5
  )
}

function toRelativeFlatArray(positions: THREE.Vector3[], origin: THREE.Vector3): number[] {
  const flat: number[] = []
  for (const p of positions) {
    flat.push(p.x - origin.x, p.y - origin.y, p.z - origin.z)
  }
  return flat
}
