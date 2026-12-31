import { ImageOverlayPlugin, XYZTilesOverlay, type ImageOverlay } from '3d-tiles-renderer/plugins'
import type { BufferAttribute, CanvasTexture, Texture } from 'three'

interface PixelWindow {
  bounds: number[]
  width: number
  height: number
}

// 保持源像素中心与采样位置一致。限制在接近既有分辨率的末级区域，
// 避免放大低清祖先，或在狭长区域分配过大的画布。
interface PixelGrid {
  pixelWidth: number
  pixelHeight: number
  tilePixelWidth: number
  tilePixelHeight: number
}

// 在已锁定的源瓦片内为双线性过滤保留边缘像素，不额外请求邻块。
function startPixel(value: number, size: number) {
  return Math.max(Math.floor(value - 0.5), Math.floor(value / size) * size)
}

function endPixel(value: number, size: number) {
  return Math.min(Math.ceil(value + 0.5), Math.ceil(value / size) * size)
}

export function nativeWindow(range: number[], grid: PixelGrid, resolution: number): PixelWindow | null {
  const { pixelWidth: pixelsX, pixelHeight: pixelsY, tilePixelWidth, tilePixelHeight } = grid
  const left = startPixel(range[0] * pixelsX, tilePixelWidth)
  const bottom = startPixel(range[1] * pixelsY, tilePixelHeight)
  const right = endPixel(range[2] * pixelsX, tilePixelWidth)
  const top = endPixel(range[3] * pixelsY, tilePixelHeight)
  const width = right - left
  const height = top - bottom
  if (!(Math.min(width, height) >= resolution / 2 && Math.max(width, height) <= resolution * 1.5 &&
    width * height <= resolution * resolution * 1.5)) return null
  return {
    bounds: [left / pixelsX, bottom / pixelsY, right / pixelsX, top / pixelsY],
    width, height
  }
}

export function remapOverlayUv(attribute: BufferAttribute, range: number[], bounds: number[]) {
  const scaleU = (range[2] - range[0]) / (bounds[2] - bounds[0])
  const scaleV = (range[3] - range[1]) / (bounds[3] - bounds[1])
  const offsetU = (range[0] - bounds[0]) / (bounds[2] - bounds[0])
  const offsetV = (range[1] - bounds[1]) / (bounds[3] - bounds[1])
  for (let i = 0; i < attribute.count; i++) {
    attribute.setXY(i, offsetU + attribute.getX(i) * scaleU, offsetV + attribute.getY(i) * scaleV)
  }
}

interface Composer {
  setTarget(target: CanvasTexture, range: number[]): void
}

interface TileInfo {
  target: Texture | null
  range: number[]
  meshInfo: Map<unknown, { attribute: BufferAttribute }>
}

const windows = new WeakMap<Texture, PixelWindow>()
const installed = new WeakSet<Composer>()

// TODO(3d-tiles-renderer-upgrade): 0.5.5 的区域合成固定为方形，跨块时会重采样
// (https://github.com/cyanfish-x/tellux/issues/28)。上游支持像素对齐及对应 UV 后移除此适配。
function installComposer(overlay: XYZTilesOverlay) {
  const source = overlay as XYZTilesOverlay & {
    regionImageSource?: { tileComposer: Composer }
    calculateLevel(range: number[]): number
  }
  const composer = source.regionImageSource?.tileComposer
  if (!composer || installed.has(composer)) return
  installed.add(composer)
  const setTarget = composer.setTarget.bind(composer)
  composer.setTarget = (target, range) => {
    const level = source.calculateLevel(range)
    if (level === source.tiling.maxLevel) {
      const window = nativeWindow(range, source.tiling.getLevel(level), target.image.width)
      if (window) {
        target.image.width = window.width
        target.image.height = window.height
        windows.set(target, window)
        return setTarget(target, window.bounds)
      }
    }
    setTarget(target, range)
  }
}

// 上游类型声明未列出插件扩展方法。仅地形使用，裸球直接贴图保持原有范围。
const TerrainPluginBase = ImageOverlayPlugin as unknown as {
  new(options: ConstructorParameters<typeof ImageOverlayPlugin>[0]): ImageOverlayPlugin & {
    overlayInfo: Map<ImageOverlay, { tileInfo: Map<unknown, TileInfo> }>
    _updateLayers(tile: unknown): void
  }
}

export class TerrainImageryPlugin extends TerrainPluginBase {
  override addOverlay(overlay: ImageOverlay, order?: number) {
    if (overlay instanceof XYZTilesOverlay) {
      const xyz = overlay as XYZTilesOverlay & { lockTexture(range: number[], level?: number): unknown }
      const lock = xyz.lockTexture.bind(xyz)
      xyz.lockTexture = (range, level) => {
        installComposer(xyz)
        return lock(range, level)
      }
    }
    super.addOverlay(overlay, order)
  }

  override _updateLayers(tile: unknown) {
    this.alignTextureCoordinates(tile)
    super._updateLayers(tile)
  }

  // 图层重排和下载重试都可能再次绑定同一份顶点属性。
  private readonly aligned = new WeakSet<BufferAttribute>()

  protected alignTextureCoordinates(tile: unknown) {
    for (const { tileInfo } of this.overlayInfo.values()) {
      const info = tileInfo.get(tile)
      if (!info?.target) continue
      const window = windows.get(info.target)
      if (!window) continue
      for (const { attribute } of info.meshInfo.values()) {
        if (this.aligned.has(attribute)) continue
        remapOverlayUv(attribute, info.range, window.bounds)
        attribute.needsUpdate = true
        this.aligned.add(attribute)
      }
    }
  }
}
