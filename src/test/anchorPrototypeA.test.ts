import { WGS84_ELLIPSOID } from '3d-tiles-renderer'
import { BoxGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { CAMERA_FRAME, DEG2RAD } from '../constants'

const OBJECT_FRAME = 2
import {
  LOCAL_LIGHTING_LAYER,
  LocalLightingRegistry,
  setObjectLocalLighting
} from '../rendering/localLighting'
import { Anchor } from '../space/Anchor'
import { AnchorManager } from '../space/AnchorManager'
import {
  buildGeoFrameMatrix,
  invertGeoFrameMatrix,
  normalizeScale
} from '../space/geoFrame'

const TEST_SITES = [
  { name: 'equator', position: { longitude: 0, latitude: 0, height: 0 } },
  { name: 'mid-latitude', position: { longitude: 116.391, latitude: 39.907, height: 50 } },
  { name: 'near-polar', position: { longitude: 0, latitude: 89.9, height: 100 } }
] as const

describe('Anchor Prototype A - GeoFrame math', () => {
  it.each(TEST_SITES)(
    'aligns zero-attitude axes (+X east, +Y up, -Z north) and sub-meter spacing at $name',
    ({ position }) => {
      const manager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
      const anchor = manager.add({ position })

      const eastAxis = new Vector3()
      const northAxis = new Vector3()
      const upAxis = new Vector3()
      WGS84_ELLIPSOID.getEastNorthUpAxes(
        position.latitude * DEG2RAD,
        position.longitude * DEG2RAD,
        eastAxis,
        northAxis,
        upAxis
      )

      const originWorld = anchor.localToWorld(new Vector3(0, 0, 0))
      const eastWorld = anchor.localToWorld(new Vector3(100, 0, 0))
      const northWorld = anchor.localToWorld(new Vector3(0, 0, -50))
      const upWorld = anchor.localToWorld(new Vector3(0, 25, 0))

      const eastDelta = eastWorld.clone().sub(originWorld)
      const northDelta = northWorld.clone().sub(originWorld)
      const upDelta = upWorld.clone().sub(originWorld)

      expect(eastDelta.length()).toBeCloseTo(100, 6)
      expect(northDelta.length()).toBeCloseTo(50, 6)
      expect(upDelta.length()).toBeCloseTo(25, 6)
      expect(eastDelta.normalize().dot(eastAxis)).toBeCloseTo(1, 9)
      expect(northDelta.normalize().dot(northAxis)).toBeCloseTo(1, 9)
      expect(upDelta.normalize().dot(upAxis)).toBeCloseTo(1, 9)

      // 两个相距 0.12m 的标记在真实地球尺度下往返误差 < 1e-6
      const markerA = new Object3D()
      const markerB = new Object3D()
      markerA.position.set(10, 2, -5)
      markerB.position.set(10.12, 2, -5)
      anchor.bind(markerA, markerB)
      anchor.raw.updateMatrixWorld(true)

      const worldA = markerA.getWorldPosition(new Vector3())
      const worldB = markerB.getWorldPosition(new Vector3())
      expect(worldA.distanceTo(worldB)).toBeCloseTo(0.12, 6)

      const localA = anchor.worldToLocal(worldA)
      const localB = anchor.worldToLocal(worldB)
      expect(localA.distanceTo(markerA.position)).toBeLessThan(1e-6)
      expect(localB.distanceTo(markerB.position)).toBeLessThan(1e-6)

      // 经纬高往返
      const geo = anchor.localToGeo(markerB.position)
      const roundtripLocal = anchor.geoToLocal(geo)
      expect(roundtripLocal.distanceTo(markerB.position)).toBeLessThan(1e-6)

      manager.dispose()
    }
  )

  it.each(TEST_SITES)(
    'rotates north (-Z) to east when heading = 90 deg and handles non-uniform scale at $name',
    ({ position }) => {
      const manager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
      const anchor = manager.add({
        position,
        heading: 90,
        pitch: 12,
        roll: -7,
        scale: [2, 0.5, 3]
      })

      // 仅 heading=90 时，原朝北 -Z 应精确转向东
      const headingOnly = manager.add({ position, heading: 90 })
      const eastAxis = new Vector3()
      const northAxis = new Vector3()
      const upAxis = new Vector3()
      WGS84_ELLIPSOID.getEastNorthUpAxes(
        position.latitude * DEG2RAD,
        position.longitude * DEG2RAD,
        eastAxis,
        northAxis,
        upAxis
      )
      const o = headingOnly.localToWorld(new Vector3(0, 0, 0))
      const rotatedForward = headingOnly.localToWorld(new Vector3(0, 0, -50)).sub(o)
      expect(rotatedForward.length()).toBeCloseTo(50, 6)
      expect(rotatedForward.normalize().dot(eastAxis)).toBeCloseTo(1, 9)

      // 完整姿态 + 非单位非等比缩放往返误差 < 1e-6
      const sampleLocal = new Vector3(12.34, -5.67, -18.9)
      const probe = new Object3D()
      probe.position.copy(sampleLocal)
      anchor.bind(probe)
      anchor.raw.updateMatrixWorld(true)

      const worldFromMethod = anchor.localToWorld(sampleLocal)
      const worldFromThree = probe.getWorldPosition(new Vector3())
      expect(worldFromMethod.distanceTo(worldFromThree)).toBeLessThan(1e-6)

      const backToLocal = anchor.worldToLocal(worldFromThree)
      expect(backToLocal.distanceTo(sampleLocal)).toBeLessThan(1e-6)

      const geo = anchor.localToGeo(sampleLocal)
      const backFromGeo = anchor.geoToLocal(geo)
      expect(backFromGeo.distanceTo(sampleLocal)).toBeLessThan(1e-6)

      manager.dispose()
    }
  )

  it('shows OBJECT_FRAME (2) differs from CAMERA_FRAME (1) by exactly 180 deg around Y', () => {
    const lat = 39.907 * DEG2RAD
    const lon = 116.391 * DEG2RAD
    const height = 50
    const cameraFrame = WGS84_ELLIPSOID.getObjectFrame(
      lat,
      lon,
      height,
      0,
      0,
      0,
      new Matrix4(),
      CAMERA_FRAME
    )
    const objectFrame = WGS84_ELLIPSOID.getObjectFrame(
      lat,
      lon,
      height,
      0,
      0,
      0,
      new Matrix4(),
      OBJECT_FRAME
    )
    const rotY180 = new Matrix4().makeRotationY(Math.PI)
    const expectedObjectFrame = cameraFrame.clone().multiply(rotY180)

    for (let i = 0; i < 16; i++) {
      expect(objectFrame.elements[i]).toBeCloseTo(expectedObjectFrame.elements[i], 9)
    }
  })

  it('rejects zero, non-finite, and singular scales with RangeError', () => {
    expect(() => normalizeScale(0)).toThrow(RangeError)
    expect(() => normalizeScale([1, 0, 1])).toThrow(RangeError)
    expect(() => normalizeScale(Number.NaN)).toThrow(RangeError)
    expect(() => normalizeScale(Number.POSITIVE_INFINITY)).toThrow(RangeError)
    expect(() => normalizeScale([1, Number.NEGATIVE_INFINITY, 1])).toThrow(RangeError)
    expect(() =>
      buildGeoFrameMatrix(WGS84_ELLIPSOID, {
        position: { longitude: 0, latitude: 0, height: 0 },
        scale: [1, 0, 1]
      })
    ).toThrow(RangeError)

    const singular = new Matrix4().makeScale(0, 1, 1)
    expect(() => invertGeoFrameMatrix(singular)).toThrow(RangeError)
  })
})

describe('Anchor Prototype A - native binding and LayerMaskTracker', () => {
  it('preserves local transform, keeps duplicate bind idempotent, and rejects batch on foreign parent', () => {
    const manager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
    const anchor = manager.add({
      id: 'site-a',
      position: [116.391, 39.907, 50]
    })

    const objA = new Object3D()
    objA.position.set(1, 2, 3)
    objA.rotation.set(0.1, 0.2, 0.3)
    objA.scale.set(2, 3, 4)
    objA.updateMatrix()
    const origMatrix = objA.matrix.clone()

    anchor.bind(objA).bind(objA)
    expect(anchor.raw.children).toEqual([objA])
    expect(objA.matrix.equals(origMatrix)).toBe(true)

    const foreignParent = new Group()
    const objFree = new Object3D()
    const objOwned = new Object3D()
    foreignParent.add(objOwned)

    expect(() => anchor.bind(objFree, objOwned)).toThrow()
    // 批量校验先失败：objFree 绝不能被部分挂载
    expect(objFree.parent).toBeNull()
    expect(anchor.raw.children).toEqual([objA])

    // 自引用防护：即使 anchor.raw 没有父级，批量绑定自身也应整批拒绝且不产生部分挂载
    const standaloneAnchor = new Anchor({
      id: 'self-check',
      ellipsoid: WGS84_ELLIPSOID,
      position: [0, 0, 0]
    })
    const objFree2 = new Object3D()
    expect(() => standaloneAnchor.bind(objFree2, standaloneAnchor.raw)).toThrow()
    expect(objFree2.parent).toBeNull()
    expect(standaloneAnchor.raw.children).toHaveLength(0)

    manager.dispose()
  })

  it('restores original custom layers.mask for static, nested, and dynamic descendants without disposing assets', () => {
    const manager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
    const anchor = manager.add({
      position: [116.391, 39.907, 50]
    })

    const rootMask = (1 << 0) | (1 << 5)
    const childMask = 1 << 4
    const dynamicChildMask = (1 << 0) | (1 << 7)
    const dynamicGrandMask = 1 << 9

    const geo = new BoxGeometry(1, 1, 1)
    const mat = new MeshBasicMaterial()
    const geoDisposeSpy = vi.spyOn(geo, 'dispose')
    const matDisposeSpy = vi.spyOn(mat, 'dispose')

    const rootMesh = new Mesh(geo, mat)
    rootMesh.layers.mask = rootMask
    const nestedChild = new Object3D()
    nestedChild.layers.mask = childMask
    rootMesh.add(nestedChild)

    anchor.bind(rootMesh)
    expect(rootMesh.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)
    expect(nestedChild.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)

    // 动态添加子节点和孙子节点
    const dynamicChild = new Object3D()
    dynamicChild.layers.mask = dynamicChildMask
    const dynamicGrand = new Object3D()
    dynamicGrand.layers.mask = dynamicGrandMask
    dynamicChild.add(dynamicGrand)
    rootMesh.add(dynamicChild)

    expect(dynamicChild.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)
    expect(dynamicGrand.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)

    // 动态移除单个子节点时应立即恢复其原始 mask
    rootMesh.remove(dynamicChild)
    expect(dynamicChild.layers.mask).toBe(dynamicChildMask)
    expect(dynamicGrand.layers.mask).toBe(dynamicGrandMask)

    // 再次挂回后应重新启用
    rootMesh.add(dynamicChild)
    expect(dynamicChild.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)
    expect(dynamicGrand.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)

    // unbind 恢复全部节点原始 mask 且不释放资产
    anchor.unbind(rootMesh)
    expect(rootMesh.parent).toBeNull()
    expect(rootMesh.layers.mask).toBe(rootMask)
    expect(nestedChild.layers.mask).toBe(childMask)
    expect(dynamicChild.layers.mask).toBe(dynamicChildMask)
    expect(dynamicGrand.layers.mask).toBe(dynamicGrandMask)
    expect(geoDisposeSpy).not.toHaveBeenCalled()
    expect(matDisposeSpy).not.toHaveBeenCalled()

    // dispose 也应完整恢复
    anchor.bind(rootMesh)
    expect(rootMesh.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)
    manager.dispose()
    expect(rootMesh.layers.mask).toBe(rootMask)
    expect(nestedChild.layers.mask).toBe(childMask)
    expect(dynamicChild.layers.mask).toBe(dynamicChildMask)
    expect(dynamicGrand.layers.mask).toBe(dynamicGrandMask)
    expect(geoDisposeSpy).not.toHaveBeenCalled()
    expect(matDisposeSpy).not.toHaveBeenCalled()

    // 原有 setObjectLocalLighting 行为保持不变
    const legacyObj = new Object3D()
    setObjectLocalLighting(legacyObj, true)
    expect(legacyObj.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(true)
    setObjectLocalLighting(legacyObj, false)
    expect(legacyObj.layers.isEnabled(LOCAL_LIGHTING_LAYER)).toBe(false)
  })
})

describe('Anchor Prototype A - shared LocalLightingRegistry and Manager contract', () => {
  it('ref-counts Model and Anchor local lighting sources accurately', () => {
    const changes: boolean[] = []
    const registry = new LocalLightingRegistry((hasLocal) => {
      changes.push(hasLocal)
    })
    const manager = new AnchorManager({
      ellipsoid: WGS84_ELLIPSOID,
      localLightingRegistry: registry
    })

    const modelSource = { kind: 'model' }
    registry.register(modelSource)
    expect(registry.hasLocalLighting).toBe(true)
    expect(changes).toEqual([true])

    const anchor = manager.add({ position: [0, 0, 0] })
    // 未绑定对象前不重复登记
    expect(registry.size).toBe(1)

    const obj = new Object3D()
    anchor.bind(obj)
    expect(anchor.lighting).toBe('local')
    expect(registry.hasLocalLighting).toBe(true)
    expect(registry.size).toBe(2)
    expect(changes).toEqual([true])

    // 移除 Model 后仍有 Anchor
    registry.unregister(modelSource)
    expect(registry.hasLocalLighting).toBe(true)
    expect(changes).toEqual([true])

    // 切为 globe 后归零
    anchor.lighting = 'globe'
    expect(registry.hasLocalLighting).toBe(false)
    expect(changes).toEqual([true, false])

    // 切回 local 重新置位
    anchor.lighting = 'local'
    expect(registry.hasLocalLighting).toBe(true)
    expect(changes).toEqual([true, false, true])

    // 移除 Anchor 后归零
    expect(anchor.remove()).toBe(true)
    expect(anchor.remove()).toBe(false)
    expect(registry.hasLocalLighting).toBe(false)
    expect(changes).toEqual([true, false, true, false])

    manager.dispose()
  })

  it('returns null for missing id, rejects duplicate id, and checks handle identity on remove', () => {
    const manager = new AnchorManager({ ellipsoid: WGS84_ELLIPSOID })
    expect(manager.get('missing')).toBeNull()

    const first = manager.add({ id: 'dup', position: [0, 0, 0] })
    expect(() => manager.add({ id: 'dup', position: [1, 1, 1] })).toThrow()
    expect(manager.remove(first)).toBe(true)
    expect(manager.get('dup')).toBeNull()

    const second = manager.add({ id: 'dup', position: [2, 2, 2] })
    // 用旧句柄删除不能误删同 ID 新锚点
    expect(manager.remove(first)).toBe(false)
    expect(manager.get('dup')).toBe(second)

    manager.dispose()
    expect(manager.list()).toHaveLength(0)
  })
})
