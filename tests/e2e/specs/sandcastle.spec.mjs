import {
  EXAMPLE_EXPECTATIONS,
  SMOKE_SANDCASTLE_IDS,
  STANDALONE_SAMPLE_IDS,
} from '../example-expectations.mjs'
import { attachPageMonitor, createMonitoredContext } from '../helpers/browser.mjs'
import { probeCanvasVisual, probeLevaStyling, waitForSandcastleFrame, waitForSandcastleReady } from '../helpers/probes.mjs'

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

async function discoverSandcastleIds(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.sandcastle-gallery__list [data-example-id], .sandcastle-gallery__list button, .sandcastle-gallery__list a')]
    const ids = []
    for (const el of cards) {
      const id = el.getAttribute('data-example-id')
      if (id) ids.push(id)
    }
    return [...new Set(ids)]
  })
}

async function runSingleSandcastleExample({
  ctx,
  origin,
  secretToken,
  reporter,
  suite,
  id,
  hasToken,
  tokenLabel,
  capabilities,
  timeoutMs,
}) {
  const exp = EXAMPLE_EXPECTATIONS[id] ?? {}
  if (exp.requiresWebGPU && !capabilities.webgpu) {
    reporter.record({
      suite,
      name: `[${tokenLabel}] example:${id}`,
      status: 'ENV_BLOCKED',
      durationMs: 0,
      reason: `WebGPU adapter unavailable in this headless browser (${exp.note ?? ''})`,
    })
    return
  }

  const started = Date.now()
  const page = await ctx.newPage()
  const monitor = attachPageMonitor(page, { origin, secretToken })
  try {
    await page.goto(`${origin}/sandcastle.html?example=${encodeURIComponent(id)}`, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })
    const frame = await waitForSandcastleFrame(page, timeoutMs)
    const ready = await waitForSandcastleReady(page, frame, { timeoutMs, expectViewer: true })

    await page.waitForTimeout(1500)
    const visual = ready.ok ? await probeCanvasVisual(frame, page, 'canvas') : { found: false, nonBlank: false }
    const leva = exp.expectsLeva ? await probeLevaStyling(frame) : { present: false, styled: true }

    const ownErrors = [...monitor.ownErrors]
    const externalIssues = [...monitor.externalIssues]

    // 从 Sandcastle 父页控制台面板读取 sandbox-error 信息（避免 iframe 内 catch 后没抛 pageerror）
    const sandboxErrorLogs = await page
      .evaluate(() => {
        return [...document.querySelectorAll('.sandcastle-console__line--error, [data-level="error"]')]
          .map((el) => el.textContent?.trim() ?? '')
          .filter(Boolean)
          .slice(0, 5)
      })
      .catch(() => [])

    for (const log of sandboxErrorLogs) {
      if (
        /api\.cesium\.com|assets\.ion\.cesium\.com|tile\.googleapis\.com|arcgisonline\.com|401|403|token/i.test(log) &&
        !/ReferenceError|SyntaxError|TypeError|is not defined/i.test(log)
      ) {
        externalIssues.push(`sandbox-console: ${log.slice(0, 260)}`)
      } else {
        ownErrors.push(`sandbox-console: ${log.slice(0, 400)}`)
      }
    }

    if (!ready.ok) {
      ownErrors.push(
        `Viewer did not initialize within ${timeoutMs}ms` +
          (ready.consoleErrorText ? ` (last error: ${ready.consoleErrorText.slice(0, 200)})` : '')
      )
    }
    if (exp.expectsLeva && leva.present && !leva.styled) {
      ownErrors.push(`Leva panel present but styling missing: ${JSON.stringify(leva)}`)
    }

    // 区分“自身阻断错误” vs “无 token / 外部数据受限导致的空白画面”
    let status = 'PASS'
    let reason = `canvas ${visual.width ?? 0}x${visual.height ?? 0} std=${visual.stats?.std ?? 'n/a'}`
    if (ownErrors.length > 0) {
      status = 'FAIL'
      reason = ownErrors[0].slice(0, 220)
    } else if (!visual.nonBlank) {
      if (exp.requiresIonToken && !hasToken) {
        status = 'ENV_BLOCKED'
        reason = 'blank canvas without Cesium Ion token (expected degradation)'
      } else if (exp.requiresExternalData && externalIssues.length > 0) {
        status = 'ENV_BLOCKED'
        reason = `blank canvas with external data error (${externalIssues[0].slice(0, 120)})`
      } else {
        status = 'FAIL'
        reason = `canvas looks blank: ${JSON.stringify(visual)}`
      }
    } else if (exp.requiresIonToken && !hasToken) {
      reason += ' (degraded mode without Ion token)'
    } else if (externalIssues.length > 0) {
      reason += ` (${externalIssues.length} external warnings)`
    }

    const screenshot = status === 'FAIL'
      ? await reporter.captureFailureScreenshot(page, `sc-${tokenLabel}-${id}`)
      : undefined

    reporter.record({
      suite,
      name: `[${tokenLabel}] example:${id}`,
      status,
      durationMs: Date.now() - started,
      reason,
      ownErrors,
      externalIssues: externalIssues.slice(0, 8),
      details: { ready: ready.state, visual, leva },
      screenshot,
    })
  } catch (err) {
    const screenshot = await reporter.captureFailureScreenshot(page, `sc-${tokenLabel}-${id}-throw`)
    reporter.record({
      suite,
      name: `[${tokenLabel}] example:${id}`,
      status: 'FAIL',
      durationMs: Date.now() - started,
      reason: err?.message ?? String(err),
      ownErrors: [err?.stack ?? String(err)],
      screenshot,
    })
  } finally {
    monitor.dispose()
    await page.close().catch(() => {})
  }
}

export async function runSandcastleSuite({
  browser,
  reporter,
  origin,
  docsOrigin,
  mode,
  tokenMode,
  cesiumIonToken,
  exampleFilter,
  capabilities,
  timeoutMs,
  isDev = false,
}) {
  const suite = 'sandcastle'
  const tokenRuns = []
  if (tokenMode === 'none' || tokenMode === 'both') {
    tokenRuns.push({ label: 'no-token', token: '' })
  }
  if (tokenMode === 'env' || tokenMode === 'both') {
    if (cesiumIonToken) {
      tokenRuns.push({ label: 'with-token', token: cesiumIonToken })
    } else {
      reporter.record({
        suite,
        name: '[with-token] suite-precondition',
        status: 'ENV_BLOCKED',
        durationMs: 0,
        reason: 'No Cesium Ion token found in E2E_CESIUM_ION_TOKEN or .env (VITE_CESIUM_ION_TOKEN)',
      })
    }
  }

  for (const run of tokenRuns) {
    const hasToken = Boolean(run.token)
    const ctx = await createMonitoredContext(browser, {
      origin,
      locale: 'zh',
      cesiumIonToken: run.token,
      viewport: { width: 1280, height: 800 },
    })

    try {
      const page = await ctx.newPage()
      const monitor = attachPageMonitor(page, { origin, secretToken: run.token })

      // 壳层、编辑/Run/Error 闭环、实验页隔离仅在首轮执行，避免重复耗时
      if (run === tokenRuns[0] && !exampleFilter) {
        await runCase(reporter, suite, `[${run.label}] shell-search-i18n-links`, async () => {
          monitor.clear()
          await page.goto(`${origin}/sandcastle.html`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
          await page.waitForSelector('.sandcastle-gallery__list', { state: 'attached', timeout: 15_000 })
          await page.waitForSelector('.monaco-editor', { state: 'attached', timeout: 25_000 })

          // 刚进入页面且未点击外部前，验证无 token 时 Ion 设置面板是否自动打开
          const settingsOpen = await page
            .evaluate(() => document.querySelector('.example-settings')?.classList.contains('is-open') ?? false)
            .catch(() => false)

          const examplesBtn = page.locator('.sandcastle-rail__button[data-view="examples"]').first()
          if (await examplesBtn.isVisible().catch(() => false)) {
            await examplesBtn.click()
            await page.waitForTimeout(200)
          }

          const totalCards = await discoverSandcastleIds(page)
          const docsHref = await page.locator('a[data-action="open-docs"]').getAttribute('href')
          const standaloneHref = await page.locator('a[data-action="standalone"]').getAttribute('href')

          // 搜索过滤
          await page.fill('.sandcastle-search', 'terrain')
          await page.waitForTimeout(200)
          const filteredCount = (await discoverSandcastleIds(page)).length
          await page.fill('.sandcastle-search', '')
          await page.waitForTimeout(200)

          // 语言切换（不报错且保持卡片数量）
          const enBtn = page.locator('[data-lang-toggle] button:has-text("EN"), [data-lang-toggle] [data-locale="en"]').first()
          if (await enBtn.isVisible().catch(() => false)) {
            await enBtn.click()
            await page.waitForTimeout(150)
          }
          const zhBtn = page.locator('[data-lang-toggle] button:has-text("中文"), [data-lang-toggle] [data-locale="zh"]').first()
          if (await zhBtn.isVisible().catch(() => false)) {
            await zhBtn.click()
            await page.waitForTimeout(150)
          }

          const errors = [...monitor.ownErrors]
          if (totalCards.length < 15) errors.push(`Expected >=15 examples in gallery, got ${totalCards.length}`)
          if (filteredCount === 0 || filteredCount >= totalCards.length) {
            errors.push(`Search filter for "terrain" unexpected: ${filteredCount}/${totalCards.length}`)
          }
          if (!docsHref || !standaloneHref) errors.push(`Missing action hrefs: docs=${docsHref} standalone=${standaloneHref}`)
          if (!hasToken && !settingsOpen) {
            errors.push('Expected Cesium Ion settings panel to auto-open when token is missing')
          }

          const screenshot = errors.length > 0 ? await reporter.captureFailureScreenshot(page, 'sc-shell') : undefined
          return {
            status: errors.length === 0 ? 'PASS' : 'FAIL',
            reason: errors.length === 0 ? `cards=${totalCards.length} search(terrain)=${filteredCount} settingsOpen=${settingsOpen}` : errors[0],
            ownErrors: errors,
            details: { totalCards, docsHref, standaloneHref, settingsOpen },
            screenshot,
          }
        })

        // 编辑代码 → Run → 收到日志 & 错误回传通道闭环
        await runCase(reporter, suite, `[${run.label}] edit-run-and-error-bridge`, async () => {
          monitor.clear()
          await page.goto(`${origin}/sandcastle.html?example=basic`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
          await page.waitForSelector('.monaco-editor', { timeout: 25_000 })
          await waitForSandcastleFrame(page, timeoutMs)

          // 切到代码视图（如果当前是案例侧栏）
          const codeRail = page.locator('.sandcastle-rail__button[data-view="code"]').first()
          if (await codeRail.isVisible().catch(() => false)) {
            await codeRail.click()
            await page.waitForTimeout(200)
          }

          // 通过 Monaco 编辑器聚焦并追加标记日志
          const editorEl = page.locator('.monaco-editor .view-lines').first()
          await editorEl.click({ timeout: 10_000 })
          await page.keyboard.press('Control+End')
          await page.keyboard.type('\nconsole.log("[E2E_RUN_MARKER]");', { delay: 5 })
          await page.locator('button[data-action="run"]').first().click()

          const gotLog = await page
            .waitForFunction(() => document.body.innerText.includes('[E2E_RUN_MARKER]'), null, { timeout: 25_000 })
            .then(() => true)
            .catch(() => false)

          // 再追加抛错代码，验证错误通道能捕获并展示
          await editorEl.click({ timeout: 10_000 })
          await page.keyboard.press('Control+End')
          await page.keyboard.type('\nthrow new Error("[E2E_ERR_MARKER]");', { delay: 5 })
          await page.locator('button[data-action="run"]').first().click()

          const gotErr = await page
            .waitForFunction(() => document.body.innerText.includes('[E2E_ERR_MARKER]'), null, { timeout: 25_000 })
            .then(() => true)
            .catch(() => false)

          const ok = gotLog && gotErr
          const screenshot = !ok ? await reporter.captureFailureScreenshot(page, 'sc-edit-run') : undefined
          return {
            status: ok ? 'PASS' : 'FAIL',
            reason: ok ? 'edit -> Run log bridge and error bridge both verified' : `gotLog=${gotLog} gotErr=${gotErr}`,
            ownErrors: ok ? [] : [`Sandcastle Run bridge failed: gotLog=${gotLog} gotErr=${gotErr}`],
            screenshot,
          }
        })

        // 生产态实验页隔离检查
        if (!isDev) {
          await runCase(reporter, suite, 'prod-experimental-examples-isolated', async () => {
            await page.goto(`${origin}/sandcastle.html?example=rendering-stages`, {
              waitUntil: 'domcontentloaded',
              timeout: timeoutMs,
            })
            await page.waitForSelector('.sandcastle-gallery__list', { state: 'attached', timeout: 15_000 })
            const ids = await discoverSandcastleIds(page)
            const hasExp = ids.includes('rendering-stages')

            const directRes = await fetch(`${origin}/rendering-stages.html`)
            const directBody = directRes.ok ? await directRes.text() : ''
            const leakedExpPage =
              directRes.ok &&
              directBody.includes('rendering-stages') &&
              !directBody.includes('id="portal-globe-viewer"')

            const errors = []
            if (hasExp) errors.push('Experimental example "rendering-stages" appeared in production Sandcastle list')
            if (leakedExpPage) errors.push('Experimental page /rendering-stages.html was served directly in production')
            return {
              status: errors.length === 0 ? 'PASS' : 'FAIL',
              reason: errors.length === 0 ? 'experimental pages omitted from prod list and direct HTML' : errors.join('; '),
              ownErrors: errors,
            }
          })
        }
      }

      // 动态枚举全部 Sandcastle 示例 ID
      await page.goto(`${origin}/sandcastle.html`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
      await page.waitForSelector('.sandcastle-gallery__list', { timeout: 15_000 })
      const allIds = await discoverSandcastleIds(page)

      let targetIds
      if (exampleFilter) {
        targetIds = exampleFilter.split(',').map((s) => s.trim()).filter(Boolean)
      } else if (mode === 'smoke') {
        targetIds = SMOKE_SANDCASTLE_IDS.filter((id) => allIds.includes(id))
      } else if (!hasToken && tokenRuns.length > 1) {
        // 双轮模式下，no-token 轮只验无需 token 的示例 + 1 个 Ion 降级代表（terrain），
        // 完整 Ion 矩阵放在 with-token 轮跑，既覆盖降级又不浪费时间。
        targetIds = allIds.filter((id) => !EXAMPLE_EXPECTATIONS[id]?.requiresIonToken || id === 'terrain')
      } else {
        targetIds = allIds
      }

      for (const id of targetIds) {
        await runSingleSandcastleExample({
          ctx,
          origin,
          secretToken: run.token,
          reporter,
          suite,
          id,
          hasToken,
          tokenLabel: run.label,
          capabilities,
          timeoutMs,
        })
      }

      // 独立示例页抽样（末轮且未过滤单示例时执行，每个示例独立 page 防串扰）
      if (run === tokenRuns[tokenRuns.length - 1] && !exampleFilter) {
        for (const rel of STANDALONE_SAMPLE_IDS) {
          const started = Date.now()
          const sPage = await ctx.newPage()
          const sMonitor = attachPageMonitor(sPage, { origin, secretToken: run.token })
          try {
            await sPage.goto(`${origin}/${rel}.html`, { waitUntil: 'domcontentloaded', timeout: timeoutMs })
            await sPage.waitForFunction(() => Boolean(window.viewer) || Boolean(document.querySelector('canvas')), null, {
              timeout: timeoutMs,
            })
            await sPage.waitForTimeout(1500)
            const visual = await probeCanvasVisual(sPage.mainFrame(), sPage, 'canvas')
            const ownErrors = [...sMonitor.ownErrors]
            const isIon = rel === 'terrain'
            let status = 'PASS'
            let reason = `canvas ${visual.width}x${visual.height} std=${visual.stats?.std ?? 'n/a'}`
            if (ownErrors.length > 0) {
              status = 'FAIL'
              reason = ownErrors[0].slice(0, 220)
            } else if (!visual.nonBlank) {
              if (isIon && !hasToken) {
                status = 'ENV_BLOCKED'
                reason = 'blank canvas without Ion token'
              } else if (rel === 'water-area' && sMonitor.externalIssues.length > 0) {
                status = 'ENV_BLOCKED'
                reason = `blank canvas with external data issue`
              } else {
                status = 'FAIL'
                reason = `canvas looks blank: ${JSON.stringify(visual)}`
              }
            }
            const screenshot = status === 'FAIL' ? await reporter.captureFailureScreenshot(sPage, `standalone-${rel.replace('/', '-')}`) : undefined
            reporter.record({
              suite,
              name: `[${run.label}] standalone:${rel}`,
              status,
              durationMs: Date.now() - started,
              reason,
              ownErrors,
              externalIssues: sMonitor.externalIssues.slice(0, 6),
              screenshot,
            })
          } catch (err) {
            reporter.record({
              suite,
              name: `[${run.label}] standalone:${rel}`,
              status: 'FAIL',
              durationMs: Date.now() - started,
              reason: err?.message ?? String(err),
              ownErrors: [err?.stack ?? String(err)],
            })
          } finally {
            sMonitor.dispose()
            await sPage.close().catch(() => {})
          }
        }
      }

      monitor.dispose()
    } finally {
      await ctx.close()
    }
  }
}
