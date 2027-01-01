import { Viewer } from "../src"
import { bootExampleI18n } from "./i18n"
import { exampleMapServiceConfig } from "./shared"

bootExampleI18n()

const viewer = await Viewer.create("viewer", {
  clock: { currentTime: "2026-03-20T17:00:00Z", shouldAnimate: false },
  scene: {
    globe: {
      terrain: exampleMapServiceConfig.createTerrainOptions(),
    },
    overlays: exampleMapServiceConfig.createOverlays(),
    environment: {
      lighting: {
        mode: "light-source",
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
})

;(window as any).viewer = viewer

window.addEventListener("beforeunload", () => {
  viewer.destroy()
})
