import * as THREE from "three"
import { bootExampleI18n, t } from "./i18n"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { Viewer } from "../src"
import {
  RTCAutoUniforms,
  applyRTCInstancing,
  setRTCMatrixAt,
} from "../src/three"
import { createTelluxPanel, type TelluxPanel } from "./example-panel-leva"
import { exampleMapServiceConfig } from "./shared"
import { mountLocationReadout } from "./location-readout"

bootExampleI18n()

const ZOIGE_GRASSLAND_LONGITUDE = 102.3959
const ZOIGE_GRASSLAND_LATITUDE = 33.5314
const HORSE_COUNT = 1000
const MIN_SPACING_METERS = 34
const PLACEMENT_RADIUS_METERS = 1100
const HORSE_BASE_HEADING = 72
const HORSE_HEADING_JITTER = 10
const HORSE_SCALE_FACTOR = 0.3
const HORSE_MODEL_URL = "https://threejs.org/examples/models/gltf/Horse.glb"
const EARTH_RADIUS_METERS = 6378137
const DEG2RAD = Math.PI / 180
const RAD2DEG = 180 / Math.PI

type PlacementPoint = {
  longitude: number
  latitude: number
  heading: number
  scale: number
  phase: number
  colorHue: number
}

type HorseHerd = {
  group: THREE.Group
  instancedMesh: THREE.InstancedMesh
  mixer: THREE.AnimationMixer
  action: THREE.AnimationAction
  animatedMesh: THREE.Mesh
  animationDuration: number
  phases: number[]
  startedAt: number
  dispose: () => void
}

const container = document.querySelector("#viewer")

if (!(container instanceof HTMLElement)) {
  throw new Error("Viewer container not found.")
}

const viewer = await Viewer.create(container, {
  clock: { currentTime: "2026-03-20T05:00:00Z", shouldAnimate: false },
  scene: {
    globe: {
      terrain: exampleMapServiceConfig.createTerrainOptions(),
    },
    overlays: exampleMapServiceConfig.createOverlays(),
    environment: {
      atmosphere: {
        show: true,
      },
      lighting: {
        mode: "light-source",
        ambient: {
          intensity: 0.85,
        },
      },
      clouds: {
        show: false,
      },
    },
  },
  camera: {
    position: {
      longitude: 102.44504184115536,
      latitude: 33.54814875712769,
      height: 4348.650119598099,
    },
    heading: -23.80650527077907,
    pitch: -16.634341482316092,
    roll: 0.00005099704147283671,
  },
})

;(window as any).viewer = viewer

const rtcUniforms = new RTCAutoUniforms(viewer.camera.raw)
const offRtcUpdate = viewer.on("preRender", () => {
  rtcUniforms.update()
})

const loader = new GLTFLoader()
const locationReadout = mountLocationReadout(viewer, {
  parent: container.parentElement ?? document.body,
})

let panel: TelluxPanel | undefined
let herd: HorseHerd | null = null
let isAnimationPlaying = true
let generationToken = 0
let animationFrame = 0

function setStatus(message: string) {
  panel?.setStatus(message)
}

function setInstanceCount(value: string) {
  if (panel) panel.controls.readout.instances = value
}

function setAnimationReadout(value: string) {
  if (panel) panel.controls.readout.animation = value
}

function setActionsDisabled(disabled: boolean) {
  if (!panel) return
  panel.setFieldDisabled("actions.flyTo", disabled)
  panel.setFieldDisabled("actions.playing", disabled)
  panel.setFieldDisabled("actions.regenerate", disabled)
}

function syncAnimationFromPanel() {
  if (!panel) return
  isAnimationPlaying = panel.controls.actions.playing
  setAnimationReadout(isAnimationPlaying ? "Morph targets instancing" : "Paused")
}

async function createHorseHerd() {
  const token = ++generationToken
  setActionsDisabled(true)
  setInstanceCount("-")
  setAnimationReadout("-")
  setStatus(t({ zh: "正在生成带间距约束的若尔盖草原随机点...", en: "Generating spaced random points on Zoige grassland..." }))

  herd?.dispose()
  herd = null

  const placements = generatePlacementPoints({
    count: HORSE_COUNT,
    centerLongitude: ZOIGE_GRASSLAND_LONGITUDE,
    centerLatitude: ZOIGE_GRASSLAND_LATITUDE,
    radiusMeters: PLACEMENT_RADIUS_METERS,
    minSpacingMeters: MIN_SPACING_METERS,
    seed: 20260607 + token,
  })

  setStatus(t({ zh: "已生成 {n} 个候选点，正在离屏采样地形高度...", en: "Generated {n} candidates; offscreen sampling terrain height..." }, { n: placements.length }))

  let sampledPositions: Awaited<
    ReturnType<typeof viewer.scene.sampleHeightMostDetailed>
  >
  const samplingTimerLabel = `[Tellux] instanced-horses sampleHeightMostDetailed ${placements.length} points`
  console.time(samplingTimerLabel)
  try {
    sampledPositions = await viewer.scene.sampleHeightMostDetailed(
      placements.map((point) => [point.longitude, point.latitude] as const),
      {
        source: "all",
        resolution: 128,
        maxFrames: 90,
      }
    )
  } catch (error) {
    if ((error as { name?: string } | null)?.name === "AbortError") {
      return
    }
    console.error(
      "Failed to sample terrain height for instanced horses.",
      error
    )
    setStatus(t({ zh: "地形高度采样失败，请检查地形数据源是否可用。", en: "Terrain height sampling failed." }))
    setActionsDisabled(false)
    return
  } finally {
    console.timeEnd(samplingTimerLabel)
  }

  if (token !== generationToken) return

  const sampledPlacements = placements
    .map((placement, index) => {
      const sampled = sampledPositions[index]
      return sampled === null ? null : { placement, height: sampled }
    })
    .filter((item): item is { placement: PlacementPoint; height: number } =>
      Boolean(item)
    )

  if (sampledPlacements.length === 0) {
    setStatus(t({ zh: "地形高度没有命中，未加载奔马实例。", en: "No terrain hits; horses not loaded." }))
    setActionsDisabled(false)
    return
  }

  setStatus(
    t({ zh: "采样命中 {n} 个点，正在加载 Three.js Horse.glb...", en: "{n} hits; loading Horse.glb..." }, { n: sampledPlacements.length })
  )

  try {
    herd = await buildHorseHerd(sampledPlacements)
  } catch (error) {
    console.error("Failed to load instanced horse model.", error)
    setStatus(t({ zh: "奔马模型加载失败，请检查 three.js 示例资源是否可访问。", en: "Horse model failed to load." }))
    setActionsDisabled(false)
    return
  }

  if (token !== generationToken) {
    herd.dispose()
    herd = null
    return
  }

  viewer.scene.raw.add(herd.group)
  setActionsDisabled(false)
  setInstanceCount(`${sampledPlacements.length} / ${HORSE_COUNT}`)
  setAnimationReadout("Morph targets instancing")
  setStatus(
    t({ zh: "已在若尔盖大草原附近放置 {n} 匹实例化奔马。", en: "Placed {n} instanced horses near Zoige." }, { n: sampledPlacements.length })
  )
  viewer.camera.flyTo(herd.group, {
    heading: -130,
    pitch: -7,
    distance: 1300,
  })
}

async function buildHorseHerd(
  sampledPlacements: { placement: PlacementPoint; height: number }[]
): Promise<HorseHerd> {
  const gltf = await loader.loadAsync(HORSE_MODEL_URL)
  const sourceMesh = findFirstMorphMesh(gltf.scene)

  if (!sourceMesh) {
    throw new Error("Horse model does not contain a morph target mesh.")
  }

  const geometry = sourceMesh.geometry.clone()
  const material = cloneMaterial(sourceMesh.material)
  const instancedMesh = new THREE.InstancedMesh(
    geometry,
    material,
    sampledPlacements.length
  )
  const group = new THREE.Group()
  const animatedMesh = sourceMesh.clone()
  const mixer = new THREE.AnimationMixer(animatedMesh)
  const clip = gltf.animations[0]

  if (!clip) {
    throw new Error("Horse model does not contain an animation clip.")
  }

  const action = mixer.clipAction(clip)
  action.play()
  const phases = sampledPlacements.map(({ placement }) => placement.phase)
  const matrix = new THREE.Matrix4()
  const scaleMatrix = new THREE.Matrix4()
  const color = new THREE.Color()
  const rtcHandle = applyRTCInstancing(instancedMesh, rtcUniforms)

  sampledPlacements.forEach(({ placement, height }, index) => {
    // D2 局部坐标约定：+X 东、+Y 上、-Z 北。Horse.glb 朝向局部 +Z，故航向角补 180° 保持与原北向基准一致。
    // D2 local frame: +X East, +Y Up, -Z North. Horse.glb faces local +Z, so add 180° to keep the original heading.
    viewer.coordinates.getLocalToWorldMatrix(
      [placement.longitude, placement.latitude, height + 0.35],
      { heading: placement.heading + 180 },
      matrix
    )
    scaleMatrix.makeScale(placement.scale, placement.scale, placement.scale)
    matrix.multiply(scaleMatrix)
    setRTCMatrixAt(instancedMesh, index, matrix)
    color.setHSL(placement.colorHue / 360, 0.5, 0.66)
    instancedMesh.setColorAt(index, color)
  })

  if (instancedMesh.instanceColor) {
    instancedMesh.instanceColor.needsUpdate = true
  }
  updateHerdMorphTargets({
    instancedMesh,
    mixer,
    animatedMesh,
    action,
    animationDuration: clip.duration,
    phases,
    elapsedTime: 0,
  })
  instancedMesh.frustumCulled = false
  instancedMesh.castShadow = false
  instancedMesh.receiveShadow = false
  group.name = "zoige-instanced-horses"
  group.add(instancedMesh)

  return {
    group,
    instancedMesh,
    mixer,
    action,
    animatedMesh,
    animationDuration: clip.duration,
    phases,
    startedAt: performance.now() / 1000,
    dispose() {
      viewer.scene.raw.remove(group)
      mixer.stopAllAction()
      rtcHandle.dispose()
      geometry.dispose()
      disposeMaterial(material)
      instancedMesh.morphTexture?.dispose()
    },
  }
}

function animateHorses() {
  animationFrame = requestAnimationFrame(animateHorses)

  if (!herd || !isAnimationPlaying) {
    return
  }

  const elapsedTime = performance.now() / 1000 - herd.startedAt
  updateHerdMorphTargets({
    instancedMesh: herd.instancedMesh,
    mixer: herd.mixer,
    animatedMesh: herd.animatedMesh,
    action: herd.action,
    animationDuration: herd.animationDuration,
    phases: herd.phases,
    elapsedTime,
  })
}

function updateHerdMorphTargets(options: {
  instancedMesh: THREE.InstancedMesh
  mixer: THREE.AnimationMixer
  animatedMesh: THREE.Mesh
  action: THREE.AnimationAction
  animationDuration: number
  phases: number[]
  elapsedTime: number
}) {
  for (let i = 0; i < options.phases.length; i += 1) {
    const time =
      (options.elapsedTime + options.phases[i] * options.animationDuration) %
      options.animationDuration
    options.action.play()
    options.mixer.setTime(time)
    options.instancedMesh.setMorphAt(i, options.animatedMesh)
  }

  if (options.instancedMesh.morphTexture) {
    options.instancedMesh.morphTexture.needsUpdate = true
  }
}

function generatePlacementPoints(options: {
  count: number
  centerLongitude: number
  centerLatitude: number
  radiusMeters: number
  minSpacingMeters: number
  seed: number
}) {
  const random = createSeededRandom(options.seed)
  const points: PlacementPoint[] = []
  const minSpacingSquared = options.minSpacingMeters * options.minSpacingMeters
  const maxAttempts = options.count * 180

  for (
    let attempt = 0;
    attempt < maxAttempts && points.length < options.count;
    attempt += 1
  ) {
    const radius = Math.sqrt(random()) * options.radiusMeters
    const angle = random() * Math.PI * 2
    const east = Math.cos(angle) * radius
    const north = Math.sin(angle) * radius

    if (
      points.some((point) => {
        const offset = cartographicOffsetMeters(
          options.centerLongitude,
          options.centerLatitude,
          point.longitude,
          point.latitude
        )
        const dx = offset.east - east
        const dy = offset.north - north
        return dx * dx + dy * dy < minSpacingSquared
      })
    ) {
      continue
    }

    const coordinates = offsetToCartographic(
      options.centerLongitude,
      options.centerLatitude,
      east,
      north
    )
    points.push({
      longitude: coordinates.longitude,
      latitude: coordinates.latitude,
      heading: HORSE_BASE_HEADING + (random() - 0.5) * HORSE_HEADING_JITTER,
      scale: (0.68 + random() * 0.22) * HORSE_SCALE_FACTOR,
      phase: random(),
      colorHue: random() * 360,
    })
  }

  return points
}

function offsetToCartographic(
  centerLongitude: number,
  centerLatitude: number,
  eastMeters: number,
  northMeters: number
) {
  const latitude =
    centerLatitude + (northMeters / EARTH_RADIUS_METERS) * RAD2DEG
  const longitude =
    centerLongitude +
    (eastMeters / (EARTH_RADIUS_METERS * Math.cos(centerLatitude * DEG2RAD))) *
      RAD2DEG

  return { longitude, latitude }
}

function cartographicOffsetMeters(
  centerLongitude: number,
  centerLatitude: number,
  longitude: number,
  latitude: number
) {
  return {
    east:
      (longitude - centerLongitude) *
      DEG2RAD *
      EARTH_RADIUS_METERS *
      Math.cos(centerLatitude * DEG2RAD),
    north: (latitude - centerLatitude) * DEG2RAD * EARTH_RADIUS_METERS,
  }
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

function findFirstMorphMesh(object: THREE.Object3D) {
  let result: THREE.Mesh | null = null
  object.traverse((child) => {
    const mesh = child as THREE.Mesh
    const morphAttributes = mesh.geometry?.morphAttributes
    if (
      !result &&
      mesh.isMesh &&
      Array.isArray(mesh.morphTargetInfluences) &&
      mesh.morphTargetInfluences.length > 0 &&
      Boolean(
        morphAttributes?.position ||
          morphAttributes?.normal ||
          morphAttributes?.color
      )
    ) {
      result = mesh
    }
  })
  return result
}

function cloneMaterial(material: THREE.Material | THREE.Material[]) {
  return Array.isArray(material)
    ? material.map((item) => item.clone())
    : material.clone()
}

function disposeMaterial(material: THREE.Material | THREE.Material[]) {
  if (Array.isArray(material)) {
    material.forEach((item) => item.dispose())
  } else {
    material.dispose()
  }
}

const horseSchema = () =>
  ({
    actions: {
      $: { label: t({ zh: "操作", en: "Actions" }) },
      flyTo: {
        onClick: () => {
          if (!herd) return
          viewer.camera.flyTo(herd.group, {
            heading: 180,
            pitch: -10,
            distance: 800,
          })
        },
        label: t({ zh: "飞到马群", en: "Fly to herd" }),
      },
      playing: {
        value: true,
        label: t({ zh: "播放动画", en: "Play animation" }),
      },
      regenerate: {
        onClick: () => {
          void createHorseHerd()
        },
        label: t({ zh: "重新生成", en: "Regenerate" }),
      },
    },
    readout: {
      $: { label: t({ zh: "信息", en: "Info" }) },
      center: {
        type: "hint" as const,
        label: "Center",
        value: "102.434637, 33.568156",
      },
      instances: {
        type: "hint" as const,
        label: "Instances",
        value: "-",
      },
      spacing: {
        type: "hint" as const,
        label: "Spacing",
        value: t({ zh: "最小 34 米", en: "Min 34 m" }),
      },
      animation: {
        type: "hint" as const,
        label: "Animation",
        value: "-",
      },
    },
    status: {
      $: { label: t({ zh: "状态", en: "Status" }) },
      message: {
        type: "hint" as const,
        value: t({ zh: "正在准备若尔盖草原点位...", en: "Preparing Zoige grassland placements..." }),
      },
    },
  }) as const

function bindHorsePanel(currentPanel: TelluxPanel<ReturnType<typeof horseSchema>>) {
  return currentPanel.controls.effect(() => {
    void currentPanel.controls.actions.playing
    syncAnimationFromPanel()
  })
}

panel = createTelluxPanel(horseSchema, {
  id: "instanced-horses-panel",
  title: () => t({ zh: "若尔盖草原奔马实例化", en: "Instanced horses on Zoige" }),
  statusPath: "status.message",
  onRebuild: bindHorsePanel,
})

setActionsDisabled(true)

window.addEventListener("beforeunload", () => {
  generationToken += 1
  cancelAnimationFrame(animationFrame)
  offRtcUpdate()
  herd?.dispose()
  locationReadout.destroy()
  panel?.dispose()
  viewer.destroy()
})

animateHorses()
void createHorseHerd()
