import type { Viewer } from "../../Viewer"
import { TONE_MAPPING_MODES } from "../../scene/toneMapping"
import {
  createGroup,
  createRangeControl,
  createSelectControl,
  createSwitchControl,
} from "./controls"
import { formatRadians } from "./time"
import type { DebugSettingsPanelOptions } from "./types"

export function buildDebugSettingsControls(
  content: HTMLElement,
  viewer: Viewer,
  settings: DebugSettingsPanelOptions
) {
  const skyToggle = createSwitchControl(
    "sky-atmosphere",
    "大气",
    viewer.scene.environment.atmosphere.show
  )
  const starsToggle = createSwitchControl(
    "stars",
    "星空",
    viewer.scene.environment.sky.stars.show
  )
  const transmittanceToggle = createSwitchControl(
    "atmosphere-transmittance",
    "透射衰减",
    viewer.scene.environment.atmosphere.scattering.transmittance
  )
  const nativeInscatterToggle = createSwitchControl(
    "atmosphere-inscatter",
    "原生散射",
    viewer.scene.environment.atmosphere.scattering.inscatter
  )
  const lightingModeControl = createSelectControl({
    id: "atmosphere-lighting-mode",
    label: "光照模式",
    value: viewer.scene.environment.lighting.mode,
    options: ["post-process", "light-source"] as const,
  })
  const inscatterHorizonToggle = createSwitchControl(
    "atmosphere-inscatter-horizon",
    "地平线散射",
    viewer.scene.environment.atmosphere.scattering.horizonBlend
  )
  const sunLightToggle = createSwitchControl(
    "atmosphere-sun-light",
    "太阳光照",
    viewer.scene.environment.lighting.sun.enabled
  )
  const skyLightToggle = createSwitchControl(
    "atmosphere-sky-light",
    "天空光照",
    viewer.scene.environment.lighting.sky.enabled
  )
  const sunLightIntensityControl = createRangeControl({
    id: "atmosphere-sun-light-intensity",
    label: "太阳光强",
    min: 0,
    max: 8,
    step: 0.05,
    value: viewer.scene.environment.lighting.sun.intensity,
    format: (value) => value.toFixed(2),
  })
  const skyLightIntensityControl = createRangeControl({
    id: "atmosphere-sky-light-intensity",
    label: "天空光强",
    min: 0,
    max: 8,
    step: 0.05,
    value: viewer.scene.environment.lighting.sky.intensity,
    format: (value) => value.toFixed(2),
  })
  const fallbackAmbientLightToggle = createSwitchControl(
    "fallback-ambient-light",
    "环境光",
    viewer.scene.environment.lighting.ambient.enabled
  )
  const fallbackAmbientLightIntensityControl = createRangeControl({
    id: "fallback-ambient-light-intensity",
    label: "环境光强度",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.lighting.ambient.intensity,
    format: (value) => value.toFixed(2),
  })
  const sunDiscToggle = createSwitchControl(
    "atmosphere-sun-disc",
    "太阳盘",
    viewer.scene.environment.sky.sun.show
  )
  const moonToggle = createSwitchControl(
    "atmosphere-moon",
    "月亮",
    viewer.scene.environment.sky.moon.show
  )
  const correctAltitudeToggle = createSwitchControl(
    "atmosphere-correct-altitude",
    "高度修正",
    viewer.scene.environment.atmosphere.scattering.correctAltitude
  )
  const correctGeometricToggle = createSwitchControl(
    "atmosphere-correct-geometric",
    "瓦片法线修正",
    viewer.scene.environment.atmosphere.scattering.correctGeometricError
  )
  const cloudToggle = createSwitchControl(
    "clouds",
    "体积云",
    viewer.scene.environment.clouds.show
  )
  const lensFlareToggle = createSwitchControl(
    "lens-flare",
    "镜头光晕",
    viewer.effects.lensFlare.enabled
  )
  const aaMode = viewer.effects.antiAliasing.mode
  const smaaToggle = createSwitchControl(
    "smaa",
    "SMAA",
    aaMode === "smaa" || (aaMode === "auto" && viewer.renderer.backend === "webgl")
  )
  const taaToggle = createSwitchControl(
    "taa",
    "TAA（WebGPU）",
    aaMode === "taa"
  )
  const ditheringToggle = createSwitchControl(
    "dithering",
    "抖动",
    viewer.effects.dithering.enabled
  )
  const fpsToggle = createSwitchControl(
    "fps",
    "显示帧率",
    settings.showFps ?? true
  )

  const coverageControl = createRangeControl({
    id: "cloud-coverage",
    label: "云覆盖率",
    min: 0,
    max: 1,
    step: 0.01,
    value: viewer.scene.environment.clouds.coverage,
    format: (value) => value.toFixed(2),
  })
  const cloudSpeedControl = createRangeControl({
    id: "cloud-speed",
    label: "云速",
    min: 0,
    max: 0.02,
    step: 0.0001,
    value: viewer.scene.environment.clouds.speed,
    format: (value) => value.toFixed(4),
  })
  const cloudAltitudeControl = createRangeControl({
    id: "cloud-altitude",
    label: "低云云底",
    min: 200,
    max: 4000,
    step: 50,
    value: viewer.scene.environment.clouds.layer.altitude,
    format: (value) => `${Math.round(value)}m`,
  })
  const cloudHeightControl = createRangeControl({
    id: "cloud-height",
    label: "低云厚度",
    min: 100,
    max: 3000,
    step: 50,
    value: viewer.scene.environment.clouds.layer.height,
    format: (value) => `${Math.round(value)}m`,
  })
  const inscatterIntensityControl = createRangeControl({
    id: "atmosphere-inscatter-intensity",
    label: "空气散射",
    min: 0,
    max: 1,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.intensity,
    format: (value) => value.toFixed(2),
  })
  const horizonRange = viewer.scene.environment.atmosphere.scattering.horizonRange
  const horizonStartControl = createRangeControl({
    id: "atmosphere-horizon-start",
    label: "边缘保留",
    min: 0,
    max: 1,
    step: 0.01,
    value: horizonRange[0],
    format: (value) => value.toFixed(2),
  })
  const horizonEndControl = createRangeControl({
    id: "atmosphere-horizon-end",
    label: "中心衰减",
    min: 0,
    max: 1,
    step: 0.01,
    value: horizonRange[1],
    format: (value) => value.toFixed(2),
  })
  const albedoScaleControl = createRangeControl({
    id: "atmosphere-albedo-scale",
    label: "反照率缩放",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.lighting.albedoScale,
    format: (value) => value.toFixed(2),
  })
  const sunAngularRadiusControl = createRangeControl({
    id: "atmosphere-sun-angular-radius",
    label: "太阳角半径",
    min: 0,
    max: 0.1,
    step: 0.0005,
    value: viewer.scene.environment.sky.sun.angularRadius,
    format: formatRadians,
  })
  const moonAngularRadiusControl = createRangeControl({
    id: "atmosphere-moon-angular-radius",
    label: "月亮角半径",
    min: 0,
    max: 0.1,
    step: 0.0005,
    value: viewer.scene.environment.sky.moon.angularRadius,
    format: formatRadians,
  })
  const lunarRadianceScaleControl = createRangeControl({
    id: "atmosphere-lunar-radiance",
    label: "月光亮度",
    min: 0,
    max: 8,
    step: 0.05,
    value: viewer.scene.environment.sky.moon.radianceScale,
    format: (value) => value.toFixed(2),
  })
  const shadowRadiusControl = createRangeControl({
    id: "atmosphere-shadow-radius",
    label: "云影柔化",
    min: 0,
    max: 16,
    step: 0.25,
    value: viewer.scene.environment.atmosphere.shadow.radius,
    format: (value) => value.toFixed(2),
  })
  const shadowSampleCountControl = createRangeControl({
    id: "atmosphere-shadow-samples",
    label: "云影采样",
    min: 1,
    max: 16,
    step: 1,
    value: viewer.scene.environment.atmosphere.shadow.sampleCount,
    format: (value) => String(Math.round(value)),
  })
  const starsIntensityControl = createRangeControl({
    id: "stars-intensity",
    label: "星空亮度",
    min: 0,
    max: 8,
    step: 0.05,
    value: viewer.scene.environment.sky.stars.intensity,
    format: (value) => value.toFixed(2),
  })
  const starsPointSizeControl = createRangeControl({
    id: "stars-point-size",
    label: "星点大小",
    min: 0.1,
    max: 4,
    step: 0.05,
    value: viewer.scene.environment.sky.stars.pointSize,
    format: (value) => value.toFixed(2),
  })
  const solarIrradianceControl = createRangeControl({
    id: "atmosphere-solar-irradiance",
    label: "太阳辐照",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.solarIrradianceScale,
    format: (value) => value.toFixed(2),
  })
  const rayleighControl = createRangeControl({
    id: "atmosphere-rayleigh",
    label: "瑞利散射",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.rayleighScatteringScale,
    format: (value) => value.toFixed(2),
  })
  const mieScatteringControl = createRangeControl({
    id: "atmosphere-mie-scattering",
    label: "米氏散射",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.mieScatteringScale,
    format: (value) => value.toFixed(2),
  })
  const mieExtinctionControl = createRangeControl({
    id: "atmosphere-mie-extinction",
    label: "米氏消光",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.mieExtinctionScale,
    format: (value) => value.toFixed(2),
  })
  const miePhaseControl = createRangeControl({
    id: "atmosphere-mie-phase",
    label: "米氏前向性",
    min: -0.99,
    max: 0.99,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.miePhaseFunctionG,
    format: (value) => value.toFixed(2),
  })
  const absorptionControl = createRangeControl({
    id: "atmosphere-absorption",
    label: "臭氧吸收",
    min: 0,
    max: 4,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.absorptionExtinctionScale,
    format: (value) => value.toFixed(2),
  })
  const groundAlbedoControl = createRangeControl({
    id: "atmosphere-ground-albedo",
    label: "地表反照率",
    min: 0,
    max: 1,
    step: 0.01,
    value: viewer.scene.environment.atmosphere.scattering.groundAlbedo,
    format: (value) => value.toFixed(2),
  })

  content.appendChild(
    createGroup(
      "天空显示",
      [
        skyToggle.element,
        starsToggle.element,
        starsIntensityControl.element,
        starsPointSizeControl.element,
        sunDiscToggle.element,
        moonToggle.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "光照",
      [
        lightingModeControl.element,
        sunLightToggle.element,
        skyLightToggle.element,
        sunLightIntensityControl.element,
        skyLightIntensityControl.element,
        fallbackAmbientLightToggle.element,
        fallbackAmbientLightIntensityControl.element,
        albedoScaleControl.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "空气透视",
      [
        transmittanceToggle.element,
        nativeInscatterToggle.element,
        inscatterIntensityControl.element,
        inscatterHorizonToggle.element,
        horizonStartControl.element,
        horizonEndControl.element,
        correctAltitudeToggle.element,
        correctGeometricToggle.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "大气模型",
      [
        solarIrradianceControl.element,
        rayleighControl.element,
        mieScatteringControl.element,
        mieExtinctionControl.element,
        miePhaseControl.element,
        absorptionControl.element,
        groundAlbedoControl.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "天体参数",
      [
        sunAngularRadiusControl.element,
        moonAngularRadiusControl.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "体积云",
      [
        cloudToggle.element,
        coverageControl.element,
        cloudSpeedControl.element,
        cloudAltitudeControl.element,
        cloudHeightControl.element,
        shadowRadiusControl.element,
        shadowSampleCountControl.element,
      ],
      false
    )
  )

  const toneMappingEnabledToggle = createSwitchControl(
    "tone-mapping",
    "色调映射",
    viewer.effects.toneMapping.enabled
  )
  const toneMappingModeControl = createSelectControl({
    id: "tone-mapping-mode",
    label: "色调映射算子",
    value: viewer.effects.toneMapping.mode,
    options: TONE_MAPPING_MODES,
  })
  const exposureControl = createRangeControl({
    id: "exposure",
    label: "曝光",
    min: 2,
    max: 14,
    step: 0.1,
    value: viewer.effects.exposure.value,
    format: (value) => value.toFixed(1),
  })
  const resolutionControl = createRangeControl({
    id: "resolution",
    label: "像素倍率",
    min: 0.5,
    max: 2,
    step: 0.05,
    value: viewer.renderer.resolutionScale,
    format: (value) => `${value.toFixed(2)}x`,
  })

  content.appendChild(
    createGroup(
      "渲染与后处理",
      [
        toneMappingEnabledToggle.element,
        toneMappingModeControl.element,
        exposureControl.element,
        resolutionControl.element,
        fpsToggle.element,
        lensFlareToggle.element,
        smaaToggle.element,
        taaToggle.element,
        ditheringToggle.element,
      ],
      false
    )
  )

  content.appendChild(
    createGroup(
      "实验参数",
      [
        lunarRadianceScaleControl.element,
      ],
      false
    )
  )

  const status = document.createElement("p")
  status.className = "tellux-debug-settings__status"
  status.setAttribute("aria-live", "polite")
  content.appendChild(status)

  return {
    skyToggle,
    starsToggle,
    transmittanceToggle,
    nativeInscatterToggle,
    lightingModeControl,
    inscatterHorizonToggle,
    sunLightToggle,
    skyLightToggle,
    sunLightIntensityControl,
    skyLightIntensityControl,
    fallbackAmbientLightToggle,
    fallbackAmbientLightIntensityControl,
    sunDiscToggle,
    moonToggle,
    correctAltitudeToggle,
    correctGeometricToggle,
    cloudToggle,
    lensFlareToggle,
    smaaToggle,
    taaToggle,
    ditheringToggle,
    fpsToggle,
    toneMappingEnabledToggle,
    toneMappingModeControl,
    coverageControl,
    cloudSpeedControl,
    cloudAltitudeControl,
    cloudHeightControl,
    inscatterIntensityControl,
    horizonStartControl,
    horizonEndControl,
    albedoScaleControl,
    sunAngularRadiusControl,
    moonAngularRadiusControl,
    lunarRadianceScaleControl,
    shadowRadiusControl,
    shadowSampleCountControl,
    starsIntensityControl,
    starsPointSizeControl,
    solarIrradianceControl,
    rayleighControl,
    mieScatteringControl,
    mieExtinctionControl,
    miePhaseControl,
    absorptionControl,
    groundAlbedoControl,
    exposureControl,
    resolutionControl,
    status
  }
}

