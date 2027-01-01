import { Viewer } from "../src"
import { bootExampleI18n } from "./i18n"
import { exampleMapServiceConfig } from "./shared"

bootExampleI18n()

async function main() {
  const viewer = await Viewer.create("viewer", {
    clock: { currentTime: "2026-03-20T17:00:00Z", shouldAnimate: false },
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
        },
        sky: {
          stars: true,
        },
        clouds: {
          show: false,
        },
      },
    },
    camera: {
      position: {
        longitude: -82,
        latitude: 48,
        height: 12000000,
      },
      heading: 0,
      pitch: -90,
      projection: {
        far: 30000000,
      },
    },
    effects: {
      antiAliasing: {
        mode: "taa",
      },
    },
  })

  ;(window as any).viewer = viewer

  window.addEventListener("beforeunload", () => {
    viewer.destroy()
  })
}

void main()
