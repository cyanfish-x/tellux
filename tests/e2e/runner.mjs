#!/usr/bin/env node
import { launchBrowser, probeBrowserCapabilities } from './helpers/browser.mjs'
import { DEFAULT_LIVE_URL, parseArgs, resolveTestCesiumIonToken } from './helpers/env.mjs'
import { E2EReporter } from './helpers/report.mjs'
import { startDevServers, startPreviewServer } from './helpers/server.mjs'
import { runDevCrossLinksSuite } from './specs/dev-cross-links.spec.mjs'
import { runDocsSuite } from './specs/docs.spec.mjs'
import { runPortalSuite } from './specs/portal.spec.mjs'
import { runSandcastleSuite } from './specs/sandcastle.spec.mjs'

async function main() {
  const args = parseArgs()
  const { token: cesiumIonToken, source: tokenSource } = resolveTestCesiumIonToken()

  let server = null
  let origin = ''
  let docsOrigin = ''
  const isDev = args.target === 'dev'

  if (args.target === 'local') {
    console.log('[e2e] Starting local preview server (examples/dist)...')
    server = await startPreviewServer()
    origin = server.origin
    docsOrigin = server.docsOrigin
  } else if (args.target === 'dev') {
    console.log('[e2e] Starting local dev servers (examples + docs)...')
    server = await startDevServers()
    origin = server.origin
    docsOrigin = server.docsOrigin
  } else if (args.target === 'live') {
    origin = args.baseUrl || DEFAULT_LIVE_URL
    docsOrigin = origin
    console.log(`[e2e] Targeting live site: ${origin}`)
  } else {
    throw new Error(`Unknown --target=${args.target} (expected local | live | dev)`)
  }

  let browserBundle = null
  try {
    browserBundle = await launchBrowser({ headed: args.headed })
    const capabilities = await probeBrowserCapabilities(browserBundle.browser, origin)
    console.log(
      `[e2e] Browser: ${browserBundle.channel} | WebGL2=${capabilities.webgl2} (${capabilities.webglRenderer}) | WebGPU=${capabilities.webgpu} | Token=${tokenSource}`
    )

    const reporter = new E2EReporter({
      target: args.target,
      mode: args.mode,
      tokenMode: args.token,
      origin,
      docsOrigin,
      browserChannel: browserBundle.channel,
      capabilities,
    })
    await reporter.init()

    const suiteArg = args.suite
    const shouldRun = (name) =>
      suiteArg === 'all' || suiteArg.split(',').map((s) => s.trim()).includes(name)

    if (isDev) {
      await runDevCrossLinksSuite({
        browser: browserBundle.browser,
        reporter,
        origin,
        docsOrigin,
        timeoutMs: args.timeoutMs,
      })
    } else {
      if (shouldRun('portal')) {
        await runPortalSuite({
          browser: browserBundle.browser,
          reporter,
          origin,
          docsOrigin,
          timeoutMs: args.timeoutMs,
          isDev,
        })
      }
      if (shouldRun('docs')) {
        await runDocsSuite({
          browser: browserBundle.browser,
          reporter,
          origin,
          docsOrigin,
          mode: args.mode,
          timeoutMs: args.timeoutMs,
        })
      }
      if (shouldRun('sandcastle')) {
        await runSandcastleSuite({
          browser: browserBundle.browser,
          reporter,
          origin,
          docsOrigin,
          mode: args.mode,
          tokenMode: args.token,
          cesiumIonToken,
          exampleFilter: args.example,
          capabilities,
          timeoutMs: args.timeoutMs,
          isDev,
        })
      }
    }

    const { data } = await reporter.flush()
    if (data.counts.FAIL > 0) {
      process.exitCode = 1
    }
  } finally {
    if (browserBundle?.browser) await browserBundle.browser.close().catch(() => {})
    if (server) await server.close().catch(() => {})
  }
}

main().catch((err) => {
  console.error('[e2e] Fatal error:', err)
  process.exit(1)
})
