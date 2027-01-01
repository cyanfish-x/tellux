import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  UnsupportedCapabilityError,
  assertEffectCapability,
  assertEnvironmentCapability,
  assertEnvironmentOptions,
  evaluateCloudRuntimeState,
  evaluateSkyRuntimeState,
  getBackendCapabilities,
  resolveAntiAliasingMode
} from '../rendering/EnvironmentCapabilities'
import { PipelineManager } from '../rendering/PipelineManager'
import { PostProcessingManager } from '../rendering/PostProcessingManager'
import {
  WEBGPU_AFTER_SCENE_ORDER,
  WEBGPU_BEFORE_TONE_MAPPING_ORDER,
  WebGPUPostProcessingManager,
  type WebGPUPostProcessNode
} from '../rendering/WebGPUPostProcessingManager'
import type { TelluxRendererAdapter, TelluxWebGPURenderer } from '../rendering/RendererAdapter'
import { SceneFrameResources } from '../rendering/SceneFrameResources'
import type { ThreeEffectPass, ThreeRendererWithEffects } from '../effects'
import type { PipelineStageErrorEvent } from '../types/pipeline'

const { renderPipelineInstances, scenePasses } = vi.hoisted(() => ({
  renderPipelineInstances: [] as Array<{
    outputNode: unknown
    needsUpdate: boolean
    render: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  }>,
  scenePasses: [] as Array<{
    kind: string
    contextNode: unknown
    dispose: ReturnType<typeof vi.fn>
    getTextureNode: ReturnType<typeof vi.fn>
    setMRT: ReturnType<typeof vi.fn>
  }>
}))

vi.mock('three/webgpu', async () => {
  const three = await vi.importActual<typeof import('three')>('three')
  return {
    ...three,
    RenderPipeline: class {
      needsUpdate = true
      render = vi.fn()
      dispose = vi.fn()

      constructor(
        readonly renderer: unknown,
        public outputNode: unknown
      ) {
        renderPipelineInstances.push(this)
      }
    }
  }
})

vi.mock('three/tsl', () => ({
  mrt: vi.fn((outputs: Record<string, unknown>) => ({ outputs })),
  normalView: { name: 'normal-view' },
  output: { name: 'output' },
  pass: vi.fn(() => {
    const scenePass = {
      kind: 'scene-pass',
      contextNode: null,
      dispose: vi.fn(),
      getTextureNode: vi.fn(),
      setMRT: vi.fn()
    }
    scenePasses.push(scenePass)
    return scenePass
  })
}))

vi.mock('@takram/three-geospatial/webgpu', () => ({
  highpVelocity: { name: 'highp-velocity' }
}))

interface SimBuffer {
  luminance: number
  bloomTriggered: boolean
  trace: string[]
  symbolApplied: boolean
}

function createMockWebGLHarness(options: {
  bloomEnabled?: boolean
  bloomThreshold?: number
  lensFlareEnabled?: boolean
  smaaEnabled?: boolean
  ditheringEnabled?: boolean
  outlineEnabled?: boolean
  toneMapping?: THREE.ToneMapping
  atmosphereShow?: boolean
} = {}) {
  const frame = new SceneFrameResources()
  const target = new THREE.WebGLRenderTarget(8, 8, {
    depthTexture: new THREE.DepthTexture(8, 8)
  })
  const sim: SimBuffer = {
    luminance: 0.6,
    bloomTriggered: false,
    trace: [],
    symbolApplied: false
  }
  const threshold = options.bloomThreshold ?? 1.0

  let activeChain: ThreeEffectPass[] = []
  const renderer = {
    autoClear: true,
    toneMapping: options.toneMapping ?? THREE.AgXToneMapping,
    getPixelRatio: () => 2,
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    setEffects: vi.fn((effects: ThreeEffectPass[] | null) => {
      activeChain = effects ? [...effects] : []
    })
  } as unknown as ThreeRendererWithEffects

  const makeSysPass = (name: string, fn: () => void): ThreeEffectPass => ({
    setSize: vi.fn(),
    dispose: vi.fn(),
    render: () => {
      sim.trace.push(name)
      fn()
    }
  })

  const symbolOcclusionPass = {
    beginFrame: vi.fn(),
    endFrame: vi.fn(),
    renderAfterComposite: vi.fn(() => {
      sim.trace.push('symbol-post-composite')
      sim.symbolApplied = true
    })
  }

  const manager = Object.assign(Object.create(PostProcessingManager.prototype), {
    frame,
    frameRunning: false,
    frameFailed: false,
    frameError: undefined,
    guardedEffects: new WeakSet<ThreeEffectPass>(),
    guardedCustomPasses: new WeakMap(),
    customStages: [],
    customStageErrorHandler: null,
    viewportWidth: 0,
    viewportHeight: 0,
    viewportPixelRatio: 1,
    effectAdapters: [],
    renderer,
    scene: {
      environment: {
        atmosphere: {
          show: options.atmosphereShow ?? true
        },
        lighting: { mode: 'post-process' },
        clouds: { show: false }
      }
    },
    effects: {
      bloom: { enabled: options.bloomEnabled ?? true },
      lensFlare: { enabled: options.lensFlareEnabled ?? false },
      antiAliasing: { mode: (options.smaaEnabled ?? true) ? 'smaa' : 'none' },
      dithering: { enabled: options.ditheringEnabled ?? false }
    },
    highlight: {
      outline: { enabled: options.outlineEnabled ?? false }
    },
    camera: new THREE.PerspectiveCamera(),
    atmosphere: {
      aerialPerspectiveEffect: { normalBuffer: null },
      setCloudsEnabled: vi.fn(),
      applyCloudAltitudeFade: vi.fn(),
      syncCloudAtmosphereComposition: vi.fn()
    },
    getCurrentHeight: () => 1000,
    entityRenderer: undefined,
    groundClampPass: undefined,
    symbolOcclusionPass,
    getPointCloudEdlState: () => ({ enabled: false, strength: 1, radius: 1 }),
    pointCloudEdlPass: { enabled: false, setStrength: vi.fn(), setRadius: vi.fn(), dispose: vi.fn() },
    transparentAtmosphere: { postProcessLighting: { value: true }, dispose: vi.fn() },
    cloudAtmosphereAdapter: makeSysPass('clouds', () => {}),
    atmosphereAdapter: makeSysPass('atmosphere', () => {}),
    opaqueNormalAdapter: makeSysPass('opaque-normal', () => {}),
    lightingMaskPass: makeSysPass('lighting-mask', () => {}),
    bloomAdapter: makeSysPass('bloom', () => {
      if (sim.luminance >= threshold) {
        sim.bloomTriggered = true
        sim.luminance += (sim.luminance - threshold) * 0.5 + 0.25
      }
    }),
    lensFlareAdapter: makeSysPass('lens-flare', () => {}),
    smaaAdapter: makeSysPass('smaa', () => {}),
    ditheringAdapter: makeSysPass('dithering', () => {}),
    outlineAdapter: makeSysPass('outline', () => {}),
    cloudPassActive: false,
    currentEffectsKey: '',
    activeEffects: [],
    sceneSubmission: {
      atmosphereEnabled: true,
      beginFrame: () => frame.begin(),
      endFrame: () => frame.end(),
      dispose: vi.fn(),
      opaque: makeSysPass('scene-opaque', () => {}),
      transparent: makeSysPass('scene-transparent', () => {})
    },
    syncLensFlareSettings: vi.fn(),
    syncBloomSettings: vi.fn()
  }) as PostProcessingManager

  manager.applyEffects()

  const renderOnce = (baseLuminance = 0.6) => {
    sim.luminance = baseLuminance
    sim.bloomTriggered = false
    sim.trace = []
    sim.symbolApplied = false
    manager.renderFrame(() => {
      frame.publish(target)
      for (const pass of activeChain) {
        pass.render(renderer, target, target, 0.016, false)
      }
      // Three.js final ToneMapping + linear->sRGB output conversion executes once after setEffects.
      sim.trace.push(renderer.toneMapping === THREE.NoToneMapping ? 'output-conversion' : 'tone-mapping+output')
    })
    return {
      luminance: sim.luminance,
      bloomTriggered: sim.bloomTriggered,
      trace: [...sim.trace],
      symbolApplied: sim.symbolApplied
    }
  }

  return {
    manager,
    renderer,
    sim,
    symbolOcclusionPass,
    renderOnce,
    getActiveChain: () => activeChain,
    dispose: () => {
      manager.dispose()
      target.dispose()
    }
  }
}

interface ColorState {
  luminance: number
  bloomTriggered: boolean
  trace: string[]
}

interface ColorNode {
  readonly label: string
  readonly evaluate: (input: ColorState) => ColorState
}

function createWebGPUAdapter() {
  let delegate: ((scene: THREE.Object3D, camera: THREE.Camera) => void) | null = null
  return {
    adapter: {
      setRenderDelegate(nextDelegate) {
        delegate = nextDelegate
      }
    } as Pick<TelluxRendererAdapter, 'setRenderDelegate'> as TelluxRendererAdapter,
    render(scene: THREE.Scene, camera: THREE.Camera) {
      delegate?.(scene, camera)
    },
    get delegate() {
      return delegate
    }
  }
}

function createMockWebGPUHarness(options: { bloomThreshold?: number; toneMapping?: THREE.ToneMapping } = {}) {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera()
  const renderer = {
    toneMapping: options.toneMapping ?? THREE.AgXToneMapping,
    getPixelRatio: () => 2
  } as unknown as TelluxWebGPURenderer
  const adapter = createWebGPUAdapter()
  const manager = new WebGPUPostProcessingManager(adapter.adapter, renderer, scene, camera)
  const threshold = options.bloomThreshold ?? 1.0

  const sceneNode: ColorNode = {
    label: 'scene-hdr',
    evaluate: (state) => ({
      ...state,
      trace: [...state.trace, 'scene-hdr']
    })
  }
  manager.setSceneCompositor(sceneNode as unknown as WebGPUPostProcessNode)

  // Built-in system stages matching real WebGPU managers.
  manager.addStage({
    id: 'bloom',
    order: 90,
    compose: (input) => {
      const prev = input as unknown as ColorNode
      return {
        label: 'bloom',
        evaluate: (state: ColorState) => {
          const next = prev.evaluate(state)
          if (next.luminance >= threshold) {
            return {
              luminance: next.luminance + (next.luminance - threshold) * 0.5 + 0.25,
              bloomTriggered: true,
              trace: [...next.trace, 'bloom']
            }
          }
          return { ...next, trace: [...next.trace, 'bloom'] }
        }
      } as unknown as WebGPUPostProcessNode
    }
  })
  manager.addStage({
    id: 'lens-flare',
    order: 100,
    compose: (input) => {
      const prev = input as unknown as ColorNode
      return {
        label: 'lens-flare',
        evaluate: (state: ColorState) => {
          const next = prev.evaluate(state)
          return { ...next, trace: [...next.trace, 'lens-flare'] }
        }
      } as unknown as WebGPUPostProcessNode
    }
  })
  manager.addStage({
    id: 'temporal-antialias',
    order: 200,
    sceneAttachments: ['velocity'],
    compose: (input) => {
      const prev = input as unknown as ColorNode
      return {
        label: 'temporal-antialias',
        evaluate: (state: ColorState) => {
          const next = prev.evaluate(state)
          return { ...next, trace: [...next.trace, 'temporal-antialias'] }
        }
      } as unknown as WebGPUPostProcessNode
    }
  })

  const evaluateGraph = (baseLuminance = 0.6) => {
    const pipeline = renderPipelineInstances[renderPipelineInstances.length - 1]!
    adapter.render(scene, camera)
    const root = pipeline.outputNode as ColorNode
    const result = root.evaluate({
      luminance: baseLuminance,
      bloomTriggered: false,
      trace: []
    })
    return {
      ...result,
      trace: [
        ...result.trace,
        renderer.toneMapping === THREE.NoToneMapping ? 'output-conversion' : 'tone-mapping+output'
      ]
    }
  }

  return {
    scene,
    camera,
    renderer,
    adapter,
    manager,
    evaluateGraph,
    getPipeline: () => renderPipelineInstances[renderPipelineInstances.length - 1]!
  }
}

describe('Pipeline Prototype B — logical phases, capability matrix, and lifecycle', () => {
  beforeEach(() => {
    renderPipelineInstances.length = 0
    scenePasses.length = 0
  })

  describe('supports() & validation contract', () => {
    it('accepts only afterScene and beforeToneMapping with color input on both backends', () => {
      const webgl = createMockWebGLHarness()
      const webglPipeline = new PipelineManager({
        backend: 'webgl',
        postProcessing: webgl.manager,
        camera: new THREE.PerspectiveCamera(),
        renderer: webgl.renderer
      })
      const webgpu = createMockWebGPUHarness()
      const webgpuPipeline = new PipelineManager({
        backend: 'webgpu',
        postProcessing: webgpu.manager
      })

      for (const pipeline of [webglPipeline, webgpuPipeline]) {
        expect(pipeline.supports({ phase: 'afterScene' })).toBe(true)
        expect(pipeline.supports({ phase: 'afterScene', requires: ['color'] })).toBe(true)
        expect(pipeline.supports({ phase: 'beforeToneMapping' })).toBe(true)
        expect(pipeline.supports({ phase: 'beforeToneMapping', requires: ['color'] })).toBe(true)

        expect(pipeline.supports({ phase: 'afterOpaque' })).toBe(false)
        expect(pipeline.supports({ phase: 'beforeTransparent' })).toBe(false)
        expect(pipeline.supports({ phase: 'afterToneMapping' })).toBe(false)
        expect(pipeline.supports({ phase: 'afterScene', requires: ['depth'] })).toBe(false)
        expect(pipeline.supports({ phase: 'afterScene', requires: ['normal'] })).toBe(false)
        expect(pipeline.supports({ phase: 'beforeToneMapping', requires: ['velocity'] })).toBe(false)
        expect(pipeline.supports({ phase: 'afterScene', requires: ['color', 'depth'] })).toBe(false)
      }

      webglPipeline.dispose()
      webgl.dispose()
      webgpuPipeline.dispose()
      webgpu.manager.dispose()
    })

    it('rejects duplicate ID, unsupported phase, unsupported resource, and missing backend impl without altering pipeline', () => {
      const webgl = createMockWebGLHarness()
      const pipeline = new PipelineManager({
        backend: 'webgl',
        postProcessing: webgl.manager,
        camera: new THREE.PerspectiveCamera(),
        renderer: webgl.renderer
      })

      const identity = pipeline.stages.add({
        id: 'identity',
        phase: 'afterScene',
        effect: {
          webgl: () => ({ setSize() {}, dispose() {}, render() {} })
        }
      })
      const chainBefore = [...webgl.getActiveChain()]

      expect(() => pipeline.stages.add({
        id: 'identity',
        phase: 'afterScene',
        effect: { webgl: () => ({ setSize() {}, dispose() {}, render() {} }) }
      })).toThrow(/already registered.*webgl/i)

      expect(() => pipeline.stages.add({
        id: 'bad-phase',
        phase: 'afterOpaque' as never,
        effect: { webgl: () => ({ setSize() {}, dispose() {}, render() {} }) }
      })).toThrow(/pipeline\.phase\.afterOpaque.*webgl/i)

      expect(() => pipeline.stages.add({
        id: 'bad-resource',
        phase: 'afterScene',
        requires: ['depth'] as never,
        effect: { webgl: () => ({ setSize() {}, dispose() {}, render() {} }) }
      })).toThrow(/pipeline\.resource\.depth.*webgl/i)

      expect(() => pipeline.stages.add({
        id: 'webgpu-only',
        phase: 'afterScene',
        effect: { webgpu: (input) => input }
      })).toThrow(/pipeline\.effect\.webgl.*webgl/i)

      expect(pipeline.stages.size).toBe(1)
      expect(pipeline.stages.get('identity')).toBe(identity)
      expect(webgl.getActiveChain()).toEqual(chainBefore)

      pipeline.dispose()
      webgl.dispose()
    })
  })

  describe('WebGL backend — Prototype B color transform & lifecycle', () => {
    it('compares baseline, identity, afterScene gain, and beforeToneMapping gain relative to Bloom threshold', () => {
      const harness = createMockWebGLHarness({ bloomEnabled: true, bloomThreshold: 1.0 })
      const pipeline = new PipelineManager({
        backend: 'webgl',
        postProcessing: harness.manager,
        camera: new THREE.PerspectiveCamera(),
        renderer: harness.renderer
      })

      // 1. Baseline without extensions
      const baseline = harness.renderOnce(0.6)
      expect(baseline.bloomTriggered).toBe(false)
      expect(baseline.luminance).toBeCloseTo(0.6)
      expect(baseline.symbolApplied).toBe(true)
      expect(baseline.trace.indexOf('symbol-post-composite')).toBe(baseline.trace.length - 1)
      expect(baseline.trace.filter((t) => t === 'tone-mapping+output')).toHaveLength(1)

      // 2. Identity effect matches baseline
      const identity = pipeline.stages.add({
        id: 'identity',
        phase: 'afterScene',
        effect: {
          webgl: () => ({
            setSize() {},
            dispose() {},
            render: () => {
              harness.sim.trace.push('identity')
            }
          })
        }
      })
      const idResult = harness.renderOnce(0.6)
      expect(idResult.luminance).toBeCloseTo(baseline.luminance)
      expect(idResult.bloomTriggered).toBe(false)
      expect(idResult.trace.indexOf('identity')).toBeGreaterThan(idResult.trace.indexOf('scene-transparent'))
      expect(idResult.trace.indexOf('identity')).toBeLessThan(idResult.trace.indexOf('bloom'))
      identity.remove()

      // 3. Gain (x2) at afterScene boosts 0.6 -> 1.2 BEFORE Bloom -> Bloom triggers!
      let symbolSeenInAfterScene = false
      const afterGain = pipeline.stages.add({
        id: 'gain',
        phase: 'afterScene',
        effect: {
          webgl: () => ({
            setSize() {},
            dispose() {},
            render: () => {
              symbolSeenInAfterScene = harness.sim.symbolApplied
              harness.sim.trace.push('gain-afterScene')
              harness.sim.luminance *= 2.0
            }
          })
        }
      })
      const afterResult = harness.renderOnce(0.6)
      expect(afterResult.bloomTriggered).toBe(true)
      expect(afterResult.luminance).toBeCloseTo(1.55) // 1.2 + (1.2 - 1.0)*0.5 + 0.25
      expect(symbolSeenInAfterScene).toBe(false)
      expect(afterResult.trace.indexOf('gain-afterScene')).toBeLessThan(afterResult.trace.indexOf('bloom'))
      expect(afterResult.trace.indexOf('symbol-post-composite')).toBeGreaterThan(afterResult.trace.indexOf('tone-mapping+output'))

      // Disable stage -> restores baseline output
      afterGain.enabled = false
      const disabledResult = harness.renderOnce(0.6)
      expect(disabledResult.bloomTriggered).toBe(false)
      expect(disabledResult.luminance).toBeCloseTo(0.6)
      expect(disabledResult.trace).not.toContain('gain-afterScene')

      // Re-enable -> effect returns
      afterGain.enabled = true
      expect(harness.renderOnce(0.6).bloomTriggered).toBe(true)
      afterGain.remove()

      // 4. Gain (x2) at beforeToneMapping runs AFTER Bloom -> Bloom does NOT trigger!
      let symbolSeenBeforeTM = false
      const beforeGain = pipeline.stages.add({
        id: 'gain',
        phase: 'beforeToneMapping',
        effect: {
          webgl: () => ({
            setSize() {},
            dispose() {},
            render: () => {
              symbolSeenBeforeTM = harness.sim.symbolApplied
              harness.sim.trace.push('gain-beforeTM')
              harness.sim.luminance *= 2.0
            }
          })
        }
      })
      const beforeResult = harness.renderOnce(0.6)
      expect(beforeResult.bloomTriggered).toBe(false)
      expect(beforeResult.luminance).toBeCloseTo(1.2)
      expect(symbolSeenBeforeTM).toBe(false)
      expect(beforeResult.trace.indexOf('gain-beforeTM')).toBeGreaterThan(beforeResult.trace.indexOf('bloom'))
      expect(beforeResult.trace.indexOf('gain-beforeTM')).toBeLessThan(beforeResult.trace.indexOf('tone-mapping+output'))
      expect(beforeResult.trace.filter((t) => t === 'tone-mapping+output')).toHaveLength(1)

      // Even with tone mapping disabled, beforeToneMapping remains before output conversion.
      harness.renderer.toneMapping = THREE.NoToneMapping
      const noTmResult = harness.renderOnce(0.6)
      expect(noTmResult.trace.indexOf('gain-beforeTM')).toBeLessThan(noTmResult.trace.indexOf('output-conversion'))
      beforeGain.remove()

      pipeline.dispose()
      harness.dispose()
    })

    it('handles resize, exactly-once disposal, removeAll keeping system effects, inspect snapshot, and stale/foreign handles', () => {
      const harness = createMockWebGLHarness({ bloomEnabled: true, smaaEnabled: true })
      const pipeline = new PipelineManager({
        backend: 'webgl',
        postProcessing: harness.manager,
        camera: new THREE.PerspectiveCamera(),
        renderer: harness.renderer
      })
      const otherHarness = createMockWebGLHarness()
      const otherPipeline = new PipelineManager({
        backend: 'webgl',
        postProcessing: otherHarness.manager,
        camera: new THREE.PerspectiveCamera(),
        renderer: otherHarness.renderer
      })

      const setSize = vi.fn()
      const effectDispose = vi.fn()
      const passDispose = vi.fn()

      harness.manager.setSize(800, 600)
      const stageA = pipeline.stages.add({
        id: 'stage-a',
        phase: 'afterScene',
        effect: {
          setSize,
          dispose: effectDispose,
          webgl: () => ({
            pass: {
              setSize: vi.fn(),
              dispose: passDispose,
              render() {}
            }
          })
        }
      })
      expect(setSize).toHaveBeenLastCalledWith(800, 600, 2)
      harness.manager.setSize(1280, 720)
      expect(setSize).toHaveBeenLastCalledWith(1280, 720, 2)

      // Collection iteration contract
      expect(pipeline.stages.size).toBe(1)
      expect(pipeline.stages.has('stage-a')).toBe(true)
      expect(pipeline.stages.get('stage-a')).toBe(stageA)
      expect(pipeline.stages.list()).toEqual([stageA])
      expect([...pipeline.stages]).toEqual([stageA])

      // Inspection snapshot is frozen and ordered
      const snap = pipeline.inspect()
      expect(Object.isFrozen(snap)).toBe(true)
      expect(Object.isFrozen(snap.stages)).toBe(true)
      expect(snap.backend).toBe('webgl')
      const ids = snap.stages.map((s) => s.id)
      expect(ids.indexOf('stage-a')).toBeGreaterThan(ids.indexOf('scene'))
      expect(ids.indexOf('stage-a')).toBeLessThan(ids.indexOf('bloom'))
      expect(ids.indexOf('bloom')).toBeLessThan(ids.indexOf('smaa'))
      expect(ids.indexOf('smaa')).toBeLessThan(ids.indexOf('output'))

      // Cross-instance handle removal returns false
      expect(otherPipeline.stages.remove(stageA)).toBe(false)
      expect(pipeline.stages.has('stage-a')).toBe(true)

      // Double remove and stale handle after re-add
      expect(stageA.remove()).toBe(true)
      expect(stageA.removed).toBe(true)
      expect(stageA.remove()).toBe(false)
      expect(effectDispose).toHaveBeenCalledTimes(1)
      expect(passDispose).toHaveBeenCalledTimes(1)

      const stageAReborn = pipeline.stages.add({
        id: 'stage-a',
        phase: 'beforeToneMapping',
        effect: {
          webgl: () => ({ setSize() {}, dispose() {}, render() {} })
        }
      })
      expect(pipeline.stages.remove(stageA)).toBe(false)
      expect(pipeline.stages.get('stage-a')).toBe(stageAReborn)

      // removeAll removes only user stages, keeping system effects intact
      pipeline.stages.removeAll()
      expect(pipeline.stages.size).toBe(0)
      const afterClearIds = pipeline.inspect().stages.map((s) => s.id)
      expect(afterClearIds).toContain('scene')
      expect(afterClearIds).toContain('bloom')
      expect(afterClearIds).toContain('smaa')
      expect(afterClearIds).toContain('output')
      expect(afterClearIds).not.toContain('stage-a')

      pipeline.dispose()
      pipeline.dispose()
      expect(effectDispose).toHaveBeenCalledTimes(1)
      expect(passDispose).toHaveBeenCalledTimes(1)
      otherPipeline.dispose()
      otherHarness.dispose()
      harness.dispose()
    })

    it('rolls back build failure and isolates render failure so the next frame recovers', () => {
      const harness = createMockWebGLHarness({ bloomEnabled: true })
      const errors: PipelineStageErrorEvent[] = []
      const pipeline = new PipelineManager(
        {
          backend: 'webgl',
          postProcessing: harness.manager,
          camera: new THREE.PerspectiveCamera(),
          renderer: harness.renderer
        },
        { onError: (event) => errors.push(event) }
      )

      const failedDispose = vi.fn()
      expect(() => pipeline.stages.add({
        id: 'bad-build',
        phase: 'afterScene',
        effect: {
          dispose: failedDispose,
          webgl: () => {
            throw new Error('shader compile failed')
          }
        }
      })).toThrow(/bad-build.*shader compile failed/)
      expect(failedDispose).toHaveBeenCalledTimes(1)
      expect(pipeline.stages.size).toBe(0)
      expect(errors).toHaveLength(1)
      expect(errors[0]!.stageId).toBe('bad-build')
      expect(errors[0]!.stage).toBe('build')

      // Render failure isolates stage, restores renderer state, and recovers next frame.
      let shouldThrow = true
      const buggy = pipeline.stages.add({
        id: 'buggy-runtime',
        phase: 'afterScene',
        effect: {
          webgl: () => ({
            setSize() {},
            dispose() {},
            render: (renderer) => {
              renderer.autoClear = false
              renderer.toneMapping = THREE.NoToneMapping
              if (shouldThrow) {
                throw new Error('runtime boom')
              }
              harness.sim.trace.push('buggy-runtime')
            }
          })
        }
      })

      const frame1 = harness.renderOnce(0.6)
      expect(harness.renderer.autoClear).toBe(true)
      expect(harness.renderer.toneMapping).toBe(THREE.AgXToneMapping)
      expect(buggy.enabled).toBe(false)
      expect(errors).toHaveLength(2)
      expect(errors[1]!.stageId).toBe('buggy-runtime')
      expect(errors[1]!.stage).toBe('render')
      expect(frame1.symbolApplied).toBe(true)

      // Next frame renders cleanly without the quarantined stage.
      shouldThrow = false
      const frame2 = harness.renderOnce(0.6)
      expect(frame2.trace).not.toContain('buggy-runtime')
      expect(frame2.trace).toContain('bloom')
      expect(frame2.symbolApplied).toBe(true)

      pipeline.dispose()
      harness.dispose()
    })
  })

  describe('WebGPU backend — Prototype B node graph & lifecycle', () => {
    it('compares baseline, identity, afterScene gain, and beforeToneMapping gain relative to Bloom threshold', () => {
      const harness = createMockWebGPUHarness({ bloomThreshold: 1.0 })
      const pipeline = new PipelineManager({
        backend: 'webgpu',
        postProcessing: harness.manager
      })

      const baseline = harness.evaluateGraph(0.6)
      expect(baseline.bloomTriggered).toBe(false)
      expect(baseline.luminance).toBeCloseTo(0.6)
      expect(baseline.trace).toEqual(['scene-hdr', 'bloom', 'lens-flare', 'temporal-antialias', 'tone-mapping+output'])

      // Identity transform matches baseline
      const identity = pipeline.stages.add({
        id: 'identity',
        phase: 'afterScene',
        effect: {
          webgpu: (input) => input
        }
      })
      const idRes = harness.evaluateGraph(0.6)
      expect(idRes.luminance).toBeCloseTo(baseline.luminance)
      expect(idRes.bloomTriggered).toBe(false)
      identity.remove()

      // Gain at afterScene (order 50 < bloom 90) triggers Bloom
      const afterGain = pipeline.stages.add({
        id: 'gain',
        phase: 'afterScene',
        effect: {
          webgpu: (input) => {
            const prev = input as unknown as ColorNode
            return {
              label: 'gain-afterScene',
              evaluate: (state: ColorState) => {
                const next = prev.evaluate(state)
                return {
                  ...next,
                  luminance: next.luminance * 2.0,
                  trace: [...next.trace, 'gain-afterScene']
                }
              }
            } as unknown as WebGPUPostProcessNode
          }
        }
      })
      const afterRes = harness.evaluateGraph(0.6)
      expect(afterRes.bloomTriggered).toBe(true)
      expect(afterRes.luminance).toBeCloseTo(1.55)
      expect(afterRes.trace.indexOf('gain-afterScene')).toBeLessThan(afterRes.trace.indexOf('bloom'))

      // Disable stage -> restores baseline
      afterGain.enabled = false
      const disabledRes = harness.evaluateGraph(0.6)
      expect(disabledRes.bloomTriggered).toBe(false)
      expect(disabledRes.luminance).toBeCloseTo(0.6)
      afterGain.enabled = true
      expect(harness.evaluateGraph(0.6).bloomTriggered).toBe(true)
      afterGain.remove()

      // Gain at beforeToneMapping (order 150 > lens-flare 100, < taa 200) does NOT trigger Bloom
      const beforeGain = pipeline.stages.add({
        id: 'gain',
        phase: 'beforeToneMapping',
        effect: {
          webgpu: (input) => {
            const prev = input as unknown as ColorNode
            return {
              label: 'gain-beforeTM',
              evaluate: (state: ColorState) => {
                const next = prev.evaluate(state)
                return {
                  ...next,
                  luminance: next.luminance * 2.0,
                  trace: [...next.trace, 'gain-beforeTM']
                }
              }
            } as unknown as WebGPUPostProcessNode
          }
        }
      })
      const beforeRes = harness.evaluateGraph(0.6)
      expect(beforeRes.bloomTriggered).toBe(false)
      expect(beforeRes.luminance).toBeCloseTo(1.2)
      expect(beforeRes.trace.indexOf('gain-beforeTM')).toBeGreaterThan(beforeRes.trace.indexOf('lens-flare'))
      expect(beforeRes.trace.indexOf('gain-beforeTM')).toBeLessThan(beforeRes.trace.indexOf('temporal-antialias'))
      expect(beforeRes.trace.indexOf('gain-beforeTM')).toBeLessThan(beforeRes.trace.indexOf('tone-mapping+output'))

      expect(WEBGPU_AFTER_SCENE_ORDER).toBeLessThan(90)
      expect(WEBGPU_BEFORE_TONE_MAPPING_ORDER).toBeGreaterThan(100)
      expect(WEBGPU_BEFORE_TONE_MAPPING_ORDER).toBeLessThan(200)

      const snap = pipeline.inspect()
      expect(snap.backend).toBe('webgpu')
      expect(Object.isFrozen(snap)).toBe(true)
      const ids = snap.stages.map((s) => s.id)
      expect(ids.indexOf('gain')).toBeGreaterThan(ids.indexOf('lens-flare'))
      expect(ids.indexOf('gain')).toBeLessThan(ids.indexOf('temporal-antialias'))

      beforeGain.remove()
      pipeline.dispose()
      harness.manager.dispose()
    })

    it('rolls back build failure, isolates render failure, handles resize, disposes once, and preserves system stages on removeAll', () => {
      const harness = createMockWebGPUHarness()
      const errors: PipelineStageErrorEvent[] = []
      const pipeline = new PipelineManager(
        {
          backend: 'webgpu',
          postProcessing: harness.manager
        },
        { onError: (event) => errors.push(event) }
      )

      const validOutputBefore = harness.getPipeline().outputNode
      const badDispose = vi.fn()
      expect(() => pipeline.stages.add({
        id: 'bad-wgsl',
        phase: 'afterScene',
        effect: {
          dispose: badDispose,
          webgpu: () => {
            throw new Error('wgsl node error')
          }
        }
      })).toThrow(/bad-wgsl.*wgsl node error/)

      expect(harness.getPipeline().outputNode).toBe(validOutputBefore)
      expect(badDispose).toHaveBeenCalledTimes(1)
      expect(errors).toHaveLength(1)
      expect(errors[0]!.stageId).toBe('bad-wgsl')
      expect(errors[0]!.stage).toBe('build')

      const setSize = vi.fn()
      const goodDispose = vi.fn()
      harness.manager.setSize(640, 480)
      const goodStage = pipeline.stages.add({
        id: 'good-stage',
        phase: 'afterScene',
        effect: {
          setSize,
          dispose: goodDispose,
          webgpu: (input) => input
        }
      })
      expect(setSize).toHaveBeenLastCalledWith(640, 480, 2)
      harness.manager.setSize(1024, 768)
      expect(setSize).toHaveBeenLastCalledWith(1024, 768, 2)

      // Runtime failure on renderPipeline.render() quarantines user stage and recovers next frame.
      harness.getPipeline().render.mockImplementationOnce(() => {
        throw new Error('gpu execution error')
      })
      expect(() => harness.adapter.render(harness.scene, harness.camera)).not.toThrow()
      expect(goodStage.enabled).toBe(false)
      expect(errors).toHaveLength(2)
      expect(errors[1]!.stageId).toBe('good-stage')
      expect(errors[1]!.stage).toBe('render')

      // Next frame renders cleanly on system pipeline.
      const recovered = harness.evaluateGraph(0.6)
      expect(recovered.trace).toEqual(['scene-hdr', 'bloom', 'lens-flare', 'temporal-antialias', 'tone-mapping+output'])

      // removeAll preserves system stages and disposes user stage exactly once.
      pipeline.stages.removeAll()
      expect(pipeline.stages.size).toBe(0)
      expect(goodDispose).toHaveBeenCalledTimes(1)
      const remainingIds = pipeline.inspect().stages.map((s) => s.id)
      expect(remainingIds).toContain('bloom')
      expect(remainingIds).toContain('lens-flare')
      expect(remainingIds).toContain('temporal-antialias')

      pipeline.dispose()
      harness.manager.dispose()
      expect(goodDispose).toHaveBeenCalledTimes(1)
    })
  })

  describe('Environment & built-in effects capability matrix', () => {
    it('resolves antiAliasing modes and rejects unsupported explicit requests with structured errors', () => {
      expect(resolveAntiAliasingMode('webgl', 'auto')).toBe('smaa')
      expect(resolveAntiAliasingMode('webgl', undefined)).toBe('smaa')
      expect(resolveAntiAliasingMode('webgl', 'smaa')).toBe('smaa')
      expect(resolveAntiAliasingMode('webgl', 'none')).toBe('none')

      expect(resolveAntiAliasingMode('webgpu', 'auto')).toBe('none')
      expect(resolveAntiAliasingMode('webgpu', undefined)).toBe('none')
      expect(resolveAntiAliasingMode('webgpu', 'taa')).toBe('taa')
      expect(resolveAntiAliasingMode('webgpu', 'none')).toBe('none')

      expect(() => resolveAntiAliasingMode('webgl', 'taa')).toThrow(UnsupportedCapabilityError)
      try {
        resolveAntiAliasingMode('webgl', 'taa')
      } catch (error) {
        const err = error as UnsupportedCapabilityError
        expect(err.capability).toBe('antiAliasing.taa')
        expect(err.backend).toBe('webgl')
        expect(err.alternatives.length).toBeGreaterThan(0)
      }

      expect(() => resolveAntiAliasingMode('webgpu', 'smaa')).toThrow(UnsupportedCapabilityError)
      try {
        resolveAntiAliasingMode('webgpu', 'smaa')
      } catch (error) {
        const err = error as UnsupportedCapabilityError
        expect(err.capability).toBe('antiAliasing.smaa')
        expect(err.backend).toBe('webgpu')
        expect(err.alternatives.length).toBeGreaterThan(0)
      }
    })

    it('throws when enabling unsupported dithering, outline, or clouds, and never throws when disabled', () => {
      expect(() => assertEffectCapability('webgpu', 'dithering', true)).toThrow(UnsupportedCapabilityError)
      expect(() => assertEffectCapability('webgpu', 'dithering', false)).not.toThrow()
      expect(() => assertEffectCapability('webgpu', 'dithering', undefined)).not.toThrow()

      expect(() => assertEffectCapability('webgpu', 'outline', true)).toThrow(UnsupportedCapabilityError)
      expect(() => assertEffectCapability('webgpu', 'outline', false)).not.toThrow()

      expect(() => assertEnvironmentCapability('webgpu', 'clouds', true)).toThrow(UnsupportedCapabilityError)
      expect(() => assertEnvironmentCapability('webgpu', 'clouds', false)).not.toThrow()

      expect(() => assertEffectCapability('webgl', 'dithering', true)).not.toThrow()
      expect(() => assertEffectCapability('webgl', 'outline', true)).not.toThrow()
      expect(() => assertEnvironmentCapability('webgl', 'clouds', true)).not.toThrow()

      expect(() => assertEnvironmentOptions('webgpu', {
        antiAliasing: { mode: 'none' },
        dithering: false,
        outline: { enabled: false },
        clouds: { show: false }
      })).not.toThrow()

      expect(() => assertEnvironmentOptions('webgpu', {
        clouds: { show: true }
      })).toThrow(/environment\.clouds.*webgpu/i)

      expect(getBackendCapabilities('webgl').environment.lightingMaskPass).toBe(true)
      expect(getBackendCapabilities('webgpu').environment.lightingMaskPass).toBe(false)
    })

    it('separates clouds.show intent from clouds.active runtime state and preserves sky/atmosphere dependency', () => {
      // WebGPU backend lacks clouds
      expect(evaluateCloudRuntimeState({
        backend: 'webgpu',
        show: true,
        atmosphereShow: true,
        texturesReady: true,
        cameraHeight: 1000
      })).toEqual({
        show: true,
        active: false,
        fade: 0,
        reason: 'backend-unsupported'
      })

      // WebGL: atmosphere off pauses clouds without mutating intent
      const noAtmo = evaluateCloudRuntimeState({
        backend: 'webgl',
        show: true,
        atmosphereShow: false,
        texturesReady: true,
        cameraHeight: 1000
      })
      expect(noAtmo.show).toBe(true)
      expect(noAtmo.active).toBe(false)
      expect(noAtmo.reason).toBe('atmosphere-disabled')

      // WebGL: textures not ready
      const noTex = evaluateCloudRuntimeState({
        backend: 'webgl',
        show: true,
        atmosphereShow: true,
        texturesReady: false,
        cameraHeight: 1000
      })
      expect(noTex.show).toBe(true)
      expect(noTex.active).toBe(false)
      expect(noTex.reason).toBe('textures-not-ready')

      // WebGL: high altitude disables clouds with hysteresis on descent
      const space = evaluateCloudRuntimeState({
        backend: 'webgl',
        show: true,
        atmosphereShow: true,
        texturesReady: true,
        cameraHeight: 45_000,
        wasActive: true
      })
      expect(space.show).toBe(true)
      expect(space.active).toBe(false)
      expect(space.reason).toBe('altitude-out-of-range')

      const hysteresis = evaluateCloudRuntimeState({
        backend: 'webgl',
        show: true,
        atmosphereShow: true,
        texturesReady: true,
        cameraHeight: 38_500,
        wasActive: false
      })
      expect(hysteresis.show).toBe(true)
      expect(hysteresis.active).toBe(false)

      // Conditions restored -> automatically active again, intent preserved
      const restored = evaluateCloudRuntimeState({
        backend: 'webgl',
        show: true,
        atmosphereShow: true,
        texturesReady: true,
        cameraHeight: 10_000,
        wasActive: false
      })
      expect(restored.show).toBe(true)
      expect(restored.active).toBe(true)
      expect(restored.fade).toBe(1)
      expect(restored.reason).toBeNull()

      // Sky depends on atmosphere on both backends
      for (const backend of ['webgl', 'webgpu'] as const) {
        expect(evaluateSkyRuntimeState({
          backend,
          skyShow: true,
          atmosphereShow: false
        })).toEqual({
          show: true,
          active: false,
          independentSkySupported: false,
          reason: 'requires-atmosphere'
        })
        expect(evaluateSkyRuntimeState({
          backend,
          skyShow: true,
          atmosphereShow: true
        })).toEqual({
          show: true,
          active: true,
          independentSkySupported: false,
          reason: null
        })
        expect(evaluateSkyRuntimeState({
          backend,
          skyShow: false,
          atmosphereShow: true
        })).toEqual({
          show: false,
          active: false,
          independentSkySupported: false,
          reason: 'hidden-by-user'
        })
      }
    })
  })
})
