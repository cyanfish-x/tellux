import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createResourceResolver, telluxConfig } from '../config'
import {
  createInstanceFontRegistry,
  disposeGlyphAtlases,
  FontRegistry,
  setMsdfAtlasForFont
} from '../entities/GlyphAtlas'
import type { MsdfAtlas } from '../entities/MsdfAtlasLoader'
import { createSymbolIconCache } from '../entities/SymbolGraphic'

function createMockMsdfAtlas(name: string, advance: number) {
  const texture = new THREE.Texture()
  texture.name = name
  const disposeSpy = vi.spyOn(texture, 'dispose')
  const glyph = {
    char: 'A',
    x: 0,
    y: 0,
    width: 12,
    height: 16,
    xoffset: 1,
    yoffset: 2,
    xadvance: advance
  }
  const atlas: MsdfAtlas = {
    texture,
    distanceRange: 4,
    data: {
      info: { face: 'Inter', size: 24 },
      common: { base: 18, scaleW: 128, scaleH: 128 },
      chars: [glyph],
      distanceRange: 4
    },
    glyphMap: new Map([['A', glyph]])
  }
  return { atlas, texture, disposeSpy }
}

function createMockCanvasContext() {
  return {
    imageSmoothingEnabled: true,
    font: '',
    textBaseline: 'alphabetic',
    textAlign: 'left',
    fillStyle: '#000',
    clearRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn(() => ({
      width: 10,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 10,
      actualBoundingBoxAscent: 8,
      actualBoundingBoxDescent: 2
    })),
    createImageData: vi.fn((w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h
    })),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h
    })),
    putImageData: vi.fn()
  }
}

describe('P1 resource isolation', () => {
  afterEach(() => {
    telluxConfig.baseUrl = ''
    disposeGlyphAtlases()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('snapshots baseUrl and dracoDecoderPath per resolver despite later global mutation', () => {
    telluxConfig.baseUrl = '/app-a/'
    const resolverA = createResourceResolver({ dracoDecoderPath: '/draco-a/' })

    telluxConfig.baseUrl = '/app-b/'
    const resolverB = createResourceResolver({ dracoDecoderPath: '/draco-b/' })

    // 后续修改全局 baseUrl 不应影响已创建的 resolver 快照。
    telluxConfig.baseUrl = '/mutated/'

    expect(resolverA.baseUrl).toBe('/app-a/')
    expect(resolverB.baseUrl).toBe('/app-b/')
    expect(resolverA.dracoDecoderPath).toBe('/draco-a/')
    expect(resolverB.dracoDecoderPath).toBe('/draco-b/')

    expect(resolverA.resolveAssetUrl('localWeather')).toBe('/app-a/local_weather.png')
    expect(resolverA.resolveAssetUrl('shape')).toBe('/app-a/shape.bin')
    expect(resolverA.resolveAssetUrl('stars')).toBe('/app-a/stars.bin')
    expect(resolverA.resolveAssetUrl('stbn')).toBe('/app-a/stbn.bin')

    expect(resolverB.resolveAssetUrl('localWeather')).toBe('/app-b/local_weather.png')
    expect(resolverB.resolveAssetUrl('shape')).toBe('/app-b/shape.bin')
    expect(resolverB.resolveAssetUrl('stars')).toBe('/app-b/stars.bin')
    expect(resolverB.resolveAssetUrl('stbn')).toBe('/app-b/stbn.bin')
  })

  it('isolates FontRegistry instances with same font name and interleaved dispose', () => {
    vi.stubGlobal('document', {
      createElement: vi.fn((tagName: string) => {
        if (tagName.toLowerCase() === 'canvas') {
          const mockCtx = createMockCanvasContext()
          return {
            width: 0,
            height: 0,
            getContext: vi.fn(() => mockCtx)
          } as unknown as HTMLCanvasElement
        }
        throw new Error(`Unexpected element: ${tagName}`)
      })
    })

    const registryA = new FontRegistry()
    const registryB = new FontRegistry()
    const atlasA = createMockMsdfAtlas('atlas-a', 14)
    const atlasB = createMockMsdfAtlas('atlas-b', 22)

    const listenerA = vi.fn()
    const listenerB = vi.fn()
    registryA.onAtlasChange(listenerA)
    registryB.onAtlasChange(listenerB)

    registryA.setMsdfAtlas('Inter', 'normal', atlasA.atlas)
    expect(listenerA).toHaveBeenCalledTimes(1)
    expect(listenerA).toHaveBeenCalledWith('Inter', 'normal')
    expect(listenerB).not.toHaveBeenCalled()

    registryB.setMsdfAtlas('Inter', 'normal', atlasB.atlas)
    expect(listenerB).toHaveBeenCalledTimes(1)
    expect(listenerB).toHaveBeenCalledWith('Inter', 'normal')
    expect(listenerA).toHaveBeenCalledTimes(1)

    const runA = registryA.createGlyphTextRun(
      { text: 'A', font: 'Inter', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    const runB = registryB.createGlyphTextRun(
      { text: 'A', font: 'Inter', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )

    expect(runA.quads[0].texture).toBe(atlasA.texture)
    expect(runB.quads[0].texture).toBe(atlasB.texture)
    expect(runA.contentW).toBe(14)
    expect(runB.contentW).toBe(22)

    // 销毁 A 不应影响 B 的 atlas 与纹理。
    registryA.dispose()

    const runBAfterDisposeA = registryB.createGlyphTextRun(
      { text: 'A', font: 'Inter', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    expect(runBAfterDisposeA.quads[0].texture).toBe(atlasB.texture)
    expect(runBAfterDisposeA.contentW).toBe(22)
    expect(atlasB.disposeSpy).not.toHaveBeenCalled()

    registryB.dispose()
  })

  it('inherits global late-loaded MSDF fonts until overridden per instance', () => {
    vi.stubGlobal('document', {
      createElement: vi.fn((tagName: string) => {
        if (tagName.toLowerCase() === 'canvas') {
          const mockCtx = createMockCanvasContext()
          return {
            width: 0,
            height: 0,
            getContext: vi.fn(() => mockCtx)
          } as unknown as HTMLCanvasElement
        }
        throw new Error(`Unexpected element: ${tagName}`)
      })
    })

    const instanceA = createInstanceFontRegistry()
    const instanceB = createInstanceFontRegistry()
    const listenerA = vi.fn()
    const listenerB = vi.fn()
    instanceA.onAtlasChange(listenerA)
    instanceB.onAtlasChange(listenerB)

    const globalAtlas1 = createMockMsdfAtlas('global-1', 16)
    const globalAtlas2 = createMockMsdfAtlas('global-2', 20)
    const overrideAtlasA = createMockMsdfAtlas('override-a', 28)

    // 全局晚到预加载应同步通知未覆盖的实例 A 和 B。
    setMsdfAtlasForFont('SimHei', 'normal', globalAtlas1.atlas)
    expect(listenerA).toHaveBeenCalledTimes(1)
    expect(listenerA).toHaveBeenCalledWith('SimHei', 'normal')
    expect(listenerB).toHaveBeenCalledTimes(1)
    expect(listenerB).toHaveBeenCalledWith('SimHei', 'normal')

    const runA1 = instanceA.createGlyphTextRun(
      { text: 'A', font: 'SimHei', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    const runB1 = instanceB.createGlyphTextRun(
      { text: 'A', font: 'SimHei', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    expect(runA1.quads[0].texture).toBe(globalAtlas1.texture)
    expect(runB1.quads[0].texture).toBe(globalAtlas1.texture)

    // 实例 A 显式覆盖后，应遮蔽全局更新，不影响实例 B。
    instanceA.setMsdfAtlas('SimHei', 'normal', overrideAtlasA.atlas)
    expect(listenerA).toHaveBeenCalledTimes(2)
    expect(listenerB).toHaveBeenCalledTimes(1)

    setMsdfAtlasForFont('SimHei', 'normal', globalAtlas2.atlas)
    expect(listenerA).toHaveBeenCalledTimes(2)
    expect(listenerB).toHaveBeenCalledTimes(2)

    const runA2 = instanceA.createGlyphTextRun(
      { text: 'A', font: 'SimHei', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    const runB2 = instanceB.createGlyphTextRun(
      { text: 'A', font: 'SimHei', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    expect(runA2.quads[0].texture).toBe(overrideAtlasA.texture)
    expect(runA2.contentW).toBe(28)
    expect(runB2.quads[0].texture).toBe(globalAtlas2.texture)
    expect(runB2.contentW).toBe(20)

    // 销毁实例 A 后，应取消对全局的订阅，且不影响实例 B 与全局纹理。
    instanceA.dispose()
    setMsdfAtlasForFont('SimHei', 'normal', globalAtlas1.atlas)
    expect(listenerA).toHaveBeenCalledTimes(2)
    expect(listenerB).toHaveBeenCalledTimes(3)
    expect(globalAtlas1.disposeSpy).not.toHaveBeenCalled()
    expect(globalAtlas2.disposeSpy).not.toHaveBeenCalled()

    const runBAfterDisposeA = instanceB.createGlyphTextRun(
      { text: 'A', font: 'SimHei', fontSize: 24, fontWeight: 'normal', lineHeight: 1.2, outlineWidth: 0 },
      1
    )
    expect(runBAfterDisposeA.quads[0].texture).toBe(globalAtlas1.texture)
    instanceB.dispose()
  })

  it('isolates symbol icon caches per instance for identical URLs', () => {
    const cacheA = createSymbolIconCache()
    const cacheB = createSymbolIconCache()
    const key = 'https://example.com/pin.png|raw'

    const textureA = new THREE.Texture()
    const textureB = new THREE.Texture()
    const disposeA = vi.spyOn(textureA, 'dispose')
    const disposeB = vi.spyOn(textureB, 'dispose')

    cacheA.set(key, {
      texture: { mode: 4, texture: textureA, width: 16, height: 16, spread: 0, sdfCanvas: null },
      naturalWidth: 16,
      naturalHeight: 16,
      refCount: 1
    })
    cacheB.set(key, {
      texture: { mode: 4, texture: textureB, width: 16, height: 16, spread: 0, sdfCanvas: null },
      naturalWidth: 16,
      naturalHeight: 16,
      refCount: 1
    })

    expect(cacheA.get(key)?.texture.texture).not.toBe(cacheB.get(key)?.texture.texture)

    // 模拟 A 释放引用并销毁纹理。
    const entryA = cacheA.get(key)!
    entryA.refCount -= 1
    if (entryA.refCount <= 0) {
      entryA.texture.texture.dispose()
      cacheA.delete(key)
    }

    expect(disposeA).toHaveBeenCalledTimes(1)
    expect(cacheA.has(key)).toBe(false)
    expect(cacheB.has(key)).toBe(true)
    expect(cacheB.get(key)?.refCount).toBe(1)
    expect(disposeB).not.toHaveBeenCalled()
  })
})
