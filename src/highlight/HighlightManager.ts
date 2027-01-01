import type * as THREE from 'three'
import type { OutlineEffect } from 'postprocessing'
import type {
  HighlightTarget,
  HismPickResult,
  Picked3DTilesFeature,
  PickResult,
  ViewerPickResult
} from '../types'
import type { HighlightSettings } from '../scene/HighlightSettings'
import { getEntityRoot, type Entity } from '../entities/Entity'
import {
  resolveColor as defaultResolveColor,
  type ResolveColor
} from '../entities/invertToneMapping'
import { OutlineHighlighter } from './OutlineHighlighter'
import { OverlayHighlighter } from './OverlayHighlighter'
import {
  HismInstanceHighlighter,
  hismPickKey,
  type ResolveHismInstanceParts
} from './HismInstanceHighlighter'

type ResolvedHighlightTarget =
  | { kind: 'object'; object: THREE.Object3D; raw: HighlightTarget; owner?: object }
  | { kind: 'tilesFeature'; feature: Picked3DTilesFeature; raw: HighlightTarget; owner?: object }
  | { kind: 'hismInstance'; pick: HismPickResult; raw: HighlightTarget; owner?: object }

function isObject3D(value: unknown): value is THREE.Object3D {
  return Boolean(value && typeof value === 'object' && (value as THREE.Object3D).isObject3D)
}

function isRemovedHandle(value: unknown): boolean {
  return Boolean(
    value &&
      typeof value === 'object' &&
      (value as { removed?: unknown }).removed === true
  )
}

function isTilesFeature(value: unknown): value is Picked3DTilesFeature {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'layerId' in value &&
      'object' in value &&
      'featureId' in value &&
      'cartographic' in value
  )
}

function isHismPickResult(value: unknown): value is HismPickResult {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'layerId' in value &&
      'clusterKey' in value &&
      'archetypeIndex' in value &&
      'instanceId' in value &&
      'partIndex' in value &&
      !('cartographic' in value) &&
      !('object' in value) &&
      !('type' in value)
  )
}

function isViewerPickResult(value: unknown): value is ViewerPickResult {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'type' in value &&
      'distance' in value &&
      typeof (value as { distance: unknown }).distance === 'number' &&
      !('screenPosition' in value)
  )
}

function isPickResultV2(value: unknown): value is PickResult {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'type' in value &&
      'distance' in value &&
      'screenPosition' in value &&
      'target' in value
  )
}

function isEntityLike(value: unknown): value is { object3D: THREE.Object3D; removed?: boolean } {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'object3D' in value &&
      isObject3D((value as { object3D: unknown }).object3D)
  )
}

function isModelLike(value: unknown): value is { raw: THREE.Object3D; removed?: boolean } {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'raw' in value &&
      isObject3D((value as { raw: unknown }).raw)
  )
}

export function resolveHighlightTarget(
  target: HighlightTarget,
  resolveTargetObject?: (target: unknown) => THREE.Object3D | null
): ResolvedHighlightTarget | null {
  if (!target || typeof target !== 'object') return null
  if (isRemovedHandle(target)) return null

  if (isObject3D(target)) {
    return { kind: 'object', object: target, raw: target, owner: target }
  }
  if (isTilesFeature(target)) {
    return { kind: 'tilesFeature', feature: target, raw: target }
  }
  if (isHismPickResult(target)) {
    return { kind: 'hismInstance', pick: target, raw: target }
  }
  if (isPickResultV2(target)) {
    if (target.type === 'tilesFeature') {
      return { kind: 'tilesFeature', feature: target.target, raw: target }
    }
    if (target.type === 'instance') {
      return { kind: 'hismInstance', pick: target.target, raw: target }
    }
    if (target.type === 'object') {
      return { kind: 'object', object: target.target, raw: target, owner: target.target }
    }
    if (target.type === 'model') {
      if (isRemovedHandle(target.target)) return null
      const resolvedObj =
        resolveTargetObject?.(target.target) ??
        (isModelLike(target.target) ? target.target.raw : target.object)
      if (!isObject3D(resolvedObj)) return null
      return {
        kind: 'object',
        object: resolvedObj,
        raw: target,
        owner: typeof target.target === 'object' && target.target !== null ? target.target : undefined
      }
    }
    if (target.type === 'entity') {
      if (isRemovedHandle(target.target)) return null
      const resolvedObj =
        resolveTargetObject?.(target.target) ??
        getEntityRoot(target.target as Entity) ??
        (isEntityLike(target.target) ? target.target.object3D : null)
      if (!isObject3D(resolvedObj)) return null
      return { kind: 'object', object: resolvedObj, raw: target, owner: target.target }
    }
    return null
  }
  if (isViewerPickResult(target)) {
    if (target.type === 'entity') return null
    if (target.type === 'tilesFeature') {
      return { kind: 'tilesFeature', feature: target.feature, raw: target }
    }
    if (target.type === 'hismInstance') {
      return { kind: 'hismInstance', pick: target.instance, raw: target }
    }
    return { kind: 'object', object: target.object.object, raw: target, owner: target.object.object }
  }
  if ('type' in target) {
    const tagged = target as { type: string; object?: unknown; feature?: unknown; pick?: unknown }
    if (tagged.type === 'object' && isObject3D(tagged.object)) {
      return { kind: 'object', object: tagged.object, raw: target, owner: tagged.object }
    }
    if (tagged.type === 'tilesFeature' && isTilesFeature(tagged.feature)) {
      return { kind: 'tilesFeature', feature: tagged.feature, raw: target }
    }
    if (tagged.type === 'hismInstance' && isHismPickResult(tagged.pick)) {
      return { kind: 'hismInstance', pick: tagged.pick, raw: target }
    }
  }
  if (resolveTargetObject) {
    const resolvedObj = resolveTargetObject(target)
    if (isObject3D(resolvedObj)) {
      return { kind: 'object', object: resolvedObj, raw: target, owner: target }
    }
  }
  if (isModelLike(target)) {
    return { kind: 'object', object: target.raw, raw: target, owner: target }
  }
  const entityRoot = getEntityRoot(target as Entity)
  if (entityRoot) {
    return { kind: 'object', object: entityRoot, raw: target, owner: target }
  }
  if (isEntityLike(target)) {
    return { kind: 'object', object: target.object3D, raw: target, owner: target }
  }
  return null
}

function featureKey(feature: Picked3DTilesFeature) {
  return `${feature.layerId}:${feature.object.uuid}:${feature.featureId ?? 'object'}`
}

function isSameHighlightTarget(
  a: ResolvedHighlightTarget | null,
  b: ResolvedHighlightTarget | null
): boolean {
  if (!a || !b || a.kind !== b.kind) return false
  if (a.kind === 'tilesFeature' && b.kind === 'tilesFeature') {
    return featureKey(a.feature) === featureKey(b.feature)
  }
  if (a.kind === 'object' && b.kind === 'object') {
    return a.object === b.object || (a.owner !== undefined && a.owner === b.owner)
  }
  if (a.kind === 'hismInstance' && b.kind === 'hismInstance') {
    return hismPickKey(a.pick) === hismPickKey(b.pick)
  }
  return false
}

function targetMatchesInvalidated(
  entry: ResolvedHighlightTarget,
  invalidated: unknown
): boolean {
  if (entry.raw === invalidated || entry.owner === invalidated) return true
  if (entry.kind === 'object') {
    return entry.object === invalidated
  }
  if (entry.kind === 'tilesFeature') {
    return (
      entry.feature === invalidated ||
      entry.feature.object === invalidated ||
      entry.feature.tileset === invalidated ||
      entry.feature.layerId === invalidated
    )
  }
  if (entry.kind === 'hismInstance') {
    return entry.pick === invalidated || entry.pick.layerId === invalidated
  }
  return false
}

function entryIsRemoved(entry: ResolvedHighlightTarget): boolean {
  if (isRemovedHandle(entry.raw) || isRemovedHandle(entry.owner)) return true
  if (entry.kind === 'tilesFeature') {
    return isRemovedHandle(entry.feature.tileset)
  }
  return false
}

export interface HighlightManagerOptions {
  scene: THREE.Scene
  camera: THREE.Camera
  settings: HighlightSettings
  webglOutlineAvailable: boolean
  /** 当前 Viewer 的高亮颜色解析函数。Highlight color resolver for the current Viewer. */
  resolveColor?: ResolveColor
  resolveHismInstanceParts?: ResolveHismInstanceParts
  /** 将模型 / 实体等高层句柄解析为可描边 Object3D。Resolves high-level handles (model/entity) to an Object3D. */
  resolveTargetObject?: (target: unknown) => THREE.Object3D | null
  hideHismPickMarker?: () => void
}

export let createHighlightManager: (options: HighlightManagerOptions) => HighlightManager

const highlightHost = new WeakMap<
  HighlightManager,
  {
    syncStyleFromSettings: () => void
    update: () => void
    invalidateTarget: (target: unknown) => void
    dispose: () => void
    readonly outlineEffect: OutlineEffect | null
  }
>()

export function syncHighlightStyleFromSettings(manager: HighlightManager) {
  highlightHost.get(manager)?.syncStyleFromSettings()
}

export function updateHighlightManager(manager: HighlightManager) {
  highlightHost.get(manager)?.update()
}

export function getHighlightOutlineEffect(manager: HighlightManager) {
  return highlightHost.get(manager)?.outlineEffect ?? null
}

export function disposeHighlightManager(manager: HighlightManager) {
  highlightHost.get(manager)?.dispose()
}

/**
 * 内部钩子：通知高亮管理器某个目标已被移除，自动清理对应的选中或悬停引用。
 *
 * Internal hook notifying the highlight manager that a target was removed so
 * stale selection or hover references are cleared automatically.
 */
export function cleanupRemovedHighlightTarget(manager: HighlightManager, target: unknown) {
  highlightHost.get(manager)?.invalidateTarget(target)
}

/**
 * 统一高亮门面：按目标类型路由到描边或叠加几何，并承载 `outline` / `overlay` 样式。
 *
 * Unified highlight facade that routes targets to outline or overlay
 * highlighters and owns `outline` / `overlay` style.
 */
export class HighlightManager {
  static {
    createHighlightManager = (options) => new HighlightManager(options)
  }

  private readonly outlineHighlighter: OutlineHighlighter
  private readonly selectOverlay: OverlayHighlighter
  private readonly hoverOverlay: OverlayHighlighter
  private readonly selectHism: HismInstanceHighlighter | null
  private readonly hoverHism: HismInstanceHighlighter | null
  private selected: ResolvedHighlightTarget | null = null
  private hovered: ResolvedHighlightTarget | null = null

  private constructor(private readonly options: HighlightManagerOptions) {
    const { settings } = options
    const resolveColor = options.resolveColor ?? defaultResolveColor
    this.outlineHighlighter = new OutlineHighlighter(
      options.scene,
      options.camera,
      {
        enabled: settings.outline.enabled,
        color: settings.outline.color,
        hiddenColor: settings.outline.hiddenColor,
        edgeStrength: settings.outline.edgeStrength,
        xray: settings.outline.xray
      },
      options.webglOutlineAvailable,
      resolveColor
    )
    this.selectOverlay = new OverlayHighlighter(
      options.scene,
      settings.overlay.color,
      settings.overlay.opacity,
      resolveColor
    )
    this.hoverOverlay = new OverlayHighlighter(
      options.scene,
      settings.overlay.hoverColor,
      settings.overlay.hoverOpacity,
      resolveColor
    )
    if (options.resolveHismInstanceParts) {
      this.selectHism = new HismInstanceHighlighter(
        options.scene,
        options.resolveHismInstanceParts
      )
      this.hoverHism = new HismInstanceHighlighter(
        options.scene,
        options.resolveHismInstanceParts
      )
    } else {
      this.selectHism = null
      this.hoverHism = null
    }
    const self = this
    highlightHost.set(this, {
      syncStyleFromSettings: () => self.#syncStyleFromSettings(),
      update: () => self.#update(),
      invalidateTarget: (target: unknown) => self.invalidateTarget(target),
      dispose: () => self.#dispose(),
      get outlineEffect() {
        return self.outlineHighlighter.effect
      }
    })
    this.#syncStyleFromSettings()
  }

  /**
   * 设置当前选中高亮（单选，替换）。传入 `null` 等价于 {@link clear}。
   * 无效目标、已移除句柄或当前后端不支持所需样式时抛出错误，且保留原有选中与悬停状态。
   *
   * Sets the current selection highlight (single-select, replaces). Passing `null`
   * is equivalent to {@link clear}. Throws on invalid/removed targets or unsupported
   * backend styles without clearing the previous selection or hover state.
   */
  set(target: HighlightTarget | null) {
    if (target === null) {
      this.clear()
      return
    }
    const resolved = this.resolveAndValidateTarget(target)
    this.selected = resolved
    this.applySelect()
    if (isSameHighlightTarget(this.hovered, resolved)) {
      this.hovered = null
      this.applyHover()
    }
  }

  /**
   * 清除选中高亮。
   *
   * Clears the selection highlight.
   */
  clear() {
    this.selected = null
    this.applySelect()
  }

  /**
   * 设置悬停高亮；传入 `null` 仅清除悬停，保留选中状态。
   * 无效目标、已移除句柄或当前后端不支持所需样式时抛出错误，且保留原有选中与悬停状态。
   *
   * Sets the hover highlight; pass `null` to clear only hover while preserving
   * selection. Throws on invalid/removed targets or unsupported backend styles
   * without mutating existing selection or hover state.
   */
  setHover(target: HighlightTarget | null) {
    if (target === null) {
      this.hovered = null
      this.applyHover()
      return
    }
    const resolved = this.resolveAndValidateTarget(target)
    if (isSameHighlightTarget(this.selected, resolved)) {
      this.hovered = resolved
      this.hoverOverlay.clear()
      this.hoverHism?.clear()
      this.outlineHighlighter.clearHover()
      return
    }
    this.hovered = resolved
    this.applyHover()
  }

  /**
   * 清理已移除目标对应的选中或悬停引用。
   *
   * Clears selection or hover references pointing to a removed target.
   */
  invalidateTarget(target: unknown): void {
    let selectCleared = false
    let hoverCleared = false
    if (this.selected && targetMatchesInvalidated(this.selected, target)) {
      this.selected = null
      selectCleared = true
    }
    if (this.hovered && targetMatchesInvalidated(this.hovered, target)) {
      this.hovered = null
      hoverCleared = true
    }
    if (selectCleared) this.applySelect()
    if (hoverCleared) this.applyHover()
  }

  /**
   * 当前选中目标；无选中时为 `null`。
   *
   * Current selection target, or `null`.
   */
  get() {
    return this.selected?.raw ?? null
  }

  /**
   * 当前悬停目标；无悬停时为 `null`。
   *
   * Current hover target, or `null`.
   */
  getHover() {
    return this.hovered?.raw ?? null
  }

  /**
   * 描边高亮样式。
   *
   * Outline highlight style.
   */
  get outline() {
    return this.options.settings.outline
  }

  /**
   * 叠加高亮样式。
   *
   * Overlay highlight style.
   */
  get overlay() {
    return this.options.settings.overlay
  }

  /**
   * 统一目标解析与后端能力校验：失败时抛错，保证调用方状态不被破坏。
   *
   * Shared target resolution and backend capability check; throws before any
   * state mutation so existing highlight state is preserved on failure.
   */
  private resolveAndValidateTarget(target: HighlightTarget): ResolvedHighlightTarget {
    if (isRemovedHandle(target)) {
      throw new Error('Cannot highlight a removed target handle.')
    }
    if (isPickResultV2(target) && isRemovedHandle(target.target)) {
      throw new Error('Cannot highlight a removed pick target handle.')
    }
    const resolved = resolveHighlightTarget(target, this.options.resolveTargetObject)
    if (!resolved) {
      throw new Error('Invalid or unsupported highlight target.')
    }
    if (entryIsRemoved(resolved)) {
      throw new Error('Cannot highlight a removed target handle.')
    }

    if (resolved.kind === 'object' || resolved.kind === 'hismInstance') {
      if (!this.options.webglOutlineAvailable || !this.outlineHighlighter.effect) {
        throw new Error(
          'Outline highlight is not supported on the current backend (OutlineEffect unavailable).'
        )
      }
    }

    if (resolved.kind === 'hismInstance') {
      if (!this.options.resolveHismInstanceParts) {
        throw new Error('HISM instance highlight resolver is not configured.')
      }
      const parts = this.options.resolveHismInstanceParts(resolved.pick)
      if (!parts || parts.length === 0) {
        throw new Error('Cannot highlight invalid or removed HISM instance.')
      }
    }

    return resolved
  }

  /**
   * 从 highlighter 样式同步到内部描边 / 叠加实现。
   *
   * Syncs highlighter styles into the outline and overlay implementations.
   */
  #syncStyleFromSettings() {
    const { settings } = this.options
    this.outlineHighlighter.setStyle({
      enabled: settings.outline.enabled,
      color: settings.outline.color,
      hiddenColor: settings.outline.hiddenColor,
      edgeStrength: settings.outline.edgeStrength,
      xray: settings.outline.xray
    })
    this.selectOverlay.enabled = settings.overlay.enabled
    this.hoverOverlay.enabled = settings.overlay.enabled
    this.selectOverlay.setStyle(settings.overlay.color, settings.overlay.opacity)
    this.hoverOverlay.setStyle(
      settings.overlay.hoverColor,
      settings.overlay.hoverOpacity
    )
    if (!settings.overlay.enabled) {
      this.selectOverlay.clear()
      this.hoverOverlay.clear()
    } else {
      this.applySelect()
      this.applyHover()
    }
  }

  /**
   * 每帧同步 HISM proxy（LOD / 矩阵）并清理已移除目标；在 hismManager.update 之后调用。
   *
   * Per-frame HISM proxy sync (LOD / matrices) and stale-handle cleanup; call
   * after hismManager.update.
   */
  #update() {
    if (this.selected && entryIsRemoved(this.selected)) {
      this.selected = null
      this.applySelect()
    }
    if (this.hovered && entryIsRemoved(this.hovered)) {
      this.hovered = null
      this.applyHover()
    }
    const selectChanged = this.selectHism?.update() ?? false
    const hoverChanged = this.hoverHism?.update() ?? false
    if (selectChanged || hoverChanged) {
      this.syncOutlineFromHismProxies()
    }
  }

  #dispose() {
    this.clear()
    this.hovered = null
    this.applyHover()
    this.outlineHighlighter.dispose()
    this.selectOverlay.dispose()
    this.hoverOverlay.dispose()
    this.selectHism?.dispose()
    this.hoverHism?.dispose()
  }

  private applySelect() {
    this.outlineHighlighter.clearSelect()
    this.selectOverlay.clear()
    this.selectHism?.clear()
    if (!this.selected) return

    if (this.selected.kind === 'object') {
      this.outlineHighlighter.setSelect(this.selected.object)
      return
    }
    if (this.selected.kind === 'hismInstance') {
      this.options.hideHismPickMarker?.()
      if (!this.selectHism?.set(this.selected.pick)) {
        this.selected = null
        return
      }
      this.outlineHighlighter.setSelect(this.selectHism.getOutlineRoot())
      return
    }
    if (this.options.settings.overlay.enabled) {
      this.selectOverlay.show(this.selected.feature)
    }
  }

  private applyHover() {
    this.outlineHighlighter.clearHover()
    this.hoverOverlay.clear()
    this.hoverHism?.clear()
    if (!this.hovered) return

    if (isSameHighlightTarget(this.selected, this.hovered)) {
      return
    }

    if (this.hovered.kind === 'object') {
      this.outlineHighlighter.setHover(this.hovered.object)
      return
    }
    if (this.hovered.kind === 'hismInstance') {
      if (!this.hoverHism?.set(this.hovered.pick)) {
        this.hovered = null
        return
      }
      this.outlineHighlighter.setHover(this.hoverHism.getOutlineRoot())
      return
    }
    if (this.options.settings.overlay.enabled) {
      this.hoverOverlay.show(this.hovered.feature)
    }
  }

  private syncOutlineFromHismProxies() {
    if (this.selected?.kind === 'hismInstance' && this.selectHism) {
      if (this.selectHism.currentPick) {
        this.outlineHighlighter.setSelect(this.selectHism.getOutlineRoot())
      } else {
        this.selected = null
        this.outlineHighlighter.clearSelect()
      }
    }
    if (this.hovered?.kind === 'hismInstance' && this.hoverHism) {
      if (this.hoverHism.currentPick) {
        this.outlineHighlighter.setHover(this.hoverHism.getOutlineRoot())
      } else {
        this.hovered = null
        this.outlineHighlighter.clearHover()
      }
    }
  }
}
