import * as THREE from 'three'
import { WGS84_ELLIPSOID } from '3d-tiles-renderer'
import { describe, expect, it, vi } from 'vitest'

import { TiandituTerrainPlugin } from '../tiles/TiandituTerrainPlugin'

describe('TiandituTerrainPlugin', () => {
  async function setup(options: { topLevel?: number; bottomLevel?: number } = {}) {
    const plugin = new TiandituTerrainPlugin({ apiToken: 'test-token', ...options })
    const remove = vi.fn()
    plugin.init({
      ellipsoid: WGS84_ELLIPSOID,
      manager: new THREE.LoadingManager(),
      fetchOptions: {},
      errorTarget: 0,
      rootURL: 'https://example.com/',
      invokeAllPlugins: vi.fn(),
      preprocessTileset: vi.fn(),
      processNodeQueue: { remove }
    } as never)

    return { plugin, tileset: await plugin.loadRootTileset(), remove }
  }

  it('declares asset.version 1.0 on the synthetic root tileset (issue #20)', async () => {
    const { tileset } = await setup()

    expect(tileset.asset.version).toBe('1.0')
    expect(tileset.root.children.length).toBeGreaterThan(0)
  })

  it.each([
    [{}, 5],
    [{ topLevel: 0 }, 0],
    [{ topLevel: 2 }, 2],
    [{ topLevel: 8 }, 5],
    [{ bottomLevel: 3 }, 2]
  ] as const)('exposes only bounded flat ancestors before parsing %o', async (options, depth) => {
    const { plugin, tileset } = await setup(options)
    plugin.preprocessNode(tileset.root)
    expect(tileset.root.children).toHaveLength(2)
    type Node = { [key: symbol]: unknown; children: Node[] }
    let tile = tileset.root.children[0] as Node
    for (let level = 0; level < depth; level++) {
      expect(tile.children).toHaveLength(0)
      plugin.preprocessNode(tile)
      const first = tile.children[0]
      plugin.preprocessNode(tile)
      plugin.disposeTile(Object.assign(tile, { internal: { virtualChildCount: 0 } }))
      expect(tile.children).toHaveLength(4)
      expect(tile.children[0]).toBe(first)
      tile = first
    }
    plugin.preprocessNode(tile)
    expect(tile.children).toHaveLength(0)
  })

  it('does not generate terrain descendants for overlay split tiles', async () => {
    const { plugin } = await setup()
    const tile = { children: [] }
    plugin.preprocessNode(tile)
    expect(tile.children).toHaveLength(0)
  })

  it('retains the static path but regenerates content-dependent children after eviction', async () => {
    const { plugin, tileset } = await setup({ topLevel: 1 })
    type GridNode = typeof tileset.root.children[number]
    const prepare = (node: GridNode) => Object.assign(node, {
      engineData: { boundingVolume: { setRegionData: vi.fn() } },
      internal: { virtualChildCount: 0 }
    })
    const root = prepare(tileset.root.children[0])
    plugin.preprocessNode(root)
    const child = prepare(root.children[0])
    plugin.preprocessNode(child)
    expect(child.children).toHaveLength(0)
    for (let pass = 0; pass < 2; pass++) {
      for (const tile of [root, child]) {
        plugin.parseToMesh(new ArrayBuffer(0), tile, 'terrain')
        expect(tile.children).toHaveLength(4)
      }
      plugin.disposeTile(child)
      plugin.disposeTile(root)
      expect(child.children).toHaveLength(0)
      expect(root.children[0]).toBe(child)
    }
  })

  it('removes virtual children when the terrain ends within the flat levels', async () => {
    const { plugin, tileset, remove } = await setup({ bottomLevel: 1 })
    const leaf = Object.assign(tileset.root.children[0], { internal: { virtualChildCount: 1 } })
    const split = {}
    ;(leaf.children as object[]).push(split)
    plugin.disposeTile(leaf)
    expect(remove).toHaveBeenCalledWith(split)
    expect(leaf.children).toHaveLength(0)
    expect(leaf.internal.virtualChildCount).toBe(0)
  })
})
