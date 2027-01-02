import { attachPageMonitor, createMonitoredContext } from '../helpers/browser.mjs'
import { waitForSandcastleFrame, waitForSandcastleReady } from '../helpers/probes.mjs'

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

export async function runDevCrossLinksSuite({ browser, reporter, origin, docsOrigin, timeoutMs }) {
  const suite = 'dev-cross-links'
  const ctx = await createMonitoredContext(browser, { origin, locale: 'zh' })
  try {
    const page = await ctx.newPage()
    const monitor = attachPageMonitor(page, { origin })

    // 1. 门户首页 → docs dev 端口互跳
    await runCase(reporter, suite, 'portal-to-docs-dev-port', async () => {
      await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      const href = await page.locator('a[data-docs-link]').first().getAttribute('href')
      await page.locator('a[data-docs-link]').first().click()
      await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
      const landed = page.url()
      const ok = landed.startsWith(docsOrigin) && Boolean(await page.waitForSelector('#VPContent', { timeout: 10_000 }).catch(() => null))
      return {
        status: ok ? 'PASS' : 'FAIL',
        reason: ok ? `${href} -> ${landed}` : `expected ${docsOrigin}, got ${landed}`,
        ownErrors: ok ? [] : [`Dev portal->docs link failed: ${href} -> ${landed}`],
      }
    })

    // 2. docs dev 端口 → examples dev 端口（Logo 与 Sandcastle）
    await runCase(reporter, suite, 'docs-to-examples-dev-port', async () => {
      await page.goto(`${docsOrigin}/`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      const logoHref = await page.locator('.VPNavBarTitle a.title').first().getAttribute('href')
      const scHref = await page.locator('.VPNavBarMenu a:has-text("Sandcastle")').first().getAttribute('href')
      const errors = []
      if (!logoHref?.startsWith(origin)) errors.push(`Dev docs logo href mismatch: ${logoHref} (expected ${origin})`)
      if (!scHref?.startsWith(`${origin}/sandcastle.html`)) errors.push(`Dev docs Sandcastle href mismatch: ${scHref}`)

      const scLink = page.locator('.VPNavBarMenu a:has-text("Sandcastle")').first()
      const scTarget = await scLink.getAttribute('target')
      let landed = ''
      if (scTarget === '_blank') {
        const [popup] = await Promise.all([
          page.context().waitForEvent('page', { timeout: 10_000 }),
          scLink.click(),
        ])
        await popup.waitForURL((u) => u.toString().startsWith(`${origin}/`), { timeout: timeoutMs }).catch(() => {})
        await popup.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
        landed = popup.url()
        await popup.close()
      } else {
        await Promise.all([
          page.waitForURL((u) => u.toString().startsWith(`${origin}/`), { timeout: 10_000 }).catch(() => {}),
          scLink.click(),
        ])
        await page.waitForLoadState('domcontentloaded', { timeout: timeoutMs })
        landed = page.url()
      }
      if (!landed.startsWith(`${origin}/sandcastle.html`)) {
        errors.push(`Dev docs->Sandcastle click landed at ${landed}`)
      }
      return {
        status: errors.length === 0 ? 'PASS' : 'FAIL',
        reason: errors.length === 0 ? `logo=${logoHref} sc=${scHref} (target=${scTarget || '_self'})` : errors.join('; '),
        ownErrors: errors,
      }
    })

    // 3. 开发态下实验页在 Sandcastle 显示且带“实验”角标
    await runCase(reporter, suite, 'dev-experimental-badge-and-run', async () => {
      monitor.clear()
      await page.goto(`${origin}/sandcastle.html?example=rendering-stages`, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      })
      await page.waitForSelector('.sandcastle-gallery__list', { state: 'attached', timeout: 20_000 })
      const examplesBtn = page.locator('.sandcastle-rail__button[data-view="examples"]').first()
      if (await examplesBtn.isVisible().catch(() => false)) {
        await examplesBtn.click()
        await page.waitForTimeout(200)
      }
      const hasBadge = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('.sandcastle-gallery__list [data-example-id="rendering-stages"]')]
        return cards.some((el) => /实验|Experimental/i.test(el.textContent ?? ''))
      })
      const frame = await waitForSandcastleFrame(page, timeoutMs)
      const ready = await waitForSandcastleReady(page, frame, { timeoutMs, expectViewer: true })
      const errors = []
      if (!hasBadge) errors.push('Experimental badge missing on rendering-stages card in dev mode')
      if (!ready.ok) errors.push('rendering-stages did not initialize in dev Sandcastle')
      return {
        status: errors.length === 0 ? 'PASS' : 'FAIL',
        reason: errors.length === 0 ? 'dev experimental card badge & iframe init verified' : errors.join('; '),
        ownErrors: [...errors, ...monitor.ownErrors],
      }
    })

    monitor.dispose()
  } finally {
    await ctx.close()
  }
}
