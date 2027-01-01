import {
  applyTranslations,
  mountLanguageToggle,
  resolveLocale,
} from "./i18n"
import { mountDocsLink } from "./docs-link"
import { mountFeaturedStrip } from "./showcase"
import { NASA_BLUE_MARBLE_IMAGERY_SOURCE } from "./map-sources.config"

resolveLocale()
applyTranslations(document)
mountLanguageToggle({
  mount: document.querySelector("[data-lang-toggle]"),
  variant: "dropdown",
  applyDocument: true,
})
mountDocsLink()
mountFeaturedStrip()

// Hero 地球自转角速度（度/秒），约 120 秒一圈。
// Auto-rotation angular speed (degrees/second), roughly one revolution per 120 s.
const AUTO_ROTATE_SPEED_DEG_PER_SEC = 3

// 仅当相机高于此高度（米）才自转：低空视角是用户在看具体区域，自转会打断阅读。
// Auto-rotate only above this height (meters): at low altitude the user is inspecting a region and rotation would be disruptive.
const AUTO_ROTATE_MIN_HEIGHT = 460000

// 用户停止操作相机后多久恢复自转（毫秒）：给一个阅读缓冲，避免刚松手又被带走。
// How long after the user stops interacting before auto-rotation resumes (ms): a grace period so the view isn't pulled away the instant they release.
const AUTO_ROTATE_RESUME_DELAY = 2000

const nav = document.querySelector(".portal-nav")
const globeContainer = document.querySelector("#portal-globe-viewer")

if (nav instanceof HTMLElement) {
  const updateNavigationSurface = () => {
    nav.toggleAttribute("data-scrolled", window.scrollY > 24)
  }

  updateNavigationSurface()
  window.addEventListener("scroll", updateNavigationSurface, { passive: true })
}

document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
  link.addEventListener("click", (event) => {
    const targetId = link.getAttribute("href")
    if (!targetId || targetId === "#") {
      return
    }

    const target = document.querySelector(targetId)
    if (!(target instanceof HTMLElement)) {
      return
    }

    event.preventDefault()
    target.scrollIntoView({ behavior: "smooth", block: "start" })
  })
})

const portalVideo = document.querySelector(".portal-video")
const portalVideoMedia = portalVideo?.querySelector("video")
const portalVideoPlay = portalVideo?.querySelector(".portal-video__play")
if (
  portalVideo instanceof HTMLElement &&
  portalVideoMedia instanceof HTMLVideoElement &&
  portalVideoPlay instanceof HTMLButtonElement
) {
  // Chrome 拖进度条会先 pause 再 seeking；立刻叠加大按钮会盖住控件并打断拖动。
  // Chrome fires pause before seeking while scrubbing; showing the overlay immediately covers the controls.
  let overlayTimerId: ReturnType<typeof setTimeout> | null = null

  const cancelOverlayTimer = () => {
    if (overlayTimerId === null) return
    clearTimeout(overlayTimerId)
    overlayTimerId = null
  }

  const hidePlayOverlay = () => {
    cancelOverlayTimer()
    portalVideo.classList.add("is-playing")
    portalVideoMedia.controls = true
  }

  const showPlayOverlay = () => {
    portalVideo.classList.remove("is-playing")
    portalVideoMedia.controls = false
  }

  const schedulePlayOverlay = () => {
    cancelOverlayTimer()
    overlayTimerId = setTimeout(() => {
      overlayTimerId = null
      if (portalVideoMedia.seeking) return
      if (!portalVideoMedia.paused && !portalVideoMedia.ended) return
      showPlayOverlay()
    }, 120)
  }

  portalVideoPlay.addEventListener("click", () => {
    void portalVideoMedia.play()
  })
  portalVideoMedia.addEventListener("play", hidePlayOverlay)
  portalVideoMedia.addEventListener("playing", hidePlayOverlay)
  portalVideoMedia.addEventListener("seeking", hidePlayOverlay)
  portalVideoMedia.addEventListener("pause", schedulePlayOverlay)
  portalVideoMedia.addEventListener("ended", schedulePlayOverlay)
}

if (globeContainer instanceof HTMLElement) {
  const globeLoader = document.querySelector("#portal-globe-loader")
  const initialClockTime = new Date()
  initialClockTime.setUTCHours(9, 12, 0, 0)
  void mountHeroGlobe(globeContainer, globeLoader, initialClockTime)
}

async function mountHeroGlobe(
  globeContainer: HTMLElement,
  globeLoader: Element | null,
  initialClockTime: Date
) {
  // 推迟加载引擎：index.ts 的静态依赖只含门户壳，DOMContentLoaded 不必等 200+ 个 src 模块。
  // Load the engine after the portal shell: static imports stay on the page chrome, so DCL does not wait for 200+ src modules.
  const { Viewer } = await import("../src")

  const hideGlobeLoader = () => {
    if (!(globeLoader instanceof HTMLElement) || globeLoader.dataset.hidden === "true") {
      return
    }

    globeLoader.dataset.hidden = "true"
    const settle = () => {
      globeLoader.remove()
    }
    globeLoader.addEventListener("transitionend", settle, { once: true })
    // transitionend 在部分环境下可能不触发（例如元素已被遮罩），超时兜底移除。
    window.setTimeout(settle, 600)
  }

  const viewer = await Viewer.create(globeContainer, {
    clock: {
      currentTime: initialClockTime,
      shouldAnimate: false,
    },
    scene: {
      overlays: [
        {
          name: "NASA Blue Marble",
          source: NASA_BLUE_MARBLE_IMAGERY_SOURCE,
        },
      ],
      environment: {
        atmosphere: {
          show: true,
        },
        clouds: {
          show: false,
          coverage: 0.35,
          layer: {
            altitude: 1500,
            height: 650,
          },
        },
      },
    },
    camera: {
      position: {
        longitude: 78.96611913690175,
        latitude: 28.20950857033016,
        height: 11660797.98287715,
      },
      heading: -105.80271552841911,
      pitch: -88.51839779588111,
      roll: 99.97578420733487,
    },
    renderer: {
      resolutionScale: Math.min(window.devicePixelRatio, 1.5),
    },
  })

  ;(window as any).viewer = viewer
  ;(window as any).portalViewer = viewer

  const firstRenderController = new AbortController()
  const firstRenderTimeoutId = window.setTimeout(() => {
    firstRenderController.abort()
  }, 15000)

  const handleBeforeUnload = () => {
    window.clearTimeout(firstRenderTimeoutId)
    firstRenderController.abort()
    cancelResumeTimer()
    stopAutoRotate()
    viewer.destroy()
  }
  window.addEventListener("beforeunload", handleBeforeUnload)

  // 等待首帧合格提交后再淡出新月 loading；超时或销毁时兜底清理。
  // Wait for the qualified firstRender milestone before fading out the crescent loader.
  void viewer
    .when("firstRender", { signal: firstRenderController.signal })
    .catch(() => {
      // 超时或卸载中止时仍收起 loading，避免遮罩永久停留。
    })
    .finally(() => {
      window.clearTimeout(firstRenderTimeoutId)
      hideGlobeLoader()
    })

  // Hero 地球自转：相机经度持续推进，陆地依次滚过视场。
  // 触发规则：用户开始操作相机（拖拽 / 缩放，含滚轮）时立即停转，松手 AUTO_ROTATE_RESUME_DELAY 毫秒后恢复；
  // 相机高度低于 AUTO_ROTATE_MIN_HEIGHT 时不推进经度（低空是用户在看具体区域，不应被打断）。
  // 与 Viewer 默认渲染循环里的 controls.update 在时间上互斥——自转期间用户不操作，
  // controls.update 无输入是静态的，setView 安全覆盖相机；操作期间 rAF 已停，由 controls 全权接管。
  //
  // Hero globe auto-rotation: the camera longitude advances each frame so landmasses drift across the view.
  // Trigger rules: the moment the user starts interacting (drag / zoom, including the wheel) rotation stops, and resumes
  // AUTO_ROTATE_RESUME_DELAY ms after they release; below AUTO_ROTATE_MIN_HEIGHT the longitude never advances (at low
  // altitude the user is inspecting a region and shouldn't be interrupted). Mutually exclusive in time with controls.update
  // from the default render loop — while rotating the user isn't interacting and controls.update is a no-op without input,
  // so setView cleanly owns the camera; while interacting the rAF is stopped and controls fully owns it.
  let autoRotateFrameId: number | null = null
  let resumeTimerId: ReturnType<typeof setTimeout> | null = null
  let autoLongitude = viewer.camera.getView().position.longitude
  let lastFrameTime = 0

  const tickAutoRotate = (now: number) => {
    // 首帧只记录时间，避免引入一个巨大的 dt 跳变。
    // On the first frame just record the time to avoid a huge initial dt jump.
    if (lastFrameTime === 0) {
      lastFrameTime = now
    } else {
      const deltaTime = (now - lastFrameTime) / 1000
      lastFrameTime = now
      // 低空不自转：保持 rAF 心跳，用户拉高后下一帧即恢复推进，无需重启循环。
      // No rotation at low altitude: keep the rAF heartbeat alive so the moment the user zooms out the next frame resumes, with no loop restart needed.
      const height = viewer.camera.getCurrentHeight()
      if (height === null || height >= AUTO_ROTATE_MIN_HEIGHT) {
        autoLongitude += AUTO_ROTATE_SPEED_DEG_PER_SEC * deltaTime
        // 只推进经度，其余视角参数从当前状态读回，保持高度/俯仰/朝向稳定。
        // Advance longitude only; read the rest back from the current state to keep height/pitch/heading stable.
        const view = viewer.camera.getView()
        viewer.camera.setView({
          position: { ...view.position, longitude: autoLongitude },
          heading: view.heading,
          pitch: view.pitch,
          roll: view.roll,
        })
      }
    }
    autoRotateFrameId = requestAnimationFrame(tickAutoRotate)
  }

  const startAutoRotate = () => {
    if (autoRotateFrameId !== null) return
    lastFrameTime = 0
    autoRotateFrameId = requestAnimationFrame(tickAutoRotate)
  }

  const stopAutoRotate = () => {
    if (autoRotateFrameId !== null) {
      cancelAnimationFrame(autoRotateFrameId)
      autoRotateFrameId = null
    }
  }

  const cancelResumeTimer = () => {
    if (resumeTimerId !== null) {
      clearTimeout(resumeTimerId)
      resumeTimerId = null
    }
  }

  const scheduleResume = () => {
    cancelResumeTimer()
    resumeTimerId = setTimeout(() => {
      resumeTimerId = null
      // 从用户操作后的当前位置续转，避免跳回自转离开时的经度。
      // Resume from wherever the user left the camera instead of snapping back to the longitude when rotation paused.
      autoLongitude = viewer.camera.getView().position.longitude
      startAutoRotate()
    }, AUTO_ROTATE_RESUME_DELAY)
  }

  // 用户开始操作相机（拖拽 / 缩放，含滚轮）→ 立即停转并取消挂起的恢复。
  // The user starts interacting (drag / zoom, including wheel) → stop now and cancel any pending resume.
  viewer.camera.controls.addEventListener("start", () => {
    cancelResumeTimer()
    stopAutoRotate()
  })
  // 用户停止操作 → 延时恢复自转。
  // The user releases → resume after a grace period.
  viewer.camera.controls.addEventListener("end", scheduleResume)

  startAutoRotate()
}
