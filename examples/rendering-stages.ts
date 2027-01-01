import { Viewer } from '../src'
import { startRenderingPrototype } from './rendering-prototypes/startRenderingPrototype'

// 实验：不透明与透明分阶段绘制。原型内部接口不能作为公开应用 API 使用。
// Boundary experiment; internal prototype seams are not public application APIs.
const container = document.querySelector<HTMLElement>('#viewer')!
const viewer = await Viewer.create(container, {
  useDefaultRenderLoop: false,
  clock: { currentTime: new Date('2026-03-20T12:00:00Z') },
  camera: { position: { longitude: 0, latitude: 0, height: 4000 } },
  scene: {
    environment: {
      atmosphere: { scattering: { intensity: 1 } },
      lighting: { mode: 'light-source' },
      clouds: { show: false },
    },
  },
})
viewer.scene.globe.material.mode = 'standard'
void startRenderingPrototype(viewer, 'stages')
