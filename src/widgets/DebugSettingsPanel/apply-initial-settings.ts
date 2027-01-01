import type { Viewer } from '../../Viewer'
import type { DebugSettingsPanelOptions } from './types'

/**
 * 调试面板不再携带重复的业务初值（画面 / 环境 / 渲染器 / 时钟初值均归属各自领域）。
 * 保留此函数以维持模块导出兼容性，内部不写入任何旧业务字段。
 */
export function applyInitialDebugSettings(
  _viewer: Viewer,
  _settings: DebugSettingsPanelOptions
) {
  // No-op: business initial values are no longer duplicated in DebugSettingsPanelOptions.
}
