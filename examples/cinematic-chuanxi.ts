// 川西风貌 · 一镜到底电影运镜 demo
// 技术可行性验证：把逆向 Portals（portals-endless-worlds.netlify.app）学到的运镜数学
// 移植到 tellux 公开 API 上。核心对应关系：
//   makePath（CatmullRom + 弧长均匀采样 + 端点外插）  → GeoSpline
//   pace LUT + 速度指数平滑 + arrived 门控           → makePace
//   _pose（look-ahead / POI 注视 / bank / sway）      → computePose
//   _turn（二阶平滑 + 角速度硬顶）                    → QuatSmoother
//   _swap（坐标系接力）                              → 云中接力（白幕内 setView 重锚定）
// 相机驱动方式：viewer.clock 每帧 'tick'（渲染前触发）里写 camera.raw.position/quaternion，
// 期间 viewer.controls.enabled = false（硬开关，同时关掉闲置 pitch 回弹）。
//
// Cinematic one-shot flight demo over Western Sichuan, porting the camera math
// reverse-engineered from Portals onto tellux public APIs. See section comments.

import { Viewer } from "../src"
import * as THREE from "three"
import { bootExampleI18n, t } from "./i18n"
import { exampleMapServiceConfig, showTokenNotice } from "./shared"

bootExampleI18n()

const container = document.querySelector("#viewer")

if (!(container instanceof HTMLElement)) {
  throw new Error("Viewer container not found.")
}

type ViewerInstance = Viewer

/* ========================================================================== *
 * 1. 可调参数：时长 / 锚点 / 注视点 / 云层 / 太阳时刻，视觉验收后在此微调。
 *    Tunables: durations, anchors, POIs, cloud deck and sun times.
 * ========================================================================== */

/** WGS84 赤道半径（米），near/far 自适应与测地线近似都用它。 */
const EARTH_RADIUS = 6378137
/** WGS84 扁率的常用近似，用于按纬度推算椭球面地心半径。 */
const EARTH_FLATTENING = 1 / 298.257223563
/** 密集重采样步长（米）：控制 ECEF 直线弦陷入球体的程度（6km 弦垂距 ≈ 1.4m）。 */
const DENSE_STEP = 6000
/** 贴地余量（米）：重建航线高度时，路径不低于地形 + 此值。 */
const TERRAIN_CLEARANCE = 750
/** 云海层：海拔 4800m、厚 900m —— 峰顶穿出云面，垭口没入云中。 */
const CLOUD_LAYER = { altitude: 4800, height: 900 }

/** 航线锚点：经纬度（度）+ 名义椭球高（米），贴地预采样后会被抬高。 */
interface RouteAnchor {
  lon: number
  lat: number
  height: number
}

/** 注视点：进度 [from, to] 区间内以 weight 力度瞥向该地标。 */
interface PoiGaze {
  lon: number
  lat: number
  height: number
  from: number
  to: number
  weight: number
}

interface SceneDef {
  id: string
  title: { zh: string; en: string }
  /** 首锚点与上一段末锚点相同 → 无缝交接；云中接力进入的场景由接力瞬移到首锚点。 */
  anchors: RouteAnchor[]
  pois: PoiGaze[]
  /** 秒；巡航速度 ≈ 弧长 / duration，调时长即调速度。 */
  duration: number
  /** 速度包络（自动归一化，保证总时长不被改变）。 */
  pace: (u: number) => number
  /** 场景太阳时刻（北京时间）。 */
  sun: { h: number; m: number }
  /** 基线视场角与注视地标时的推近视场角（度）。 */
  fov: number
  fovPunch: number
  clouds: number
  exposure: number
}

interface RelayDef {
  id: string
  /** 俯冲段锚点：首锚点 = 上一场景末锚点；末锚点没入云层，白幕内重锚定。 */
  dive: RouteAnchor[]
  duration: number
  pace: (u: number) => number
}

/** 固定季节（秋），太阳方向只取时刻。 Fixed autumn date; only the hour matters. */
const SEASON = Date.UTC(2026, 9, 12)
function beijingTime(h: number, m: number): Date {
  return new Date(SEASON + (h - 8) * 3600e3 + m * 60e3)
}

/* ---- 场景 A：折多山云海（开场，向贡嘎方向远眺；末锚点 = 场景 B 首锚点） ---- */
const SCENE_A: SceneDef = {
  id: "zheduo",
  title: { zh: "折多山 · 云海之上", en: "Zheduo Mountain · Above the Cloud Sea" },
  anchors: [
    { lon: 101.795, lat: 30.075, height: 6150 },
    { lon: 101.805, lat: 30.045, height: 5950 },
    { lon: 101.815, lat: 30.01, height: 5900 },
    { lon: 101.835, lat: 29.965, height: 6000 },
    { lon: 101.85, lat: 29.925, height: 6100 },
    { lon: 101.858, lat: 29.885, height: 6250 },
  ],
  pois: [{ lon: 101.879, lat: 29.596, height: 7509, from: 0.3, to: 0.95, weight: 0.5 }],
  duration: 26,
  pace: (u) => 0.3 + 0.7 * THREE.MathUtils.smoothstep(u, 0, 0.2),
  sun: { h: 7, m: 40 },
  fov: 58,
  fovPunch: 46,
  clouds: 0.6,
  exposure: 5.5,
}

/* ---- 场景 B：贡嘎环绕（与 A 无缝交接；末锚点 = 接力 1 首锚点）。
 *   弯道锚点密度是刻意的：绕峰出弯约 120° 转向摊在 4 个锚点 ~21km 上，
 *   单段航向变化 ≤49°——锚点过疏会让 look-ahead 视线甩出 70°/s 以上的剧烈横摆。 */
const SCENE_B: SceneDef = {
  id: "gongga",
  title: { zh: "贡嘎 · 蜀山之王", en: "Minya Konka · King of Sichuan Peaks" },
  anchors: [
    { lon: 101.858, lat: 29.885, height: 6250 },
    { lon: 101.8665, lat: 29.845, height: 6500 },
    { lon: 101.88, lat: 29.795, height: 7150 },
    { lon: 101.868, lat: 29.745, height: 7700 },
    { lon: 101.842, lat: 29.7, height: 8000 },
    { lon: 101.83, lat: 29.655, height: 7900 },
    { lon: 101.855, lat: 29.585, height: 7750 },
    { lon: 101.9, lat: 29.565, height: 7600 },
    { lon: 101.945, lat: 29.58, height: 7400 },
    { lon: 101.975, lat: 29.625, height: 7150 },
  ],
  pois: [{ lon: 101.879, lat: 29.596, height: 7509, from: 0.18, to: 0.68, weight: 0.6 }],
  duration: 40,
  pace: (u) => THREE.MathUtils.smoothstep(u, 0, 0.12) * (1 - 0.3 * bell(u, 0.25, 0.6, 0.25)),
  sun: { h: 8, m: 10 },
  fov: 54,
  fovPunch: 40,
  clouds: 0.38,
  exposure: 5.5,
}

/* ---- 场景 C：四姑娘山（云中接力进入；末锚点 = 接力 2 首锚点） ---- */
const SCENE_C: SceneDef = {
  id: "siguniang",
  title: { zh: "四姑娘山 · 幺妹峰", en: "Mt. Siguniang · Yaomei Peak" },
  anchors: [
    { lon: 102.62, lat: 30.8, height: 5900 },
    { lon: 102.66, lat: 30.86, height: 6000 },
    { lon: 102.72, lat: 30.94, height: 6550 },
    { lon: 102.8, lat: 31.01, height: 6900 },
    { lon: 102.855, lat: 31.055, height: 7000 },
    { lon: 102.9, lat: 31.1, height: 6950 },
    { lon: 102.935, lat: 31.145, height: 7000 },
    { lon: 102.965, lat: 31.185, height: 6700 },
  ],
  pois: [{ lon: 102.902, lat: 31.1, height: 6248, from: 0.38, to: 0.88, weight: 0.6 }],
  duration: 24,
  pace: (u) => THREE.MathUtils.smoothstep(u, 0, 0.15) * (1 - 0.25 * bell(u, 0.45, 0.8, 0.2)),
  sun: { h: 16, m: 30 },
  fov: 56,
  fovPunch: 42,
  clouds: 0.3,
  exposure: 5,
}

/* ---- 场景 D：稻城亚丁三神山（云中接力进入；结尾拉高出画） ---- */
const SCENE_D: SceneDef = {
  id: "yading",
  title: { zh: "稻城亚丁 · 三神山", en: "Daocheng Yading · Three Sacred Peaks" },
  anchors: [
    { lon: 100.115, lat: 28.325, height: 5900 },
    { lon: 100.155, lat: 28.345, height: 5950 },
    { lon: 100.2, lat: 28.365, height: 6450 },
    { lon: 100.245, lat: 28.385, height: 6500 },
    { lon: 100.278, lat: 28.402, height: 6380 },
    { lon: 100.312, lat: 28.418, height: 6420 },
    { lon: 100.336, lat: 28.442, height: 6520 },
    { lon: 100.325, lat: 28.472, height: 6800 },
    { lon: 100.3, lat: 28.505, height: 7150 },
  ],
  pois: [
    { lon: 100.302, lat: 28.398, height: 5958, from: 0.22, to: 0.42, weight: 0.5 },
    { lon: 100.368, lat: 28.39, height: 5958, from: 0.42, to: 0.6, weight: 0.45 },
    { lon: 100.337, lat: 28.446, height: 6032, from: 0.62, to: 0.9, weight: 0.6 },
  ],
  duration: 26,
  pace: (u) => THREE.MathUtils.smoothstep(u, 0, 0.12) * (1 - 0.2 * bell(u, 0.3, 0.75, 0.25)),
  sun: { h: 19, m: 20 },
  fov: 54,
  fovPunch: 40,
  clouds: 0.42,
  exposure: 6.5,
}

/* ---- 云中接力：俯冲入云，白幕峰值时 setView 重锚定到下一场景首锚点 ---- */
const RELAY_B_C: RelayDef = {
  id: "relay-gongga-siguniang",
  dive: [
    { lon: 101.975, lat: 29.625, height: 7150 },
    { lon: 101.978, lat: 29.66, height: 6300 },
    { lon: 101.981, lat: 29.69, height: 5550 },
    { lon: 101.984, lat: 29.72, height: 5050 },
  ],
  duration: 4.5,
  pace: (u) => 0.55 + 0.9 * THREE.MathUtils.smoothstep(u, 0, 0.5),
}

const RELAY_C_D: RelayDef = {
  id: "relay-siguniang-yading",
  dive: [
    { lon: 102.965, lat: 31.185, height: 6700 },
    { lon: 102.985, lat: 31.225, height: 5950 },
    { lon: 103.0, lat: 31.262, height: 5300 },
    { lon: 103.015, lat: 31.295, height: 5000 },
  ],
  duration: 4.5,
  pace: (u) => 0.55 + 0.9 * THREE.MathUtils.smoothstep(u, 0, 0.5),
}

const SCENES: SceneDef[] = [SCENE_A, SCENE_B, SCENE_C, SCENE_D]
/** 进入下标 i 的场景之前要经过的云中接力（A→B 是共享锚点的无缝交接，无接力）。 */
const RELAY_BEFORE_SCENE = new Map<number, RelayDef>([
  [2, RELAY_B_C],
  [3, RELAY_C_D],
])

/** 播放序列：场景与接力交替；进度条按时长累计。 */
type SequenceItem =
  | { kind: "scene"; scene: SceneDef; index: number }
  | { kind: "relay"; relay: RelayDef; toScene: number }

const SEQUENCE: SequenceItem[] = SCENES.flatMap((scene, index) => {
  const items: SequenceItem[] = [{ kind: "scene", scene, index }]
  const nextRelay = RELAY_BEFORE_SCENE.get(index + 1)
  return nextRelay ? [...items, { kind: "relay", relay: nextRelay, toScene: index + 1 }] : items
})
const TOTAL_DURATION = SEQUENCE.reduce(
  (sum, item) => sum + (item.kind === "scene" ? item.scene.duration : item.relay.duration),
  0
)

/* ========================================================================== *
 * 2. 数学小工具（Portals kit/core 同款）
 * ========================================================================== */

const { clamp, lerp } = THREE.MathUtils

/** Portals bell 窗：[from,to] 内为 1，两端各 fade 比例平滑起落。 */
function bell(x: number, from: number, to: number, fade = 0.25): number {
  const span = to - from
  return (
    THREE.MathUtils.smoothstep(x, from, from + span * fade) *
    (1 - THREE.MathUtils.smoothstep(x, to - span * fade, to))
  )
}

/**
 * pace LUT（Portals makePace 同款思路）：采样 65 点、按算术平均归一化，
 * 保证 ∫pace du = 1 —— 编排"开头慢、POI 前减速"不改变总时长。
 */
function makePace(fn: (u: number) => number): (u: number) => number {
  const N = 64
  const table = new Float32Array(N + 1)
  let mean = 0
  for (let i = 0; i <= N; i++) {
    const raw = fn(i / N)
    table[i] = Number.isFinite(raw) ? clamp(raw, 0.2, 2.5) : 1
    mean += table[i]
  }
  mean /= N + 1
  const norm = 1 / Math.max(mean, 1e-6)
  return (u) => {
    const x = clamp(u, 0, 1) * N
    const i = Math.min(N - 1, Math.floor(x))
    return (table[i] + (table[i + 1] - table[i]) * (x - i)) * norm
  }
}

/* ========================================================================== *
 * 3. 逐帧零分配的临时对象池（必须在首个构建调用之前求值，故置于样条之前）
 * ========================================================================== */

const _v0 = new THREE.Vector3()
const _v1 = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _look = new THREE.Vector3()
const _view = new THREE.Vector3()
const _poiDir = new THREE.Vector3()
const _axis = new THREE.Vector3()
const _t1 = new THREE.Vector3()
const _t2 = new THREE.Vector3()
const _up = new THREE.Vector3()
const _right = new THREE.Vector3()
const _upTilted = new THREE.Vector3()
const _target = new THREE.Vector3()
const _mat = new THREE.Matrix4()
const _qTarget = new THREE.Quaternion()
const _qSway = new THREE.Quaternion()
const _eSway = new THREE.Euler()

/* ========================================================================== *
 * 4. GeoSpline：地理样条（makePath 的地理版）
 *    锚点 → 测地线密集重采样（避免 ECEF 直线弦陷入球体）→ ECEF CatmullRom
 *    （centripetal，弧长均匀）→ posAtDist / tangentAtDist（端点切线外插）
 * ========================================================================== */

interface GeoSpline {
  length: number
  posAtDist(dist: number, out: THREE.Vector3): THREE.Vector3
  tangentAtDist(dist: number, out: THREE.Vector3): THREE.Vector3
  /** 密集测地线点（经纬度），供批量地形采样。 */
  geodesic: RouteAnchor[]
  /** 用地形高度重建（路径高度 = max(名义, 地形 + 余量)，再滑动平均）。 */
  rebuildWithTerrain(terrain: (number | null)[]): void
  _curve: THREE.CatmullRomCurve3
  startPoint: THREE.Vector3
  startTangent: THREE.Vector3
  endPoint: THREE.Vector3
  endTangent: THREE.Vector3
}

function buildSpline(viewer: ViewerInstance, anchors: RouteAnchor[]): GeoSpline {
  // —— 测地线密集重采样：段内单位球 nlerp（段长 ≤ 数十 km，弦差可忽略） ——
  const geodesic: RouteAnchor[] = []
  const anchorDirs = anchors.map((a) => {
    const lat = THREE.MathUtils.degToRad(a.lat)
    const lon = THREE.MathUtils.degToRad(a.lon)
    return {
      x: Math.cos(lat) * Math.cos(lon),
      y: Math.cos(lat) * Math.sin(lon),
      z: Math.sin(lat),
    }
  })
  for (let s = 0; s < anchors.length - 1; s++) {
    const a = anchors[s]
    const b = anchors[s + 1]
    const distM = viewer.coordinates
      .geoToWorld({ longitude: a.lon, latitude: a.lat, height: 0 }, _v0)
      .distanceTo(viewer.coordinates.geoToWorld({ longitude: b.lon, latitude: b.lat, height: 0 }, _v1))
    const steps = Math.max(2, Math.ceil(distM / DENSE_STEP))
    const d0 = anchorDirs[s]
    const d1 = anchorDirs[s + 1]
    for (let i = 0; i < steps; i++) {
      const f = i / steps
      _v0.set(lerp(d0.x, d1.x, f), lerp(d0.y, d1.y, f), lerp(d0.z, d1.z, f)).normalize()
      const lat = Math.asin(clamp(_v0.z, -1, 1))
      const lon = Math.atan2(_v0.y, _v0.x)
      geodesic.push({
        lon: THREE.MathUtils.radToDeg(lon),
        lat: THREE.MathUtils.radToDeg(lat),
        height: lerp(a.height, b.height, f),
      })
    }
  }
  geodesic.push({ ...anchors[anchors.length - 1] })

  const spline: GeoSpline = {
    length: 0,
    geodesic,
    posAtDist(dist, out) {
      return sampleAt(spline, dist, out, true)
    },
    tangentAtDist(dist, out) {
      return sampleAt(spline, dist, out, false)
    },
    rebuildWithTerrain(terrain) {
      applyTerrainHeights(spline, terrain)
      rebuildCurve(spline, viewer)
    },
    _curve: null as unknown as THREE.CatmullRomCurve3,
    startPoint: new THREE.Vector3(),
    startTangent: new THREE.Vector3(),
    endPoint: new THREE.Vector3(),
    endTangent: new THREE.Vector3(),
  }
  rebuildCurve(spline, viewer)
  return spline
}

function rebuildCurve(spline: GeoSpline, viewer: ViewerInstance): void {
  const points = spline.geodesic.map(
    (g) => viewer.coordinates.geoToWorld({ longitude: g.lon, latitude: g.lat, height: g.height }, new THREE.Vector3())
  )
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal")
  curve.arcLengthDivisions = Math.max(400, points.length * 40)
  spline._curve = curve
  spline.length = curve.getLength()
  curve.getPoint(0, spline.startPoint)
  curve.getTangentAt(0, spline.startTangent)
  curve.getPoint(1, spline.endPoint)
  curve.getTangentAt(1, spline.endTangent)
}

function sampleAt(spline: GeoSpline, dist: number, out: THREE.Vector3, position: boolean): THREE.Vector3 {
  const len = spline.length
  if (dist < 0) {
    // Portals 同款：负距离沿入口切线外插（越界 look-ahead / 接力衔接用）
    return position
      ? out.copy(spline.startPoint).addScaledVector(spline.startTangent, dist)
      : out.copy(spline.startTangent)
  }
  if (dist >= len) {
    const over = dist - len
    return position
      ? out.copy(spline.endPoint).addScaledVector(spline.endTangent, over)
      : out.copy(spline.endTangent)
  }
  const u = dist / len
  return position ? spline._curve.getPointAt(u, out) : spline._curve.getTangentAt(u, out)
}

/** 路径高度 = max(名义, 地形 + 余量)。
 *  未采样点先按最近采样点线性填充，再做抬升；不做滑动平均——平均窗口在
 *  相邻样条（A 末 vs B 首）取的邻居不同，同一坐标点会算出不同高度，接缝处
 *  相机瞬移、姿态追摆，正是"入场剧烈抖动"的根源之一。样条自身足够平滑。 */
function applyTerrainHeights(spline: GeoSpline, terrain: (number | null)[]): void {
  const g = spline.geodesic
  const n = Math.min(g.length, terrain.length)
  const sampled: number[] = terrain.slice(0, n).map((h) => (h !== null && Number.isFinite(h) ? h : NaN))
  const hasSample = sampled.some((h) => !Number.isNaN(h))
  if (!hasSample) return
  // 每个点右侧最近的采样下标（无则 n）
  const nextOf: number[] = new Array(n).fill(n)
  for (let i = n - 1; i >= 0; i--) {
    nextOf[i] = Number.isNaN(sampled[i]) ? (i + 1 < n ? nextOf[i + 1] : n) : i
  }
  // 从左往右线性填充
  const filled: number[] = new Array(n)
  let prev = -1
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(sampled[i])) {
      prev = i
      filled[i] = sampled[i]
    } else if (nextOf[i] < n) {
      filled[i] =
        prev >= 0
          ? lerp(sampled[prev], sampled[nextOf[i]], (i - prev) / (nextOf[i] - prev))
          : sampled[nextOf[i]]
    } else {
      filled[i] = sampled[prev] // 尾部无右邻居：取左侧最近采样（prev 必有效）
    }
  }
  // 抬升：同一直接地基于填充后的地形值，接缝两侧样条在同一点得到相同结果
  for (let i = 0; i < n; i++) {
    g[i].height = Math.max(g[i].height, filled[i] + TERRAIN_CLEARANCE)
  }
}

/* ========================================================================== *
 * 5. 姿态合成（Portals _pose 的地理版）：look-ahead + POI 注视 + bank + sway
 * ========================================================================== */

interface PoseResult {
  pos: THREE.Vector3
  quat: THREE.Quaternion
  fovTarget: number
}

const _pose: PoseResult = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fovTarget: 55 }

function computePose(
  spline: GeoSpline,
  poisEcef: THREE.Vector3[],
  pois: PoiGaze[],
  dist: number,
  progress: number,
  time: number,
  arrived: number,
  fovBase: number,
  fovPunch: number,
  wide: boolean
): PoseResult {
  const len = spline.length
  spline.posAtDist(dist, _pos)
  // look-ahead：看路径前方一点（而非切线方向）→ 过弯自然切内弯
  const ahead = Math.min(clamp(len * 0.06, 1500, 12000), Math.max(1500, len * 0.22))
  spline.posAtDist(dist + ahead, _look)
  _view.subVectors(_look, _pos).normalize()

  // POI 注视：bell 窗 × weight，绕叉积轴做弧形旋转（球面最短路）
  let bellMax = 0
  for (let i = 0; i < pois.length; i++) {
    const poi = pois[i]
    const c = bell(progress, poi.from, poi.to) * poi.weight
    bellMax = Math.max(bellMax, c)
    if (c <= 0.001) continue
    _poiDir.subVectors(poisEcef[i], _pos)
    if (_poiDir.lengthSq() < 1e-6) continue
    _poiDir.normalize()
    const angle = Math.acos(clamp(_view.dot(_poiDir), -1, 1))
    if (angle > 1e-4) {
      _axis.crossVectors(_view, _poiDir)
      if (_axis.lengthSq() > 1e-8) {
        _axis.normalize()
        _view.applyAxisAngle(_axis, angle * Math.min(1, c)).normalize()
      }
    }
  }

  // bank：当前切线 × 前方切线在当地水平面上的转弯率 → 向弯内倾斜
  _up.copy(_pos).normalize()
  spline.tangentAtDist(dist, _t1)
  spline.tangentAtDist(dist + ahead * 0.6, _t2)
  _t1.addScaledVector(_up, -_t1.dot(_up)).normalize()
  _t2.addScaledVector(_up, -_t2.dot(_up)).normalize()
  const turn = _axis.crossVectors(_t1, _t2).dot(_up)
  const bank = clamp(-turn * 0.55, -0.26, 0.26) * THREE.MathUtils.smoothstep(arrived, 0, 2)
  _right.crossVectors(_view, _up).normalize()
  _upTilted.copy(_up).addScaledVector(_right, bank).normalize()

  // lookAt（eye, target, bankedUp）→ 目标四元数
  _target.copy(_pos).add(_view)
  _mat.lookAt(_pos, _target, _upTilted)
  _qTarget.setFromRotationMatrix(_mat)

  // sway：三频正弦手持呼吸（幅度 < 1°），让机械路径有生命感
  _eSway.set(
    0.011 * Math.sin(time * 0.31 + 0.7) + 0.006 * Math.sin(time * 0.73),
    0.018 * Math.sin(time * 0.23) + 0.009 * Math.sin(time * 0.47 + 1.3),
    0.008 * Math.sin(time * 0.19 + 2.1)
  )
  _qSway.setFromEuler(_eSway)
  _qTarget.multiply(_qSway)

  // FOV 包络：接力俯冲广角；注视地标推近
  _pose.fovTarget = wide ? 72 : lerp(fovBase, fovPunch, clamp(bellMax * 1.25, 0, 1))

  _pose.pos.copy(_pos)
  _pose.quat.copy(_qTarget)
  return _pose
}

/* ========================================================================== *
 * 6. 二阶平滑（Portals _turn）：指数追踪 + 角速度硬顶 + 到场门控缓起
 * ========================================================================== */

const MAX_TURN_RATE = THREE.MathUtils.degToRad(150)

class QuatSmoother {
  readonly current = new THREE.Quaternion()
  private readonly _old = new THREE.Quaternion()

  track(target: THREE.Quaternion, dt: number, arrived: number): void {
    const gate = THREE.MathUtils.smoothstep(arrived, 0, 1.2)
    this._old.copy(this.current)
    this.current.slerp(target, 1 - Math.exp(-dt * 2.6 * Math.max(gate, 0.05)))
    if (this._old.angleTo(this.current) > dt * MAX_TURN_RATE) {
      this.current.copy(this._old).rotateTowards(target, dt * MAX_TURN_RATE)
    }
  }

  snap(target: THREE.Quaternion): void {
    this.current.copy(target)
  }
}

/* ========================================================================== *
 * 7. 导演：序列播放 / 云中接力 / 包装层 / 相机写入
 * ========================================================================== */

interface SceneRuntime {
  spline: GeoSpline
  poisEcef: THREE.Vector3[]
  pace: (u: number) => number
}

/** clock 'tick' 事件里导演只消费真实帧间隔。Only the real frame delta is consumed. */
interface TickLike {
  deltaSeconds: number
}

type Phase = "idle" | "warming" | "playing" | "ended"

class CinematicDirector {
  private readonly viewer: ViewerInstance
  private readonly overlay: HTMLElement
  private readonly flash: HTMLElement
  private readonly titleEl: HTMLElement
  private readonly titleZh: HTMLElement
  private readonly titleEn: HTMLElement
  private readonly progressFill: HTMLElement
  private readonly pauseBtn: HTMLButtonElement
  private readonly endCard: HTMLElement
  private readonly statusEl: HTMLElement
  private readonly veilEl: HTMLElement

  private readonly runtimes: (SceneRuntime | null)[] = SCENES.map(() => null)
  private readonly relayRuntimes = new Map<RelayDef, SceneRuntime>()
  private readonly smoother = new QuatSmoother()

  private phase: Phase = "idle"
  private itemIndex = 0
  private dist = 0
  private speed = 0
  private arrived = 0
  private elapsed = 0
  private paused = false
  private veil = 0
  private veilTarget = 0
  private waitingVeil: (() => void) | null = null
  private fov = 55
  private cloudsNow = SCENE_A.clouds
  private cloudsTarget = SCENE_A.clouds
  private exposureNow = 5.5
  private exposureTarget = 5.5
  private sunTargetMs = 0
  private titleTimer = 0
  private onTick: ((event: TickLike) => void) | null = null
  private onKeyDown: ((e: KeyboardEvent) => void) | null = null

  constructor(viewer: ViewerInstance) {
    this.viewer = viewer
    const $ = (id: string) => {
      const el = document.getElementById(id)
      if (!el) throw new Error(`missing #${id}`)
      return el
    }
    this.overlay = $("cine-overlay")
    this.flash = $("cine-flash")
    this.titleEl = $("cine-title")
    this.titleZh = $("cine-title-zh")
    this.titleEn = $("cine-title-en")
    this.progressFill = $("cine-progress-fill")
    this.pauseBtn = $("cine-pause") as HTMLButtonElement
    this.endCard = $("cine-end")
    this.statusEl = $("cine-status")
    this.veilEl = $("cine-veil")

    $("cine-veil-title").textContent = t({ zh: "川西 · 一镜到底", en: "Chuanxi · One Continuous Shot" })
    $("cine-veil-sub").textContent = t({ zh: "折多山 — 贡嘎 — 四姑娘山 — 稻城亚丁", en: "Zheduo — Gongga — Siguniang — Yading" })
    ;($("cine-play") as HTMLButtonElement).textContent = t({ zh: "起 飞", en: "Take Flight" })
    $("cine-end-title").textContent = t({ zh: "山 高 水 长", en: "The Mountains Remain" })
    ;($("cine-replay") as HTMLButtonElement).textContent = t({ zh: "再看一次", en: "Replay" })
    this.pauseBtn.textContent = t({ zh: "暂停", en: "Pause" })
    ;($("cine-skip") as HTMLButtonElement).textContent = t({ zh: "下一站", en: "Next" })
    ;($("cine-exit") as HTMLButtonElement).textContent = t({ zh: "退出", en: "Exit" })

    $("cine-play").addEventListener("click", () => this.start().catch((error) => console.error(error)))
    ;($("cine-replay") as HTMLButtonElement).addEventListener("click", () => this.restart())
    this.pauseBtn.addEventListener("click", () => this.togglePause())
    ;($("cine-skip") as HTMLButtonElement).addEventListener("click", () => this.skip())
    ;($("cine-exit") as HTMLButtonElement).addEventListener("click", () => this.exit())
  }

  /* ---- 构建全部样条 + 批量地形预采样（预热在 start() 里做） ---- */

  async buildAllSplines(): Promise<void> {
    for (let i = 0; i < SCENES.length; i++) {
      this.runtimes[i] = this.makeSceneRuntime(SCENES[i].pois, SCENES[i].anchors, SCENES[i].pace)
    }
    for (const relay of RELAY_BEFORE_SCENE.values()) {
      this.relayRuntimes.set(relay, this.makeSceneRuntime([], relay.dive, relay.pace))
    }

    // 批量预采样（硬要求：一次 await 整批；逐点 await 慢 1–2 个数量级）
    const terrainOptions = exampleMapServiceConfig.createTerrainOptions()
    if (!terrainOptions) {
      showTokenNotice(this.statusEl)
      return
    }
    this.statusEl.textContent = t({ zh: "正在铺设航线（采样地形高程）…", en: "Surveying the route (sampling terrain)…" })
    const samples: { spline: GeoSpline; i: number }[] = []
    const points: { longitude: number; latitude: number }[] = []
    const pushSpline = (rt: SceneRuntime) => {
      const g = rt.spline.geodesic
      const spacing = rt.spline.length / Math.max(1, g.length - 1)
      const step = Math.max(1, Math.round(12000 / Math.max(spacing, 1)))
      const seen = new Set<number>()
      for (let i = 0; i < g.length; i += step) {
        seen.add(i)
        samples.push({ spline: rt.spline, i })
        points.push({ longitude: g[i].lon, latitude: g[i].lat })
      }
      // 首尾锚点必须被采样：接缝两侧样条在同一点要得到相同的抬升高度
      for (const i of [0, g.length - 1]) {
        if (!seen.has(i)) {
          samples.push({ spline: rt.spline, i })
          points.push({ longitude: g[i].lon, latitude: g[i].lat })
        }
      }
    }
    for (const rt of this.runtimes) if (rt) pushSpline(rt)
    for (const rt of this.relayRuntimes.values()) pushSpline(rt)

    const sampling = this.viewer.scene.sampleHeightMostDetailed(points, { source: "terrain" })
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 20000))
    const heights = await Promise.race([sampling, timeout])
    if (!heights) return // 超时：保持名义高度飞行
    const bySpline = new Map<GeoSpline, (number | null)[]>()
    for (let k = 0; k < samples.length; k++) {
      let list = bySpline.get(samples[k].spline)
      if (!list) {
        list = new Array(samples[k].spline.geodesic.length).fill(null)
        bySpline.set(samples[k].spline, list)
      }
      list[samples[k].i] = heights[k]
    }
    this.statusEl.textContent = t({ zh: "正在抬高航线避开山体…", en: "Lifting the route above ridges…" })
    for (const [spline, list] of bySpline) spline.rebuildWithTerrain(list)
  }

  /** 注视点 / 锚点 / 速度包络显式传入（接力俯冲段复用同一构建，不带注视点）。 */
  private makeSceneRuntime(pois: PoiGaze[], anchors: RouteAnchor[], pace: (u: number) => number): SceneRuntime {
    const poisEcef = pois.map(
      (p) => this.viewer.coordinates.geoToWorld({ longitude: p.lon, latitude: p.lat, height: p.height }, new THREE.Vector3())
    )
    return { spline: buildSpline(this.viewer, anchors), poisEcef, pace: makePace(pace) }
  }

  private relayRuntime(relay: RelayDef): SceneRuntime {
    return this.relayRuntimes.get(relay)!
  }

  /* ---- 播放 ---- */

  async start(): Promise<void> {
    if (this.phase !== "idle") return
    this.phase = "warming"
    this.veilEl.classList.add("gone")
    this.overlay.classList.add("cine-overlay-on")
    this.viewer.camera.controls.enabled = false // 硬开关：update() 直接 return，回弹/交互全部失效

    try {
      await this.buildAllSplines()
      if ((this.phase as Phase) !== "warming") return

      // 预热扫掠：依次闪现各场景入口视角，踢动瓦片加载
      this.statusEl.textContent = t({ zh: "预热场景…", en: "Warming up scenes…" })
      for (const scene of SCENES) {
        const a = scene.anchors[0]
        this.viewer.camera.setView({ destination: { longitude: a.lon, latitude: a.lat, height: a.height + 4000 } })
        await sleep(1100)
        if ((this.phase as Phase) !== "warming") return
      }
      this.statusEl.textContent = ""
    } catch (error) {
      this.exit()
      throw error
    }

    // 回到场景 A 起点，接管相机（初始姿态贴近 look-ahead 的目标姿态，避免开场猛摆）
    const a0 = SCENE_A.anchors[0]
    this.viewer.camera.setView({
      destination: { longitude: a0.lon, latitude: a0.lat, height: a0.height },
      orientation: { heading: 172, pitch: -6 },
    })
    this.smoother.snap(this.viewer.camera.raw.quaternion)

    this.enterItem(0, { snapSun: true, snapClouds: true })
    this.veil = 0
    this.veilTarget = 0
    this.paused = false
    this.elapsed = 0
    this.phase = "playing"

    this.onTick = (event) => this.tick(event.deltaSeconds)
    this.viewer.clock.on("tick", this.onTick)
    this.onKeyDown = (e) => this.handleKey(e)
    window.addEventListener("keydown", this.onKeyDown)
  }

  private currentRuntime(): { rt: SceneRuntime; duration: number } {
    const item = SEQUENCE[this.itemIndex]
    if (item.kind === "scene") {
      return { rt: this.runtimes[item.index]!, duration: item.scene.duration }
    }
    return { rt: this.relayRuntime(item.relay), duration: item.relay.duration }
  }

  /** 进入序列项：标题 / 云量 / 曝光 / 太阳 / FOV / 白幕的切换都在这里。
   *  carryArrived：连续交接时不重置到场门控——重置会让平滑器冻结约 1.2s
   *  再追摆，接缝处的微小方向差会被放大成"僵住→甩头"的观感。 */
  private enterItem(
    index: number,
    opts: { carrySpeed?: boolean; carryArrived?: boolean; snapSun?: boolean; snapClouds?: boolean } = {}
  ): void {
    this.itemIndex = index
    const item = SEQUENCE[index]
    this.dist = 0
    if (!opts.carryArrived) this.arrived = 0
    if (!opts.carrySpeed) this.speed = 0

    if (item.kind === "scene") {
      const scene = item.scene
      this.cloudsTarget = scene.clouds
      this.exposureTarget = scene.exposure
      this.sunTargetMs = beijingTime(scene.sun.h, scene.sun.m).getTime()
      if (opts.snapSun) this.viewer.clock.currentTime = beijingTime(scene.sun.h, scene.sun.m)
      if (opts.snapClouds) {
        this.cloudsNow = scene.clouds
        this.viewer.scene.environment.clouds.coverage = scene.clouds
        this.exposureNow = scene.exposure
      }
      this.scheduleTitle(scene.title)
    } else {
      this.fov = 72
      this.veilTarget = 1
    }
  }

  private scheduleTitle(title: { zh: string; en: string }): void {
    clearTimeout(this.titleTimer)
    this.titleEl.classList.remove("show")
    this.titleTimer = window.setTimeout(() => {
      this.titleZh.textContent = title.zh
      this.titleEn.textContent = title.en
      this.titleEl.classList.add("show")
      this.titleTimer = window.setTimeout(() => this.titleEl.classList.remove("show"), 5500)
    }, 1100)
  }

  /* ---- 每帧：速度层 → 段末判定 → 姿态层 → 平滑层 → 包装层 → 写入相机 ---- */

  private tick(rawDt: number): void {
    if (this.phase !== "playing" || this.paused) return
    const dt = Math.min(rawDt, 0.05)
    this.elapsed += dt

    const item = SEQUENCE[this.itemIndex]
    const { rt, duration } = this.currentRuntime()
    const len = rt.spline.length

    // —— 速度层：基准速度 = 弧长/duration × pace(u)，指数平滑 + 到场门控缓起 ——
    const progress = clamp(this.dist / len, 0, 1)
    const baseSpeed = (len / duration) * rt.pace(progress)
    const rate = this.arrived < 4 ? 0.45 + 0.95 * THREE.MathUtils.smoothstep(this.arrived, 0, 4) : 1.4
    this.speed += (baseSpeed - this.speed) * (1 - Math.exp(-dt * rate))
    this.dist = Math.min(this.dist + this.speed * dt, len)
    this.arrived += dt

    // —— 段末判定 ——
    if (this.dist >= len - 1e-6 && this.itemIndex + 1 < SEQUENCE.length) {
      const next = SEQUENCE[this.itemIndex + 1]
      if (item.kind === "scene") {
        // 场景→场景（A→B 共享锚点）或 场景→接力俯冲段：坐标连续，直接续段
        this.enterItem(this.itemIndex + 1, { carrySpeed: true, carryArrived: true })
      } else if (this.veil >= 0.97) {
        // 接力俯冲到底且白幕全白：瞬移进下一场景
        this.arriveByRelay(this.itemIndex + 1)
      }
      // 白幕未全白：停在段末等白，但 advance 照常跑（白幕逐帧升起靠它）
    }
    this.advance(dt, this.currentRuntime().duration)
  }

  /** 每帧后半段：姿态合成 / 平滑 / 包装层 / 相机写入 / UI。 */
  private advance(dt: number, duration: number): void {
    const item = SEQUENCE[this.itemIndex]
    const { rt } = this.currentRuntime()
    const len = rt.spline.length
    const isRelay = item.kind === "relay"

    // —— 末场景结束 ——
    if (!isRelay && this.itemIndex === SEQUENCE.length - 1 && this.dist >= len - 1e-6) {
      this.finish()
      return
    }

    const progress = clamp(this.dist / len, 0, 1)
    const pose = computePose(
      rt.spline,
      rt.poisEcef,
      isRelay ? [] : (item as { kind: "scene"; scene: SceneDef }).scene.pois,
      this.dist,
      progress,
      this.elapsed,
      this.arrived,
      isRelay ? 72 : (item as { kind: "scene"; scene: SceneDef }).scene.fov,
      isRelay ? 72 : (item as { kind: "scene"; scene: SceneDef }).scene.fovPunch,
      isRelay
    )

    // —— 平滑层：指数追踪 + 角速度硬顶 ——
    this.smoother.track(pose.quat, dt, this.arrived)

    const raw = this.viewer.camera.raw
    raw.position.copy(pose.pos)
    raw.quaternion.copy(this.smoother.current)

    // —— 包装层：FOV / near-far / 云量 / 曝光 / 太阳 / 白幕 ——
    // 值稳定后停止写 setter：每帧写 clock.currentTime / clouds.coverage 都会触发
    // 引擎的太阳方向与光照更新等副作用，是持续的每帧开销来源。
    this.fov += (pose.fovTarget - this.fov) * (1 - Math.exp(-dt * 2.2))
    raw.fov = this.fov
    this.applyNearFar(raw, pose.pos)
    raw.updateProjectionMatrix()

    if (Math.abs(this.cloudsTarget - this.cloudsNow) > 0.002) {
      this.cloudsNow += (this.cloudsTarget - this.cloudsNow) * (1 - Math.exp(-dt * 1.2))
      this.viewer.scene.environment.clouds.coverage = this.cloudsNow
    }
    if (Math.abs(this.exposureTarget - this.exposureNow) > 0.005) {
      this.exposureNow += (this.exposureTarget - this.exposureNow) * (1 - Math.exp(-dt * 1.0))
      this.viewer.effects.exposure.value = this.exposureNow
    }

    const nowMs = this.viewer.clock.currentTime.getTime()
    if (Math.abs(this.sunTargetMs - nowMs) > 250) {
      // 250ms 内的太阳时刻误差不可感知，停止写入后引擎不再每帧更新太阳方向
      this.viewer.clock.currentTime = new Date(nowMs + (this.sunTargetMs - nowMs) * (1 - Math.exp(-dt * 0.5)))
    }

    this.veil += (this.veilTarget - this.veil) * (1 - Math.exp(-dt * (this.veilTarget > this.veil ? 2.6 : 1.1)))
    this.flash.style.opacity = this.veil.toFixed(3)

    // —— 进度条 ——
    let elapsedBefore = 0
    for (let i = 0; i < this.itemIndex; i++) {
      const it = SEQUENCE[i]
      elapsedBefore += it.kind === "scene" ? it.scene.duration : it.relay.duration
    }
    this.progressFill.style.width = `${clamp(((elapsedBefore + progress * duration) / TOTAL_DURATION) * 100, 0, 100).toFixed(2)}%`

    // —— 白幕等待回调放在最后（触发后会整体切段） ——
    if (this.waitingVeil && this.veil >= 0.97) {
      const cb = this.waitingVeil
      this.waitingVeil = null
      cb()
    }
  }

  /** 接力到达：白幕内瞬移到目标场景首锚点，太阳/云量瞬切，白幕缓退露出爬升出云。 */
  private arriveByRelay(nextSeqIndex: number): void {
    const next = SEQUENCE[nextSeqIndex]
    const sceneIndex = next.kind === "scene" ? next.index : next.toScene
    const scene = SCENES[sceneIndex]
    this.placeAtSceneStart(scene)
    this.enterItem(nextSeqIndex, { snapSun: true, snapClouds: true })
    this.veilTarget = 0
  }

  private placeAtSceneStart(scene: SceneDef): void {
    const a0 = scene.anchors[0]
    const a1 = scene.anchors[Math.min(1, scene.anchors.length - 1)]
    this.viewer.camera.setView({
      destination: { longitude: a0.lon, latitude: a0.lat, height: a0.height },
      orientation: { heading: headingAlong(a0, a1), pitch: -14 },
    })
    this.smoother.snap(this.viewer.camera.raw.quaternion)
  }

  private finish(): void {
    this.phase = "ended"
    this.endCard.classList.add("show")
  }

  /** 再看一次：借结束卡淡出遮住回跳，白幕缓退进入场景 A。 */
  private restart(): void {
    if (this.phase !== "ended") return
    this.endCard.classList.remove("show")
    this.phase = "playing"
    this.paused = false
    this.elapsed = 0
    this.fov = SCENE_A.fov
    this.pauseBtn.textContent = t({ zh: "暂停", en: "Pause" })
    this.enterItem(0, { snapSun: true, snapClouds: true })
    this.placeAtSceneStart(SCENE_A)
    this.veil = 1
    this.veilTarget = 0
  }

  /* ---- 交互：暂停 / 跳下一站 / 退出 ---- */

  private togglePause(): void {
    if (this.phase !== "playing") return
    this.paused = !this.paused
    this.pauseBtn.textContent = this.paused ? t({ zh: "继续", en: "Resume" }) : t({ zh: "暂停", en: "Pause" })
  }

  /** 白幕内跳到下一个场景（接力直接略过）。 */
  private skip(): void {
    if (this.phase !== "playing" || this.paused) return
    let seqIndex = -1
    let sceneIndex = -1
    for (let i = this.itemIndex + 1; i < SEQUENCE.length; i++) {
      const item = SEQUENCE[i]
      if (item.kind === "scene") {
        seqIndex = i
        sceneIndex = item.index
        break
      }
    }
    if (seqIndex < 0) return
    this.waitingVeil = () => {
      this.placeAtSceneStart(SCENES[sceneIndex])
      this.enterItem(seqIndex, { snapSun: true, snapClouds: true })
      this.veilTarget = 0
    }
    this.veilTarget = 1
  }

  private handleKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement | null)?.tagName === "BUTTON") return
    if (e.key === " ") {
      e.preventDefault()
      this.togglePause()
    } else if (e.key === "ArrowRight" && !e.repeat) {
      this.skip()
    } else if (e.key === "Escape") {
      this.exit()
    }
  }

  /** 退出运镜：交还相机控制权，回到开场遮罩。 */
  private exit(): void {
    if (this.phase === "idle") return
    this.phase = "idle"
    clearTimeout(this.titleTimer)
    if (this.onTick) this.viewer.clock.off("tick", this.onTick)
    if (this.onKeyDown) window.removeEventListener("keydown", this.onKeyDown)
    this.onTick = null
    this.onKeyDown = null
    this.viewer.camera.controls.enabled = true
    this.overlay.classList.remove("cine-overlay-on")
    this.endCard.classList.remove("show")
    this.titleEl.classList.remove("show")
    this.progressFill.style.width = "0%"
    this.flash.style.opacity = "0"
    this.veil = 0
    this.veilTarget = 0
    this.waitingVeil = null
    this.veilEl.classList.remove("gone")
    this.statusEl.textContent = ""
  }

  /** near/far 自适应：照搬 GlobeControls.adjustCamera 的思路（禁用控制器后需自实现）。
   *  WGS84 是扁椭球，地心半径随纬度变化，先按纬度折算再算高度与地平距离。 */
  private applyNearFar(raw: THREE.PerspectiveCamera, pos: THREE.Vector3): void {
    const distanceToCenter = pos.length()
    const sinLat = clamp(pos.z / distanceToCenter, -1, 1)
    const surfaceRadius = EARTH_RADIUS * (1 - EARTH_FLATTENING * sinLat * sinLat)
    const margin = 0.25 * EARTH_RADIUS
    const alpha = clamp((distanceToCenter - surfaceRadius) / margin, 0, 1)
    const minNear = lerp(1, 1000, alpha)
    raw.near = Math.max(minNear, distanceToCenter - surfaceRadius - margin)
    const elevation = Math.max(distanceToCenter - surfaceRadius, 100)
    const horizon = Math.sqrt(2 * surfaceRadius * elevation + elevation * elevation)
    raw.far = horizon + 0.01 * EARTH_RADIUS
  }
}

function headingAlong(a: RouteAnchor, b: RouteAnchor): number {
  // 起始航向（度，正北顺时针）：由两点经纬度差近似
  const dLon = (b.lon - a.lon) * Math.cos(THREE.MathUtils.degToRad(a.lat))
  const dLat = b.lat - a.lat
  return THREE.MathUtils.radToDeg(Math.atan2(dLon, dLat))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/* ========================================================================== *
 * 8. 启动：Viewer 初始化 + 导演装配
 * ========================================================================== */

/* ---- 顶层创建 Viewer（与 fly-to/data-sources 示例同构；顶层 container narrowing 可靠） ---- */

const terrainOptions = exampleMapServiceConfig.createTerrainOptions()

const viewer = await Viewer.create(container, {
  clock: { currentTime: beijingTime(SCENE_A.sun.h, SCENE_A.sun.m) },
  scene: {
    globe: {
      terrain: terrainOptions,
    },
    overlays: exampleMapServiceConfig.createOverlays(),
    environment: {
      clouds: {
        show: true,
        // 'high' 体积云开销大，先按 medium 验收流畅度；不够再调回（可调参数）
        quality: "medium",
        coverage: SCENE_A.clouds,
        layer: { altitude: CLOUD_LAYER.altitude, height: CLOUD_LAYER.height },
      },
    },
  },
  camera: {
    position: {
      longitude: SCENE_A.anchors[0].lon,
      latitude: SCENE_A.anchors[0].lat,
      height: SCENE_A.anchors[0].height,
    },
    heading: 172,
    pitch: -6,
  },
  effects: {
    // 电影感后期：轻量 bloom（其余保持 tellux 默认：AgX + lensFlare）
    bloom: {
      enabled: true,
      intensity: 0.55,
      luminanceThreshold: 0.85,
    },
  },
})
;(window as any).viewer = viewer

const director = new CinematicDirector(viewer)
;(window as any).__director = director

if (!terrainOptions) {
  // 无地形 token：demo 仍可跑（平地航线），给出与其它示例一致的提示
  const status = document.getElementById("cine-status")
  if (status) showTokenNotice(status)
}
