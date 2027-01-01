import type { SpringControlOptions } from '../SpringControl'

/**
 * 挂件可见性门面（`viewer.widgets.timeline` / `viewer.widgets.debugPanel`）。
 *
 * 读写 `show` 可在运行时动态开关挂件；首次开启时按需创建挂载。
 *
 * Widget visibility facade (`viewer.widgets.timeline` / `viewer.widgets.debugPanel`).
 *
 * Reading/writing `show` toggles the widget at runtime; enabling for the first
 * time mounts it on demand.
 */
export interface WidgetVisibilityFacade {
  /** 挂件当前是否显示。Whether the widget is currently shown. */
  show: boolean
}

/**
 * Viewer 调试设置面板的 UI 配置。
 *
 * 画面、环境、渲染器与时钟初值不再重复放入调试面板，请写入对应领域配置
 * （`scene.environment` / `effects` / `renderer` / `clock`）。
 *
 * UI-only options for the Viewer debug settings panel.
 *
 * Initial scene, environment, renderer, and clock values belong in their
 * respective domains (`scene.environment` / `effects` / `renderer` / `clock`)
 * rather than duplicated here.
 */
export interface DebugSettingsPanelOptions {
  /** 是否显示 FPS，默认 `true`。Whether to show FPS. Defaults to `true`. */
  showFps?: boolean
}

/**
 * Viewer 时间条控件配置。
 *
 * Timeline widget options for a Viewer.
 */
export interface TimelineOptions {
  /**
   * 时间条起始时间。默认使用当前时钟所在本地日期的 00:00。
   *
   * Timeline start time. Defaults to 00:00 local time on the current clock date.
   */
  startTime?: Date | string | number
  /**
   * 时间条结束时间。默认动态日范围使用下一本地日期的 00:00；显式提供起始时间时，默认使用其后 24 小时。
   *
   * Timeline end time. Dynamic day ranges default to 00:00 on the next local
   * date; with an explicit start time, defaults to 24 hours after it.
   */
  endTime?: Date | string | number
  /**
   * 是否将播放态下的 `clock.multiplier` 联动到 `scene.clouds.speed`，默认 `false`。
   *
   * 开启后：播放时为当前基准云速 × 倍率（倍率上限 `60`），暂停时为 `0`；
   * 面板或应用改写 `scene.clouds.speed` 会更新基准；销毁时恢复基准云速。
   *
   * Whether to link play-state `clock.multiplier` to `scene.clouds.speed`.
   * Defaults to `false`.
   *
   * When enabled: playing uses the current base cloud speed × multiplier
   * (capped at `60`), paused uses `0`. External writes to `scene.clouds.speed`
   * update the base; dispose restores it.
   */
  linkCloudSpeed?: boolean
  /**
   * 时间条跳转过渡弹簧配置，默认启用。
   *
   * 设为 `false` 可关闭平滑过渡；设为对象可调整弹簧参数。
   *
   * Spring configuration for timeline time jumps. Enabled by default.
   *
   * Set to `false` to disable smoothing, or pass an object to tune the spring.
   */
  spring?: boolean | SpringControlOptions
}

/**
 * Viewer 内置控件配置。
 *
 * Built-in Viewer widget options.
 */
export interface ViewerWidgetOptions {
  /**
   * 是否挂载内置调试设置面板，默认 `false`。
   *
   * 传入布尔值仅表达初始可见性，首次开启时按需创建；传入对象时保留纯 UI 配置
   * （并与当前页面缓存的 UI 状态合并）。
   *
   * Whether to mount the built-in debug settings panel. Defaults to `false`.
   *
   * A boolean expresses initial visibility (mounted on demand when first
   * enabled). Passing an object supplies UI-only panel options.
   */
  debugPanel?: boolean | DebugSettingsPanelOptions
  /**
   * 是否挂载内置时间条，默认 `false`。
   *
   * 传入布尔值仅表达初始可见性，首次开启时按需创建；传入对象时可配置显示范围与交互。
   * 时钟初始状态通过 `ViewerOptions.clock` 配置；云速联动需显式设置 `linkCloudSpeed: true`。
   *
   * Whether to mount the built-in timeline. Defaults to `false`.
   *
   * A boolean expresses initial visibility (mounted on demand when first
   * enabled). Passing an object configures range and interaction. Clock state
   * belongs in `ViewerOptions.clock`. Cloud-speed linking requires
   * `linkCloudSpeed: true`.
   */
  timeline?: boolean | TimelineOptions
}
