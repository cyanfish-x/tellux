/**
 * #28 / #29 天地图双层冷启动。先配置根目录 .env 的 VITE_TIANDITU_TOKEN，
 * 启动 pnpm dev，再执行 node scripts/benchmark-imagery.mjs [示例站地址]。
 * 输出不含请求 URL 和 token。中心 512px 灰度 Laplacian 方差仅用于同机对照。
 */
import { chromium } from 'playwright'
import { performance } from 'node:perf_hooks'

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:5173').origin
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })
  const url = origin + '/benchmark.html'
  await page.route(url, route => route.fulfill({
    contentType: 'text/html',
    body: '<body style="margin:0"><div style="height:100vh" id="viewer"></div></body>'
  }))
  await page.goto(url)
  const requests = new Map()
  const layers = ['img_w', 'cia_w', 'elv_c']
  let errors = 0
  let idleSince
  page.on('pageerror', () => errors++)
  page.on('request', request => {
    const params = new URL(request.url()).searchParams
    const layer = params.get('T')
    if (layers.includes(layer)) {
      idleSince = undefined
      requests.set(request, { layer, z: Number(params.get('l')), start: performance.now() })
    }
  })
  page.on('response', response => {
    const item = requests.get(response.request())
    if (item) item.status = response.status()
  })
  page.on('requestfinished', request => {
    const item = requests.get(request)
    if (item) item.end = performance.now()
  })
  page.on('requestfailed', request => {
    const item = requests.get(request)
    if (item) item.failed = true
  })
  const module = await (await page.request.get(origin + '/terrain.ts')).text()
  const entry = module.match(/from "([^"]+src\/index\.ts(?:\?[^"]*)?)"/)?.[1]
  if (!entry) throw Error('无法解析 Vite 开发入口')
  await page.evaluate(async entry => {
    performance.setResourceTimingBufferSize(5000)
    const { default: tellux } = await import(entry)
    const { createExampleMapServiceConfig, defaultTiandituTokens } = await import('/shared.ts')
    const config = createExampleMapServiceConfig({ profile: 'tianditu', tiandituTokens: defaultTiandituTokens })
    const terrain = config.createTerrainOptions()
    if (!terrain) throw Error('缺少 VITE_TIANDITU_TOKEN')
    const source = config.createOverlays()[0].source
    window.viewer = new tellux.Viewer(document.querySelector('#viewer'), {
      terrain,
      overlays: ['img_w', 'cia_w'].map(layer => ({
        source: { ...source, levels: 19, url: source.url.replace('img_w', layer) }
      })),
      clock: { currentTime: '2026-03-20T05:00:00Z' },
      camera: {
        destination: { longitude: 106.201665, latitude: 37.987188, height: 1500 },
        orientation: { heading: 0, pitch: -90, roll: 0 }
      }
    })
  }, entry)
  const deadline = performance.now() + 120000
  let screenshot
  let stableCount
  while (performance.now() < deadline) {
    await page.waitForTimeout(500)
    const loaded = await page.evaluate(() => window.viewer.terrain.isLoaded)
    const items = [...requests.values()]
    if (loaded && items.some(i => i.z === 18) && items.every(i => i.end || i.failed)) {
      idleSince ??= performance.now()
      if (performance.now() - idleSince > 2500) {
        const frame = await page.screenshot()
        if (await page.evaluate(() => window.viewer.terrain.isLoaded) && requests.size === items.length) {
          screenshot = frame
          stableCount = items.length
          break
        }
        idleSince = undefined
      }
    } else idleSince = undefined
  }
  if (!screenshot) throw Error('等待稳定帧超时，请求数 ' + requests.size)
  const metrics = await page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, -544, -194)
    const pixels = ctx.getImageData(0, 0, 512, 512).data
    const gray = i => (pixels[i] * 299 + pixels[i + 1] * 587 + pixels[i + 2] * 114) / 1000
    let sum = 0, squares = 0
    for (let y = 1; y < 511; y++) {
      for (let x = 1; x < 511; x++) {
        const i = (y * 512 + x) * 4
        const value = gray(i - 4) + gray(i + 4) + gray(i - 2048) + gray(i + 2048) - 4 * gray(i)
        sum += value
        squares += value * value
      }
    }
    const count = 510 ** 2
    const bytes = {}
    for (const resource of performance.getEntriesByType('resource')) {
      const layer = new URL(resource.name).searchParams.get('T')
      if (layer) bytes[layer] = (bytes[layer] ?? 0) + resource.encodedBodySize
    }
    return { variance: squares / count - (sum / count) ** 2, bytes }
  }, screenshot.toString('base64'))
  const items = [...requests.values()]
  const elapsed = item => item ? Math.round(item.start - items[0].start) : null
  console.table(layers.map(layer => {
    const rows = items.filter(i => i.layer === layer)
    return {
      layer, count: rows.length, bytes: metrics.bytes[layer],
      firstStartMs: elapsed(rows[0]), firstZ18Ms: elapsed(rows.find(i => i.z === 18)),
      lastStartMs: elapsed(rows.at(-1)),
      failures: rows.filter(i => i.failed || !i.end || i.status !== 200).length
    }
  }))
  console.log({ laplacianVariance: metrics.variance, errors })
  if (stableCount !== requests.size || errors || !metrics.variance ||
      layers.some(layer => !items.some(i => i.layer === layer && (layer === 'elv_c' || i.z === 18))) ||
      items.some(i => i.failed || !i.end || i.status !== 200)) {
    throw Error('未取得完整稳定帧，不能作为对照')
  }
} finally {
  await browser.close()
}
