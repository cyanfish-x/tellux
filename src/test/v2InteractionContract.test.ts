import * as THREE from 'three'
import { WGS84_ELLIPSOID } from '3d-tiles-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createCamera,
  registerAllowUndergroundListener,
  registerCameraViewportProvider,
  type CameraEllipsoid
} from '../Camera'
import { DEG2RAD } from '../constants'
import {
  registerFlightHandle,
  TargetFlightController
} from '../controls/TargetFlightController'
import { TelluxGlobeControls } from '../controls/TelluxGlobeControls'
import { ViewerInteractionManager } from '../controls/ViewerInteractionManager'
import {
  cleanupRemovedHighlightTarget,
  createHighlightManager,
  disposeHighlightManager,
  getHighlightOutlineEffect,
  updateHighlightManager
} from '../highlight/HighlightManager'
import { HighlightSettings } from '../scene/HighlightSettings'
import type { ResolvedHighlightOptions } from '../scene/SceneOptions'
import { HeightSampler } from '../sampling/HeightSampler'
import { ObjectPicker } from '../sampling/ObjectPicker'
import { ScenePicker } from '../sampling/ScenePicker'
import type { Picked3DTilesFeature, PickResult } from '../types'

const EARTH_RADIUS = 6_378_137

function createSphericalEllipsoid(): CameraEllipsoid & {
  getCartographicToPosition(lat: number, lon: number, height: number, target: THREE.Vector3): THREE.Vector3
  getPositionToCartographic(point: THREE.Vector3, target: { lat: number; lon: number; height: number }): { lat: number; lon: number; height: number }
  getEastNorthUpAxes(lat: number, lon: number, east: THREE.Vector3, north: THREE.Vector3, up: THREE.Vector3): void
} {
  const radius = new THREE.Vector3(EARTH_RADIUS, EARTH_RADIUS, EARTH_RADIUS)
  const getEastNorthUpAxes = (
    lat: number,
    lon: number,
    east: THREE.Vector3,
    north: THREE.Vector3,
    up: THREE.Vector3
  ) => {
    const sinLat = Math.sin(lat)
    const cosLat = Math.cos(lat)
    const sinLon = Math.sin(lon)
    const cosLon = Math.cos(lon)
    east.set(-sinLon, cosLon, 0).normalize()
    north.set(-sinLat * cosLon, -sinLat * sinLon, cosLat).normalize()
    up.set(cosLat * cosLon, cosLat * sinLon, sinLat).normalize()
  }

  const getCartographicToPosition = (
    lat: number,
    lon: number,
    height: number,
    target: THREE.Vector3
  ) => {
    const r = EARTH_RADIUS + height
    const cosLat = Math.cos(lat)
    return target.set(
      r * cosLat * Math.cos(lon),
      r * cosLat * Math.sin(lon),
      r * Math.sin(lat)
    )
  }

  const getPositionToCartographic = (
    point: THREE.Vector3,
    target: { lat: number; lon: number; height: number }
  ) => {
    const len = point.length()
    target.lat = Math.asin(THREE.MathUtils.clamp(point.z / len, -1, 1))
    target.lon = Math.atan2(point.y, point.x)
    target.height = len - EARTH_RADIUS
    return target
  }

  const east = new THREE.Vector3()
  const north = new THREE.Vector3()
  const up = new THREE.Vector3()
  const pos = new THREE.Vector3()
  const forward = new THREE.Vector3()
  const right = new THREE.Vector3()
  const camUp = new THREE.Vector3()
  const rot = new THREE.Matrix4()
  const q = new THREE.Quaternion()

  const getObjectFrame = (
    lat: number,
    lon: number,
    height: number,
    az: number,
    el: number,
    roll: number,
    target: THREE.Matrix4
  ) => {
    getEastNorthUpAxes(lat, lon, east, north, up)
    getCartographicToPosition(lat, lon, height, pos)
    forward
      .copy(east)
      .multiplyScalar(Math.sin(az) * Math.cos(el))
      .addScaledVector(north, Math.cos(az) * Math.cos(el))
      .addScaledVector(up, Math.sin(el))
      .normalize()
    right.crossVectors(forward, up)
    if (right.lengthSq() < 1e-12) right.copy(east)
    right.normalize()
    camUp.crossVectors(right, forward).normalize()

    if (Math.abs(roll) > 0) {
      q.setFromAxisAngle(forward, roll)
      right.applyQuaternion(q)
      camUp.applyQuaternion(q)
    }

    // Three.js camera looks along -Z
    rot.makeBasis(right, camUp, forward.clone().negate())
    target.copy(rot)
    target.setPosition(pos)
    return target
  }

  const getCartographicFromObjectFrame = (
    matrix: THREE.Matrix4,
    target: object
  ) => {
    const out = target as {
      lat: number
      lon: number
      height: number
      azimuth: number
      elevation: number
      roll: number
    }
    pos.setFromMatrixPosition(matrix)
    getPositionToCartographic(pos, out)
    getEastNorthUpAxes(out.lat, out.lon, east, north, up)
    forward.set(0, 0, -1).transformDirection(matrix).normalize()
    right.set(1, 0, 0).transformDirection(matrix).normalize()

    out.elevation = Math.asin(THREE.MathUtils.clamp(forward.dot(up), -1, 1))
    const eastComp = forward.dot(east)
    const northComp = forward.dot(north)
    out.azimuth = Math.atan2(eastComp, northComp)

    const zeroRollRight = new THREE.Vector3().crossVectors(forward, up)
    if (zeroRollRight.lengthSq() < 1e-12) {
      out.roll = 0
    } else {
      zeroRollRight.normalize()
      const zeroRollUp = new THREE.Vector3().crossVectors(zeroRollRight, forward).normalize()
      out.roll = Math.atan2(right.dot(zeroRollUp), right.dot(zeroRollRight))
    }
    return out
  }

  return {
    radius,
    getCartographicToPosition,
    getPositionToCartographic,
    getEastNorthUpAxes,
    getObjectFrame,
    getCartographicFromObjectFrame
  }
}

function createManualRaf() {
  let nextId = 0
  let now = 0
  const queue = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    nextId += 1
    queue.set(nextId, cb)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id)
  })
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  return {
    queue,
    advance(ms: number) {
      now += ms
      const snapshot = [...queue.entries()]
      queue.clear()
      for (const [, cb] of snapshot) {
        cb(now)
      }
    },
    invokeDirect(id: number, cb: FrameRequestCallback, timestamp: number) {
      void id
      cb(timestamp)
    }
  }
}

function createFakeDomElement() {
  const listeners = new Map<string, Set<(event: MouseEvent) => void>>()
  return {
    addEventListener(type: string, listener: (event: MouseEvent) => void) {
      const set = listeners.get(type) ?? new Set()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener(type: string, listener: (event: MouseEvent) => void) {
      listeners.get(type)?.delete(listener)
    },
    getBoundingClientRect: () => ({ left: 10, top: 20 }),
    dispatch(type: string, clientX = 0, clientY = 0) {
      const event = { clientX, clientY } as MouseEvent
      listeners.get(type)?.forEach((listener) => listener(event))
      return event
    }
  }
}

function createHighlightSettings(): HighlightSettings {
  const options: ResolvedHighlightOptions = {
    outline: {
      enabled: true,
      color: '#7cff5b',
      hiddenColor: '#7cff5b',
      edgeStrength: 1.5,
      xray: true
    },
    overlay: {
      enabled: true,
      color: '#7cff5b',
      opacity: 0.55,
      hoverColor: '#38bdf8',
      hoverOpacity: 0.42
    }
  }
  return new HighlightSettings(options, () => {})
}

function createBatchMesh(featureId = 1) {
  const geometry = new THREE.BufferGeometry()
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])
  const batchIds = new Float32Array([featureId, featureId, featureId])
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('_BATCHID', new THREE.BufferAttribute(batchIds, 1))
  geometry.setIndex([0, 1, 2])
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial())
  mesh.updateMatrixWorld(true)
  return mesh
}

function createTilesFeature(mesh: THREE.Mesh, featureId = 1): Picked3DTilesFeature {
  return {
    layerId: 'city',
    tileset: { removed: false } as unknown as Picked3DTilesFeature['tileset'],
    object: mesh,
    point: new THREE.Vector3(),
    distance: 5,
    faceIndex: 0,
    featureId,
    properties: {},
    cartographic: { longitude: 116, latitude: 39, height: 10 }
  }
}

describe('P6 V2 interaction contract', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  describe('Camera view & allowUnderground listener isolation', () => {
    it('supports isomorphic getView/setView alongside legacy getState', () => {
      const ellipsoid = createSphericalEllipsoid()
      const camera = createCamera(new THREE.PerspectiveCamera(), () => ellipsoid)

      camera.setView({
        position: [116.391, 39.907, 2000],
        heading: 45,
        pitch: -35,
        roll: 0
      })

      const view = camera.getView()
      expect(view.position.longitude).toBeCloseTo(116.391, 5)
      expect(view.position.latitude).toBeCloseTo(39.907, 5)
      expect(view.position.height).toBeCloseTo(2000, 1)
      expect(view.heading).toBeCloseTo(45, 3)
      expect(view.pitch).toBeCloseTo(-35, 3)
      expect(view.roll).toBeCloseTo(0, 3)

      const state = camera.getState()
      expect(state.destination).toEqual(view.position)
      expect(state.orientation.heading).toBeCloseTo(view.heading, 3)
    })

    it('notifies WeakMap-registered allowUnderground listeners and supports idempotent unsubscribe', () => {
      const camera = createCamera(new THREE.PerspectiveCamera())
      const listener = vi.fn()
      const stop = registerAllowUndergroundListener(camera, listener)

      camera.allowUnderground = true
      camera.allowUnderground = true
      expect(listener).toHaveBeenCalledTimes(1)
      expect(listener).toHaveBeenCalledWith(true)

      stop()
      stop()
      camera.allowUnderground = false
      expect(listener).toHaveBeenCalledTimes(1)
    })
  })

  describe('TargetFlightController handle discrimination & Promise<boolean> semantics', () => {
    it('resolves true on arrival and false on cancel/overwrite/setView', async () => {
      const raf = createManualRaf()
      const ellipsoid = createSphericalEllipsoid()
      const camera = createCamera(new THREE.PerspectiveCamera(), () => ellipsoid)
      const controller = new TargetFlightController({
        camera,
        tilesets: { tileset: { ellipsoid } } as never
      })

      camera.setView({ position: [116, 39, 1000], heading: 0, pitch: -45, roll: 0 })

      const first = controller.flyTo({ position: [117, 40, 2000], duration: 1 })
      expect(camera.isFlying).toBe(true)

      // Overwrite by a second flight -> first resolves false, second arrives true
      const second = controller.flyTo({ position: [118, 41, 1500], duration: 1 })
      await expect(first).resolves.toBe(false)

      raf.advance(500)
      raf.advance(600)
      await expect(second).resolves.toBe(true)
      expect(camera.getView().position.longitude).toBeCloseTo(118, 4)

      // cancelFlight -> resolves false
      const cancelled = controller.flyTo({ position: [119, 42, 1000], duration: 1 })
      camera.cancelFlight()
      await expect(cancelled).resolves.toBe(false)

      // setView interrupts active flight -> resolves false
      const interrupted = controller.flyTo({ position: [120, 42, 1000], duration: 1 })
      camera.setView({ position: [116, 39, 500] })
      await expect(interrupted).resolves.toBe(false)

      // duration: 0 arrives immediately with true
      await expect(controller.flyTo({ position: [116.5, 39.5, 800], duration: 0 })).resolves.toBe(true)

      controller.dispose()
    })

    it('rejects with AbortError on external signal abort and disposal, never letting stale callbacks mutate new flights', async () => {
      let savedStaleCb: FrameRequestCallback | null = null
      let now = 0
      const queue = new Map<number, FrameRequestCallback>()
      let nextId = 0
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        nextId += 1
        if (!savedStaleCb) savedStaleCb = cb
        queue.set(nextId, cb)
        return nextId
      })
      vi.stubGlobal('cancelAnimationFrame', (id: number) => {
        queue.delete(id)
      })
      vi.spyOn(performance, 'now').mockImplementation(() => now)

      const ellipsoid = createSphericalEllipsoid()
      const camera = createCamera(new THREE.PerspectiveCamera(), () => ellipsoid)
      const controller = new TargetFlightController({
        camera,
        tilesets: { tileset: { ellipsoid } } as never
      })
      camera.setView({ position: [116, 39, 1000], heading: 0, pitch: -45, roll: 0 })

      const preAborted = new AbortController()
      preAborted.abort()
      await expect(
        controller.flyTo({ position: [117, 40, 1000], duration: 1, signal: preAborted.signal })
      ).rejects.toMatchObject({ name: 'AbortError' })

      const abortController = new AbortController()
      const abortedFlight = controller.flyTo({
        position: [117, 40, 1000],
        duration: 1,
        signal: abortController.signal
      })
      abortController.abort()
      await expect(abortedFlight).rejects.toMatchObject({ name: 'AbortError' })

      const activeFlight = controller.flyTo({ position: [119, 41, 1500], duration: 1 })
      // Firing the stale callback from the aborted flight must NOT cancel or overwrite activeFlight
      expect(savedStaleCb).not.toBeNull()
      now = 2000
      savedStaleCb!(now)
      expect(camera.isFlying).toBe(true)

      controller.dispose()
      await expect(activeFlight).rejects.toMatchObject({ name: 'AbortError' })
      await expect(
        controller.flyTo({ position: [116, 39, 1000], duration: 1 })
      ).rejects.toMatchObject({ name: 'AbortError' })
    })

    it('discriminates registered handles from camera views and rejects removed, cross-instance, unready, and empty anchors', async () => {
      const raf = createManualRaf()
      const ellipsoid = createSphericalEllipsoid()
      const cameraA = createCamera(new THREE.PerspectiveCamera(), () => ellipsoid)
      const cameraB = createCamera(new THREE.PerspectiveCamera(), () => ellipsoid)
      const controllerA = new TargetFlightController({
        camera: cameraA,
        tilesets: { tileset: { ellipsoid } } as never
      })
      const controllerB = new TargetFlightController({
        camera: cameraB,
        tilesets: { tileset: { ellipsoid } } as never
      })
      cameraA.setView({ position: [116, 39, 2000], heading: 0, pitch: -45, roll: 0 })

      const center = ellipsoid.getCartographicToPosition(39 * DEG2RAD, 116 * DEG2RAD, 10, new THREE.Vector3())

      // Valid registered model handle WITH a `position` field
      let removed = false
      let ready = false
      let hasBounds = true
      const modelHandle = { id: 'm1', position: [116, 39, 10] as const }
      registerFlightHandle(controllerA, modelHandle, {
        kind: 'model',
        isRemoved: () => removed,
        isReady: () => ready,
        getBoundingSphere: (target) => (hasBounds ? target.set(center, 25) : null)
      })

      // Unready handle must reject
      await expect(controllerA.flyTo(modelHandle, { distance: 400, duration: 0 })).rejects.toThrow(/ready/i)

      // Empty bounding volume (e.g., empty Anchor) must reject
      ready = true
      hasBounds = false
      await expect(controllerA.flyTo(modelHandle, { distance: 400, duration: 0 })).rejects.toThrow(/bounding/i)

      // Valid handle frames bounding sphere instead of putting camera at target origin
      hasBounds = true
      await expect(
        controllerA.flyTo(modelHandle, { distance: 500, pitch: -30, duration: 0 })
      ).resolves.toBe(true)
      const arrivedView = cameraA.getView()
      expect(arrivedView.position.height).toBeGreaterThan(200)

      // Removed handle must reject even though it has a valid `position`
      removed = true
      await expect(controllerA.flyTo(modelHandle, { distance: 400, duration: 0 })).rejects.toThrow(/removed/i)

      // Cross-instance handle must reject even though it has a valid `position`
      const foreignAnchor = { id: 'a1', position: [117, 40, 20] as const }
      registerFlightHandle(controllerB, foreignAnchor, {
        kind: 'anchor',
        isRemoved: () => false,
        isReady: () => true,
        getBoundingSphere: (target) => target.set(center, 10)
      })
      await expect(controllerA.flyTo(foreignAnchor, { distance: 300, duration: 0 })).rejects.toThrow(/cross-instance/i)

      // Unregistered plain object with valid `position` IS accepted as a camera view config
      const plainFlight = controllerA.flyTo({ position: [116.5, 39.5, 1200], duration: 1 })
      raf.advance(1100)
      await expect(plainFlight).resolves.toBe(true)

      controllerA.dispose()
      controllerB.dispose()
    })
  })

  describe('controls.enabled = false and minPitch/maxPitch range', () => {
    it('prevents user input from cancelling programmatic flight or disabling business clicks when controls.enabled = false', () => {
      const domElement = createFakeDomElement()
      const cancelFlight = vi.fn()
      const controls = { enabled: false, adjustHeight: false }
      const manager = new ViewerInteractionManager({
        viewer: {} as never,
        camera: { cancelFlight, allowUnderground: false } as never,
        controls: controls as never,
        domElement: domElement as never,
        implicitPick: false,
        pickCartographic: () => null,
        pickNearest: vi.fn(() => null),
        pickAll: vi.fn(() => []),
        scheduleAnimationFrame: vi.fn(() => 1),
        cancelAnimationFrame: vi.fn()
      })

      const clicks: Array<{ x: number; y: number }> = []
      manager.onV2('click', (event) => clicks.push(event.screenPosition))

      domElement.dispatch('pointerdown', 10, 20)
      domElement.dispatch('wheel', 10, 20)
      expect(cancelFlight).not.toHaveBeenCalled()
      expect(controls.adjustHeight).toBe(false)

      // Business click still fires!
      domElement.dispatch('click', 35, 55)
      expect(clicks).toEqual([{ x: 25, y: 35 }])

      // Re-enabling controls allows user interaction to cancel flight
      controls.enabled = true
      domElement.dispatch('pointerdown', 10, 20)
      expect(cancelFlight).toHaveBeenCalledTimes(1)

      manager.dispose()
    })

    it('validates ordered pitch range in degrees and keeps maxPitch=60 without snapping back to 10', () => {
      const controls = new TelluxGlobeControls()
      const scene = new THREE.Scene()
      const cam = new THREE.PerspectiveCamera()
      // Place camera at north pole above real WGS84 ellipsoid looking up at +60° pitch (up = +Z)
      const poleZ = WGS84_ELLIPSOID.radius.z + 1000
      cam.position.set(0, 0, poleZ)
      cam.up.set(0, 0, 1)
      const lookPitchRad = 60 * DEG2RAD
      cam.lookAt(0, Math.cos(lookPitchRad) * 1000, poleZ + Math.sin(lookPitchRad) * 1000)
      cam.updateMatrixWorld(true)
      controls.setScene(scene)
      controls.setEllipsoid(WGS84_ELLIPSOID, new THREE.Group())
      controls.setCamera(cam)
      controls.up.set(0, 0, 1)

      expect(() => {
        controls.minPitch = 20
        controls.maxPitch = 10
      }).toThrow(RangeError)
      expect(() => {
        controls.maxPitch = 95
      }).toThrow(RangeError)
      expect(() => {
        controls.setPitchRange(30, 10)
      }).toThrow(RangeError)

      controls.setPitchRange(-60, 60)
      expect(controls.minPitch).toBe(-60)
      expect(controls.maxPitch).toBe(60)
      expect(controls.maxAltitude).toBeCloseTo((60 + 90) * DEG2RAD, 6)

      // Settle initial frame alignment
      controls.update(0)

      // Camera looking up at +60° pitch -> releasing mouse must NOT spring back to 10°
      let pitchDeg = 60
      controls.pitchProvider = () => pitchDeg
      const qAtMax = cam.quaternion.clone()
      controls.update(0.1)
      expect(qAtMax.angleTo(cam.quaternion)).toBeCloseTo(0, 5)

      // Camera exceeding maxPitch (+75°) springs back toward configured maxPitch (60°), not 10°
      const qBefore = cam.quaternion.clone()
      pitchDeg = 75
      const dt = 0.1
      controls.update(dt)
      const angleDeg = (qBefore.angleTo(cam.quaternion) * 180) / Math.PI
      const expectedStepDeg = (75 - 60) * (1 - Math.exp(-8 * dt))
      expect(angleDeg).toBeCloseTo(expectedStepDeg, 3)

      // Confirm drag runaway guard still triggers above 10° independently of maxPitch
      expect((controls as unknown as { _isDragDisabledByPitch(): boolean })._isDragDisabledByPitch()).toBe(true)
      controls.dispose()
    })
  })

  describe('Zero-implicit-pick mouse events', () => {
    it('runs zero raycasts with no listeners or coordinate-only listeners and exposes no implicit getters', () => {
      const domElement = createFakeDomElement()
      const pickNearest = vi.fn(() => null)
      const pickAll = vi.fn(() => [])
      const pickCartographic = vi.fn(() => null)
      const frames = new Map<number, FrameRequestCallback>()
      let frameSeq = 0
      const schedule = vi.fn((cb: FrameRequestCallback) => {
        frameSeq += 1
        frames.set(frameSeq, cb)
        return frameSeq
      })
      const cancel = vi.fn((id: number) => {
        frames.delete(id)
      })
      const viewer = { marker: true }

      const manager = new ViewerInteractionManager({
        viewer: viewer as never,
        camera: { cancelFlight: vi.fn(), allowUnderground: false } as never,
        controls: { enabled: true, adjustHeight: false } as never,
        domElement: domElement as never,
        implicitPick: false,
        pickNearest,
        pickAll,
        pickCartographic,
        scheduleAnimationFrame: schedule,
        cancelAnimationFrame: cancel
      })

      // No listeners: zero picks and no rAF scheduled
      domElement.dispatch('mousemove', 20, 30)
      domElement.dispatch('click', 20, 30)
      expect(schedule).not.toHaveBeenCalled()
      expect(pickNearest).not.toHaveBeenCalled()
      expect(pickAll).not.toHaveBeenCalled()
      expect(pickCartographic).not.toHaveBeenCalled()

      // Coordinate-only listeners
      const receivedMoves: unknown[] = []
      const receivedClicks: unknown[] = []
      const stopMove = manager.onV2('mousemove', (e) => receivedMoves.push(e))
      manager.onV2('click', (e) => receivedClicks.push(e))

      domElement.dispatch('mousemove', 15, 25)
      domElement.dispatch('mousemove', 50, 70)
      expect(schedule).toHaveBeenCalledOnce()
      frames.get(1)?.(16)
      domElement.dispatch('click', 40, 60)

      expect(receivedMoves).toHaveLength(1)
      expect(receivedClicks).toHaveLength(1)
      expect(Object.keys(receivedMoves[0] as object).sort()).toEqual([
        'originalEvent',
        'screenPosition',
        'type',
        'viewer'
      ])
      expect((receivedMoves[0] as { screenPosition: { x: number; y: number } }).screenPosition).toEqual({
        x: 40,
        y: 50
      })
      expect((receivedClicks[0] as { screenPosition: { x: number; y: number } }).screenPosition).toEqual({
        x: 30,
        y: 40
      })
      expect(pickNearest).not.toHaveBeenCalled()
      expect(pickAll).not.toHaveBeenCalled()
      expect(pickCartographic).not.toHaveBeenCalled()

      stopMove()
      stopMove()
      domElement.dispatch('mousemove', 80, 90)
      expect(schedule).toHaveBeenCalledOnce()
      manager.dispose()
    })
  })

  describe('Explicit picking & subtree picking', () => {
    it('deduplicates pickAllV2 hits, maps model meshes to handles, attaches anchor on subtree pick, and rejects conflicting root+layers', () => {
      const modelHandle = { id: 'pump' }
      const anchorHandle = { id: 'factory' }
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100)
      camera.position.set(0, 0, 10)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld(true)

      const modelGroup = new THREE.Group()
      const modelPartA = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial())
      const modelPartB = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial())
      modelPartB.position.z = -1
      modelGroup.add(modelPartA, modelPartB)

      const anchorGroup = new THREE.Group()
      const deviceMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
      deviceMesh.position.z = 2
      anchorGroup.add(deviceMesh)
      scene.add(modelGroup, anchorGroup)
      scene.updateMatrixWorld(true)

      const objectPicker = new ObjectPicker(
        { clientWidth: 100, clientHeight: 100 } as HTMLCanvasElement,
        camera,
        scene
      )
      const pickObjectsSpy = vi.spyOn(objectPicker, 'pickObjects')
      const cartographicPicker = {
        pick: vi.fn(() => ({ longitude: 116, latitude: 39, height: 0 }))
      }

      const instanceHit = {
        layerId: 'forest',
        clusterKey: '0:0',
        archetypeIndex: 0,
        lodIndex: 0,
        partIndex: 0,
        instanceId: 7,
        point: new THREE.Vector3(0, 0, 3),
        distance: 7
      }
      const feature = createTilesFeature(new THREE.Mesh(), 9)
      const picker = new ScenePicker({
        entityPicker: {
          pick: vi.fn(() => null),
          pickEntities: vi.fn(() => [])
        } as never,
        tilesetFeaturePicker: {
          pick: vi.fn(() => feature),
          pickAll: vi.fn(() => [feature, feature])
        } as never,
        objectPicker,
        hismManager: {
          list: vi.fn(() => [{ id: 'forest' }]),
          pick: vi.fn(() => instanceHit),
          pickAll: vi.fn(() => [instanceHit, instanceHit])
        } as never,
        getObjectRoot: () => scene,
        cartographicPicker,
        modelResolver: (obj) => (obj === modelGroup ? modelHandle : null),
        anchorResolver: (obj) => (obj === anchorGroup ? anchorHandle : null)
      })

      // Conflicting root + non-object layers must throw
      expect(() => picker.pickV2({ x: 50, y: 50 }, { root: anchorGroup, layers: ['entity'] })).toThrow(/root/)
      expect(() => picker.pickAllV2({ x: 50, y: 50 }, { root: anchorGroup, layers: ['object', 'tilesFeature'] })).toThrow(/root/)
      expect(() => picker.pick({ x: 50, y: 50 }, { root: anchorGroup, layers: ['entity'] })).toThrow(/root/)

      // Subtree pick returns actual native object with optional anchor, no extra cartographic query
      const subHit = picker.pickV2({ x: 50, y: 50 }, { root: anchorGroup, recursive: true })
      expect(subHit?.type).toBe('object')
      if (subHit?.type === 'object') {
        expect(subHit.target).toBe(deviceMesh)
        expect(subHit.anchor).toBe(anchorHandle)
        expect(subHit.position).toBeNull()
        expect(subHit.worldPosition).not.toBeNull()
      }
      expect(cartographicPicker.pick).not.toHaveBeenCalled()

      // Model + object layers sharing root execute only 1 object raycast and dedupe model parts
      pickObjectsSpy.mockClear()
      const allHits: PickResult[] = picker.pickAllV2(
        { x: 50, y: 50 },
        { layers: ['model', 'object', 'tilesFeature', 'instance'] }
      )
      expect(pickObjectsSpy).toHaveBeenCalledTimes(1)
      expect(allHits.filter((h) => h.type === 'model')).toHaveLength(1)
      expect(allHits.filter((h) => h.type === 'tilesFeature')).toHaveLength(1)
      const instHits = allHits.filter((h) => h.type === 'instance')
      expect(instHits).toHaveLength(1)
      if (instHits[0]?.type === 'instance') {
        expect(instHits[0].instanceId).toBe(7)
      }
      // TilesFeature preserves exact cartographic position directly from hit
      const tf = allHits.find((h) => h.type === 'tilesFeature')
      expect(tf?.position).toEqual({ longitude: 116, latitude: 39, height: 10 })

      // Sorted nearest-first
      for (let i = 1; i < allHits.length; i += 1) {
        expect(allHits[i].distance).toBeGreaterThanOrEqual(allHits[i - 1].distance)
      }

      // Explicit pickPosition calls cartographicPicker once
      expect(picker.pickPosition({ x: 50, y: 50 })).toEqual({ longitude: 116, latitude: 39, height: 0 })
      expect(cartographicPicker.pick).toHaveBeenCalledTimes(1)
    })
  })

  describe('Screen projection bounds', () => {
    it('returns null for invalid viewport, points behind camera, and out-of-frustum points', () => {
      const persp = new THREE.PerspectiveCamera(60, 1, 1, 100)
      persp.position.set(0, 0, 10)
      persp.lookAt(0, 0, 0)
      persp.updateProjectionMatrix()
      persp.updateMatrixWorld(true)

      const camera = createCamera(persp)
      // No viewport registered -> null
      expect(camera.worldToScreen(new THREE.Vector3(0, 0, 0))).toBeNull()

      registerCameraViewportProvider(camera, () => ({ width: 200, height: 100 }))
      // Center of view -> (100, 50)
      expect(camera.worldToScreen(new THREE.Vector3(0, 0, 0))).toEqual({ x: 100, y: 50 })
      // Invalid viewport overrides -> null
      expect(camera.worldToScreen(new THREE.Vector3(0, 0, 0), { width: 0, height: 100 })).toBeNull()
      // Behind camera (must NOT wrap inside frustum!) -> null
      expect(camera.worldToScreen(new THREE.Vector3(0, 0, 20))).toBeNull()
      // Beyond far plane -> null
      expect(camera.worldToScreen(new THREE.Vector3(0, 0, -200))).toBeNull()
      // Outside left/right edge -> null
      expect(camera.worldToScreen(new THREE.Vector3(50, 0, 0))).toBeNull()
    })
  })

  describe('HeightSampler per-call AbortSignal isolation', () => {
    it('cancels only the aborted call without affecting concurrent sampling jobs', async () => {
      vi.useFakeTimers()
      const ellipsoid = {
        getCartographicToPosition: (_lat: number, _lon: number, _h: number, out: THREE.Vector3) => out.set(1, 0, 0),
        getCartographicToNormal: (_lat: number, _lon: number, out: THREE.Vector3) => out.set(1, 0, 0)
      }
      const makeTileset = () => ({
        ellipsoid,
        group: { visible: true, updateMatrixWorld: vi.fn(), matrixWorld: new THREE.Matrix4() },
        update: vi.fn(),
        setCamera: vi.fn(),
        setResolution: vi.fn(),
        deleteCamera: vi.fn(),
        getPluginByName: vi.fn(() => null),
        registerPlugin: vi.fn()
      })
      const tsA = makeTileset()
      const tsB = makeTileset()
      const createEntries = vi.fn()
        .mockReturnValueOnce([{ source: tsA, tileset: tsA, useSamplingCamera: false, regionMask: false }])
        .mockReturnValueOnce([{ source: tsB, tileset: tsB, useSamplingCamera: false, regionMask: false }])
      const disposeEntries = vi.fn()

      const sampler = new HeightSampler({
        terrainOptions: undefined,
        terrainTileset: null,
        loadedSceneTilesets: [],
        loadedSceneTilesetEntries: [],
        tileset: tsA,
        surfaceTileset: tsA,
        createSceneRegionHeightSamplingTilesets: createEntries,
        createHeightSamplingTilesets: vi.fn(() => []),
        disposeHeightSamplingTilesets: disposeEntries
      } as never)

      const abortA = new AbortController()
      const abortB = new AbortController()
      const callA = sampler.sampleHeightMostDetailed([[120, 30]], { signal: abortA.signal })
      const callB = sampler.sampleHeightMostDetailed([[121, 31]], { signal: abortB.signal })
      const rejectA = expect(callA).rejects.toMatchObject({ name: 'AbortError' })

      await vi.runAllTimersAsync()
      expect(sampler.hasPendingMostDetailedSampling).toBe(true)

      abortA.abort()
      await rejectA

      // Call B must remain pending and NOT be aborted
      expect(sampler.hasPendingMostDetailedSampling).toBe(true)
      expect(disposeEntries).toHaveBeenCalledTimes(1)

      sampler.cancelMostDetailedSampling()
      await expect(callB).rejects.toMatchObject({ name: 'AbortError' })
      expect(disposeEntries).toHaveBeenCalledTimes(2)
    })

    it('rejects immediately on an already-aborted signal', async () => {
      const sampler = new HeightSampler({
        terrainOptions: undefined,
        terrainTileset: null,
        loadedSceneTilesets: [],
        loadedSceneTilesetEntries: [],
        tileset: { ellipsoid: {}, group: { visible: false } },
        surfaceTileset: { ellipsoid: {}, group: { visible: false } },
        createSceneRegionHeightSamplingTilesets: vi.fn(() => []),
        createHeightSamplingTilesets: vi.fn(() => []),
        disposeHeightSamplingTilesets: vi.fn()
      } as never)

      const controller = new AbortController()
      controller.abort()
      await expect(
        sampler.sampleHeightMostDetailed([[120, 30]], { signal: controller.signal })
      ).rejects.toMatchObject({ name: 'AbortError' })
    })
  })

  describe('HighlightManager V2 contract', () => {
    it('supports set(null), setHover(null), shared model/entity/hit resolution, preserves state on error, cleans removed targets, and prioritizes selection over hover', () => {
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera()
      const settings = createHighlightSettings()
      const manager = createHighlightManager({
        scene,
        camera,
        settings,
        webglOutlineAvailable: true
      })

      const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
      const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
      const model = { raw: meshA, removed: false }
      const entity = { id: 'e1', object3D: meshB, removed: false } as unknown as import('../entities/Entity').Entity

      // Model & entity share resolver
      manager.set(model)
      expect(manager.get()).toBe(model)
      expect(getHighlightOutlineEffect(manager)?.selection.has(meshA)).toBe(true)

      manager.setHover(entity)
      expect(manager.getHover()).toBe(entity)

      // Invalid / removed targets throw AND strictly preserve both selection & hover
      const removedModel = { raw: new THREE.Mesh(), removed: true }
      expect(() => manager.set(removedModel)).toThrow(/removed/i)
      expect(() => manager.set({ unknown: true } as never)).toThrow()
      expect(() => manager.setHover({ unknown: true } as never)).toThrow()
      expect(manager.get()).toBe(model)
      expect(manager.getHover()).toBe(entity)

      // Selection takes precedence over hover for the same target
      manager.setHover(model)
      expect(getHighlightOutlineEffect(manager)?.selection.size).toBe(1)

      // set(entity) clears hover if same target
      manager.set(entity)
      expect(manager.get()).toBe(entity)
      expect(manager.getHover()).toBe(model)

      // setHover(null) clears ONLY hover
      manager.setHover(null)
      expect(manager.getHover()).toBeNull()
      expect(manager.get()).toBe(entity)

      // cleanup hook removes stale references
      cleanupRemovedHighlightTarget(manager, entity)
      expect(manager.get()).toBeNull()

      // Automatic pruning during update when handle.removed flips true
      manager.set(model)
      model.removed = true
      updateHighlightManager(manager)
      expect(manager.get()).toBeNull()

      // set(null) equals clear()
      const meshC = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
      manager.set(meshC)
      expect(manager.get()).toBe(meshC)
      manager.set(null)
      expect(manager.get()).toBeNull()

      disposeHighlightManager(manager)
    })

    it('rejects outline targets on non-outline backend (WebGPU) without clearing existing overlay selection', () => {
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera()
      const settings = createHighlightSettings()
      const manager = createHighlightManager({
        scene,
        camera,
        settings,
        webglOutlineAvailable: false
      })

      const feature = createTilesFeature(createBatchMesh(1), 1)
      manager.set(feature)
      expect(manager.get()).toBe(feature)
      expect(scene.children.length).toBe(1)

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial())
      expect(() => manager.set(mesh)).toThrow(/not supported|OutlineEffect/i)
      expect(() => manager.setHover(mesh)).toThrow(/not supported|OutlineEffect/i)

      // Previous overlay selection stays completely untouched
      expect(manager.get()).toBe(feature)
      expect(scene.children.length).toBe(1)

      disposeHighlightManager(manager)
    })
  })
})
