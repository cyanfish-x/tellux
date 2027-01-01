import { Viewer } from '../src'
import { startMediumIntegration } from './rendering-prototypes/startMediumIntegration'

// A1：真实云源项 + 可选大气源项的联合积分实验，不是生产管线。
// A1: real cloud source plus selectable air source; not the production pipeline.
const viewer = await Viewer.create(document.querySelector<HTMLElement>('#viewer')!, {
  useDefaultRenderLoop: false,
  clock: { currentTime: new Date('2026-03-20T12:00:00Z') },
  camera: { position: { longitude: 0, latitude: 0, height: 3000 } },
  scene: {
    environment: {
      atmosphere: { scattering: { intensity: 1 } },
      lighting: { mode: 'light-source' },
      clouds: { show: true },
    },
  },
})
viewer.scene.globe.material.mode = 'standard'
startMediumIntegration(viewer)
