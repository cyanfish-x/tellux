import type { DebugSettingsPanelOptions } from './types'

const DEBUG_SETTINGS_STORAGE_VERSION = 'v3'

export function loadStoredDebugSettings(): DebugSettingsPanelOptions {
  try {
    const stored = window.localStorage.getItem(getDebugSettingsStorageKey())
    if (!stored) return {}

    const parsed: unknown = JSON.parse(stored)
    if (!isRecord(parsed)) return {}

    return sanitizeStoredDebugSettings(parsed)
  } catch {
    return {}
  }
}

export function saveStoredDebugSettings(settings: DebugSettingsPanelOptions) {
  try {
    window.localStorage.setItem(
      getDebugSettingsStorageKey(),
      JSON.stringify({ showFps: settings.showFps })
    )
  } catch {
    // Ignore storage failures in private browsing or quota-limited contexts.
  }
}

export function mergeDebugSettings(
  base: DebugSettingsPanelOptions,
  overlay: DebugSettingsPanelOptions
): DebugSettingsPanelOptions {
  return {
    showFps: overlay.showFps ?? base.showFps
  }
}

function getDebugSettingsStorageKey() {
  const page = window.location.pathname.replace(/\/$/, '/index.html')
  return `tellux:debug-settings:${page}:${DEBUG_SETTINGS_STORAGE_VERSION}`
}

function sanitizeStoredDebugSettings(
  value: Record<string, unknown>
): DebugSettingsPanelOptions {
  const settings: DebugSettingsPanelOptions = {}
  if (typeof value.showFps === 'boolean') settings.showFps = value.showFps
  return settings
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
