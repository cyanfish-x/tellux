import { Viewer } from "../src"
import { bootExampleI18n } from "./i18n"
import { exampleMapServiceConfig } from "./shared"
import type { WaterAreaAppearanceOptions } from "./water-area/WaterAreaAppearance"
import type { WaterAreaOpticsOptions } from "./water-area/WaterAreaOptics"
import { setupWaterAreaPanel } from "./water-area/setupWaterAreaPanel"

const WATER_AREA_VIEW = {
  latitude: 57.01944780700264,
  longitude: -132.91669016841638,
  height: 404.4714851389597,
  heading: 57.090078519217464,
  pitch: 1.7434647918138277,
  roll: -0.000009369041331049295,
}

const WATER_AREA_APPEARANCE: WaterAreaAppearanceOptions = {
  show: true,
  color: "#06172d",
  colorMix: 0.9,
  roughness: 0.05,
  waveStrength: 0.44,
  waveScale: 0.25,
  waveSpeed: 0.4,
  waveDirection: 160,
}

const WATER_AREA_OPTICS: WaterAreaOpticsOptions = {
  environment: {
    enabled: true,
    intensity: 0.7,
  },
}

const WATER_AREA_UTC_TIME = new Date(Date.UTC(2026, 7, 23, 15, 12, 18))

bootExampleI18n()

void main().catch((error) => console.error(error))

async function main() {
  const attributionsElement = document.querySelector<HTMLElement>(
    "#google-attributions"
  )
  if (!attributionsElement) {
    throw new Error("Water-area attributions element not found.")
  }

  const viewer = await Viewer.create("viewer", {
    renderer: {
      backend: "webgpu",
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
          mode: "light-source",
          sun: true,
          sky: true,
        },
        clouds: {
          show: false,
        },
      },
    },
    camera: {
      position: {
        longitude: WATER_AREA_VIEW.longitude,
        latitude: WATER_AREA_VIEW.latitude,
        height: WATER_AREA_VIEW.height,
      },
      heading: WATER_AREA_VIEW.heading,
      pitch: WATER_AREA_VIEW.pitch,
      roll: WATER_AREA_VIEW.roll,
      projection: {
        far: 30000000,
      },
    },
    effects: {
      exposure: {
        value: 5,
      },
    },
    widgets: {
      timeline: true,
    },
  })

  ;(window as any).viewer = viewer
  viewer.clock.currentTime = WATER_AREA_UTC_TIME

  const panelHandle = setupWaterAreaPanel({
    viewer,
    attributionsElement,
    appearance: WATER_AREA_APPEARANCE,
    optics: WATER_AREA_OPTICS,
    onDemoChange: (demo) => {
      ;(window as any).waterAreaDemo = demo
    },
  })

  window.addEventListener("beforeunload", () => {
    void panelHandle.dispose()
    viewer.destroy()
  })
}
