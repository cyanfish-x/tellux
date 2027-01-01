import * as THREE from 'three'
import type { EntityManager } from './entities/EntityManager'
import type { Globe } from './Globe'
import type { HismManager } from './hism/core/HismManager'
import type { LayerManager } from './LayerManager'
import { isLonLatPointList } from './lonlat'
import type { ModelManager } from './models/ModelManager'
import type { HeightSampler } from './sampling/HeightSampler'
import {
  applyEnvironmentAtmosphere,
  applyEnvironmentClouds,
  updateEnvironmentFallbackAmbient,
  type EnvironmentSettings
} from './scene/EnvironmentSettings'
import type { AnchorManager } from './space/AnchorManager'
import type { SceneTilesetCollection } from './tiles/SceneTilesetCollection'
import type {
  LonLatLike,
  SampleHeightMostDetailedOptions,
  SampleHeightOptions
} from './types'

/**
 * {@link Scene} 承载的领域子系统集合。
 *
 * Domain subsystems owned by a {@link Scene} instance.
 */
export interface SceneDomains {
  /** 地球表面与唯一地形源门面。Globe surface and singleton terrain facade. */
  readonly globe: Globe
  /** 表面叠加图层集合。Surface overlay layer collection. */
  readonly overlays: LayerManager
  /** 场景 3D Tiles 集合。Scene 3D Tiles collection. */
  readonly tilesets: SceneTilesetCollection
  /** 引擎托管 glTF 模型集合。Engine-managed glTF model collection. */
  readonly models: ModelManager
  /** 地理实体集合（含 `transparency`）。Geographic entity collection (with `transparency`). */
  readonly entities: EntityManager
  /** 批量实例化图层集合。Instanced layer collection. */
  readonly instances: HismManager
  /** 局部参考系锚点集合。Local reference frame anchor collection. */
  readonly anchors: AnchorManager
  /** 高度采样器。Height sampler. */
  readonly heightSampler: HeightSampler
}

/**
 * 创建 {@link Scene} 时的内部选项。
 *
 * Package-internal options for creating a {@link Scene}.
 */
export interface CreateSceneOptions {
  /** 底层 Three.js 场景；缺省时新建。Underlying Three.js scene; created when omitted. */
  raw?: THREE.Scene
  /** 自然环境单一状态源门面。Single-source-of-truth natural environment settings. */
  environment: EnvironmentSettings
  /** 可选直接绑定的领域子系统集合。Optional domain subsystems bound at creation time. */
  domains?: SceneDomains
}

interface SceneInternalRuntime {
  domains: SceneDomains | null
  syncRuntimeEffects: () => void
  updateFallbackAmbientLight: (currentHeight: number) => void
}

const sceneRuntime = new WeakMap<Scene, SceneInternalRuntime>()

/** 创建 {@link Scene} 的包内工厂。Package-internal factory for {@link Scene}. */
export let createScene: (options: CreateSceneOptions) => Scene

/** 包内钩子：在 Viewer 初始化完成后绑定全部场景领域子系统。Package-internal hook: bind scene domains. */
export let bindSceneDomains: (scene: Scene, domains: SceneDomains) => void

export function syncSceneRuntimeEffects(scene: Scene): void {
  sceneRuntime.get(scene)?.syncRuntimeEffects()
}

export function updateSceneFallbackAmbientLight(scene: Scene, currentHeight: number): void {
  sceneRuntime.get(scene)?.updateFallbackAmbientLight(currentHeight)
}

/**
 * 场景领域门面与底层 Three.js 场景。
 *
 * 通常通过 {@link Viewer.scene} 访问，承载地球与地形、自然环境、六大场景集合及高度采样入口。
 *
 * Scene domain facade and underlying Three.js scene.
 *
 * Access this through {@link Viewer.scene}. Owns the globe and terrain,
 * natural environment settings, all six scene collections, and height sampling.
 */
export class Scene {
  static {
    createScene = (options) => new Scene(options)
    bindSceneDomains = (scene, domains) => {
      const runtime = sceneRuntime.get(scene)
      if (!runtime) {
        throw new Error('Scene runtime state is missing.')
      }
      runtime.domains = domains
    }
  }

  /**
   * 底层 Three.js 场景，可用于添加自定义对象。
   *
   * Underlying Three.js scene for adding custom objects.
   */
  readonly raw: THREE.Scene
  /**
   * 自然环境单一状态源（平级包含 `atmosphere` / `sky` / `lighting` / `clouds`）。
   *
   * Single-source-of-truth natural environment settings (`atmosphere` / `sky` /
   * `lighting` / `clouds`).
   */
  readonly environment: EnvironmentSettings

  private constructor(options: CreateSceneOptions) {
    this.raw = options.raw ?? new THREE.Scene()
    this.environment = options.environment
    sceneRuntime.set(this, {
      domains: options.domains ?? null,
      syncRuntimeEffects: () => {
        applyEnvironmentAtmosphere(this.environment)
        applyEnvironmentClouds(this.environment)
      },
      updateFallbackAmbientLight: (currentHeight) => {
        updateEnvironmentFallbackAmbient(this.environment, currentHeight)
      }
    })
  }

  /**
   * 地球表面与唯一地形源门面（`scene.globe`）。
   *
   * Globe surface and singleton terrain facade (`scene.globe`).
   */
  get globe(): Globe {
    return this.requireDomains().globe
  }

  /**
   * 表面叠加图层集合（`scene.overlays`）。
   *
   * Surface overlay layer collection (`scene.overlays`).
   */
  get overlays(): LayerManager {
    return this.requireDomains().overlays
  }

  /**
   * 场景 3D Tiles 集合（`scene.tilesets`）。
   *
   * Scene 3D Tiles collection (`scene.tilesets`).
   */
  get tilesets(): SceneTilesetCollection {
    return this.requireDomains().tilesets
  }

  /**
   * 引擎托管 glTF 模型集合（`scene.models`）。
   *
   * Engine-managed glTF model collection (`scene.models`).
   */
  get models(): ModelManager {
    return this.requireDomains().models
  }

  /**
   * 地理业务实体集合（`scene.entities`，含 `transparency`）。
   *
   * Geographic entity collection (`scene.entities`, including `transparency`).
   */
  get entities(): EntityManager {
    return this.requireDomains().entities
  }

  /**
   * 批量实例化图层集合（`scene.instances`）。
   *
   * Instanced layer collection (`scene.instances`).
   */
  get instances(): HismManager {
    return this.requireDomains().instances
  }

  /**
   * 局部参考系锚点集合（`scene.anchors`）。
   *
   * Local reference frame anchor collection (`scene.anchors`).
   */
  get anchors(): AnchorManager {
    return this.requireDomains().anchors
  }

  /**
   * 采样指定经纬度在当前已加载内容上的表面高度。未命中时返回 `null`（高度 `0` 为有效值）。
   *
   * Samples the surface height at longitude/latitude from currently loaded
   * content. Returns `null` when no surface is hit (`0` is a valid height).
   */
  sampleHeight(point: LonLatLike, options?: SampleHeightOptions): number | null
  sampleHeight(points: readonly LonLatLike[], options?: SampleHeightOptions): (number | null)[]
  sampleHeight(
    pointOrPoints: LonLatLike | readonly LonLatLike[],
    options: SampleHeightOptions = {}
  ): number | null | (number | null)[] {
    const sampler = this.requireDomains().heightSampler
    if (isLonLatPointList(pointOrPoints)) {
      return sampler.sampleHeight(pointOrPoints, options)
    }
    return sampler.sampleHeight(pointOrPoints, options)
  }

  /**
   * 以更高精度异步采样经纬度的表面高度。未命中返回 `null`，取消时以 `AbortError` 拒绝。
   *
   * Asynchronously samples surface height at longitude/latitude with higher
   * detail. Returns `null` on miss and rejects with `AbortError` when aborted.
   */
  sampleHeightMostDetailed(
    point: LonLatLike,
    options?: SampleHeightMostDetailedOptions
  ): Promise<number | null>
  sampleHeightMostDetailed(
    points: readonly LonLatLike[],
    options?: SampleHeightMostDetailedOptions
  ): Promise<(number | null)[]>
  sampleHeightMostDetailed(
    pointOrPoints: LonLatLike | readonly LonLatLike[],
    options: SampleHeightMostDetailedOptions = {}
  ): Promise<number | null> | Promise<(number | null)[]> {
    const sampler = this.requireDomains().heightSampler
    if (isLonLatPointList(pointOrPoints)) {
      return sampler.sampleHeightMostDetailed(pointOrPoints, options)
    }
    return sampler.sampleHeightMostDetailed(pointOrPoints, options)
  }

  private requireDomains(): SceneDomains {
    const domains = sceneRuntime.get(this)?.domains
    if (!domains) {
      throw new Error('Scene domains are not bound yet.')
    }
    return domains
  }
}

export type { ResolvedSceneOptions } from './scene/SceneSettings'
