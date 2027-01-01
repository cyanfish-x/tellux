import type { Viewer } from '../Viewer'
import type {
  DebugSettingsPanelOptions,
  TimelineOptions,
  ViewerWidgetOptions,
  WidgetVisibilityFacade
} from '../types'
import {
  DebugSettingsPanel,
  loadStoredDebugSettings,
  mergeDebugSettings
} from './DebugSettingsPanel'
import { Timeline } from './Timeline'

/**
 * Viewer 挂件管理器（`viewer.widgets`）。
 *
 * 暴露可操作的 `timeline` 与 `debugPanel` 门面，支持通过 `show` 属性在运行时
 * 动态开关，并在首次开启时按需创建挂载。
 *
 * Viewer widget manager (`viewer.widgets`).
 *
 * Exposes actionable `timeline` and `debugPanel` facades supporting dynamic
 * `show` toggling and lazy mounting when first enabled.
 */
export class WidgetManager {
  /** 时间条挂件门面。Timeline widget facade. */
  readonly timeline: WidgetVisibilityFacade
  /** 调试设置面板挂件门面。Debug settings panel widget facade. */
  readonly debugPanel: WidgetVisibilityFacade

  private readonly debugSettingsConfig: DebugSettingsPanelOptions
  private readonly timelineConfig: TimelineOptions
  private debugPanelShow: boolean
  private timelineShow: boolean
  private debugSettingsPanel: DebugSettingsPanel | null = null
  private timelineWidget: Timeline | null = null
  private mounted = false
  private disposed = false

  constructor(private readonly viewer: Viewer, options: ViewerWidgetOptions = {}) {
    this.debugPanelShow = Boolean(options.debugPanel)
    this.timelineShow = Boolean(options.timeline)
    this.debugSettingsConfig = this.resolveDebugPanelOptions(options.debugPanel)
    this.timelineConfig = this.resolveTimelineOptions(options.timeline)

    const manager = this
    this.timeline = {
      get show() {
        return manager.timelineShow
      },
      set show(value: boolean) {
        manager.setTimelineShow(Boolean(value))
      }
    }
    this.debugPanel = {
      get show() {
        return manager.debugPanelShow
      },
      set show(value: boolean) {
        manager.setDebugPanelShow(Boolean(value))
      }
    }
  }

  /**
   * 保留方法供 Viewer 初始化流程调用；D3 起业务初值不再由调试面板重复注入。
   *
   * Retained for Viewer initialization flow; since D3, business initial values
   * are no longer applied from the debug panel.
   */
  applyInitialSettings() {
    // No-op: business initial values belong in their respective domains.
  }

  /**
   * 挂载初始可见的挂件；初始 `show: false` 的挂件延迟至首次开启时按需创建。
   *
   * Mounts initially visible widgets. Widgets starting hidden are created
   * lazily on first enable.
   */
  mount() {
    if (this.disposed) return
    this.mounted = true
    if (this.debugPanelShow && !this.debugSettingsPanel) {
      this.debugSettingsPanel = new DebugSettingsPanel(this.viewer, this.debugSettingsConfig)
    }
    if (this.timelineShow && !this.timelineWidget) {
      this.timelineWidget = new Timeline(this.viewer, this.timelineConfig)
    }
  }

  update(deltaTime: number, time: number) {
    if (this.disposed) return
    this.debugSettingsPanel?.update(deltaTime, time)
    this.timelineWidget?.update(deltaTime)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.mounted = false
    this.debugSettingsPanel?.dispose()
    this.timelineWidget?.dispose()
    this.debugSettingsPanel = null
    this.timelineWidget = null
  }

  private setDebugPanelShow(value: boolean) {
    if (this.debugPanelShow === value) return
    this.debugPanelShow = value
    if (this.disposed || !this.mounted) return
    if (value) {
      if (!this.debugSettingsPanel) {
        this.debugSettingsPanel = new DebugSettingsPanel(this.viewer, this.debugSettingsConfig)
      }
    } else if (this.debugSettingsPanel) {
      this.debugSettingsPanel.dispose()
      this.debugSettingsPanel = null
    }
  }

  private setTimelineShow(value: boolean) {
    if (this.timelineShow === value) return
    this.timelineShow = value
    if (this.disposed || !this.mounted) return
    if (value) {
      if (!this.timelineWidget) {
        this.timelineWidget = new Timeline(this.viewer, this.timelineConfig)
      }
    } else if (this.timelineWidget) {
      this.timelineWidget.dispose()
      this.timelineWidget = null
    }
  }

  private resolveDebugPanelOptions(
    options: ViewerWidgetOptions['debugPanel']
  ): DebugSettingsPanelOptions {
    const storedSettings = loadStoredDebugSettings()
    if (!options || options === true) return storedSettings
    return mergeDebugSettings(options, storedSettings)
  }

  private resolveTimelineOptions(options: ViewerWidgetOptions['timeline']): TimelineOptions {
    if (!options || options === true) return {}
    return options
  }
}
