import { afterEach, describe, expect, it, vi } from 'vitest'
import { Texture } from 'three'
import { WaterAreaImageSource } from './WaterAreaImageSource'

afterEach(() => vi.unstubAllGlobals())

describe('WaterAreaImageSource disposal', () => {
  it('allows delayed region releases after force disposal without hiding live accounting errors', async () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {}, fillStyle: '' }) }) })
    const source = new WaterAreaImageSource()
    const texture = new Texture()
    let resolve!: (texture: Texture) => void
    vi.spyOn(source, 'fetchItem').mockImplementation(() => new Promise<Texture>(done => { resolve = done }))
    expect(() => source.release(1, 2, 3)).toThrow('does not exist')
    const pending = source.lock(1, 2, 3)
    source.dispose()
    resolve(texture)
    // 3d-tiles-renderer 0.5: dispose aborts pending fetches; when the fetch
    // settles late the lock promise rejects with AbortError and the item is
    // dropped via disposeItem(null) instead of being handed out.
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await Promise.resolve()
    expect(() => source.release(1, 2, 3)).not.toThrow()
    source.dispose()
  })
})
