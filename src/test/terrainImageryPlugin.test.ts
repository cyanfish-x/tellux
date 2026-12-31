import { Float32BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { nativeWindow, remapOverlayUv } from '../tiles/TerrainImageryPlugin'

const grid = { pixelWidth: 1024, pixelHeight: 1024, tilePixelWidth: 256, tilePixelHeight: 256 }

describe('terrain XYZ pixel alignment', () => {
  it('covers fractional bounds without changing source coordinates or height', () => {
    const range = [250.25 / 1024, 300.5 / 2048, 506.75 / 1024, 556.25 / 2048]
    const window = nativeWindow(range, { ...grid, pixelHeight: 2048 }, 256)!
    expect(window).toEqual({ width: 259, height: 257, bounds: [249 / 1024, 300 / 2048, 508 / 1024, 557 / 2048] })
    const uv = new Float32BufferAttribute([0, 0, 1, 1, 1, 2, 0.5, 0.5, 3], 3)
    remapOverlayUv(uv, range, window.bounds)
    for (const [i, t] of [0, 1, 0.5].entries()) {
      expect(249 + uv.getX(i) * 259).toBeCloseTo(250.25 + 256.5 * t, 4)
      expect(300 + uv.getY(i) * 257).toBeCloseTo(300.5 + 255.75 * t, 4)
      expect(uv.getZ(i)).toBe(i + 1)
    }
  })

  it('keeps a common edge in the same pixel space on adjacent tiles', () => {
    const edge = 256.75 / 1024
    for (const [left, right, u] of [[0, edge, 1], [edge, 0.5, 0]]) {
      const range = [left, 0, right, 0.25]
      const window = nativeWindow(range, grid, 256)!
      expect(window.bounds[0] * 1024).toBeLessThanOrEqual(256)
      expect(window.bounds[2] * 1024).toBeGreaterThanOrEqual(258)
      const uv = new Float32BufferAttribute([u, 0, 0], 3)
      remapOverlayUv(uv, range, window.bounds)
      expect(window.bounds[0] * 1024 + uv.getX(0) * window.width).toBeCloseTo(256.75, 4)
    }
  })

  it('retains fixed resolution for tiny or oversized regions', () => {
    expect(nativeWindow([0, 0, 320 / 1024, 320 / 1024], grid, 256)).toBeNull()
    expect(nativeWindow([0, 0, 256 / 1024, 327 / 1024], grid, 256)).not.toBeNull()
    for (const width of [0, 1, 126, 384, 1024]) {
      expect(nativeWindow([0, 0, width / 1024, 0.25], grid, 256)).toBeNull()
    }
  })
})
