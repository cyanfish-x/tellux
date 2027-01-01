import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import ts from 'typescript'

import {
  PUBLIC_TYPE_EXPORTS,
  PUBLIC_VALUE_EXPORTS,
  THREE_TYPE_EXPORTS,
  THREE_VALUE_EXPORTS,
  assertPackageExportContract,
  findBannedApiSurfaceHits,
  parseBarrelExports
} from '../build/publicApiSurface'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const distIndex = resolve(root, 'dist/index.d.ts')
const distAssets = resolve(root, 'dist/assets.d.ts')
const distThree = resolve(root, 'dist/three.d.ts')
const distAvailable = existsSync(distIndex) && existsSync(distAssets) && existsSync(distThree)

describe.skipIf(!distAvailable)('stable dist API surface (L1-L4)', () => {
  it('L1: keeps package exports and types on the frozen mapping', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      types?: string
      exports?: unknown
    }
    expect(assertPackageExportContract(pkg)).toEqual([])
  })

  it('L1: emits the frozen barrels in dist/index.d.ts, dist/assets.d.ts, and dist/three.d.ts', () => {
    const indexParsed = parseBarrelExports(readFileSync(distIndex, 'utf8'))
    expect(indexParsed.values).toEqual([...PUBLIC_VALUE_EXPORTS])
    expect(indexParsed.types).toEqual([...PUBLIC_TYPE_EXPORTS])

    const assetsParsed = parseBarrelExports(readFileSync(distAssets, 'utf8'))
    expect(assetsParsed.values).toEqual(['telluxAssetFileNames', 'telluxAssetUrls'])
    expect(assetsParsed.types).toEqual(['TelluxAssetName'])

    const threeParsed = parseBarrelExports(readFileSync(distThree, 'utf8'))
    expect(threeParsed.values).toEqual([...THREE_VALUE_EXPORTS])
    expect(threeParsed.types).toEqual([...THREE_TYPE_EXPORTS])
  })

  it('L1: does not leak banned internal members into public declaration surface', () => {
    const publicBarrelFiles = [distIndex, distAssets, distThree]
    const allDistFiles = listDeclarationFiles(resolve(root, 'dist')).map((file) => ({
      file,
      source: readFileSync(file, 'utf8')
    }))
    const barrelHits = findBannedApiSurfaceHits(
      publicBarrelFiles.map((file) => ({
        file,
        source: readFileSync(file, 'utf8')
      }))
    )
    expect(barrelHits).toEqual([])

    // Verify none of the banned member/method leaks appear anywhere in dist,
    // and check public-type leaks specifically on entry-reachable signatures.
    const internalOnlyPatterns = new Set(['HismLayerImpl', 'EntityPickGraphics'])
    const globalHits = findBannedApiSurfaceHits(allDistFiles).filter(
      (hit) => !internalOnlyPatterns.has(hit.pattern)
    )
    expect(globalHits).toEqual([])

    // Verify HismRuntimeStats.d.ts and HismManager.d.ts (publicly re-exported) never expose HismLayerImpl.
    const publicHismHits = findBannedApiSurfaceHits([
      {
        file: resolve(root, 'dist/hism/runtime/HismRuntimeStats.d.ts'),
        source: readFileSync(resolve(root, 'dist/hism/runtime/HismRuntimeStats.d.ts'), 'utf8')
      },
      {
        file: resolve(root, 'dist/hism/core/HismManager.d.ts'),
        source: readFileSync(resolve(root, 'dist/hism/core/HismManager.d.ts'), 'utf8')
      }
    ])
    expect(publicHismHits).toEqual([])

    // Verify Entity class declaration itself does not expose EntityPickGraphics.
    const entityDecl = readFileSync(resolve(root, 'dist/entities/Entity.d.ts'), 'utf8')
    const entityClassStart = entityDecl.indexOf('export declare class Entity')
    expect(entityClassStart).toBeGreaterThanOrEqual(0)
    expect(
      findBannedApiSurfaceHits([
        {
          file: 'dist/entities/Entity.d.ts#Entity',
          source: entityDecl.slice(entityClassStart)
        }
      ])
    ).toEqual([])
  })

  it('L2: enforces non-constructible facades and V2 API contracts from dist', () => {
    const file = resolve(root, 'dist/__consumer_contract__.ts')
    const source = `
      import {
        Viewer,
        Scene,
        Globe,
        Terrain,
        Camera,
        LayerManager,
        ImageryLayer,
        Entity,
        EntityManager,
        PointGraphics,
        PolylineGraphics,
        PolygonGraphics,
        SymbolGraphics,
        IconGraphics,
        TextGraphics,
        HismManager,
        HighlightManager,
        ModelManager,
        SceneTilesetCollection,
        ViewerRenderer,
        Coordinates,
        EnvironmentSettings,
        EffectsSettings
      } from './index'
      import type {
        CameraView,
        PickResult,
        Unsubscribe
      } from './index'
      import { telluxAssetFileNames, telluxAssetUrls } from './assets'
      import type { TelluxAssetName } from './assets'
      import {
        TelluxGlobeControls,
        RTCAutoUniforms,
        applyRTCInstancing,
        setRTCMatrixAt,
        PositionPipeline,
        createRTCPositionPipeline,
        createRTCPositionStage,
        hasTelluxPositionPipeline,
        HismCluster,
        HismPickMarker,
        createInstancedVegetationPipeline,
        createWindSwayLeavesMaterial,
        createWindSwayStage,
        createWindSwayUniforms
      } from './three'
      import type {
        PositionPipelineApplyOptions,
        PositionPipelineComposeOptions,
        PositionPipelineStage,
        PositionPipelineStageContext,
        PositionPipelineStagePhase,
        TelluxRenderer,
        TelluxWebGLRenderer,
        TelluxWebGPURenderer,
        WindSwayLeavesMaterialOptions,
        WindSwayUniformValues
      } from './three'

      type Assert<T extends true> = T
      type Equal<A, B> =
        (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
          ? true
          : false
      type PublicConstructor<T> = T extends abstract new (...args: any[]) => any ? true : false

      type HostedConstructors = Assert<Equal<PublicConstructor<
        | typeof Viewer
        | typeof Scene
        | typeof Globe
        | typeof Terrain
        | typeof Camera
        | typeof LayerManager
        | typeof ImageryLayer
        | typeof Entity
        | typeof EntityManager
        | typeof PointGraphics
        | typeof PolylineGraphics
        | typeof PolygonGraphics
        | typeof SymbolGraphics
        | typeof IconGraphics
        | typeof TextGraphics
        | typeof HismManager
        | typeof HighlightManager
        | typeof ModelManager
        | typeof SceneTilesetCollection
        | typeof ViewerRenderer
        | typeof Coordinates
        | typeof EnvironmentSettings
        | typeof EffectsSettings
      >, false>>

      type _CreateReturnsPromiseViewer = Assert<
        Equal<ReturnType<typeof Viewer.create>, Promise<Viewer>>
      >

      declare const viewer: Viewer
      const _terrain = viewer.scene.globe.terrain
      const _tileLoading = viewer.scene.globe.tileLoading
      const _environment = viewer.scene.environment
      const _anchors = viewer.scene.anchors
      const _instances = viewer.scene.instances
      const _effects = viewer.effects
      const _pipeline = viewer.pipeline
      const _coordinates = viewer.coordinates
      const _highlight = viewer.highlight
      const _resources = viewer.resources
      const _widgets = viewer.widgets
      const _rawRenderer: TelluxRenderer = viewer.renderer.raw

      const _unsubOn: Unsubscribe = viewer.on('click', () => {})
      const _unsubOnce: Unsubscribe = viewer.once('firstRender', () => {})
      const _unsubCheck: () => void = _unsubOn
      void _unsubOnce
      void _unsubCheck

      const _view: CameraView = viewer.camera.getView()
      const _pick: PickResult | null = viewer.pick({ x: 0, y: 0 })
      const _singleH: number | null = viewer.scene.sampleHeight([116, 39])
      const _batchH: (number | null)[] = viewer.scene.sampleHeight([[116, 39]])
      void _view
      void _pick
      void _singleH
      void _batchH

      const _assetName: TelluxAssetName = 'stars'
      void telluxAssetFileNames[_assetName]
      void telluxAssetUrls[_assetName]
      void TelluxGlobeControls
      void RTCAutoUniforms
      void applyRTCInstancing
      void setRTCMatrixAt
      void PositionPipeline
      void createRTCPositionPipeline
      void createRTCPositionStage
      void hasTelluxPositionPipeline
      void HismCluster
      void HismPickMarker
      void createInstancedVegetationPipeline
      void createWindSwayLeavesMaterial
      void createWindSwayStage
      void createWindSwayUniforms
      void _terrain
      void _tileLoading
      void _environment
      void _anchors
      void _instances
      void _effects
      void _pipeline
      void _coordinates
      void _highlight
      void _resources
      void _widgets
      void _rawRenderer
      type _ThreeTypesUsed = [
        PositionPipelineApplyOptions,
        PositionPipelineComposeOptions,
        PositionPipelineStage,
        PositionPipelineStageContext,
        PositionPipelineStagePhase,
        TelluxWebGLRenderer,
        TelluxWebGPURenderer,
        WindSwayLeavesMaterialOptions,
        WindSwayUniformValues
      ]
      type _Keep = [HostedConstructors, _CreateReturnsPromiseViewer, _ThreeTypesUsed]
    `
    const options: ts.CompilerOptions = {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler
    }
    const host = ts.createCompilerHost(options)
    const read = host.readFile.bind(host)
    host.readFile = (path) => (resolve(path) === file ? source : read(path))
    const exists = host.fileExists.bind(host)
    host.fileExists = (path) => resolve(path) === file || exists(path)
    const program = ts.createProgram([file], options, host)
    const diagnostics = ts.getPreEmitDiagnostics(program).map((d) =>
      ts.flattenDiagnosticMessageText(d.messageText, '\n')
    )
    expect(diagnostics).toEqual([])
  })

  it('L4: resolves bare package specifiers and emits consumer .d.ts without private type leaks', () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'tellux-l4-consumer-'))
    const nodeModulesDir = join(tempDir, 'node_modules')
    const outDir = join(tempDir, 'types')
    const consumerFile = join(tempDir, 'consumer.ts')
    try {
      mkdirSync(nodeModulesDir, { recursive: true })
      symlinkSync(root, join(nodeModulesDir, 'tellux'), 'junction')
      symlinkSync(join(root, 'node_modules/three'), join(nodeModulesDir, 'three'), 'junction')

      const consumerSource = `
        import {
          Viewer,
          Anchor,
          type ModelLayer,
          type HismRuntimeStats,
          type CameraView,
          type PickResult,
          type PipelineStageHandle,
          type Unsubscribe
        } from 'tellux'
        import { telluxAssetUrls, type TelluxAssetName } from 'tellux/assets'
        import {
          PositionPipeline,
          createRTCPositionPipeline,
          createWindSwayLeavesMaterial,
          type PositionPipelineStage,
          type WindSwayLeavesMaterialOptions,
          type TelluxRenderer
        } from 'tellux/three'

        export async function createApp(container: HTMLElement): Promise<{
          viewer: Viewer
          view: CameraView
          stop: Unsubscribe
          renderer: TelluxRenderer
        }> {
          const viewer = await Viewer.create(container)
          await viewer.when('firstRender')
          const stop = viewer.on('click', () => {})
          return {
            viewer,
            view: viewer.camera.getView(),
            stop,
            renderer: viewer.renderer.raw
          }
        }

        export function describeModel(model: ModelLayer): string {
          return model.id
        }

        export function readInstanceStats(viewer: Viewer): HismRuntimeStats {
          return viewer.scene.instances.getRuntimeStats()
        }

        export function inspectCamera(viewer: Viewer): CameraView {
          return viewer.camera.getView()
        }

        export function createAnchor(viewer: Viewer): Anchor {
          return viewer.scene.anchors.add({ position: [116.39, 39.9, 0] })
        }

        export function pickAtOrigin(viewer: Viewer): PickResult | null {
          return viewer.pick({ x: 0, y: 0 })
        }

        export function addStage(
          viewer: Viewer,
          effect: Parameters<Viewer['pipeline']['stages']['add']>[0]['effect']
        ): PipelineStageHandle {
          return viewer.pipeline.stages.add({
            id: 'custom',
            phase: 'afterScene',
            effect
          })
        }

        export function getAssetUrl(name: TelluxAssetName): string {
          return telluxAssetUrls[name]
        }

        export function buildPipeline(stage?: PositionPipelineStage): PositionPipeline {
          const pipeline = createRTCPositionPipeline()
          if (stage) pipeline.register(stage)
          return pipeline
        }

        export function buildWindMaterial(options: WindSwayLeavesMaterialOptions) {
          return createWindSwayLeavesMaterial(options)
        }
      `
      writeFileSync(consumerFile, consumerSource, 'utf8')

      const options: ts.CompilerOptions = {
        strict: true,
        declaration: true,
        emitDeclarationOnly: true,
        outDir,
        skipLibCheck: false,
        target: ts.ScriptTarget.ES2021,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        types: []
      }
      const program = ts.createProgram([consumerFile], options)
      const emitResult = program.emit()
      const allDiagnostics = ts
        .getPreEmitDiagnostics(program)
        .concat(emitResult.diagnostics)

      const ownDiagnostics: string[] = []
      const thirdPartyDiagnostics: string[] = []

      for (const diag of allDiagnostics) {
        const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n')
        const fileName = diag.file?.fileName.replace(/\\/g, '/') ?? ''
        const formatted = `${fileName}:${diag.code}: ${message}`
        const isThirdPartyNodeModule =
          fileName.includes('/node_modules/') && !fileName.includes('/node_modules/tellux/dist/')
        if (isThirdPartyNodeModule) {
          thirdPartyDiagnostics.push(formatted)
        } else {
          ownDiagnostics.push(formatted)
        }
      }

      if (thirdPartyDiagnostics.length > 0) {
        console.warn(
          `[L4 skipLibCheck:false] ${thirdPartyDiagnostics.length} third-party node_modules diagnostics ignored (outside Tellux dist):\n${thirdPartyDiagnostics.slice(0, 10).join('\n')}`
        )
      }

      expect(ownDiagnostics).toEqual([])
      expect(emitResult.emitSkipped).toBe(false)
      expect(existsSync(join(outDir, 'consumer.d.ts'))).toBe(true)
    } finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})

function listDeclarationFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = resolve(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...listDeclarationFiles(fullPath))
      continue
    }
    if (entry.name.endsWith('.d.ts')) files.push(fullPath)
  }
  return files
}
