import { Viewer } from "../src"
import { bootExampleI18n, t } from "./i18n"
import {
  createTelluxPanel,
  type TelluxPanel,
} from "./example-panel-leva"
import { exampleMapServiceConfig } from "./shared"

bootExampleI18n()

const container = document.querySelector("#viewer")

const initialDaytimeHourUTC = 5

const dujiangyanView = {
  latitude: 31.05157867702613,
  longitude: 103.58072127253753,
  height: 1673.1259765983373,
  heading: -151.6164823198256,
  pitch: -7.787794450304198,
  roll: 0.000021451645805256228,
  clouds: {
    layerAltitude: 2500,
    layerHeight: 650,
  },
}

const himalayaView = {
  latitude: 27.8796633251456,
  longitude: 86.88617354307131,
  height: 10836.791552456161,
  heading: 22.93068928328877,
  pitch: -19.516994695591997,
  roll: -0.00011182679374040685,
  clouds: {
    layerAltitude: 8500,
    layerHeight: 200,
  },
}

if (!(container instanceof HTMLElement)) {
  throw new Error("Viewer container not found.")
}

const initialClockTime = new Date()
initialClockTime.setUTCHours(initialDaytimeHourUTC, 0, 0, 0)

const viewer = await Viewer.create(container, {
  clock: {
    currentTime: initialClockTime,
  },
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
        mode: "post-process",
      },
      clouds: {
        show: true,
        coverage: 0.35,
        layer: {
          altitude: dujiangyanView.clouds.layerAltitude,
          height: dujiangyanView.clouds.layerHeight,
        },
      },
    },
  },
  camera: {
    position: {
      longitude: dujiangyanView.longitude,
      latitude: dujiangyanView.latitude,
      height: dujiangyanView.height,
    },
    heading: dujiangyanView.heading,
    pitch: dujiangyanView.pitch,
    roll: dujiangyanView.roll,
    projection: {
      far: 8000000,
    },
  },
  widgets: {
    timeline: {
      linkCloudSpeed: true,
    },
  },
  renderer: {
    resolutionScale: 1,
  },
})

;(window as any).viewer = viewer

let panel: TelluxPanel<ReturnType<typeof atmosphereSchema>> | null = null

function applyLocationView(view: typeof dujiangyanView | typeof himalayaView) {
  viewer.scene.environment.clouds.layer.altitude = view.clouds.layerAltitude
  viewer.scene.environment.clouds.layer.height = view.clouds.layerHeight
  if (panel) {
    panel.controls.clouds.layerAltitude = view.clouds.layerAltitude
    panel.controls.clouds.layerHeight = view.clouds.layerHeight
  }
  viewer.camera.flyTo({
    position: {
      latitude: view.latitude,
      longitude: view.longitude,
      height: view.height,
    },
    heading: view.heading,
    pitch: view.pitch,
    roll: view.roll,
  })
}

const atmosphereSchema = () =>
  ({
    place: {
      $: { label: t({ zh: "地点", en: "Places" }) },
      dujiangyan: {
        onClick: () => applyLocationView(dujiangyanView),
        label: t({ zh: "紫坪铺水库", en: "Zipingpu Reservoir" }),
      },
      himalaya: {
        onClick: () => applyLocationView(himalayaView),
        label: t({ zh: "喜马拉雅", en: "Himalaya" }),
      },
    },
    atmosphere: {
      $: {
        label: t({ zh: "大气", en: "Atmosphere" }),
        collapsed: true,
      },
      show: {
        value: viewer.scene.environment.atmosphere.show,
        label: t({ zh: "启用大气", en: "Atmosphere" }),
      },
      lightingMode: {
        value: viewer.scene.environment.lighting.mode,
        options: {
          [t({ zh: "后处理", en: "Post-process" })]: "post-process",
          [t({ zh: "光源", en: "Light source" })]: "light-source",
        },
        label: t({ zh: "光照模式", en: "Lighting mode" }),
      },
      sun: {
        value: viewer.scene.environment.sky.sun.show,
        label: t({ zh: "太阳盘", en: "Sun disc" }),
      },
      moon: {
        value: viewer.scene.environment.sky.moon.show,
        label: t({ zh: "月亮", en: "Moon" }),
      },
      stars: {
        value: viewer.scene.environment.sky.stars.show,
        label: t({ zh: "星空", en: "Stars" }),
      },
      starsIntensity: {
        value: viewer.scene.environment.sky.stars.intensity,
        min: 0,
        max: 8,
        step: 0.05,
        label: t({ zh: "星空亮度", en: "Stars intensity" }),
      },
      scatteringIntensity: {
        value: viewer.scene.environment.atmosphere.scattering.intensity,
        min: 0,
        max: 1,
        step: 0.01,
        label: t({ zh: "空气散射", en: "Inscatter intensity" }),
      },
      transmittance: {
        value: viewer.scene.environment.atmosphere.scattering.transmittance,
        label: t({ zh: "透射衰减", en: "Transmittance" }),
      },
      inscatter: {
        value: viewer.scene.environment.atmosphere.scattering.inscatter,
        label: t({ zh: "原生散射", en: "Inscatter" }),
      },
      sunLightIntensity: {
        value: viewer.scene.environment.lighting.sun.intensity,
        min: 0,
        max: 8,
        step: 0.05,
        label: t({ zh: "太阳光强", en: "Sun light intensity" }),
      },
      skyLightIntensity: {
        value: viewer.scene.environment.lighting.sky.intensity,
        min: 0,
        max: 8,
        step: 0.05,
        label: t({ zh: "天空光强", en: "Sky light intensity" }),
      },
      albedoScale: {
        value: viewer.scene.environment.lighting.albedoScale,
        min: 0,
        max: 4,
        step: 0.01,
        label: t({ zh: "反照率缩放", en: "Albedo scale" }),
      },
      rayleigh: {
        value: viewer.scene.environment.atmosphere.scattering.rayleighScatteringScale,
        min: 0,
        max: 4,
        step: 0.01,
        label: t({ zh: "瑞利散射", en: "Rayleigh scale" }),
      },
      mie: {
        value: viewer.scene.environment.atmosphere.scattering.mieScatteringScale,
        min: 0,
        max: 4,
        step: 0.01,
        label: t({ zh: "米氏散射", en: "Mie scale" }),
      },
    },
    clouds: {
      $: { label: t({ zh: "体积云", en: "Volumetric clouds" }) },
      show: {
        value: viewer.scene.environment.clouds.show,
        label: t({ zh: "启用体积云", en: "Clouds" }),
      },
      coverage: {
        value: viewer.scene.environment.clouds.coverage,
        min: 0,
        max: 1,
        step: 0.01,
        label: t({ zh: "云覆盖率", en: "Coverage" }),
      },
      quality: {
        value: viewer.scene.environment.clouds.quality,
        options: {
          [t({ zh: "低", en: "Low" })]: "low",
          [t({ zh: "中", en: "Medium" })]: "medium",
          [t({ zh: "高", en: "High" })]: "high",
          Ultra: "ultra",
        },
        label: t({ zh: "质量", en: "Quality" }),
      },
      speed: {
        value: viewer.scene.environment.clouds.speed,
        min: 0,
        max: 0.02,
        step: 0.0001,
        label: t({ zh: "云速", en: "Speed" }),
      },
      layerAltitude: {
        value: viewer.scene.environment.clouds.layer.altitude,
        min: 200,
        max: 12000,
        step: 50,
        label: t({ zh: "低云云底 (m)", en: "Cloud base (m)" }),
      },
      layerHeight: {
        value: viewer.scene.environment.clouds.layer.height,
        min: 100,
        max: 3000,
        step: 50,
        label: t({ zh: "低云厚度 (m)", en: "Cloud thickness (m)" }),
      },
      lightShafts: {
        value: viewer.scene.environment.clouds.lightShafts,
        label: t({ zh: "云缝光柱", en: "Light shafts" }),
      },
      detail: {
        value: viewer.scene.environment.clouds.look.detail,
        label: t({ zh: "细节", en: "Detail" }),
      },
      turbulence: {
        value: viewer.scene.environment.clouds.look.turbulence,
        label: t({ zh: "湍流", en: "Turbulence" }),
      },
      haze: {
        value: viewer.scene.environment.clouds.look.haze,
        label: t({ zh: "霾", en: "Haze" }),
      },
      shadowRadius: {
        value: viewer.scene.environment.atmosphere.shadow.radius,
        min: 0,
        max: 16,
        step: 0.25,
        label: t({ zh: "云影柔化", en: "Shadow soft radius" }),
      },
    },
    postProcess: {
      $: {
        label: t({ zh: "后处理", en: "Post-process" }),
        collapsed: true,
      },
      exposure: {
        value: viewer.effects.exposure.value,
        min: 2,
        max: 14,
        step: 0.1,
        label: t({ zh: "曝光", en: "Exposure" }),
      },
      lensFlare: {
        value: viewer.effects.lensFlare.enabled,
        label: t({ zh: "镜头光晕", en: "Lens flare" }),
      },
      smaa: {
        value: viewer.effects.antiAliasing.mode !== "none",
        label: "SMAA",
      },
    },
  }) as const

function bindPanelInteractions(
  currentPanel: TelluxPanel<ReturnType<typeof atmosphereSchema>>
) {
  const { controls } = currentPanel
  return controls.effect(() => {
    viewer.scene.environment.atmosphere.show = controls.atmosphere.show
    viewer.scene.environment.lighting.mode = controls.atmosphere
      .lightingMode as "post-process" | "light-source"
    viewer.scene.environment.sky.sun.show = controls.atmosphere.sun
    viewer.scene.environment.sky.moon.show = controls.atmosphere.moon
    viewer.scene.environment.sky.stars.show = controls.atmosphere.stars
    viewer.scene.environment.sky.stars.intensity =
      controls.atmosphere.starsIntensity
    viewer.scene.environment.atmosphere.scattering.intensity =
      controls.atmosphere.scatteringIntensity
    viewer.scene.environment.atmosphere.scattering.transmittance =
      controls.atmosphere.transmittance
    viewer.scene.environment.atmosphere.scattering.inscatter =
      controls.atmosphere.inscatter
    viewer.scene.environment.lighting.sun.intensity =
      controls.atmosphere.sunLightIntensity
    viewer.scene.environment.lighting.sky.intensity =
      controls.atmosphere.skyLightIntensity
    viewer.scene.environment.lighting.albedoScale =
      controls.atmosphere.albedoScale
    viewer.scene.environment.atmosphere.scattering.rayleighScatteringScale =
      controls.atmosphere.rayleigh
    viewer.scene.environment.atmosphere.scattering.mieScatteringScale =
      controls.atmosphere.mie

    viewer.scene.environment.clouds.show = controls.clouds.show
    viewer.scene.environment.clouds.coverage = controls.clouds.coverage
    viewer.scene.environment.clouds.quality = controls.clouds.quality as
      | "low"
      | "medium"
      | "high"
      | "ultra"
    viewer.scene.environment.clouds.speed = controls.clouds.speed
    viewer.scene.environment.clouds.layer.altitude = controls.clouds.layerAltitude
    viewer.scene.environment.clouds.layer.height = controls.clouds.layerHeight
    viewer.scene.environment.clouds.lightShafts = controls.clouds.lightShafts
    viewer.scene.environment.clouds.look.detail = controls.clouds.detail
    viewer.scene.environment.clouds.look.turbulence = controls.clouds.turbulence
    viewer.scene.environment.clouds.look.haze = controls.clouds.haze
    viewer.scene.environment.atmosphere.shadow.radius = controls.clouds.shadowRadius

    viewer.effects.exposure.value = controls.postProcess.exposure
    viewer.effects.lensFlare.enabled = controls.postProcess.lensFlare
    viewer.effects.antiAliasing.mode = controls.postProcess.smaa ? "smaa" : "none"
  })
}

panel = createTelluxPanel(atmosphereSchema, {
  id: "atmosphere-panel",
  title: () => t({ zh: "体积云与大气", en: "Volumetric clouds & atmosphere" }),
  onRebuild: bindPanelInteractions,
})

window.addEventListener("beforeunload", () => {
  panel?.dispose()
  viewer.destroy()
})
