import { chromium } from 'playwright'
import { CESIUM_ION_STORAGE_KEY, LOCALE_STORAGE_KEY, redactSecret, redactUrl } from './env.mjs'

const EXTERNAL_PROXY_PREFIXES = [
  '/maptiles/',
  '/3dtiles/',
  '/tianditu-t/',
  '/tianditu-administrative/',
  '/geoserver/',
]

const FATAL_JS_ERROR_PATTERN =
  /\b(?:ReferenceError|SyntaxError|RangeError|URIError)\b|is not defined|Failed to fetch dynamically imported module|Cannot find module|Sandcastle run payload not found/i

/**
 * 识别属于外部图源/网络或第三方资源的请求（避免误判为本站代码回归）。
 */
export function isExternalDependencyUrl(rawUrl, origin) {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.origin === origin) {
      return EXTERNAL_PROXY_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix))
    }
    return true
  } catch {
    return true
  }
}

/**
 * 启动 Chromium（优先本机 Chrome，失败时回退 Playwright 内置 Chromium）。
 */
export async function launchBrowser({ headed = false } = {}) {
  const launchArgs = [
    '--disable-dev-shm-usage',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--enable-unsafe-webgpu',
  ]
  try {
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: !headed,
      args: launchArgs,
    })
    return { browser, channel: 'chrome' }
  } catch {
    const browser = await chromium.launch({
      headless: !headed,
      args: launchArgs,
    })
    return { browser, channel: 'chromium' }
  }
}

/**
 * 探测当前浏览器环境对 WebGL / WebGPU 的实际支持情况。
 * 必须在安全上下文（http://127.0.0.1 或 https://）中检测，about:blank 下 navigator.gpu 不可用。
 */
export async function probeBrowserCapabilities(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 640, height: 480 } })
  const page = await context.newPage()
  try {
    if (origin && /^https?:\/\//i.test(origin)) {
      await page.route(`${origin}/__e2e_probe__`, (route) =>
        route.fulfill({ status: 200, contentType: 'text/html', body: '<canvas id="c" width="64" height="64"></canvas>' })
      )
      await page.goto(`${origin}/__e2e_probe__`, { waitUntil: 'domcontentloaded', timeout: 10_000 })
    } else {
      await page.setContent('<canvas id="c" width="64" height="64"></canvas>')
    }
    return await page.evaluate(async () => {
      const canvas = document.getElementById('c')
      const gl2 = canvas.getContext('webgl2')
      const gl1 = gl2 ? null : canvas.getContext('webgl')
      const gl = gl2 || gl1
      let renderer = 'none'
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        renderer = ext
          ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
          : String(gl.getParameter(gl.RENDERER))
      }
      let webgpu = false
      let webgpuAdapter = null
      if ('gpu' in navigator && navigator.gpu) {
        try {
          const adapter = await navigator.gpu.requestAdapter()
          webgpu = Boolean(adapter)
          if (adapter?.info) {
            webgpuAdapter = [adapter.info.vendor, adapter.info.architecture, adapter.info.description]
              .filter(Boolean)
              .join(' / ')
          }
        } catch {
          webgpu = false
        }
      }
      return {
        webgl2: Boolean(gl2),
        webgl: Boolean(gl),
        webglRenderer: renderer,
        webgpu,
        webgpuAdapter,
      }
    })
  } finally {
    await context.close()
  }
}

/**
 * 创建隔离的 BrowserContext，并按需预置 locale 与 Cesium Ion token。
 */
export async function createMonitoredContext(
  browser,
  { origin, locale = 'zh', cesiumIonToken = '', viewport = { width: 1280, height: 800 } } = {}
) {
  const context = await browser.newContext({
    viewport,
    locale: locale === 'en' ? 'en-US' : 'zh-CN',
  })

  await context.addInitScript(
    ({ ionKey, ionToken, localeKey, loc }) => {
      try {
        localStorage.setItem(localeKey, loc)
        if (ionToken) {
          localStorage.setItem(ionKey, ionToken)
        } else {
          localStorage.removeItem(ionKey)
        }
      } catch {
        // 忽略受限文档（如 data: URL）。
      }
    },
    {
      ionKey: CESIUM_ION_STORAGE_KEY,
      ionToken: cesiumIonToken,
      localeKey: LOCALE_STORAGE_KEY,
      loc: locale,
    }
  )

  return context
}

/**
 * 为 page 挂上统一的错误 / 控制台 / 网络分类采集器。
 */
export function attachPageMonitor(page, { origin, secretToken = '' }) {
  const ownErrors = []
  const externalIssues = []
  const consoleWarnings = []
  const sandboxMessages = []
  const badOwnResponses = []

  const sanitize = (msg) => redactSecret(msg, secretToken)

  const onPageError = (err) => {
    ownErrors.push(`pageerror: ${sanitize(err?.stack ?? err?.message ?? err)}`)
  }

  const onConsole = (msg) => {
    const type = msg.type()
    const text = sanitize(msg.text())
    if (type === 'warning') {
      consoleWarnings.push(text.slice(0, 300))
      return
    }
    if (type !== 'error') return

    // 外部网络资源加载失败导致的浏览器内置报错归入 externalIssues
    if (/Failed to load resource:.*(?:status of (?:4\d\d|5\d\d)|ERR_)/i.test(text)) {
      const locUrl = msg.location()?.url ?? ''
      if (locUrl && isExternalDependencyUrl(locUrl, origin)) {
        externalIssues.push(`console.error(external): ${text.slice(0, 300)}`)
        return
      }
    }

    if (
      /api\.cesium\.com|assets\.ion\.cesium\.com|tile\.googleapis\.com|arcgisonline\.com|tianditu\.gov\.cn|data\.cyanfish\.site|401 \(Unauthorized\)|403 \(Forbidden\)/i.test(
        text
      ) &&
      !FATAL_JS_ERROR_PATTERN.test(text)
    ) {
      externalIssues.push(`console.error(external): ${text.slice(0, 300)}`)
      return
    }

    // favicon 404 由响应监听单独精确检查；避免重复噪音
    ownErrors.push(`console.error: ${text.slice(0, 500)}`)
  }

  const onResponse = (res) => {
    const status = res.status()
    if (status < 400) return
    const safeUrl = redactUrl(res.url())
    if (isExternalDependencyUrl(res.url(), origin)) {
      externalIssues.push(`HTTP ${status} ${safeUrl}`)
    } else {
      badOwnResponses.push({ status, url: safeUrl, type: res.request().resourceType() })
      ownErrors.push(`HTTP ${status} ${safeUrl}`)
    }
  }

  const onRequestFailed = (req) => {
    const errText = req.failure()?.errorText ?? 'failed'
    // 页面跳转或 iframe 重建时取消的请求不是故障
    if (errText === 'net::ERR_ABORTED') return
    const safeUrl = redactUrl(req.url())
    if (isExternalDependencyUrl(req.url(), origin)) {
      externalIssues.push(`requestfailed(${errText}) ${safeUrl}`)
    } else {
      ownErrors.push(`requestfailed(${errText}) ${safeUrl}`)
    }
  }

  page.on('pageerror', onPageError)
  page.on('console', onConsole)
  page.on('response', onResponse)
  page.on('requestfailed', onRequestFailed)

  return {
    ownErrors,
    externalIssues,
    consoleWarnings,
    sandboxMessages,
    badOwnResponses,
    clear() {
      ownErrors.length = 0
      externalIssues.length = 0
      consoleWarnings.length = 0
      sandboxMessages.length = 0
      badOwnResponses.length = 0
    },
    dispose() {
      page.off('pageerror', onPageError)
      page.off('console', onConsole)
      page.off('response', onResponse)
      page.off('requestfailed', onRequestFailed)
    },
  }
}
