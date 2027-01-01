import {
  Viewer,
  type TerrainLoadErrorEvent,
  type TerrainLoadEvent,
  type TerrainOptions,
} from "../src"
import {
  buildTiandituTerrainUrls,
  defaultTiandituToken,
  defaultTiandituTokens,
  exampleMapServiceConfig,
  defaultCesiumIonToken,
  tiandituTerrainServiceTemplate,
} from "./shared"
import { CESIUM_ION_WORLD_TERRAIN_ASSET_ID } from "./map-sources.config"
import { bootExampleI18n, t } from "./i18n"
import { createTelluxPanel, type TelluxPanel } from "./example-panel-leva"

bootExampleI18n()

type TerrainSource = "tianditu" | "cesium-ion"

const DEFAULT_ION_TERRAIN_ASSET_ID = String(CESIUM_ION_WORLD_TERRAIN_ASSET_ID)
const DEFAULT_ION_TOKEN = defaultCesiumIonToken

const container = document.querySelector("#viewer")

if (!(container instanceof HTMLElement)) {
  throw new Error("Viewer container not found.")
}

const defaultTerrain = exampleMapServiceConfig.createTerrainOptions()
const viewer = await Viewer.create(container, {
  clock: {
    currentTime: "2026-03-20T05:00:00Z",
  },
  scene: {
    globe: {
      terrain: defaultTerrain,
    },
    overlays: exampleMapServiceConfig.createOverlays(),
    environment: {
      clouds: {
        show: false,
      },
    },
  },
  camera: {
    position: {
      longitude: 103.51293447705049,
      latitude: 30.755465691598996,
      height: 1946.2165657669584,
    },
    heading: -93.06516054169673,
    pitch: -9.028828445592675,
    roll: 0.00005229266806157685,
  },
})

;(window as any).viewer = viewer

const initialSource: TerrainSource =
  defaultTerrain?.type === "cesium-ion" || defaultTerrain?.type === "url"
    ? "cesium-ion"
    : "tianditu"
const initialEnabled = Boolean(defaultTerrain)

let panel: TelluxPanel<ReturnType<typeof terrainSchema>> | undefined

function setStatus(message: string) {
  panel?.setStatus(message)
}

function getTiandituTerrainUrls(token: string) {
  return buildTiandituTerrainUrls(token)
}

function getSelectedTerrainSource(): TerrainSource {
  return panel?.controls.source.kind === "cesium-ion" ? "cesium-ion" : "tianditu"
}

function createTiandituTerrainOptions(): TerrainOptions | null {
  const userInput = panel?.controls.source.tiandituToken.trim() ?? ""
  // 用户输入了就用输入的单 key；否则用 .env 解析出的多 key 数组做负载均衡。
  // A user-entered key takes precedence; otherwise the multi-key array parsed
  // from .env is used for load balancing.
  const token: string | string[] = userInput || defaultTiandituTokens
  const firstToken = userInput || defaultTiandituTokens[0] || ""
  const urls = firstToken ? getTiandituTerrainUrls(firstToken) : []

  if (!firstToken || urls.length === 0) {
    setStatus(
      t({
        zh: "请先输入天地图 tk，或在 .env 中配置 VITE_TIANDITU_TOKEN。",
        en: "Enter Tianditu tk or set VITE_TIANDITU_TOKEN.",
      })
    )
    return null
  }

  return {
    type: "tianditu",
    apiToken: token,
    urls,
    tileLoading: {
      enableTileSplitting: true,
    },
  }
}

function createIonTerrainOptions(): TerrainOptions | null {
  const assetId = panel?.controls.source.ionAssetId.trim() ?? ""
  const apiToken = DEFAULT_ION_TOKEN

  if (!assetId || !apiToken) {
    setStatus(
      t(
        apiToken
          ? {
              zh: "请先输入 Cesium Ion terrain asset id。",
              en: "Enter a Cesium Ion terrain asset id.",
            }
          : {
              zh: "请打开右上角设置填写 Cesium Ion token。",
              en: "Open Settings and paste a Cesium Ion token.",
            }
      )
    )
    return null
  }

  return {
    type: "cesium-ion",
    assetId,
    apiToken,
    tileLoading: {
      enableTileSplitting: true,
    },
  }
}

function createSelectedTerrainOptions(): TerrainOptions | null {
  return getSelectedTerrainSource() === "tianditu"
    ? createTiandituTerrainOptions()
    : createIonTerrainOptions()
}

function syncTerrainSourceFields(
  currentPanel: TelluxPanel<ReturnType<typeof terrainSchema>>
) {
  const isTianditu = currentPanel.controls.source.kind === "tianditu"
  currentPanel.controls.visibility("source.tiandituToken", isTianditu)
  currentPanel.controls.visibility("source.tiandituHint", isTianditu)
  currentPanel.controls.visibility("source.ionAssetId", !isTianditu)
}

function enableSelectedTerrain() {
  const terrain = createSelectedTerrainOptions()
  if (!terrain) {
    if (panel) panel.controls.toggle.enabled = false
    return
  }

  viewer.scene.globe.terrain.set(terrain)
  setStatus(
    getSelectedTerrainSource() === "tianditu"
      ? t({
          zh: "天地图 swdx 地形已通过 viewer.scene.globe.terrain.set 加载。",
          en: "Tianditu swdx terrain loaded via viewer.scene.globe.terrain.set.",
        })
      : t({
          zh: "Cesium Ion 地形已通过 viewer.scene.globe.terrain.set 加载。",
          en: "Cesium Ion terrain loaded via viewer.scene.globe.terrain.set.",
        })
  )
}

function disableTerrain() {
  viewer.scene.globe.terrain.clear()
  setStatus(
    t({
      zh: "地形已关闭，Viewer 已切回无地形模式。",
      en: "Terrain off; Viewer is in no-terrain mode.",
    })
  )
}

function syncTerrainEnabledState() {
  if (panel?.controls.toggle.enabled) {
    enableSelectedTerrain()
  } else {
    disableTerrain()
  }
}

function getInitialStatus() {
  if (defaultTerrain?.type === "tianditu") {
    return t({
      zh: "已从天地图 swdx 默认配置自动加载地形；也可以切换到 Cesium Ion 地形。",
      en: "Auto-loaded Tianditu swdx; you can switch to Cesium Ion.",
    })
  }
  if (defaultTerrain?.type === "url") {
    return t({
      zh: "已按其他示例的开发默认加载 Cesium 地形；也可以切换到天地图 swdx。",
      en: "Loaded the shared Cesium terrain default; you can switch to Tianditu swdx.",
    })
  }
  if (defaultTerrain?.type === "cesium-ion") {
    return t({
      zh: "已从 Cesium Ion 默认配置自动加载地形；也可以切换到天地图 swdx。",
      en: "Auto-loaded Cesium Ion terrain; you can switch to Tianditu swdx.",
    })
  }
  return t({
    zh: "请配置 VITE_TIANDITU_TOKEN，或打开右上角设置填写 Cesium Ion token 后加载。",
    en: "Set VITE_TIANDITU_TOKEN, or open Settings and paste a Cesium Ion token.",
  })
}

const terrainSchema = () =>
  ({
    source: {
      $: { label: t({ zh: "数据源", en: "Source" }) },
      kind: {
        value: initialSource,
        options: {
          [t({ zh: "天地图 swdx", en: "Tianditu swdx" })]: "tianditu",
          "Cesium Ion terrain": "cesium-ion",
        },
        label: t({ zh: "地形来源", en: "Terrain source" }),
      },
      tiandituToken: {
        value: "",
        label: t({ zh: "天地图 tk", en: "Tianditu tk" }),
      },
      tiandituHint: {
        type: "hint" as const,
        value: t(
          { zh: "服务模板：{url}", en: "Service template: {url}" },
          { url: tiandituTerrainServiceTemplate }
        ),
      },
      ionAssetId: {
        value: DEFAULT_ION_TERRAIN_ASSET_ID,
        label: t({
          zh: "Cesium Ion terrain asset id",
          en: "Cesium Ion terrain asset id",
        }),
      },
    },
    toggle: {
      $: { label: t({ zh: "开关", en: "Toggle" }) },
      enabled: {
        value: initialEnabled,
        label: t({ zh: "启用地形", en: "Enable terrain" }),
      },
    },
    status: {
      $: { label: t({ zh: "状态", en: "Status" }) },
      message: {
        type: "hint" as const,
        value: getInitialStatus(),
      },
    },
  }) as const

function bindTokenField(
  currentPanel: TelluxPanel<ReturnType<typeof terrainSchema>>,
  path: string,
  options: { password?: boolean; placeholder?: string }
) {
  const field = currentPanel.getFieldElement(path)
  if (!(field instanceof HTMLInputElement)) return () => {}

  if (options.password) field.type = "password"
  if (options.placeholder) field.placeholder = options.placeholder

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Enter") return
    currentPanel.controls.toggle.enabled = true
    syncTerrainEnabledState()
  }
  field.addEventListener("keydown", onKeydown)
  return () => field.removeEventListener("keydown", onKeydown)
}

function bindPanelInteractions(
  currentPanel: TelluxPanel<ReturnType<typeof terrainSchema>>
) {
  const { controls } = currentPanel
  const cleanups: Array<() => void> = []
  let ready = false

  syncTerrainSourceFields(currentPanel)

  cleanups.push(
    bindTokenField(currentPanel, "source.tiandituToken", {
      password: true,
      placeholder: defaultTiandituToken
        ? t({
            zh: "留空使用 VITE_TIANDITU_TOKEN",
            en: "Leave empty to use VITE_TIANDITU_TOKEN",
          })
        : t({ zh: "输入天地图 tk", en: "Enter Tianditu tk" }),
    })
  )
  cleanups.push(bindTokenField(currentPanel, "source.ionAssetId", {}))

  cleanups.push(
    controls.effect(() => {
      void controls.source.kind
      syncTerrainSourceFields(currentPanel)
      if (!ready) return
      if (controls.toggle.enabled) {
        enableSelectedTerrain()
        return
      }
      setStatus(
        getSelectedTerrainSource() === "tianditu"
          ? t({
              zh: "已选择天地图 swdx 地形，勾选后加载 elv_c 高程瓦片。",
              en: "Tianditu swdx selected; enable to load elv_c elevation tiles.",
            })
          : t({
              zh: "已选择 Cesium Ion 地形来源，勾选后加载 terrain asset。",
              en: "Cesium Ion selected; enable to load terrain asset.",
            })
      )
    })
  )

  cleanups.push(
    controls.effect(() => {
      void controls.toggle.enabled
      if (!ready) return
      syncTerrainEnabledState()
    })
  )

  ready = true

  return () => {
    for (const cleanup of cleanups) cleanup()
  }
}

const handleTerrainLoadStart = (event: TerrainLoadEvent) => {
  const percent = Math.round(event.loadProgress * 100)
  setStatus(
    t(
      {
        zh: "当前视角地形加载中…（{percent}%）",
        en: "Loading terrain for current view… ({percent}%)",
      },
      { percent }
    )
  )
}

const handleTerrainLoadEnd = () => {
  setStatus(
    t({
      zh: "当前视角地形瓦片已空闲（移动相机后会继续细化）。",
      en: "Current view terrain queue is idle (moving the camera may refine further).",
    })
  )
}

const handleTerrainLoadError = (event: TerrainLoadErrorEvent) => {
  setStatus(
    event.isRoot
      ? t(
          { zh: "地形根元数据加载失败：{msg}", en: "Terrain root load failed: {msg}" },
          { msg: event.error.message }
        )
      : t(
          { zh: "部分地形瓦片加载失败：{msg}", en: "Terrain tile load failed: {msg}" },
          { msg: event.error.message }
        )
  )
}

const offTerrainLoadStart = viewer.scene.globe.terrain.on(
  "loadstart",
  handleTerrainLoadStart
)
const offTerrainLoadEnd = viewer.scene.globe.terrain.on(
  "loadend",
  handleTerrainLoadEnd
)
const offTerrainLoadError = viewer.scene.globe.terrain.on(
  "loaderror",
  handleTerrainLoadError
)

panel = createTelluxPanel(terrainSchema, {
  id: "terrain-panel",
  title: () => t({ zh: "地形热切换", en: "Terrain hot-swap" }),
  statusPath: "status.message",
  onRebuild: bindPanelInteractions,
})

window.addEventListener("beforeunload", () => {
  offTerrainLoadStart()
  offTerrainLoadEnd()
  offTerrainLoadError()
  panel?.dispose()
  viewer.destroy()
})
