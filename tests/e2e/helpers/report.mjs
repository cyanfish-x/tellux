import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PROJECT_ROOT } from './env.mjs'

/**
 * 结果状态枚举：
 * - PASS: 真实断言通过
 * - FAIL: 本站代码/资源/链接/注入/渲染回归，阻断发版
 * - ENV_BLOCKED: 受外部网络、token 缺失、无 WebGPU 或远端限流阻塞（不算通过，需单独审阅）
 * - SKIPPED: 有意按范围跳过（例如生产态跳过实验页）
 */
export class E2EReporter {
  constructor({ target, mode, tokenMode, origin, docsOrigin, browserChannel, capabilities }) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    this.runId = `${stamp}-${target}-${mode}`
    this.outDir = resolve(PROJECT_ROOT, 'artifacts', 'e2e', this.runId)
    this.meta = {
      runId: this.runId,
      target,
      mode,
      tokenMode,
      origin,
      docsOrigin,
      browserChannel,
      capabilities,
      startedAt: new Date().toISOString(),
    }
    this.results = []
    this.screenshotCount = 0
  }

  async init() {
    await mkdir(this.outDir, { recursive: true })
  }

  async captureFailureScreenshot(page, name) {
    if (!page || this.screenshotCount >= 30) return null
    try {
      const safeName = name.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 80)
      const file = resolve(this.outDir, `fail-${++this.screenshotCount}-${safeName}.png`)
      await page.screenshot({ path: file, fullPage: false, timeout: 10_000 })
      return file
    } catch {
      return null
    }
  }

  record(entry) {
    const normalized = {
      suite: entry.suite,
      name: entry.name,
      status: entry.status, // PASS | FAIL | ENV_BLOCKED | SKIPPED
      durationMs: entry.durationMs ?? 0,
      reason: entry.reason ?? '',
      ownErrors: entry.ownErrors ?? [],
      externalIssues: entry.externalIssues ?? [],
      details: entry.details ?? undefined,
      screenshot: entry.screenshot ?? undefined,
    }
    this.results.push(normalized)
    const icon =
      normalized.status === 'PASS'
        ? '[PASS]'
        : normalized.status === 'FAIL'
          ? '[FAIL]'
          : normalized.status === 'ENV_BLOCKED'
            ? '[ENV ]'
            : '[SKIP]'
    const suffix = normalized.reason ? ` — ${normalized.reason}` : ''
    console.log(`${icon} ${normalized.suite} :: ${normalized.name} (${normalized.durationMs}ms)${suffix}`)
    if (normalized.status === 'FAIL' && normalized.ownErrors.length > 0) {
      for (const err of normalized.ownErrors.slice(0, 4)) {
        console.log(`       ↳ ${err.slice(0, 220)}`)
      }
    }
  }

  summary() {
    const counts = { PASS: 0, FAIL: 0, ENV_BLOCKED: 0, SKIPPED: 0 }
    for (const r of this.results) counts[r.status] = (counts[r.status] ?? 0) + 1
    return { ...this.meta, finishedAt: new Date().toISOString(), counts, results: this.results }
  }

  async flush() {
    const data = this.summary()
    const summaryPath = resolve(this.outDir, 'summary.json')
    await writeFile(summaryPath, JSON.stringify(data, null, 2), 'utf8')
    console.log('')
    console.log(
      `=== E2E Summary (${this.meta.target}/${this.meta.mode}/${this.meta.tokenMode}): ` +
        `PASS=${data.counts.PASS} FAIL=${data.counts.FAIL} ` +
        `ENV_BLOCKED=${data.counts.ENV_BLOCKED} SKIPPED=${data.counts.SKIPPED} ===`
    )
    console.log(`Report: ${summaryPath}`)
    return { summaryPath, data }
  }
}
