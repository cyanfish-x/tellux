import { SpringControl } from '../../SpringControl'
import type { AtmosphereLightingMode, ToneMappingMode } from '../../types'
import type { Viewer } from '../../Viewer'
import { buildDebugSettingsControls } from './controls-panel'
import { mountDebugFpsHud } from './fps'
import { saveStoredDebugSettings } from './storage'
import { installDebugSettingsPanelStyles } from './styles'
import type { DebugSettingsPanelOptions } from './types'

export interface DebugSettingsPanelHandle {
  update(deltaTime: number, time?: number): void
  dispose(): void
}

export function mountDebugSettingsPanel(
  viewer: Viewer,
  settings: DebugSettingsPanelOptions
) {
  installDebugSettingsPanelStyles()
  const shell = viewer.container.parentElement ?? viewer.container
  const existingPanel = shell.querySelector('.tellux-debug-settings')
  existingPanel?.remove()

  const panel = document.createElement('section')
  panel.className = 'tellux-debug-settings'
  panel.setAttribute('aria-label', '调试场景设置')

  const toggle = document.createElement('button')
  toggle.className = 'tellux-debug-settings__toggle'
  toggle.type = 'button'
  toggle.textContent = '设置'
  toggle.title = '打开调试设置'
  toggle.setAttribute('aria-expanded', 'false')

  const body = document.createElement('div')
  body.className = 'tellux-debug-settings__panel'
  body.hidden = true

  const title = document.createElement('h2')
  title.textContent = '场景设置'
  body.appendChild(title)

  const content = document.createElement('div')
  content.className = 'tellux-debug-settings__content'
  body.appendChild(content)

  const {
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
    status,
  } = buildDebugSettingsControls(content, viewer, settings)

  panel.append(toggle, body)
  shell.appendChild(panel)
  const fpsHud = mountDebugFpsHud(shell, fpsToggle.input.checked)
  const smooth = {
    starsIntensity: createSpringControl(starsIntensityControl.input),
    starsPointSize: createSpringControl(starsPointSizeControl.input),
    atmosphereInscatterIntensity: createSpringControl(
      inscatterIntensityControl.input
    ),
    horizonStart: createSpringControl(horizonStartControl.input),
    horizonEnd: createSpringControl(horizonEndControl.input),
    sunLightIntensity: createSpringControl(sunLightIntensityControl.input),
    skyLightIntensity: createSpringControl(skyLightIntensityControl.input),
    fallbackAmbientLightIntensity: createSpringControl(
      fallbackAmbientLightIntensityControl.input
    ),
    solarIrradianceScale: createSpringControl(solarIrradianceControl.input),
    rayleighScatteringScale: createSpringControl(rayleighControl.input),
    mieScatteringScale: createSpringControl(mieScatteringControl.input),
    mieExtinctionScale: createSpringControl(mieExtinctionControl.input),
    miePhaseFunctionG: createSpringControl(miePhaseControl.input),
    absorptionExtinctionScale: createSpringControl(absorptionControl.input),
    groundAlbedo: createSpringControl(groundAlbedoControl.input),
    albedoScale: createSpringControl(albedoScaleControl.input),
    sunAngularRadius: createSpringControl(sunAngularRadiusControl.input),
    moonAngularRadius: createSpringControl(moonAngularRadiusControl.input),
    lunarRadianceScale: createSpringControl(lunarRadianceScaleControl.input),
    shadowRadius: createSpringControl(shadowRadiusControl.input),
    cloudCoverage: createSpringControl(coverageControl.input),
    cloudSpeed: createSpringControl(cloudSpeedControl.input),
    cloudLayerAltitude: createSpringControl(cloudAltitudeControl.input),
    cloudLayerHeight: createSpringControl(cloudHeightControl.input),
    toneMappingExposure: createSpringControl(exposureControl.input),
  }

  function applySmoothedControls(deltaTime: number) {
    const env = viewer.scene.environment
    env.sky.stars.intensity = smooth.starsIntensity.tick(deltaTime)
    env.sky.stars.pointSize = smooth.starsPointSize.tick(deltaTime)
    env.atmosphere.scattering.intensity =
      smooth.atmosphereInscatterIntensity.tick(deltaTime)
    env.atmosphere.scattering.horizonRange = [
      smooth.horizonStart.tick(deltaTime),
      smooth.horizonEnd.tick(deltaTime),
    ]
    env.lighting.sun.intensity =
      smooth.sunLightIntensity.tick(deltaTime)
    env.lighting.sky.intensity =
      smooth.skyLightIntensity.tick(deltaTime)
    env.lighting.ambient.intensity =
      smooth.fallbackAmbientLightIntensity.tick(deltaTime)
    env.atmosphere.scattering.solarIrradianceScale =
      smooth.solarIrradianceScale.tick(deltaTime)
    env.atmosphere.scattering.rayleighScatteringScale =
      smooth.rayleighScatteringScale.tick(deltaTime)
    env.atmosphere.scattering.mieScatteringScale =
      smooth.mieScatteringScale.tick(deltaTime)
    env.atmosphere.scattering.mieExtinctionScale =
      smooth.mieExtinctionScale.tick(deltaTime)
    env.atmosphere.scattering.miePhaseFunctionG =
      smooth.miePhaseFunctionG.tick(deltaTime)
    env.atmosphere.scattering.absorptionExtinctionScale =
      smooth.absorptionExtinctionScale.tick(deltaTime)
    env.atmosphere.scattering.groundAlbedo = smooth.groundAlbedo.tick(deltaTime)
    env.lighting.albedoScale = smooth.albedoScale.tick(deltaTime)
    env.sky.sun.angularRadius =
      smooth.sunAngularRadius.tick(deltaTime)
    env.sky.moon.angularRadius =
      smooth.moonAngularRadius.tick(deltaTime)
    env.sky.moon.radianceScale =
      smooth.lunarRadianceScale.tick(deltaTime)
    env.atmosphere.shadow.radius = smooth.shadowRadius.tick(deltaTime)
    env.clouds.coverage = smooth.cloudCoverage.tick(deltaTime)
    env.clouds.speed = smooth.cloudSpeed.tick(deltaTime)
    env.clouds.layer.altitude = smooth.cloudLayerAltitude.tick(deltaTime)
    env.clouds.layer.height = smooth.cloudLayerHeight.tick(deltaTime)
    viewer.effects.exposure.value = smooth.toneMappingExposure.tick(deltaTime)
  }

  function updateStatus() {
    const env = viewer.scene.environment
    status.textContent =
      `云量 ${env.clouds.coverage.toFixed(2)} / ` +
      `散射 ${env.atmosphere.scattering.intensity.toFixed(2)} / ` +
      `曝光 ${viewer.effects.exposure.current.toFixed(1)}`
  }

  function applyControls() {
    const env = viewer.scene.environment
    const isWebGPU = viewer.renderer.backend === 'webgpu'
    env.atmosphere.show = skyToggle.input.checked
    env.sky.stars.show = starsToggle.input.checked
    smooth.starsIntensity.target = Number(starsIntensityControl.input.value)
    smooth.starsPointSize.target = Number(starsPointSizeControl.input.value)
    env.atmosphere.scattering.transmittance = transmittanceToggle.input.checked
    env.atmosphere.scattering.inscatter = nativeInscatterToggle.input.checked
    smooth.atmosphereInscatterIntensity.target = Number(
      inscatterIntensityControl.input.value
    )
    env.atmosphere.scattering.horizonBlend =
      inscatterHorizonToggle.input.checked
    smooth.horizonStart.target = Number(horizonStartControl.input.value)
    smooth.horizonEnd.target = Number(horizonEndControl.input.value)
    env.lighting.mode =
      lightingModeControl.input.value as AtmosphereLightingMode
    env.lighting.sun.enabled = sunLightToggle.input.checked
    env.lighting.sky.enabled = skyLightToggle.input.checked
    smooth.sunLightIntensity.target = Number(
      sunLightIntensityControl.input.value
    )
    smooth.skyLightIntensity.target = Number(
      skyLightIntensityControl.input.value
    )
    env.lighting.ambient.enabled =
      fallbackAmbientLightToggle.input.checked
    smooth.fallbackAmbientLightIntensity.target = Number(
      fallbackAmbientLightIntensityControl.input.value
    )
    env.sky.sun.show = sunDiscToggle.input.checked
    env.sky.moon.show = moonToggle.input.checked
    env.atmosphere.scattering.correctAltitude = correctAltitudeToggle.input.checked
    env.atmosphere.scattering.correctGeometricError =
      correctGeometricToggle.input.checked
    smooth.solarIrradianceScale.target = Number(
      solarIrradianceControl.input.value
    )
    smooth.rayleighScatteringScale.target = Number(
      rayleighControl.input.value
    )
    smooth.mieScatteringScale.target = Number(
      mieScatteringControl.input.value
    )
    smooth.mieExtinctionScale.target = Number(
      mieExtinctionControl.input.value
    )
    smooth.miePhaseFunctionG.target = Number(
      miePhaseControl.input.value
    )
    smooth.absorptionExtinctionScale.target = Number(
      absorptionControl.input.value
    )
    smooth.groundAlbedo.target = Number(
      groundAlbedoControl.input.value
    )
    smooth.albedoScale.target = Number(albedoScaleControl.input.value)
    smooth.sunAngularRadius.target = Number(
      sunAngularRadiusControl.input.value
    )
    smooth.moonAngularRadius.target = Number(
      moonAngularRadiusControl.input.value
    )
    smooth.lunarRadianceScale.target = Number(
      lunarRadianceScaleControl.input.value
    )
    smooth.shadowRadius.target = Number(
      shadowRadiusControl.input.value
    )
    env.atmosphere.shadow.sampleCount = Number(
      shadowSampleCountControl.input.value
    )
    if (!isWebGPU || !cloudToggle.input.checked) {
      env.clouds.show = cloudToggle.input.checked
    }
    smooth.cloudCoverage.target = Number(coverageControl.input.value)
    smooth.cloudSpeed.target = Number(cloudSpeedControl.input.value)
    smooth.cloudLayerAltitude.target = Number(cloudAltitudeControl.input.value)
    smooth.cloudLayerHeight.target = Number(cloudHeightControl.input.value)
    viewer.effects.toneMapping.enabled = toneMappingEnabledToggle.input.checked
    viewer.effects.toneMapping.mode = toneMappingModeControl.input.value as ToneMappingMode
    smooth.toneMappingExposure.target = Number(exposureControl.input.value)
    viewer.renderer.resolutionScale = Number(resolutionControl.input.value)
    viewer.effects.lensFlare.enabled =
      lensFlareToggle.input.checked
    if (isWebGPU) {
      viewer.effects.antiAliasing.mode = taaToggle.input.checked ? 'taa' : 'none'
    } else {
      viewer.effects.antiAliasing.mode = smaaToggle.input.checked ? 'smaa' : 'none'
      viewer.effects.dithering.enabled = ditheringToggle.input.checked
    }
    fpsHud.setVisible(fpsToggle.input.checked)
    saveStoredDebugSettings({
      showFps: fpsToggle.input.checked
    })

    updateStatus()
  }

  toggle.addEventListener('click', () => {
    const isOpen = body.hidden
    body.hidden = !isOpen
    toggle.setAttribute('aria-expanded', String(isOpen))
  })

  content
    .querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')
    .forEach((input) => {
      const eventType = input.type === 'range' ? 'input' : 'change'
      input.addEventListener(eventType, applyControls)
    })

  applyControls()

  return {
    update(deltaTime: number, time = performance.now()) {
      applySmoothedControls(deltaTime)
      fpsHud.update(time)
      updateStatus()
    },
    dispose() {
      panel.remove()
      fpsHud.dispose()
    },
  }
}

function createSpringControl(input: HTMLInputElement) {
  return new SpringControl(Number(input.value))
}
