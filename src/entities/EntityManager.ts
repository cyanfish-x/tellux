import * as THREE from 'three'
import type { EntityOptions, EntityTransparencyMode, LonLatHeightLike } from '../types'
import {
  createEntity,
  Entity,
  getEntityPickGraphics,
  getEntityRoot,
  refreshEntityColors,
  updateEntity
} from './Entity'
import type { EllipsoidLike, GroundClampContext } from './groundClamp'
import { resolveColor, type ResolveColor } from './invertToneMapping'
import type { FontRegistry } from './GlyphAtlas'
import type { SymbolIconCache } from './SymbolGraphic'

/**
 * 实体透明渲染控制句柄，与 `scene.entities.transparency` 同构。
 *
 * Runtime entity transparency controls, isomorphic with
 * `scene.entities.transparency`.
 */
export interface EntityTransparencyControl {
  /**
   * 实体透明渲染模式。
   *
   * Entity transparency rendering mode.
   */
  mode: EntityTransparencyMode
}

export interface EntityManagerOptions {
  scene: THREE.Scene
  toVector3: (input: LonLatHeightLike, target: THREE.Vector3) => THREE.Vector3
  /** 当地椭球 getter（贴地几何构建用）。 */
  ellipsoid: () => EllipsoidLike
  /** 贴地渲染依赖；无贴地 pass（如 WebGPU）时为 `null`。 */
  groundClamp: GroundClampContext | null
  /** 渲染器像素比 getter（symbol 像素尺寸 / 文字 SDF 超采样用）。 */
  pixelRatio: () => number
  /**
   * 当前 Viewer 的实体颜色解析函数；未提供时使用默认 AgX / exposure 1。
   *
   * Entity color resolver for the current Viewer. Defaults to AgX / exposure 1.
   */
  resolveColor?: ResolveColor
  fontRegistry?: FontRegistry
  iconCache?: SymbolIconCache
  /** 初始透明渲染模式，默认 `'auto'`。Initial transparency rendering mode, defaults to `'auto'`. */
  transparencyMode?: EntityTransparencyMode
  /** 透明渲染模式变更回调。Callback invoked when transparency mode changes. */
  onTransparencyModeChange?: (mode: EntityTransparencyMode) => void
  /** 可选外部共享的透明设置对象（与 `scene.entities.transparency` 共享同一状态）。Optional shared transparency control state. */
  transparency?: EntityTransparencyControl
}

export let createEntityManager: (options: EntityManagerOptions) => EntityManager

const entityManagerInternal = new WeakMap<
  EntityManager,
  {
    readonly root: THREE.Group
    syncResolution: (width: number, height: number, pixelRatio: number) => void
    update: (deltaTime: number) => void
    refreshColors: () => void
    dispose: () => void
  }
>()

export function getEntityManagerRoot(manager: EntityManager): THREE.Group | undefined {
  return entityManagerInternal.get(manager)?.root
}

export function syncEntityManagerResolution(
  manager: EntityManager,
  width: number,
  height: number,
  pixelRatio: number
) {
  entityManagerInternal.get(manager)?.syncResolution(width, height, pixelRatio)
}

export function updateEntityManager(manager: EntityManager, deltaTime: number): void {
  entityManagerInternal.get(manager)?.update(deltaTime)
}

export function refreshEntityManagerColors(manager: EntityManager): void {
  entityManagerInternal.get(manager)?.refreshColors()
}

export function disposeEntityManager(manager: EntityManager): void {
  entityManagerInternal.get(manager)?.dispose()
}

/**
 * 实体集合管理器。提供 `scene.entities` 上的增删查改接口，并维护一个
 * 挂在场景根节点下的 `THREE.Group` 容器。
 *
 * Entity collection manager. Provides the add/remove/query API exposed on
 * `scene.entities` and owns a `THREE.Group` container attached under the
 * scene root.
 */
export class EntityManager implements Iterable<Entity> {
  static {
    createEntityManager = (options) => new EntityManager(options)
  }

  /**
   * 实体透明渲染设置，与初始化选项 `scene.entities.transparency` 同构。
   *
   * Entity transparency settings, isomorphic with `scene.entities.transparency`.
   */
  readonly transparency: EntityTransparencyControl

  private readonly entities = new Map<string, Entity>()
  private readonly entitiesRoot = new THREE.Group()
  private nextEntityId = 0
  private lastWidth = 0
  private lastHeight = 0
  private lastPixelRatio = 1
  private transparencyMode: EntityTransparencyMode

  private constructor(private readonly options: EntityManagerOptions) {
    this.transparencyMode = options.transparency?.mode ?? options.transparencyMode ?? 'auto'
    const self = this
    this.transparency = options.transparency ?? {
      get mode() {
        return self.transparencyMode
      },
      set mode(value: EntityTransparencyMode) {
        if (self.transparencyMode === value) return
        self.transparencyMode = value
        self.options.onTransparencyModeChange?.(value)
      }
    }
    this.entitiesRoot.name = 'tellux-entities'
    this.options.scene.add(this.entitiesRoot)
    entityManagerInternal.set(this, {
      get root() {
        return self.entitiesRoot
      },
      syncResolution: (width, height, pixelRatio) => {
        self.lastWidth = width
        self.lastHeight = height
        self.lastPixelRatio = pixelRatio
        self.entities.forEach((entity) => {
          const graphics = getEntityPickGraphics(entity)
          graphics?.polyline?.syncResolution(width, height)
          graphics?.symbol?.syncResolution(width, height, pixelRatio)
        })
      },
      update: (deltaTime) => self.#update(deltaTime),
      refreshColors: () => self.#refreshColors(),
      dispose: () => self.#dispose()
    })
  }

  /** 当前实体数量。Current number of entities. */
  get size(): number {
    return this.entities.size
  }

  /** 添加实体并同步返回句柄。Adds an entity and synchronously returns its handle. */
  add(options: EntityOptions): Entity {
    const id = options.id ?? this.createEntityId()
    if (this.entities.has(id)) {
      throw new Error(`Viewer: entity "${id}" already exists.`)
    }

    const entity = createEntity(id, options, {
      toVector3: this.options.toVector3,
      removeEntity: (target) => this.removeEntity(target),
      ellipsoid: this.options.ellipsoid,
      groundClamp: this.options.groundClamp,
      pixelRatio: this.options.pixelRatio,
      resolveColor: this.options.resolveColor ?? resolveColor,
      fontRegistry: this.options.fontRegistry,
      iconCache: this.options.iconCache
    })
    this.entities.set(id, entity)
    const root = getEntityRoot(entity)
    if (root) {
      this.entitiesRoot.add(root)
    }
    // 把当前分辨率 / 像素比推给新实体，确保 add 后无需等 resize 即正确渲染。
    // Push current resolution / pixel ratio so the new entity renders correctly
    // without waiting for a resize.
    if (this.lastWidth > 0) {
      const graphics = getEntityPickGraphics(entity)
      graphics?.polyline?.syncResolution(this.lastWidth, this.lastHeight)
      graphics?.symbol?.syncResolution(this.lastWidth, this.lastHeight, this.lastPixelRatio)
    }
    return entity
  }

  /**
   * 按 id 或实体句柄移除实体。
   * 传入句柄时会校验所属集合与对象身份，防止跨集合或旧句柄误删新对象。
   *
   * Removes an entity by id or handle. Validates ownership and identity when
   * given a handle so stale or foreign handles never remove a replacement.
   */
  remove(target: string | Entity): boolean {
    if (typeof target === 'string') {
      const entity = this.entities.get(target)
      if (!entity) return false
      return entity.remove()
    }
    const existing = this.entities.get(target.id)
    if (!existing || existing !== target) return false
    return existing.remove()
  }

  /** 按 id 获取实体；不存在时返回 `null`。Gets an entity by id, or `null` if absent. */
  get(id: string): Entity | null {
    return this.entities.get(id) ?? null
  }

  /** 判断集合是否包含指定 id 的实体。Returns whether an entity with the given id exists. */
  has(id: string): boolean {
    return this.entities.has(id)
  }

  /** 返回当前实体的有序快照数组。Returns an ordered snapshot array of current entities. */
  list(): Entity[] {
    return Array.from(this.entities.values())
  }

  /** 按顺序迭代当前实体快照。Iterates over an ordered snapshot of current entities. */
  [Symbol.iterator](): IterableIterator<Entity> {
    return this.list()[Symbol.iterator]()
  }

  /** 移除集合内全部实体。Removes all entities from the collection. */
  removeAll(): void {
    Array.from(this.entities.values()).forEach((entity) => entity.remove())
  }

  #update(deltaTime: number) {
    this.entities.forEach((entity) => updateEntity(entity, deltaTime))
  }

  /** 重新解析已有实体颜色。Re-resolves colors for existing entities. */
  #refreshColors() {
    this.entities.forEach((entity) => refreshEntityColors(entity))
  }

  #dispose() {
    Array.from(this.entities.values()).forEach((entity) => entity.remove())
    this.entities.clear()
    this.options.scene.remove(this.entitiesRoot)
  }

  private removeEntity(entity: Entity) {
    if (this.entities.get(entity.id) !== entity) return
    this.entities.delete(entity.id)
    const root = getEntityRoot(entity)
    if (root) {
      this.entitiesRoot.remove(root)
    }
  }

  private createEntityId(): string {
    do {
      this.nextEntityId += 1
    } while (this.entities.has(`entity-${this.nextEntityId}`))
    return `entity-${this.nextEntityId}`
  }
}
