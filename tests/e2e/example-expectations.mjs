/**
 * 示例运行前置条件与期望声明表。
 * 未在此登记的普通示例默认按：WebGL 可用、无需额外 token、必须初始化 window.viewer、
 * 无自身报错且 Canvas 非空白来校验。
 *
 * 注意：仅记录“真实环境依赖”，禁止用于屏蔽代码 bug。
 */
export const SMOKE_SANDCASTLE_IDS = [
  'basic',
  'entities',
  'symbol',
  'terrain',
  'water-area',
  '3d-tiles',
  'gaussian-splat-3d-tiles',
  'threejs-interop',
]

export const STANDALONE_SAMPLE_IDS = [
  'basic',
  'terrain',
  'water-area',
  'hism/hism-compare',
]

export const EXAMPLE_EXPECTATIONS = {
  'webgpu-basic': {
    requiresWebGPU: true,
    note: '需要浏览器 WebGPU adapter 可用',
  },
  'threejs-interop': {
    requiresWebGPU: true,
    expectsLeva: true,
    note: '使用 WebGPU renderer + TAA 与外部 glTF/emissive 资源',
  },
  'terrain': {
    requiresIonToken: true,
    expectsLeva: true,
    note: '生产 profile 为 cesiumIon（World Terrain + Bing Aerial）',
  },
  '3d-tiles': {
    requiresIonToken: true,
    expectsLeva: true,
    note: '加载 Cesium Ion 3D Tiles 资产',
  },
  '3d-tiles-picking': {
    requiresIonToken: true,
    expectsLeva: true,
    note: '加载 Cesium Ion 3D Tiles 并支持拾取',
  },
  'point-cloud-3d-tiles': {
    requiresIonToken: true,
    expectsLeva: true,
    note: '加载 Cesium Ion 点云 3D Tiles',
  },
  'google-photorealistic-3d-tiles': {
    requiresIonToken: true,
    expectsLeva: true,
    note: '加载 Google Photorealistic 3D Tiles（Ion 2275207）',
  },
  'earth-at-night': {
    requiresIonToken: true,
    note: '夜光层使用 Cesium Ion 3812（Black Marble）',
  },
  'gaussian-splat-3d-tiles': {
    requiresExternalData: true,
    expectsLeva: true,
    note: '默认使用 CesiumJS 公开评估 token 访问 Redmond 3DGS（需关注 token 是否过期）',
  },
  'water-area': {
    requiresExternalData: true,
    expectsLeva: true,
    note: '依赖外部底图/MVT 数据源（无 Ion token 时可能降级显示）',
  },
  'hism-compare': {
    standaloneOnly: true,
    note: '性能基准页，有意排除出 Sandcastle 列表，仅测独立 URL',
  },
  'atmosphere-local-meadow': {
    expectsLeva: true,
    note: '无球局部大气 + three-stylized 草地动态绑定',
  },
  'data-sources': {
    expectsLeva: true,
    requiresIonToken: true,
    note: '多源图层演示，生产 profile 下底图与地形走 Cesium Ion',
  },
  'fly-to': {
    expectsLeva: true,
    requiresIonToken: true,
  },
  'cinematic-chuanxi': {
    requiresIonToken: true,
  },
  'ground-clamp': {
    expectsLeva: true,
    requiresIonToken: true,
  },
  'ground-clamp-polygon': {
    expectsLeva: true,
    requiresIonToken: true,
  },
  'entities': {
    expectsLeva: true,
  },
  'symbol': {
    expectsLeva: true,
  },
  'atmosphere': {
    expectsLeva: true,
  },
  'instanced-horses': {
    expectsLeva: true,
  },
  'mixed-height-sampling-horses': {
    expectsLeva: true,
    requiresIonToken: true,
  },
  'hism-forest': {
    expectsLeva: true,
  },
}
