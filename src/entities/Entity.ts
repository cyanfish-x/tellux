import * as THREE from 'three'
import type { EntityOptions, LonLatHeightLike } from '../types'
import { PointGraphic } from './PointGraphic'
import { PolylineGraphic } from './PolylineGraphic'
import { PolygonGraphic } from './PolygonGraphic'
import { GroundPolylineGraphic } from './GroundPolylineGraphic'
import { GroundPolygonGraphic } from './GroundPolygonGraphic'
import { SymbolGraphic, type SymbolIconCache } from './SymbolGraphic'
import type { FontRegistry } from './GlyphAtlas'
import {
  createPointGraphics,
  createPolygonGraphics,
  createPolylineGraphics,
  createSymbolGraphics
} from './EntityGraphics'
import { tagObject3DWithEntity } from '../sampling/EntityPicker'
import type {
  EllipsoidLike,
  GroundClampContext,
  PolylinePickable
} from './groundClamp'
import {
  resolveColor as defaultResolveColor,
  type ResolveColor
} from './invertToneMapping'

export interface EntityPickGraphics {
  readonly point: PointGraphic | null
  readonly polyline: PolylinePickable | null
  readonly symbol: SymbolGraphic | null
}

const entityPickGraphics = new WeakMap<Entity, EntityPickGraphics>()
const entityInternal = new WeakMap<Entity, {
  readonly root: THREE.Group
  update: (deltaTime: number) => void
  refreshColors: () => void
  dispose: () => void
}>()

export let createEntity: (id: string, options: EntityOptions, context: EntityContext) => Entity

export function getEntityPickGraphics(entity: Entity): EntityPickGraphics | undefined {
  return entityPickGraphics.get(entity)
}

export function getEntityRoot(entity: Entity): THREE.Group | undefined {
  return entityInternal.get(entity)?.root
}

export function updateEntity(entity: Entity, deltaTime: number): void {
  entityInternal.get(entity)?.update(deltaTime)
}

export function refreshEntityColors(entity: Entity): void {
  entityInternal.get(entity)?.refreshColors()
}

export function disposeEntity(entity: Entity): void {
  entityInternal.get(entity)?.dispose()
}

export interface EntityContext {
  toVector3: (input: LonLatHeightLike, target: THREE.Vector3) => THREE.Vector3
  removeEntity: (entity: Entity) => void
  /** 当地椭球（贴地几何构建用）；getter 形式以跟随 terrain 切换。 */
  ellipsoid: () => EllipsoidLike
  /** 贴地渲染依赖；无贴地 pass（如 WebGPU）时为 `null`。 */
  groundClamp: GroundClampContext | null
  /** 渲染器像素比 getter（symbol 像素尺寸 / 文字 SDF 超采样用）。 */
  pixelRatio: () => number
  /**
   * 当前 Viewer 的实体颜色解析函数；未提供时使用默认解析器。
   *
   * Entity color resolver for the current Viewer. Uses the default resolver when omitted.
   */
  resolveColor?: ResolveColor
  fontRegistry?: FontRegistry
  iconCache?: SymbolIconCache
}

/**
 * 实体。一个实体可以挂载任意组合的点、线、面图形组件，共享同一个 id、
 * 位置和自定义属性。
 *
 * An entity may attach any combination of point, polyline and polygon graphics
 * that share the same id, position and custom properties.
 */
export class Entity {
  static {
    createEntity = (id, options, context) => new Entity(id, options, context)
  }

  readonly id: string
  private root: THREE.Group
  private pointGraphic: PointGraphic | null = null
  private polylineGraphic: PolylineGraphic | null = null
  private polygonGraphic: PolygonGraphic | null = null
  private groundPolylineGraphic: GroundPolylineGraphic | null = null
  private groundPolygonGraphic: GroundPolygonGraphic | null = null
  private symbolGraphic: SymbolGraphic | null = null
  private groundGroup: THREE.Group | null = null
  private groundClampRoot: THREE.Group | null = null
  private currentPosition: LonLatHeightLike | null
  private currentShow: boolean
  private isRemoved = false
  private readonly resolveColor: ResolveColor

  private constructor(
    id: string,
    options: EntityOptions,
    private readonly context: EntityContext
  ) {
    this.resolveColor = this.context.resolveColor ?? defaultResolveColor
    this.id = id
    this.currentShow = options.show ?? true
    this.currentPosition = options.position ?? null
    if (options.properties) {
      Object.assign(this.properties, options.properties)
    }
    this.root = new THREE.Group()
    this.root.name = id
    this.root.visible = this.currentShow
    tagObject3DWithEntity(this.root, this)

    if (options.point) {
      const position = new THREE.Vector3()
      if (options.position) {
        this.context.toVector3(options.position, position)
      }
      this.pointGraphic = new PointGraphic({
        position,
        options: options.point,
        resolveColor: this.resolveColor
      })
      this.root.add(this.pointGraphic.object3D)
    }

    if (options.polyline) {
      this.buildPolyline(id, options)
    }

    if (options.polygon) {
      this.buildPolygon(id, options)
    }

    if (options.symbol) {
      const position = new THREE.Vector3()
      if (options.position) {
        this.context.toVector3(options.position, position)
      }
      this.symbolGraphic = new SymbolGraphic({
        position,
        options: options.symbol,
        pixelRatio: this.context.pixelRatio(),
        fontRegistry: this.context.fontRegistry,
        iconCache: this.context.iconCache
      })
      this.root.add(this.symbolGraphic.object3D)
    }

    const self = this
    entityPickGraphics.set(this, {
      get point() {
        return self.pointGraphic
      },
      get polyline() {
        return self.polylineGraphic ?? self.groundPolylineGraphic
      },
      get symbol() {
        return self.symbolGraphic
      }
    })
    entityInternal.set(this, {
      get root() {
        return self.root
      },
      update: (deltaTime) => self.#update(deltaTime),
      refreshColors: () => self.#refreshColors(),
      dispose: () => {
        self.remove()
      }
    })
  }

  /**
   * 折线分发：`clamp: true` 且有贴地 pass 时走 GPU 深度分类
   * 的 {@link GroundPolylineGraphic}（挂到共享 groundClampRoot 下的每实体子组）；
   * 否则走普通 {@link PolylineGraphic}（挂到实体自身 root）。
   */
  private buildPolyline(id: string, options: EntityOptions) {
    const polyline = options.polyline!
    const clamp = polyline.clamp === true
    const groundClamp = this.context.groundClamp

    if (clamp && groundClamp) {
      this.groundPolylineGraphic = new GroundPolylineGraphic({
        positions: polyline.positions,
        options: polyline,
        ellipsoid: this.context.ellipsoid(),
        uniforms: groundClamp.uniforms,
        resolveColor: this.resolveColor
      })
      this.ensureGroundGroup(id, groundClamp.root).add(this.groundPolylineGraphic.object3D)
      return
    }

    if (clamp) {
      console.warn(`[tellux] 实体 "${id}" 的贴地折线降级为绝对高：当前渲染器不支持贴地（需 WebGL）。`)
    }

    const worldPositions = polyline.positions.map((input) => {
      const target = new THREE.Vector3()
      this.context.toVector3(input, target)
      return target
    })
    this.polylineGraphic = new PolylineGraphic({
      worldPositions,
      options: polyline,
      resolveColor: this.resolveColor
    })
    this.root.add(this.polylineGraphic.object3D)
  }

  /**
   * 多边形分发：`clamp: true` 且有贴地 pass 时走 GPU 深度分类
   * 的 {@link GroundPolygonGraphic}；否则走普通 {@link PolygonGraphic}。贴地时
   * `height` 按设计被忽略（§4.2）；`extrudeHeight` / `outline` 暂未支持，告警忽略。
   */
  private buildPolygon(id: string, options: EntityOptions) {
    const polygon = options.polygon!
    const clamp = polygon.clamp === true
    const groundClamp = this.context.groundClamp

    if (clamp && groundClamp) {
      if (polygon.extrudeHeight !== undefined) {
        console.warn(`[tellux] 实体 "${id}"：贴地面暂不支持 extrudeHeight（后续阶段），已忽略。`)
      }
      if (polygon.outline) {
        console.warn(`[tellux] 实体 "${id}"：贴地面暂不支持 outline（后续阶段），已忽略。`)
      }
      if ((polygon.fill ?? true) === false) {
        console.warn(`[tellux] 实体 "${id}"：贴地面 fill:false 且无 outline，跳过绘制。`)
        return
      }
      this.groundPolygonGraphic = new GroundPolygonGraphic({
        positions: polygon.positions,
        options: polygon,
        ellipsoid: this.context.ellipsoid(),
        uniforms: groundClamp.uniforms,
        resolveColor: this.resolveColor
      })
      this.ensureGroundGroup(id, groundClamp.root).add(this.groundPolygonGraphic.object3D)
      return
    }

    if (clamp) {
      console.warn(`[tellux] 实体 "${id}" 的贴地面降级为绝对高：当前渲染器不支持贴地（需 WebGL）。`)
    }

    const worldPositions = polygon.positions.map((input) => {
      const target = new THREE.Vector3()
      this.context.toVector3(input, target)
      return target
    })
    this.polygonGraphic = new PolygonGraphic({
      worldPositions,
      options: polygon,
      resolveColor: this.resolveColor
    })
    this.root.add(this.polygonGraphic.object3D)
  }

  /** 每实体一个的贴地子组（挂在共享 groundClampRoot 下），show/remove 与实体同步。 */
  private ensureGroundGroup(id: string, groundClampRoot: THREE.Group): THREE.Group {
    if (this.groundGroup) return this.groundGroup
    const group = new THREE.Group()
    group.name = `${id}-ground`
    group.visible = this.currentShow
    tagObject3DWithEntity(group, this)
    groundClampRoot.add(group)
    this.groundGroup = group
    this.groundClampRoot = groundClampRoot
    return group
  }

  /** 实体是否已被移除。Whether this entity has been removed. */
  get removed(): boolean {
    return this.isRemoved
  }

  get show() {
    return this.currentShow
  }

  set show(value: boolean) {
    if (this.isRemoved) return
    this.currentShow = value
    this.root.visible = value
    if (this.groundGroup) this.groundGroup.visible = value
  }

  /**
   * 实体经纬高位置；未设置位置时为 `null`。
   *
   * Entity geographic position, or `null` when unset.
   */
  get position(): LonLatHeightLike | null {
    return this.currentPosition
  }

  set position(value: LonLatHeightLike | null | undefined) {
    if (this.isRemoved) return
    const next = value ?? null
    this.currentPosition = next
    if (next && (this.pointGraphic || this.symbolGraphic)) {
      const target = new THREE.Vector3()
      this.context.toVector3(next, target)
      this.pointGraphic?.setPosition(target)
      this.symbolGraphic?.setPosition(target)
    }
  }

  /** 点图形句柄；未挂载时为 `null`。Point graphics handle, or `null`. */
  get point() {
    return this.pointGraphic ? createPointGraphics(this.pointGraphic) : null
  }

  /** 折线图形句柄（含贴地折线）；未挂载时为 `null`。Polyline graphics handle (including ground-clamped), or `null`. */
  get polyline() {
    const graphic = this.polylineGraphic ?? this.groundPolylineGraphic
    return graphic ? createPolylineGraphics(graphic) : null
  }

  /** 多边形图形句柄（含贴地多边形）；未挂载时为 `null`。Polygon graphics handle (including ground-clamped), or `null`. */
  get polygon() {
    const graphic = this.polygonGraphic ?? this.groundPolygonGraphic
    return graphic ? createPolygonGraphics(graphic) : null
  }

  /** Symbol 图形句柄；未挂载时为 `null`。Symbol graphics handle, or `null`. */
  get symbol() {
    return this.symbolGraphic ? createSymbolGraphics(this.symbolGraphic) : null
  }

  /** 自定义属性。Custom properties. */
  readonly properties: Record<string, unknown> = {}

  #update(deltaTime: number) {
    if (this.isRemoved) return
    // 首期几何无动画，保留接口对齐 ModelManager.update。
    // First-phase geometry has no animation; the interface is kept to mirror ModelManager.update.
    void deltaTime
  }

  /** 重新解析所有参与主画面色调映射的颜色。Re-resolves all tone-mapped colors. */
  #refreshColors() {
    this.pointGraphic?.refreshColors()
    this.polylineGraphic?.refreshColors()
    this.polygonGraphic?.refreshColors()
    this.groundPolylineGraphic?.refreshColors()
    this.groundPolygonGraphic?.refreshColors()
  }

  /**
   * 从所属集合移除该实体并释放图形资源。首次移除返回 `true`，重复或失效返回 `false`。
   *
   * Removes this entity from its collection and disposes graphics. Returns
   * `true` on first removal and `false` thereafter.
   */
  remove(): boolean {
    if (this.isRemoved) return false
    this.isRemoved = true
    this.pointGraphic?.dispose()
    this.polylineGraphic?.dispose()
    this.polygonGraphic?.dispose()
    this.groundPolylineGraphic?.dispose()
    this.groundPolygonGraphic?.dispose()
    this.symbolGraphic?.dispose()
    if (this.groundGroup && this.groundClampRoot) {
      this.groundClampRoot.remove(this.groundGroup)
    }
    this.context.removeEntity(this)
    return true
  }
}
