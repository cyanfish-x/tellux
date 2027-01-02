import { attachPageMonitor, createMonitoredContext } from '../helpers/browser.mjs'
import { probeCanvasVisual } from '../helpers/probes.mjs'

async function runCase(reporter, suite, name, fn) {
  const started = Date.now()
  try {
    const out = await fn()
    reporter.record({
      suite,
      name,
      status: out.status ?? 'PASS',
      durationMs: Date.now() - started,
      reason: out.reason ?? '',
      ownErrors: out.ownErrors ?? [],
      externalIssues: out.externalIssues ?? [],
      details: out.details,
      screenshot: out.screenshot,
    })
  } catch (err) {
    reporter.record({
      suite,
      name,
      status: 'FAIL',
      durationMs: Date.now() - started,
      reason: err?.message ?? String(err),
      ownErrors: [err?.stack ?? String(err)],
    })
  }
}

export async function runPortalSuite({ browser, reporter, origin, docsOrigin, timeoutMs, isDev = false }) {
  const suite = 'portal'

  // 1. 静态图标与本地底图资产（防 SPA 回退把 HTML 当图标/瓦片返回）
  await runCase(reporter, suite, 'static-assets-no-spa-fallback', async () => {
    const checks = [
      { path: '/favicon.ico', rejectHtml: true },
      { path: '/favicon.svg', rejectHtml: true },
      { path: '/apple-touch-icon.png', rejectHtml: true },
      { path: '/blue-marble/0/0/0.jpg', rejectHtml: true },
      { path: '/blue-marble/0/1/0.jpg', rejectHtml: true },
      { path: '/blue-marble/1/0/0.jpg', rejectHtml: true },
    ]
    const failures = []
    for (const item of checks) {
      const res = await fetch(`${origin}${item.path}`)
      const ct = (res.headers.get('content-type') ?? '').toLowerCase()
      if (!res.ok) {
        failures.push(`${item.path} -> HTTP ${res.status}`)
      } else if (item.rejectHtml && ct.includes('text/html')) {
        failures.push(`${item.path} -> unexpected Content-Type: ${ct} (SPA fallback?)`)
      }
    }
    return {
      status: failures.length === 0 ? 'PASS' : 'FAIL',
      reason: failures.length === 0 ? `verified ${checks.length} static assets` : failures.join('; '),
      ownErrors: failures,
    }
  })

  // 2. 首页首屏、Hero 地球懒加载、loader 淡出、Canvas 非空白、视频控件与滚动状态
  const ctx = await createMonitoredContext(browser, { origin, locale: 'zh' })
  try {
    const page = await ctx.newPage()
    const monitor = attachPageMonitor(page, { origin })

    await runCase(reporter, suite, 'home-hero-globe-and-loader', async () => {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.waitForSelector('.portal-nav', { timeout: 10_000 })
      await page.waitForSelector('#portal-globe-viewer canvas', { timeout: timeoutMs })
      await page.waitForFunction(() => Boolean(window.portalViewer), null, { timeout: timeoutMs })

      // 等待新月 loader 隐藏/移除（超时 20s 视为卡住）
      const loaderCleared = await page
        .waitForFunction(() => {
          const el = document.querySelector('#portal-globe-loader')
          return !el || el.dataset.hidden === 'true'
        }, null, { timeout: 22_000 })
        .then(() => true)
        .catch(() => false)

      await page.waitForTimeout(1200)
      const visual = await probeCanvasVisual(page.mainFrame(), page, '#portal-globe-viewer canvas')
      const scrollState = await page.evaluate(async () => {
        window.scrollTo(0, 120)
        await new Promise((r) => setTimeout(r, 100))
        const scrolled = document.querySelector('.portal-nav')?.hasAttribute('data-scrolled') ?? false
        window.scrollTo(0, 0)
        return { scrolled }
      })

      const ownErrors = [...monitor.ownErrors]
      if (!loaderCleared) ownErrors.push('Hero globe loader (#portal-globe-loader) did not clear within 22s')
      if (!visual.nonBlank) ownErrors.push(`Hero canvas looks blank: ${JSON.stringify(visual)}`)
      if (!scrollState.scrolled) ownErrors.push('Portal nav did not set data-scrolled when scrolling past 24px')

      const screenshot = ownErrors.length > 0 ? await reporter.captureFailureScreenshot(page, 'portal-home') : undefined
      return {
        status: ownErrors.length === 0 ? 'PASS' : 'FAIL',
        reason: ownErrors.length === 0 ? `canvas ${visual.width}x${visual.height} std=${visual.stats?.std}` : ownErrors[0],
        ownErrors,
        externalIssues: [...monitor.externalIssues],
        details: { visual, loaderCleared, scrollState },
        screenshot,
      }
    })

    // 3. 首页语言切换（zh ↔ en）及刷新持久化
    await runCase(reporter, suite, 'home-i18n-toggle-persist', async () => {
      const beforeText = await page.locator('[data-i18n="portal.nav.examples"]').first().textContent()
      const langSelect = page.locator('[data-lang-toggle] select, [data-lang-toggle] button').first()
      await langSelect.waitFor({ timeout: 5_000 })
      const tag = await langSelect.evaluate((el) => el.tagName.toLowerCase())
      if (tag === 'select') {
        await langSelect.selectOption('en')
      } else {
        await langSelect.click()
        const enOption = page.locator('[data-lang-toggle] [data-locale="en"], [data-lang-toggle] button:has-text("English"), [data-lang-toggle] [role="option"]:has-text("EN")').first()
        await enOption.click({ timeout: 5_000 })
      }
      await page.waitForTimeout(200)
      const afterText = await page.locator('[data-i18n="portal.nav.examples"]').first().textContent()
      const stored = await page.evaluate(() => localStorage.getItem('tellux.locale'))
      await page.reload({ waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.waitForTimeout(200)
      const afterReload = await page.locator('[data-i18n="portal.nav.examples"]').first().textContent()

      // 恢复中文以便后续断言一致
      await page.evaluate(() => localStorage.setItem('tellux.locale', 'zh'))

      const ok = beforeText?.trim() !== afterText?.trim() && stored === 'en' && afterReload?.trim() === afterText?.trim()
      return {
        status: ok ? 'PASS' : 'FAIL',
        reason: ok
          ? `${beforeText?.trim()} -> ${afterText?.trim()} (persisted)`
          : `i18n failed: before=${beforeText} after=${afterText} stored=${stored} reload=${afterReload}`,
        ownErrors: ok ? [] : [`i18n toggle/persist mismatch`],
      }
    })

    // 4. 首页导航交叉链接实际校验（docs / sandcastle / gallery）
    await runCase(reporter, suite, 'home-cross-links', async () => {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      const links = await page.evaluate(() => {
        const docs = document.querySelector('a[data-docs-link]')?.getAttribute('href') ?? ''
        const sandcastle = document.querySelector('a[href*="sandcastle.html"]')?.getAttribute('href') ?? ''
        const gallery = document.querySelector('a[href*="gallery.html"]')?.getAttribute('href') ?? ''
        return { docs, sandcastle, gallery }
      })
      const failures = []
      const expectedDocsPrefix = isDev ? docsOrigin : origin
      if (!links.docs) failures.push('missing [data-docs-link] href')
      else {
        const resolvedDocs = new URL(links.docs, `${origin}/`).toString()
        if (!resolvedDocs.startsWith(expectedDocsPrefix)) {
          failures.push(`docs link origin mismatch: ${resolvedDocs} (expected prefix ${expectedDocsPrefix})`)
        }
        const res = await fetch(resolvedDocs)
        if (!res.ok) failures.push(`docs link HTTP ${res.status}: ${resolvedDocs}`)
      }
      if (!links.sandcastle) failures.push('missing sandcastle link')
      else {
        const url = new URL(links.sandcastle, `${origin}/`).toString()
        const res = await fetch(url)
        if (!res.ok) failures.push(`sandcastle link HTTP ${res.status}: ${url}`)
      }
      if (!links.gallery) failures.push('missing gallery link')
      else {
        const url = new URL(links.gallery, `${origin}/`).toString()
        const res = await fetch(url)
        if (!res.ok) failures.push(`gallery link HTTP ${res.status}: ${url}`)
      }
      return {
        status: failures.length === 0 ? 'PASS' : 'FAIL',
        reason: failures.length === 0 ? `docs=${links.docs} sandcastle=${links.sandcastle} gallery=${links.gallery}` : failures.join('; '),
        ownErrors: failures,
      }
    })

    // 5. Gallery 页：列表/空态、搜索过滤与标签筛选
    await runCase(reporter, suite, 'gallery-search-and-empty-state', async () => {
      monitor.clear()
      await page.goto(`${origin}/gallery.html`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.waitForSelector('[data-gallery-grid]', { timeout: 10_000 })
      await page.waitForTimeout(300)

      const initial = await page.evaluate(() => {
        const cards = document.querySelectorAll('[data-gallery-grid] > *').length
        const emptyAllHidden = document.querySelector('[data-gallery-empty-all]')?.hasAttribute('hidden') ?? true
        const tagButtons = document.querySelectorAll('[data-gallery-tags] button').length
        return { cards, emptyAllHidden, tagButtons }
      })

      let searchResultOk = true
      let searchDetail = 'no showcase cards (empty state visible)'
      if (initial.cards > 0) {
        await page.fill('[data-gallery-search]', '__NONEXISTENT_QUERY_E2E__')
        await page.waitForTimeout(150)
        const emptyResultShown = await page.evaluate(() => {
          const el = document.querySelector('[data-gallery-empty-result]')
          return el ? !el.hasAttribute('hidden') : false
        })
        await page.fill('[data-gallery-search]', '')
        await page.waitForTimeout(150)
        const restored = await page.locator('[data-gallery-grid] > *').count()
        searchResultOk = emptyResultShown && restored === initial.cards
        searchDetail = `cards=${initial.cards} emptyShown=${emptyResultShown} restored=${restored} tags=${initial.tagButtons}`
      } else {
        searchResultOk = !initial.emptyAllHidden
      }

      const ownErrors = [...monitor.ownErrors]
      if (!searchResultOk) ownErrors.push(`Gallery state check failed: ${searchDetail}`)
      const screenshot = ownErrors.length > 0 ? await reporter.captureFailureScreenshot(page, 'portal-gallery') : undefined
      return {
        status: ownErrors.length === 0 ? 'PASS' : 'FAIL',
        reason: ownErrors.length === 0 ? searchDetail : ownErrors[0],
        ownErrors,
        externalIssues: [...monitor.externalIssues],
        screenshot,
      }
    })

    // 6. 门户首页实际点击跳转到 docs（验证真跳转）
    await runCase(reporter, suite, 'home-click-nav-to-docs', async () => {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.locator('a[data-docs-link]').first().click()
      await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
      const landedUrl = page.url()
      const hasVp = await page.waitForSelector('.VPNav, #VPContent', { timeout: 10_000 }).then(() => true).catch(() => false)
      const ok = hasVp && (isDev ? landedUrl.startsWith(docsOrigin) : landedUrl.includes('/docs'))
      return {
        status: ok ? 'PASS' : 'FAIL',
        reason: ok ? `landed at ${landedUrl}` : `unexpected landing: ${landedUrl} (hasVP=${hasVp})`,
        ownErrors: ok ? [] : [`Docs click navigation failed -> ${landedUrl}`],
      }
    })

    monitor.dispose()
  } finally {
    await ctx.close()
  }
}
