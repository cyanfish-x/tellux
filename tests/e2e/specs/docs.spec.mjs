import { attachPageMonitor, createMonitoredContext } from '../helpers/browser.mjs'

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

/**
 * 从 VitePress 构建产物的首页 HTML 中解析 window.__VP_HASH_MAP__，动态拿到所有构建路由。
 */
async function discoverDocsRoutes(docsBaseUrl) {
  const res = await fetch(`${docsBaseUrl}`)
  if (!res.ok) throw new Error(`Docs root HTTP ${res.status}: ${docsBaseUrl}`)
  const html = await res.text()
  const match = html.match(/window\.__VP_HASH_MAP__=JSON\.parse\("((?:\\.|[^"\\])*)"\)/)
  if (!match) {
    throw new Error('Could not parse window.__VP_HASH_MAP__ from docs index.html')
  }
  const mapObj = JSON.parse(JSON.parse(`"${match[1]}"`))
  const routes = Object.keys(mapObj).map((key) => {
    const rel = key.replace(/\.md$/, '').replace(/_/g, '/')
    return rel === 'index' ? '' : rel
  })
  return [...new Set(routes)].sort()
}

export async function runDocsSuite({ browser, reporter, origin, docsOrigin, mode, timeoutMs }) {
  const suite = 'docs'
  const docsBaseUrl = docsOrigin === origin ? `${origin}/docs/` : `${docsOrigin}/`

  const ctx = await createMonitoredContext(browser, { origin: docsOrigin, locale: 'zh' })
  try {
    const page = await ctx.newPage()
    const monitor = attachPageMonitor(page, { origin: docsOrigin })

    // 1. 全路由巡检（基于 VitePress hash map 动态发现，新增页面自动纳入）
    let routes = []
    await runCase(reporter, suite, 'all-routes-no-404-or-error', async () => {
      routes = await discoverDocsRoutes(docsBaseUrl)
      if (routes.length === 0) {
        return { status: 'FAIL', reason: 'no docs routes discovered', ownErrors: ['empty __VP_HASH_MAP__'] }
      }
      const targetRoutes = mode === 'smoke' ? routes.slice(0, 6) : routes
      const broken = []
      const externalIssues = []
      const unlinkedExampleRefs = []
      const seenExampleLinks = new Set()

      for (const route of targetRoutes) {
        monitor.clear()
        const url = `${docsBaseUrl}${route}`
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
        const status = res?.status() ?? 0
        await page.waitForTimeout(150)

        const pageInfo = await page.evaluate(() => {
          const is404 =
            Boolean(document.querySelector('.NotFound')) ||
            /404\s*\|?\s*PAGE NOT FOUND/i.test(document.body?.innerText ?? '')
          const brokenImgs = [...document.querySelectorAll('img')]
            .filter((img) => img.complete && img.naturalWidth === 0)
            .map((img) => img.getAttribute('src') ?? '')
          const crossLinks = [...document.querySelectorAll('a[href]')]
            .map((a) => ({ href: a.getAttribute('href') ?? '', target: a.getAttribute('target') ?? '', text: a.textContent?.trim() ?? '' }))
            .filter((l) => l.href.includes('../../') || l.href.endsWith('.html'))
          return { is404, brokenImgs, crossLinks }
        })

        if (status >= 400 || pageInfo.is404) {
          broken.push(`${route || '/'} -> HTTP ${status} is404=${pageInfo.is404}`)
        }
        if (pageInfo.brokenImgs.length > 0) {
          broken.push(`${route || '/'} -> broken images: ${pageInfo.brokenImgs.join(', ')}`)
        }
        if (monitor.ownErrors.length > 0) {
          broken.push(`${route || '/'} -> ${monitor.ownErrors.slice(0, 2).join(' | ')}`)
        }
        externalIssues.push(...monitor.externalIssues)

        // 收集正文里跨站 ../../ 链接，后面统一做实体可达性校验（补上 ignoreDeadLinks 的盲区）
        for (const link of pageInfo.crossLinks) {
          if (/^https?:\/\//i.test(link.href)) continue
          const resolved = new URL(link.href, url).toString()
          if (seenExampleLinks.has(resolved)) continue
          seenExampleLinks.add(resolved)
          unlinkedExampleRefs.push({ from: route || '/', href: link.href, target: link.target, resolved })
        }
      }

      const screenshot = broken.length > 0 ? await reporter.captureFailureScreenshot(page, 'docs-routes') : undefined
      return {
        status: broken.length === 0 ? 'PASS' : 'FAIL',
        reason:
          broken.length === 0
            ? `checked ${targetRoutes.length}/${routes.length} routes, ${unlinkedExampleRefs.length} cross-site refs collected`
            : `${broken.length} broken: ${broken.slice(0, 3).join('; ')}`,
        ownErrors: broken,
        externalIssues: [...new Set(externalIssues)],
        details: { totalRoutes: routes.length, checkedRoutes: targetRoutes.length, crossSiteLinksCount: unlinkedExampleRefs.length },
        screenshot,
      }
    })

    // 2. 跨站链接可达性与 target="_self" 回归（补 ignoreDeadLinks 盲区）
    await runCase(reporter, suite, 'cross-site-links-reachable-and-unhijacked', async () => {
      const deadLinks = []
      const missingTargetLinks = []
      const internalDocIssues = []
      const checked = new Set()
      const sampleRoutes = mode === 'smoke'
        ? ['', 'guide/getting-started', 'guide/hism', 'guide/3d-tiles']
        : routes

      for (const route of sampleRoutes) {
        const isInternalDoc = /^(?:design|intent)\//.test(route)
        const url = `${docsBaseUrl}${route}`
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
        const links = await page.evaluate(() => {
          return [...document.querySelectorAll('a[href]')]
            .map((a) => ({
              href: a.getAttribute('href') ?? '',
              target: a.getAttribute('target') ?? '',
              text: a.textContent?.trim().slice(0, 40) ?? '',
            }))
            .filter((l) => !/^https?:\/\//i.test(l.href) && (l.href.includes('../../') || /sandcastle\.html|index\.html/.test(l.href)))
        })

        for (const link of links) {
          const resolved = new URL(link.href, url)
          // 同源且指向 docs 外的 HTML 链接必须带 target（防 VitePress SPA 拦截成 404）
          if (resolved.origin === docsOrigin && !resolved.pathname.startsWith('/docs/') && !link.target) {
            const msg = `${route || '/'} -> ${link.href} ("${link.text}") missing target`
            if (isInternalDoc) internalDocIssues.push(msg)
            else missingTargetLinks.push(msg)
          }
          const key = resolved.toString().split('#')[0]
          if (checked.has(key)) continue
          checked.add(key)
          const res = await fetch(key)
          const ct = (res.headers.get('content-type') ?? '').toLowerCase()
          const body = ct.includes('text/html') ? await res.text() : ''
          // 注意：Cloudflare Pages / vite preview SPA fallback 可能会返回首页 HTML 并带 200
          // 若目标不是 index.html 但响应标题和内容就是首页，则视为潜在死链（如实验页被剔除）
          const isFallbackToHome =
            !/\/index\.html$|\/$/.test(resolved.pathname) &&
            body.includes('id="portal-globe-viewer"')
          if (!res.ok) {
            const msg = `${key} (from ${route || '/'}) -> HTTP ${res.status}`
            if (isInternalDoc) internalDocIssues.push(msg)
            else deadLinks.push(msg)
          } else if (isFallbackToHome) {
            const msg = `${key} (from ${route || '/'}) -> SPA fallback to portal home (missing in prod dist?)`
            if (isInternalDoc) internalDocIssues.push(msg)
            else deadLinks.push(msg)
          }
        }
      }

      const userErrors = [...deadLinks, ...missingTargetLinks]
      const internalNote = internalDocIssues.length > 0
        ? ` | internal design/intent refs: ${internalDocIssues.length}`
        : ''
      return {
        status: userErrors.length === 0 ? 'PASS' : 'FAIL',
        reason:
          userErrors.length === 0
            ? `user-facing cross-site links ok (${checked.size} checked)${internalNote}`
            : `${userErrors.length} user-facing issues: ${userErrors.slice(0, 4).join('; ')}${internalNote}`,
        ownErrors: userErrors,
        details: {
          checkedCount: checked.size,
          deadLinks,
          missingTargetLinks,
          internalDocIssuesCount: internalDocIssues.length,
          internalDocIssuesSample: internalDocIssues.slice(0, 10),
        },
      }
    })

    // 3. 真实点击顶部 Logo 与 Sandcastle 链接（SPA 拦截回归测试）
    await runCase(reporter, suite, 'real-click-logo-and-sandcastle', async () => {
      await page.goto(`${docsBaseUrl}`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.locator('.VPNavBarTitle a.title').first().click()
      await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
      const logoLanded = page.url()
      const logoOk =
        !logoLanded.includes('/docs/') &&
        (await page.waitForSelector('.portal-nav', { timeout: 8_000 }).then(() => true).catch(() => false))

      await page.goto(`${docsBaseUrl}`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.locator('.VPNavBarMenu a:has-text("Sandcastle")').first().click()
      await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
      const scLanded = page.url()
      const scOk =
        /\/sandcastle(?:\.html)?(?:[?#]|$)/.test(scLanded) &&
        (await page.waitForSelector('#sandcastle-root', { timeout: 10_000 }).then(() => true).catch(() => false))

      const errors = []
      if (!logoOk) errors.push(`Logo click landed at ${logoLanded} (expected portal home)`)
      if (!scOk) errors.push(`Sandcastle nav click landed at ${scLanded} (expected sandcastle.html)`)
      return {
        status: errors.length === 0 ? 'PASS' : 'FAIL',
        reason: errors.length === 0 ? `logo -> ${logoLanded}; sandcastle -> ${scLanded}` : errors.join('; '),
        ownErrors: errors,
      }
    })

    // 4. 本地搜索 + 深浅色切换 + 移动端菜单
    await runCase(reporter, suite, 'search-darkmode-and-mobile-menu', async () => {
      monitor.clear()
      await page.goto(`${docsBaseUrl}`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })

      // 搜索 Viewer
      await page.locator('#local-search button').first().click()
      const searchInput = page.locator('.VPLocalSearchBox input, input[type="search"]').first()
      await searchInput.waitFor({ timeout: 8_000 })
      await searchInput.fill('Viewer')
      await page.waitForTimeout(400)
      const resultCount = await page.locator('.VPLocalSearchBox .result, .VPLocalSearchBox a[class*="result"]').count()
      await page.keyboard.press('Escape')

      // 深浅色切换
      const darkBefore = await page.evaluate(() => document.documentElement.classList.contains('dark'))
      await page.locator('.VPNavBarAppearance .VPSwitchAppearance').first().click()
      await page.waitForTimeout(150)
      const darkAfter = await page.evaluate(() => document.documentElement.classList.contains('dark'))

      // 移动端视口汉堡菜单
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(150)
      const hamburger = page.locator('.VPNavBarHamburger').first()
      let mobileMenuOk = false
      if (await hamburger.isVisible()) {
        await hamburger.click()
        await page.waitForTimeout(150)
        mobileMenuOk = await page.locator('.VPNavScreen').isVisible().catch(() => false)
      }
      await page.setViewportSize({ width: 1280, height: 800 })

      const errors = [...monitor.ownErrors]
      if (resultCount === 0) errors.push('Local search returned 0 results for "Viewer"')
      if (darkBefore === darkAfter) errors.push('Appearance switch did not toggle html.dark')
      if (!mobileMenuOk) errors.push('Mobile hamburger menu did not open .VPNavScreen')

      return {
        status: errors.length === 0 ? 'PASS' : 'FAIL',
        reason: errors.length === 0 ? `search=${resultCount} results, dark=${darkBefore}->${darkAfter}, mobileMenu=ok` : errors.join('; '),
        ownErrors: errors,
      }
    })

    // 5. 清点构建产物中未挂 sidebar 的页面（信息性检查）
    await runCase(reporter, suite, 'audit-unlisted-sidebar-pages', async () => {
      await page.goto(`${docsBaseUrl}guide/getting-started`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      const sidebarRoutes = await page.evaluate(() => {
        return [...document.querySelectorAll('.VPSidebar a[href]')]
          .map((a) => {
            const u = new URL(a.getAttribute('href'), window.location.href)
            return u.pathname.replace(/^\/docs\//, '').replace(/^\//, '').replace(/\/$/, '')
          })
          .filter(Boolean)
      })
      const sidebarSet = new Set(sidebarRoutes)
      const unlisted = routes.filter((r) => r && !sidebarSet.has(r))
      return {
        status: 'PASS',
        reason: `${unlisted.length} pages built without sidebar link: ${unlisted.join(', ')}`,
        details: { unlisted, sidebarCount: sidebarSet.size, totalRoutes: routes.length },
      }
    })

    monitor.dispose()
  } finally {
    await ctx.close()
  }
}
