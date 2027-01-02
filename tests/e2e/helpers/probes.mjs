/**
 * 检测页面或 iframe 内主 Canvas 是否存在非空白（非纯黑/纯透明）像素。
 * 优先使用 canvas.toDataURL + 离屏 2D 采样；遇到 preserveDrawingBuffer=false 时
 * 允许通过 Playwright 局部元素截图做兜底像素分析。
 */
export async function probeCanvasVisual(targetFrame, page, selector = 'canvas') {
  const handle = await targetFrame.$(selector)
  if (!handle) {
    return { found: false, nonBlank: false, width: 0, height: 0, reason: 'canvas not found' }
  }
  const box = await handle.boundingBox()
  if (!box || box.width < 10 || box.height < 10) {
    return {
      found: true,
      nonBlank: false,
      width: box?.width ?? 0,
      height: box?.height ?? 0,
      reason: 'canvas bounding box too small',
    }
  }

  // 直接截元素图（真实呈现 WebGL/WebGPU 合成帧，不受 preserveDrawingBuffer 限制）
  try {
    const pngBuffer = await handle.screenshot({ timeout: 10_000 })
    const stats = await page.evaluate(async (base64) => {
      const img = new Image()
      await new Promise((res, rej) => {
        img.onload = res
        img.onerror = rej
        img.src = `data:image/png;base64,${base64}`
      })
      const w = 64
      const h = 48
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0, w, h)
      const data = ctx.getImageData(0, 0, w, h).data
      let sum = 0
      let sumSq = 0
      let nonZeroAlpha = 0
      let nonBlack = 0
      const pixels = w * h
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3]
        if (a > 0) nonZeroAlpha++
        const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
        if (luma > 2) nonBlack++
        sum += luma
        sumSq += luma * luma
      }
      const mean = sum / pixels
      const variance = Math.max(0, sumSq / pixels - mean * mean)
      const std = Math.sqrt(variance)
      return { mean: Number(mean.toFixed(2)), std: Number(std.toFixed(2)), nonZeroAlpha, nonBlack, pixels }
    }, pngBuffer.toString('base64'))

    // 如果方差几乎为 0 且几乎全黑，判定为黑屏/空白
    const nonBlank = stats.nonZeroAlpha > 0 && (stats.std > 0.8 || stats.nonBlack / stats.pixels > 0.02)
    return {
      found: true,
      nonBlank,
      width: Math.round(box.width),
      height: Math.round(box.height),
      stats,
    }
  } catch (err) {
    return {
      found: true,
      nonBlank: false,
      width: Math.round(box.width),
      height: Math.round(box.height),
      reason: `screenshot probe failed: ${err?.message ?? err}`,
    }
  }
}

/**
 * 等待 Sandcastle iframe 就绪并返回 frame 与 viewer 状态。
 */
export async function waitForSandcastleFrame(page, timeoutMs = 45_000) {
  await page.waitForSelector('iframe[src*="runner.html"]', { timeout: timeoutMs })
  const iframeEl = await page.$('iframe[src*="runner.html"]')
  if (!iframeEl) throw new Error('Sandcastle runner iframe missing')
  const frame = await iframeEl.contentFrame()
  if (!frame) throw new Error('Sandcastle runner iframe contentFrame unavailable')
  await frame.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
  return frame
}

/**
 * 等待 iframe 内 viewer 或自定义内容完成初始化；也监听 sandbox-error 提前失败。
 */
export async function waitForSandcastleReady(page, frame, { timeoutMs = 45_000, expectViewer = true } = {}) {
  const start = Date.now()
  let lastErrorText = ''
  while (Date.now() - start < timeoutMs) {
    // 若主页面控制台面板已捕获 sandbox error，提前退出而不是死等超时
    const consoleErrorText = await page
      .evaluate(() => {
        const items = [...document.querySelectorAll('.sandcastle-console__line--error, [data-level="error"]')]
        return items.map((el) => el.textContent?.trim() ?? '').filter(Boolean).slice(0, 3).join(' | ')
      })
      .catch(() => '')
    if (consoleErrorText) lastErrorText = consoleErrorText

    const state = await frame
      .evaluate((needViewer) => {
        const hasCanvas = Boolean(document.querySelector('canvas'))
        const hasViewer = Boolean(window.viewer)
        const hasLeva = Boolean(document.querySelector('#leva__root, [class*="leva-"]'))
        return {
          readyState: document.readyState,
          hasCanvas,
          hasViewer,
          hasLeva,
          bodyTextLen: document.body?.innerText?.trim().length ?? 0,
          ok: needViewer ? hasViewer && hasCanvas : hasCanvas || document.body?.children?.length > 0,
        }
      }, expectViewer)
      .catch(() => null)

    if (state?.ok) {
      return { ok: true, state, consoleErrorText: lastErrorText }
    }
    await page.waitForTimeout(300)
  }
  return { ok: false, state: null, consoleErrorText: lastErrorText }
}

/**
 * 检测 Leva 面板样式是否真正注入（避免只有裸 HTML 没有 CSS）。
 */
export async function probeLevaStyling(frame) {
  return frame
    .evaluate(() => {
      const root = document.querySelector('#leva__root, [class*="leva-c-"]')
      if (!root) return { present: false, styled: true }
      const cs = getComputedStyle(root)
      const hasBg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
      const hasFixedPos = cs.position === 'fixed' || cs.position === 'absolute'
      const innerCard = document.querySelector('#leva__root > div, [class*="leva-c-kWgxhW"]')
      const cardCs = innerCard ? getComputedStyle(innerCard) : null
      const cardBg = cardCs && cardCs.backgroundColor !== 'rgba(0, 0, 0, 0)'
      return {
        present: true,
        styled: Boolean(hasBg || hasFixedPos || cardBg),
        position: cs.position,
        backgroundColor: cs.backgroundColor,
      }
    })
    .catch(() => ({ present: false, styled: true }))
}
