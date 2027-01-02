import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const PROJECT_ROOT = resolve(import.meta.dirname, '..', '..', '..')
export const DEFAULT_LIVE_URL = 'https://tellux.cyanfish.site'
export const CESIUM_ION_STORAGE_KEY = 'tellux:cesium-ion-token'
export const LOCALE_STORAGE_KEY = 'tellux.locale'

/**
 * 解析 CLI 参数（--key=value 或 --flag）。
 */
export function parseArgs(argv = process.argv.slice(2)) {
  const args = {}
  for (const token of argv) {
    if (!token.startsWith('--')) continue
    const eq = token.indexOf('=')
    if (eq === -1) {
      args[token.slice(2)] = true
    } else {
      args[token.slice(2, eq)] = token.slice(eq + 1)
    }
  }
  return {
    target: String(args.target ?? 'local'), // local | live | dev
    suite: String(args.suite ?? 'all'), // all | portal | docs | sandcastle | dev-cross-links
    mode: String(args.mode ?? 'full'), // smoke | full
    token: String(args.token ?? 'both'), // none | env | both
    baseUrl: args['base-url'] ? String(args['base-url']).replace(/\/$/, '') : '',
    example: args.example ? String(args.example) : '',
    headed: Boolean(args.headed),
    timeoutMs: Number(args['timeout-ms'] ?? 45_000),
  }
}

/**
 * 从项目根 .env 解析指定键（仅内存读取，绝不打印值）。
 */
export function loadDotEnvKeys(keys, envPath = resolve(PROJECT_ROOT, '.env')) {
  const result = {}
  if (!existsSync(envPath)) return result
  const raw = readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '')
  const wanted = new Set(keys)
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq === -1) continue
    const key = trimmed.slice(0, eq).trim()
    if (!wanted.has(key)) continue
    let val = trimmed.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (val) result[key] = val
  }
  return result
}

/**
 * 读取测试用 Cesium Ion token：优先环境变量 E2E_CESIUM_ION_TOKEN，
 * 其次 .env 中的 VITE_CESIUM_ION_TOKEN。返回 { token, source }（不打印值）。
 */
export function resolveTestCesiumIonToken() {
  const fromEnv = process.env.E2E_CESIUM_ION_TOKEN?.trim()
  if (fromEnv) return { token: fromEnv, source: 'env:E2E_CESIUM_ION_TOKEN' }
  const dotEnv = loadDotEnvKeys(['VITE_CESIUM_ION_TOKEN'])
  const fromFile = dotEnv.VITE_CESIUM_ION_TOKEN?.trim()
  if (fromFile) return { token: fromFile, source: '.env:VITE_CESIUM_ION_TOKEN' }
  return { token: '', source: 'missing' }
}

/**
 * 对 URL 中的敏感 query 参数打码，避免写入报告或控制台。
 */
export function redactUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^(?:tk|token|access_token|api[_-]?key|key|signature|sig)$/i.test(key)) {
        parsed.searchParams.set(key, '***')
      }
    }
    return parsed.toString()
  } catch {
    return String(rawUrl).replace(
      /([?&](?:tk|token|access_token|api[_-]?key|key)=)[^&#]*/gi,
      '$1***'
    )
  }
}

/**
 * 对任意文本中的 token 字符串做脱敏。
 */
export function redactSecret(text, secret) {
  const s = String(text ?? '')
  if (!secret || secret.length < 8) return s
  return s.split(secret).join('***TOKEN***')
}
