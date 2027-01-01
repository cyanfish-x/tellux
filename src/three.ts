/**
 * Tellux 原生 Three.js 互操作、RTC、PositionPipeline 与 HISM 植被/风吹材质子入口（`tellux/three`）。
 *
 * Sub-entry exposing advanced native Three.js interoperability, RTC helpers,
 * `PositionPipeline`, and HISM vegetation/wind-sway materials (`tellux/three`).
 */

export { TelluxGlobeControls } from './controls/TelluxGlobeControls'
export { RTCAutoUniforms } from './rendering/RTCAutoUniforms'
export {
  applyRTCInstancing,
  setRTCMatrixAt
} from './rendering/applyRTCInstancing'
export {
  HismCluster,
  HismPickMarker,
  PositionPipeline,
  createInstancedVegetationPipeline,
  createRTCPositionPipeline,
  createRTCPositionStage,
  createWindSwayLeavesMaterial,
  createWindSwayStage,
  createWindSwayUniforms,
  hasTelluxPositionPipeline,
  type PositionPipelineApplyOptions,
  type PositionPipelineComposeOptions,
  type PositionPipelineStage,
  type PositionPipelineStageContext,
  type PositionPipelineStagePhase,
  type WindSwayLeavesMaterialOptions,
  type WindSwayUniformValues
} from './hism'
export type {
  TelluxRenderer,
  TelluxWebGLRenderer,
  TelluxWebGPURenderer
} from './rendering/RendererAdapter'
