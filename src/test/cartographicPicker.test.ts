import * as THREE from 'three'
import { TilesRenderer } from '3d-tiles-renderer'
import { describe, expect, it, vi } from 'vitest'
import { CartographicPicker } from '../sampling/CartographicPicker'
import type { TilesetManager } from '../tiles/TilesetManager'

const CANVAS_WIDTH = 200
const CANVAS_HEIGHT = 200

function createPickerFixture({
  loadedSceneTilesets = [] as TilesRenderer[],
  terrainTileset = null as TilesRenderer | null,
  surfaceTileset = new TilesRenderer()
} = {}) {
  const canvas = {
    clientWidth: CANVAS_WIDTH,
    clientHeight: CANVAS_HEIGHT
  } as HTMLCanvasElement

  const radiusX = surfaceTileset.ellipsoid.radius.x
  const camera = new THREE.PerspectiveCamera(45, 1, 1, radiusX * 10)
  camera.position.set(radiusX + 10000, 0, 0)
  camera.up.set(0, 0, 1)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)

  const tilesets = {
    loadedSceneTilesets,
    terrainTileset,
    surfaceTileset
  } as unknown as TilesetManager

  const picker = new CartographicPicker(canvas, camera, tilesets)
  return { picker, camera, surfaceTileset, radiusX }
}

function createSlabMeshAtRadius(radius: number, halfSize = 50000) {
  const geometry = new THREE.PlaneGeometry(halfSize * 2, halfSize * 2)
  geometry.rotateY(Math.PI / 2)
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  mesh.position.set(radius, 0, 0)
  mesh.updateMatrixWorld(true)
  return mesh
}

function createMockTileset(ellipsoid: TilesRenderer['ellipsoid']) {
  return {
    group: new THREE.Group(),
    ellipsoid
  } as unknown as TilesRenderer
}

describe('CartographicPicker', () => {
  it('picks bare globe analytically without raycasting surface tile meshes or chord sag error', () => {
    const baseRenderer = new TilesRenderer()
    const surfaceTileset = createMockTileset(baseRenderer.ellipsoid)
    const radiusX = surfaceTileset.ellipsoid.radius.x

    // Simulate a coarse chord-approximated surface tile mesh recessed 250m below the true ellipsoid.
    const recessedSurfaceTile = createSlabMeshAtRadius(radiusX - 250)
    const surfaceRaycastSpy = vi.spyOn(recessedSurfaceTile, 'raycast')
    surfaceTileset.group.add(recessedSurfaceTile)

    const { picker } = createPickerFixture({ surfaceTileset })
    const hit = picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })

    expect(surfaceRaycastSpy).not.toHaveBeenCalled()
    expect(hit).not.toBeNull()
    expect(hit!.longitude).toBeCloseTo(0, 6)
    expect(hit!.latitude).toBeCloseTo(0, 6)
    expect(hit!.height).toBeCloseTo(0, 5)
  })

  it('respects parent and group transforms on the surface tileset when picking analytically', () => {
    const parentScene = new THREE.Scene()
    const surfaceTileset = new TilesRenderer()
    parentScene.add(surfaceTileset.group)
    surfaceTileset.group.rotation.z = Math.PI / 4

    const { picker } = createPickerFixture({ surfaceTileset })
    const hit = picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })

    expect(hit).not.toBeNull()
    expect(hit!.longitude).toBeCloseTo(-45, 5)
    expect(hit!.latitude).toBeCloseTo(0, 5)
    expect(hit!.height).toBeCloseTo(0, 5)
  })

  it('prioritizes visible scene 3D tilesets and terrain over the bare ellipsoid and falls back on terrain misses', () => {
    const baseRenderer = new TilesRenderer()
    const surfaceTileset = createMockTileset(baseRenderer.ellipsoid)
    const radiusX = surfaceTileset.ellipsoid.radius.x

    const hiddenSceneTileset = createMockTileset(baseRenderer.ellipsoid)
    hiddenSceneTileset.group.visible = false
    hiddenSceneTileset.group.add(createSlabMeshAtRadius(radiusX + 800))

    const visibleSceneTileset = createMockTileset(baseRenderer.ellipsoid)
    const sceneMesh = createSlabMeshAtRadius(radiusX + 500)
    visibleSceneTileset.group.add(sceneMesh)

    const terrainTileset = createMockTileset(baseRenderer.ellipsoid)
    const terrainMesh = createSlabMeshAtRadius(radiusX + 120)
    terrainTileset.group.add(terrainMesh)

    const { picker } = createPickerFixture({
      loadedSceneTilesets: [hiddenSceneTileset, visibleSceneTileset],
      terrainTileset,
      surfaceTileset
    })

    // Hits visible scene 3D tileset first (+500m), ignoring hidden tileset (+800m).
    const sceneHit = picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })
    expect(sceneHit).not.toBeNull()
    expect(sceneHit!.height).toBeCloseTo(500, 3)

    // Hide scene tileset -> hits terrain mesh (+120m).
    visibleSceneTileset.group.visible = false
    const terrainHit = picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })
    expect(terrainHit).not.toBeNull()
    expect(terrainHit!.height).toBeCloseTo(120, 3)

    // Remove terrain mesh (simulating unloaded or regional terrain miss) -> falls back to bare ellipsoid (0m).
    terrainTileset.group.remove(terrainMesh)
    const fallbackHit = picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })
    expect(fallbackHit).not.toBeNull()
    expect(fallbackHit!.height).toBeCloseTo(0, 5)
  })

  it('returns null when the ray misses the globe', () => {
    const { picker, camera, radiusX } = createPickerFixture()
    camera.lookAt(radiusX + 10000, 0, 10000)
    camera.updateMatrixWorld(true)

    expect(picker.pick({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })).toBeNull()
  })
})
