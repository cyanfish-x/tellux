import { describe, expect, it, vi } from 'vitest'

import { TypedEventBus } from '../lifecycle/TypedEventBus'
import { ViewerLifecycleController } from '../lifecycle/ViewerLifecycleController'
import { ViewerRenderLoop } from '../rendering/ViewerRenderLoop'
import type { TelluxRendererAdapter } from '../rendering/RendererAdapter'
import type { HeightSampler } from '../sampling/HeightSampler'
import type { ViewerErrorEvent, ViewportLayoutSize } from '../types/events'

interface TestEventMap {
  tick: { value: number }
  ping: { label: string }
}

function createFakeRenderer() {
  let loopCallback: ((time: number) => void) | null = null
  const setAnimationLoop = vi.fn((cb: ((time: number) => void) | null) => {
    loopCallback = cb
  })
  return {
    renderer: { setAnimationLoop } as unknown as TelluxRendererAdapter,
    setAnimationLoop,
    triggerAnimationFrame(time: number) {
      loopCallback?.(time)
    },
    hasLoop() {
      return loopCallback !== null
    }
  }
}

function createFakeHeightSampler() {
  return {
    heightSampler: {
      hasPendingMostDetailedSampling: false,
      updateMostDetailedSampling: vi.fn()
    } as unknown as HeightSampler
  }
}

describe('TypedEventBus', () => {
  it('supports on/once/off with idempotent unsubscribe functions', () => {
    const bus = new TypedEventBus<TestEventMap>()
    const seen: number[] = []
    const onceSeen: number[] = []

    const unsubOn = bus.on('tick', (e) => seen.push(e.value))
    const unsubOnce = bus.once('tick', (e) => onceSeen.push(e.value))
    expect(bus.listenerCount('tick')).toBe(2)

    bus.emit('tick', { value: 1 })
    bus.emit('tick', { value: 2 })
    expect(seen).toEqual([1, 2])
    expect(onceSeen).toEqual([1])
    expect(bus.listenerCount('tick')).toBe(1)

    // Unsubscribing twice is safe and idempotent.
    unsubOnce()
    unsubOnce()
    unsubOn()
    unsubOn()
    expect(bus.listenerCount('tick')).toBe(0)

    bus.emit('tick', { value: 3 })
    expect(seen).toEqual([1, 2])

    // off() also removes a pending once listener.
    const removedOnce = vi.fn()
    bus.once('tick', removedOnce)
    expect(bus.listenerCount('tick')).toBe(1)
    bus.off('tick', removedOnce)
    expect(bus.listenerCount('tick')).toBe(0)
    bus.emit('tick', { value: 4 })
    expect(removedOnce).not.toHaveBeenCalled()
  })

  it('handles AbortSignal cancellation, pre-aborted signals, and detaches abort listeners on unsubscribe', () => {
    const bus = new TypedEventBus<TestEventMap>()

    // Already-aborted signal skips registration and returns no-op unsubscribe.
    const preAborted = new AbortController()
    preAborted.abort()
    const preListener = vi.fn()
    const unsubPre = bus.on('tick', preListener, { signal: preAborted.signal })
    expect(bus.listenerCount('tick')).toBe(0)
    unsubPre()
    bus.emit('tick', { value: 1 })
    expect(preListener).not.toHaveBeenCalled()

    // Early abort auto-unsubscribes.
    const controller = new AbortController()
    const abortListener = vi.fn()
    bus.on('tick', abortListener, { signal: controller.signal })
    expect(bus.listenerCount('tick')).toBe(1)
    controller.abort()
    expect(bus.listenerCount('tick')).toBe(0)
    bus.emit('tick', { value: 2 })
    expect(abortListener).not.toHaveBeenCalled()

    // Unsubscribing detaches the abort listener from AbortSignal (no leak).
    const leakController = new AbortController()
    const removeSpy = vi.spyOn(leakController.signal, 'removeEventListener')
    const unsub = bus.on('tick', () => undefined, { signal: leakController.signal })
    unsub()
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function))

    // clear() also detaches bound AbortSignal listeners.
    const clearController = new AbortController()
    const clearRemoveSpy = vi.spyOn(clearController.signal, 'removeEventListener')
    bus.on('ping', () => undefined, { signal: clearController.signal })
    bus.clear()
    expect(clearRemoveSpy).toHaveBeenCalledWith('abort', expect.any(Function))
    expect(bus.listenerCount('ping')).toBe(0)
  })

  it('does not replay historical events and uses snapshot dispatch', () => {
    const bus = new TypedEventBus<TestEventMap>()
    bus.emit('tick', { value: 0 })

    const order: string[] = []
    const late = vi.fn(() => order.push('late'))

    bus.on('tick', () => {
      order.push('a')
      // Add new listener during dispatch — must NOT fire in this emit.
      bus.on('tick', late)
      // Remove listener B during dispatch — snapshot still calls B for this emit.
      bus.off('tick', listenerB)
    })
    const listenerB = () => order.push('b')
    bus.on('tick', listenerB)

    bus.emit('tick', { value: 1 })
    expect(order).toEqual(['a', 'b'])

    // Next emit reflects the updated listener set.
    order.length = 0
    bus.emit('tick', { value: 2 })
    expect(order).toEqual(['a', 'late'])
  })

  it('isolates listener errors without interrupting remaining listeners', () => {
    const onError = vi.fn()
    const bus = new TypedEventBus<TestEventMap>({ onError })
    const boom = new Error('listener boom')
    const after = vi.fn()

    bus.on('tick', () => {
      throw boom
    })
    bus.on('tick', after)

    bus.emit('tick', { value: 42 })
    expect(after).toHaveBeenCalledWith({ value: 42 })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toBe(boom)
    expect(onError.mock.calls[0][1]).toBe('tick')
  })

  it('prevents stale unsubscribe from removing a re-registered listener', () => {
    const bus = new TypedEventBus<TestEventMap>()
    const fn = vi.fn()

    const firstUnsub = bus.on('tick', fn)
    bus.off('tick', fn)
    bus.on('tick', fn)

    firstUnsub()
    expect(bus.listenerCount('tick')).toBe(1)
    bus.emit('tick', { value: 9 })
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('ViewerLifecycleController & ViewerRenderLoop (P5)', () => {
  it('emits strict frame event order in both automatic and manual modes and passes deltaTime in seconds', async () => {
    const fakeViewer = { id: 'viewer-1' }
    const order: string[] = []
    const deltas: number[] = []
    const viewport: ViewportLayoutSize = { width: 800, height: 600 }

    const lifecycle = new ViewerLifecycleController({
      viewer: fakeViewer,
      getViewportSize: () => viewport
    })
    const { renderer, triggerAnimationFrame } = createFakeRenderer()
    const { heightSampler } = createFakeHeightSampler()
    const loop = new ViewerRenderLoop({
      renderer,
      heightSampler,
      lifecycle,
      updateFrame: () => order.push('sceneUpdate'),
      renderFrame: () => {
        order.push('sceneRender')
      }
    })

    lifecycle.on('preUpdate', (e) => {
      order.push('preUpdate')
      deltas.push(e.deltaTime)
    })
    lifecycle.on('postUpdate', () => order.push('postUpdate'))
    lifecycle.on('preRender', () => order.push('preRender'))
    lifecycle.on('postRender', () => order.push('postRender'))
    lifecycle.on('firstRender', (e) => {
      order.push('firstRender')
      expect(e.width).toBe(800)
      expect(e.height).toBe(600)
    })

    // Manual mode: when() only observes and never starts the loop.
    const first = lifecycle.when('firstRender')
    expect(loop.useDefaultRenderLoop).toBe(false)

    // First manual frame commits an empty scene and settles firstRender.
    loop.renderOnce(1000)
    await expect(first).resolves.toBeUndefined()
    expect(order).toEqual([
      'preUpdate',
      'sceneUpdate',
      'postUpdate',
      'preRender',
      'sceneRender',
      'postRender',
      'firstRender'
    ])
    expect(deltas).toEqual([0])

    // Switch to automatic mode: shares exact phase ordering and does not re-emit firstRender.
    order.length = 0
    loop.useDefaultRenderLoop = true
    triggerAnimationFrame(1050)
    expect(order).toEqual([
      'preUpdate',
      'sceneUpdate',
      'postUpdate',
      'preRender',
      'sceneRender',
      'postRender'
    ])
    expect(deltas[1]).toBeCloseTo(0.05, 6)

    // Late when('firstRender') replays success immediately.
    await expect(lifecycle.when('firstRender')).resolves.toBeUndefined()

    loop.dispose()
    lifecycle.destroy()
  })

  it('ignores zero-sized layout (even with internal 1x1 placeholder) and triggers firstRender on real 1x1 or resized non-zero layout', async () => {
    const fakeViewer = { id: 'viewer-size' }
    let layoutSize: ViewportLayoutSize = { width: 0, height: 0 }
    const firstRenderSpy = vi.fn()

    const lifecycle = new ViewerLifecycleController({
      viewer: fakeViewer,
      getViewportSize: () => layoutSize
    })
    lifecycle.on('firstRender', firstRenderSpy)

    const first = lifecycle.when('firstRender')
    let settled = false
    void first.then(() => {
      settled = true
    })

    // Even if renderer renders into an internal 1x1 placeholder, layoutSize is 0x0.
    lifecycle.executeFrame(0, 100, { render: () => true })
    await Promise.resolve()
    expect(settled).toBe(false)
    expect(firstRenderSpy).not.toHaveBeenCalled()

    // Resize to real layout 1x1 -> MUST trigger firstRender.
    layoutSize = { width: 1, height: 1 }
    lifecycle.executeFrame(0.016, 116, { render: () => true })
    await expect(first).resolves.toBeUndefined()
    expect(firstRenderSpy).toHaveBeenCalledTimes(1)
    expect(firstRenderSpy.mock.calls[0][0]).toMatchObject({ width: 1, height: 1 })
  })

  it('does not block firstRender on non-fatal business resource errors (e.g. 404)', async () => {
    const errors: ViewerErrorEvent[] = []
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-404' },
      getViewportSize: () => ({ width: 640, height: 480 })
    })
    lifecycle.on('error', (e) => errors.push(e as unknown as ViewerErrorEvent))

    const first = lifecycle.when('firstRender')
    const resourceError = new Error('404 Not Found: model.glb')
    lifecycle.reportError(resourceError, {
      stage: 'resource',
      resource: 'model.glb',
      fatal: false
    })

    expect(errors).toHaveLength(1)
    expect(errors[0].error).toBe(resourceError)
    expect(errors[0].stage).toBe('resource')
    expect(errors[0].resource).toBe('model.glb')
    expect(errors[0].fatal).toBe(false)

    lifecycle.executeFrame(0, 10, { render: () => undefined })
    await expect(first).resolves.toBeUndefined()
  })

  it('remembers and replays original fatal error occurring before firstRender', async () => {
    const errors: ViewerErrorEvent[] = []
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-fatal' },
      getViewportSize: () => ({ width: 1280, height: 720 })
    })
    lifecycle.on('error', (e) => errors.push(e as unknown as ViewerErrorEvent))

    const first = lifecycle.when('firstRender')
    const fatalError = new Error('WebGL context lost')

    lifecycle.executeFrame(0, 10, {
      render: () => {
        throw fatalError
      }
    })

    await expect(first).rejects.toBe(fatalError)
    expect(errors).toHaveLength(1)
    expect(errors[0].error).toBe(fatalError)
    expect(errors[0].stage).toBe('render')
    expect(errors[0].fatal).toBe(true)

    // Subsequent valid frame must NOT rewrite failed milestone state.
    const firstRenderSpy = vi.fn()
    lifecycle.on('firstRender', firstRenderSpy)
    lifecycle.executeFrame(0.016, 26, { render: () => true })
    expect(firstRenderSpy).not.toHaveBeenCalled()

    // Late waiters receive the exact same original fatal error.
    await expect(lifecycle.when('firstRender')).rejects.toBe(fatalError)
  })

  it('does not retroactively fail a committed frame when postRender or firstRender listeners throw', async () => {
    const errors: ViewerErrorEvent[] = []
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-listener-err' },
      getViewportSize: () => ({ width: 320, height: 240 })
    })
    lifecycle.on('error', (e) => errors.push(e as unknown as ViewerErrorEvent))

    const postErr = new Error('postRender listener error')
    const firstErr = new Error('firstRender listener error')
    const secondFirstRender = vi.fn()

    lifecycle.on('postRender', () => {
      throw postErr
    })
    lifecycle.on('firstRender', () => {
      throw firstErr
    })
    lifecycle.on('firstRender', secondFirstRender)

    const first = lifecycle.when('firstRender')
    const committed = lifecycle.executeFrame(0, 100, { render: () => true })
    expect(committed).toBe(true)
    await expect(first).resolves.toBeUndefined()
    await expect(lifecycle.when('firstRender')).resolves.toBeUndefined()
    expect(secondFirstRender).toHaveBeenCalledTimes(1)
    expect(errors.map((e) => e.error)).toEqual([postErr, firstErr])
    expect(errors.every((e) => e.stage === 'listener' && e.fatal === false)).toBe(true)
  })

  it('guards against infinite recursion when error listeners throw', () => {
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-err-loop' }
    })
    const seen: unknown[] = []
    lifecycle.on('error', (e) => {
      seen.push(e.error)
      throw new Error('error listener failed')
    })

    const initial = new Error('initial')
    expect(() => lifecycle.reportError(initial, { stage: 'resource', fatal: false })).not.toThrow()
    expect(seen).toEqual([initial])
  })

  it('cancels only the aborted waiter without canceling the shared firstRender milestone', async () => {
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-abort' },
      getViewportSize: () => ({ width: 500, height: 500 })
    })
    const c1 = new AbortController()
    const w1 = lifecycle.when('firstRender', { signal: c1.signal })
    const w2 = lifecycle.when('firstRender')

    c1.abort()
    await expect(w1).rejects.toMatchObject({ name: 'AbortError' })

    // Pre-aborted signal rejects immediately with AbortError.
    await expect(lifecycle.when('firstRender', { signal: c1.signal })).rejects.toMatchObject({
      name: 'AbortError'
    })

    // Shared milestone still resolves cleanly for w2.
    lifecycle.executeFrame(0, 10, { render: () => true })
    await expect(w2).resolves.toBeUndefined()
  })

  it('supports idempotent destroy(), rejects pending/future waits, emits destroy once, and prevents revival', async () => {
    const cleanup = vi.fn()
    const destroyListener = vi.fn()
    const postRenderListener = vi.fn()
    const errorListener = vi.fn()
    const lifecycle = new ViewerLifecycleController({
      viewer: { id: 'viewer-destroy' },
      getViewportSize: () => ({ width: 400, height: 300 }),
      onDestroy: cleanup
    })
    lifecycle.on('destroy', destroyListener)
    lifecycle.on('postRender', postRenderListener)
    lifecycle.on('error', errorListener)

    const { renderer, setAnimationLoop, hasLoop } = createFakeRenderer()
    const { heightSampler } = createFakeHeightSampler()
    const loop = new ViewerRenderLoop({
      renderer,
      heightSampler,
      lifecycle,
      renderFrame: vi.fn()
    })
    loop.useDefaultRenderLoop = true
    expect(hasLoop()).toBe(true)

    const pending = lifecycle.when('firstRender')
    lifecycle.destroy()
    loop.dispose()
    // Repeated destroy is a no-op.
    lifecycle.destroy()

    expect(lifecycle.destroyed).toBe(true)
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(destroyListener).toHaveBeenCalledTimes(1)
    expect(hasLoop()).toBe(false)
    expect(setAnimationLoop).toHaveBeenLastCalledWith(null)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })

    // Future waits reject after destroy.
    await expect(lifecycle.when('firstRender')).rejects.toMatchObject({ name: 'AbortError' })

    // Stale callbacks after destroy cannot revive loop or emit events.
    loop.useDefaultRenderLoop = true
    expect(hasLoop()).toBe(false)
    expect(loop.renderOnce(999)).toBe(0)
    expect(lifecycle.executeFrame(0.016, 1000, { render: () => true })).toBe(false)
    lifecycle.reportError(new Error('late error'), { stage: 'resource', fatal: true })
    expect(postRenderListener).not.toHaveBeenCalled()
    expect(errorListener).not.toHaveBeenCalled()
    expect(destroyListener).toHaveBeenCalledTimes(1)
  })
})
