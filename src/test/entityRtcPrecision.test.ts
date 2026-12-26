import * as THREE from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { PointGraphic } from '../entities/PointGraphic'
import { PolylineGraphic } from '../entities/PolylineGraphic'

import type { ResolveColor } from '../entities/invertToneMapping'

const identityResolveColor: ResolveColor = (input) => new THREE.Color(input ?? 0xffffff)

beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        beginPath: vi.fn(),
        arc: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        fillStyle: ''
      })
    })
  })
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('PointGraphic Object-Origin RTC precision', () => {
  it('stores Float64 ECEF coordinates on object3D.position and keeps geometry at local origin', () => {
    const ecef = new THREE.Vector3(6_378_137.123456, -2_123_456.789012, 3_456_789.345678)
    const point = new PointGraphic({
      position: ecef,
      options: { pixelSize: 10, outline: { width: 2, color: 0x000000 } },
      resolveColor: identityResolveColor
    })

    // 确认几何顶点缓冲区固定为 (0, 0, 0)，不直接写入大坐标
    point.object3D.traverse((child) => {
      if (!(child instanceof THREE.Points)) return
      const attr = child.geometry.getAttribute('position') as THREE.BufferAttribute
      expect(attr.getX(0)).toBe(0)
      expect(attr.getY(0)).toBe(0)
      expect(attr.getZ(0)).toBe(0)
    })

    // object3D.position 与 matrix 平移分量完整保留 Float64 精度
    expect(point.object3D.position.x).toBe(ecef.x)
    expect(point.object3D.position.y).toBe(ecef.y)
    expect(point.object3D.position.z).toBe(ecef.z)
    const matrixPos = new THREE.Vector3().setFromMatrixPosition(point.object3D.matrix)
    expect(matrixPos.x).toBe(ecef.x)
    expect(matrixPos.y).toBe(ecef.y)
    expect(matrixPos.z).toBe(ecef.z)

    // copyPosition 返回精确 Float64 坐标，不受 Float32 ~0.5m 量化影响
    const copied = point.copyPosition(new THREE.Vector3())
    expect(copied.x).toBe(ecef.x)
    expect(copied.y).toBe(ecef.y)
    expect(copied.z).toBe(ecef.z)

    // 近地视角（距点 20m）下 CPU Float64 modelViewMatrix 对消大坐标
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000)
    camera.position.set(ecef.x, ecef.y, ecef.z + 20)
    camera.lookAt(ecef)
    camera.updateMatrixWorld(true)
    point.object3D.updateMatrixWorld(true)

    const modelViewMatrix = new THREE.Matrix4().multiplyMatrices(
      camera.matrixWorldInverse,
      point.object3D.matrixWorld
    )
    const viewPos = new THREE.Vector3(0, 0, 0).applyMatrix4(modelViewMatrix)
    expect(viewPos.x).toBeCloseTo(0, 6)
    expect(viewPos.y).toBeCloseTo(0, 6)
    expect(viewPos.z).toBeCloseTo(-20, 6)

    // 动态更新位置后同步 object3D.position / matrix / copyPosition，几何仍保持 (0, 0, 0)
    const nextEcef = new THREE.Vector3(6_378_140.987654, -2_123_450.111222, 3_456_795.555666)
    point.setPosition(nextEcef)
    expect(point.object3D.position.x).toBe(nextEcef.x)
    expect(point.object3D.position.y).toBe(nextEcef.y)
    expect(point.object3D.position.z).toBe(nextEcef.z)
    expect(point.copyPosition(new THREE.Vector3())).toEqual(nextEcef)
    const updatedMatrixPos = new THREE.Vector3().setFromMatrixPosition(point.object3D.matrix)
    expect(updatedMatrixPos).toEqual(nextEcef)

    point.dispose()
  })
})

describe('PolylineGraphic Object-Origin RTC precision', () => {
  it('anchors object3D.position to bounding-box center and stores relative offsets in LineGeometry', () => {
    const baseX = 6_378_137.123456
    const baseY = -2_123_456.789012
    const baseZ = 3_456_789.345678
    const worldPositions = [
      new THREE.Vector3(baseX, baseY, baseZ),
      new THREE.Vector3(baseX + 12.345, baseY - 4.567, baseZ + 8.901),
      new THREE.Vector3(baseX + 40.25, baseY + 15.75, baseZ - 6.125)
    ]

    const polyline = new PolylineGraphic({
      worldPositions,
      options: { positions: [], width: 3 },
      resolveColor: identityResolveColor
    })

    // 包围盒中心锚定在 object3D.position 与 matrix 上
    const expectedOrigin = new THREE.Vector3(
      (baseX + (baseX + 40.25)) * 0.5,
      ((baseY - 4.567) + (baseY + 15.75)) * 0.5,
      ((baseZ - 6.125) + (baseZ + 8.901)) * 0.5
    )
    expect(polyline.object3D.position.distanceTo(expectedOrigin)).toBeLessThan(1e-9)
    const matrixPos = new THREE.Vector3().setFromMatrixPosition(polyline.object3D.matrix)
    expect(matrixPos.distanceTo(expectedOrigin)).toBeLessThan(1e-9)

    // LineGeometry 仅存储小量级相对偏移，还原后亚毫米级精确（远优于 ECEF Float32 的 ~0.5m 量化误差）
    const startAttr = polyline.object3D.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
    const endAttr = polyline.object3D.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute
    expect(startAttr.count).toBe(2)

    for (let i = 0; i < 2; i += 1) {
      const localStart = new THREE.Vector3(startAttr.getX(i), startAttr.getY(i), startAttr.getZ(i))
      const localEnd = new THREE.Vector3(endAttr.getX(i), endAttr.getY(i), endAttr.getZ(i))
      expect(localStart.length()).toBeLessThan(50)
      expect(localEnd.length()).toBeLessThan(50)

      const reconstructedStart = localStart.clone().add(polyline.object3D.position)
      const reconstructedEnd = localEnd.clone().add(polyline.object3D.position)
      expect(reconstructedStart.distanceTo(worldPositions[i])).toBeLessThan(1e-4)
      expect(reconstructedEnd.distanceTo(worldPositions[i + 1])).toBeLessThan(1e-4)
    }

    // forEachSegment 仍返回原始 Float64 世界坐标供 EntityPicker 拾取
    const segments: Array<[THREE.Vector3, THREE.Vector3]> = []
    polyline.forEachSegment((start, end) => segments.push([start.clone(), end.clone()]))
    expect(segments).toHaveLength(2)
    expect(segments[0][0]).toEqual(worldPositions[0])
    expect(segments[0][1]).toEqual(worldPositions[1])
    expect(segments[1][1]).toEqual(worldPositions[2])

    // 动态更新顶点后同步新原点、矩阵与局部偏移
    const nextPositions = [
      new THREE.Vector3(-4_000_000.25, 3_500_000.75, 1_200_000.125),
      new THREE.Vector3(-4_000_010.25, 3_500_005.75, 1_200_002.125)
    ]
    polyline.setPositions(nextPositions)
    const nextOrigin = new THREE.Vector3(-4_000_005.25, 3_500_003.25, 1_200_001.125)
    expect(polyline.object3D.position.distanceTo(nextOrigin)).toBeLessThan(1e-9)
    expect(new THREE.Vector3().setFromMatrixPosition(polyline.object3D.matrix).distanceTo(nextOrigin)).toBeLessThan(1e-9)

    const nextStartAttr = polyline.object3D.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute
    const nextEndAttr = polyline.object3D.geometry.getAttribute('instanceEnd') as THREE.InterleavedBufferAttribute
    const nextStartWorld = new THREE.Vector3(nextStartAttr.getX(0), nextStartAttr.getY(0), nextStartAttr.getZ(0))
      .add(polyline.object3D.position)
    const nextEndWorld = new THREE.Vector3(nextEndAttr.getX(0), nextEndAttr.getY(0), nextEndAttr.getZ(0))
      .add(polyline.object3D.position)
    expect(nextStartWorld.distanceTo(nextPositions[0])).toBeLessThan(1e-4)
    expect(nextEndWorld.distanceTo(nextPositions[1])).toBeLessThan(1e-4)

    polyline.dispose()
  })
})
