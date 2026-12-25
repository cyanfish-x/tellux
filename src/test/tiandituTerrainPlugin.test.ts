import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { TiandituTerrainPlugin } from '../tiles/TiandituTerrainPlugin'

describe('TiandituTerrainPlugin', () => {
  it('declares asset.version 1.0 on the synthetic root tileset (issue #20)', async () => {
    const plugin = new TiandituTerrainPlugin({ apiToken: 'test-token' })
    plugin.init({
      ellipsoid: {
        radius: new THREE.Vector3(6378137, 6378137, 6356752.314245179),
        getCartographicToPosition: (
          _latitude: number,
          _longitude: number,
          _height: number,
          target: THREE.Vector3
        ) => target.set(1, 0, 0)
      },
      manager: new THREE.LoadingManager(),
      fetchOptions: {},
      errorTarget: 0,
      rootURL: 'https://example.com/',
      invokeAllPlugins: vi.fn(),
      preprocessTileset: vi.fn(),
      processNodeQueue: { remove: vi.fn() }
    } as never)

    const tileset = await plugin.loadRootTileset()

    expect(tileset.asset.version).toBe('1.0')
    expect(tileset.root.children.length).toBeGreaterThan(0)
  })
})
