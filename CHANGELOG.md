# 更新日志

本项目所有重要变更均记录于此文件。
格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，
分类标题使用中文（新功能 / Bug 修复 / 性能优化 / 代码重构 / 文档），
版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

### Bug 修复
- *(tiles)* 天地图地形合成根 tileset 的 `asset.version` 由 `1.1` 改为 `1.0`，与实际的 region/refine 结构一致（#20）

### 代码重构
- *(deps)* 收口 `peerDependencies` 为仅 `three`（`^0.184.0`），将 `3d-tiles-renderer`、`@takram/*`、`postprocessing` 迁入 `dependencies`（保持 Rollup external 不内联打包），并升级 `postprocessing` 至 `^6.39.7`、`three-mesh-bvh` 至 `^0.10.1`、`@mapbox/tiny-sdf` 至 `^2.3.0`；移除冗余的 `@mapbox/vector-tile` / `pbf` 可选 peer 声明
- *(deps)* `3d-tiles-renderer` peer/dev 依赖由 `^0.4.27` 升级到 `^0.5.5`（使用 0.5 的 `downloadQueue.maxJobsPerOrigin`，不再兼容 0.4）（#20）

## [0.4.1] - 2026-12-08

### Bug 修复
- *(examples)* 修复川西一镜到底运镜在云中接力与跳站时的下标错位死循环，并修正预热阶段退出与重播状态复位

## [0.4.0] - 2026-12-08

本版本重点：

- **统一透明合成管线**：不透明地表、实体 OIT、Spark 高斯与大气由同一帧管线编排，透明对象按自身位置参与空气透视，跨地平线不再被天空分支抹除，与地形建筑的遮挡关系正确；1080p 真实混合场景验收 60 FPS 以上。
- **贴地影像昼夜透明度**：影像图层新增 `dayOpacity` / `nightOpacity`，按时钟太阳方向逐像素混合昼夜表现（如白天影像 + 夜光底图）。
- **云资源按需加载**：云专用贴图在大气与云首次同时开启后才异步加载并复用，初始关闭云时不产生贴图请求。
- **示例与站点**：新增川西一镜到底电影运镜示例；实例化马群示例改用 RTC 实例化，修复大坐标下的顶点精度抖动；示例站支持中英文切换，Ion token 改由设置面板统一管理。

### 新功能
- 新增川西一镜到底电影运镜示例
- 合并统一渲染管线重构到 dev
- 渲染实验示例仅在开发服务展示并加实验角标
- 按需加载并复用云专用贴图
- 首页默认视角切换
- 为贴地影像增加 dayOpacity / nightOpacity
- 用设置齿轮管理 Cesium Ion token
- 首页改用自托管 Blue Marble 并补上站点 favicon
- 更新社区作品页面导航和样式，增加语言切换下拉菜单支持
- 新增语言切换下拉菜单并优化导航链接
- 接入统一透明合成并保存功能验收检查点
- 更新数据源配置以支持 Cesium Ion 影像和地形
- 增加生产构建配置和测试用例以支持新的数据源切换逻辑
- 首页增加上游致谢页脚并改为点击播放体积云
- 新增 A2 折射介质与 A3 有效域实验，优化渲染管线
- 更新 Vite 配置以解决 three 包的链接问题

### Bug 修复
- 首页快速开始代码改用 overlays 匹配 0.3 API
- 随站点提供首页瓦片以避开远端响应中断
- 使用RTC修复实例化马群的大坐标精度抖动
- 更新版权信息格式为“Copyright ©”以统一页面风格

### 代码重构
- 案例面板不再单独收集 Ion token
- 完成统一渲染管线架构收尾
- 移除门户指标组件并优化视频播放控制逻辑
- 更新部署流程，移除 GitHub Pages 支持并整合 Cloudflare Pages 直接上传功能
- 将示例私有贴图改为由打包器解析

### 文档
- 补充 0.4.0 发版摘要
- 影像图层章节补充 0.2 layers 改名 overlays 的升级提示
- 补充 0.2 layers 改名 overlays 的版本边界提示
- 修正自定义实例化一节的公开 API 路径为 tellux.applyRTCInstancing
- 保存统一事件生命周期计划与接续上下文

## [0.3.0] - 2026-09-09

本版本重点：

- **稳定公开 API**：收敛为 `overlays` / `tilesets` / `models` / `terrain` / `globe` / `renderer` / `postProcess` / `highlighter` 领域门面与 `LonLat*` 坐标，初始化与运行时同构；0.2 顶层拍平路径已删除，没有兼容层。
- **色调映射**：顶层 `postProcess.toneMappingExposure` 改为 `postProcess.toneMapping.{ enabled, mode, exposure }`，默认仍为 AgX、曝光 `5`，支持多种映射算子。没有兼容 alias。
- **WebGPU 后处理**：接入 Bloom、镜头光晕、时间抗锯齿与星空。
- **场景时钟**：统一 Clock 与 Timeline。
- **局部世界与案例**：大气支持局部 ENU 世界，高斯泼溅、草地等示例同步到新 API。

### Added
- 更新 globe.material 模式为自动
- 局部草地示例接入地球开关、物体级 RTC 与预设视角
- 将地表着色与透明度收到 viewer.globe
- 新增无球局部草地大气示例
- 将色调映射收口为 postProcess.toneMapping
- 移除旧的植被示例，更新 HISM 示例标题和描述
- 更新大气和云控件，添加新设置面板选项
- 更新高斯泼溅案例默认加载为 Cesium ion Redmond，并调整相机视角
- 添加水域外观和光学选项配置
- 将大气 world 到 ECEF 变换收口为 scene 门面
- 为大气增加 setWorldToECEFMatrix，支持局部 ENU 世界
- 体积云随相机高度淡出，避免高空硬切
- 将默认垂直 FOV 调为 50° 并增强相机飞行示例
- 将 Three.js 互操作示例切换为 WebGPU 并启用 TAA
- 新增模型局部光照与 Littlest Tokyo 夜景示例
- 接入跨渲染后端 Bloom 后处理
- 重构场景时钟并统一时间轴控制
- 抽取示例 GIS 数据源配置并支持本地天地图代理
- 完成剩余示例面板迁移到 Leva
- 更新社区展示案例，新增 Google 实景 3D Tiles 第三人称漫游条目
- 增加 Water Area 环境与场景反射
- 接入 WebGPU 镜头光晕后处理
- 接入 WebGPU 高精度速度与时间抗锯齿
- 完善 WebGPU 星空与后处理图基础设施
- 对齐 Water2 双相位水流
- 完善 WebGPU 水域外观渲染
- 新增 WebGPU 水域渲染案例
- 完善 Timeline 时间控制并收口 Clock
- 对齐场景配置同构并接入云外观与镜头光晕参数
- 新增社区案例 gallery 页与首页精选条

### Changed
- 移除构建体积预算相关功能和测试
- 统一可见性开关、数据源形状与实体描边模型
- 补齐运行时同构路径并收敛经纬高采样 API
- 统一 1.0 领域门面并将曝光收进 postProcess
- 落地 1.0 公开契约修正并收口内部实现
- 示例面板迁移至 Leva 并修复 Sandcastle 样式
- 移除 Water Area 场景反射
- 拆分 Sandcastle 专用能力并固化体积预算
- 将 HISM demo 收拢到 examples/hism

### Fixed
- 稳定高斯泼溅缩放拾取锚点
- 修复高斯等无深度内容被大气天空分支覆盖
- 修复时间轴拖动并恢复互操作示例缓动
- 修复稳定 API 回归与示例运行问题
- 修复高斯显示色偏白并记录纹理状态陷阱
- 修复高斯案例数据源与底图纹理翻转
- 修复夜间瓦片受模型环境光影响
- 更新排除的 HTML 文件列表以包含 gallery.html
- 修复无法线点云显示色与光照语义
- 修复 Cesium Ion 点云无法解码和显示
- 收紧实体契约与场景状态边界
- 收紧高频拾取调度与空间筛选
- 收口 Viewer 与模型异步失败生命周期
- 收紧 peer 依赖构建边界
- 隔离 HISM BVH 拾取副作用
- 收口详细高度采样生命周期
- 补全 pickAll 全量拾取语义
- 隔离 Viewer 色调映射颜色状态
- 防止已移除影像图层句柄复活

## [0.2.0] - 2026-07-23

本版本重点：

- **高性能 HISM 渲染**：合入 HISM 实例化渲染能力，修复 RTC 实例化后 CPU 拾取失效，并支持单实例后处理描边高亮。
- **统一拾取与高亮**：收敛为 `pick` / `pickAll` API，支持 Object3D 与 3D Tiles 拾取，落地统一高亮能力。
- **WMTS / 天地图**：支持 WMTS 地图服务渲染，接入天地图影像与地形，含负载均衡，并修复地形坐标系与解压逻辑。
- **WebGPU 影像**：修复 ImageBitmap 二次翻转导致的瓦片错乱。
- **示例与站点体验**：示例站中英文切换、统一 example-panel、Timeline 联动云速，以及首页地球 loading 优化。
- 另支持 `load3dTiles` 的 `errorTarget` 配置，并修复 Entity 被后处理天空遮盖等问题。

### Added
- Timeline 联动云速并优化首页地球 loading
- Symbol 示例增加压测与 leva 风格面板
- 收敛为统一 pick / pickAll 对象拾取 API
- 支持 HISM 单实例后处理描边高亮
- 新增统一高亮与 Object3D 拾取能力
- 天地图负载均衡
- load3dTiles支持errorTarget(屏幕空间误差)配置
- 支持wmts地图服务渲染能力，并添加天地图瓦片渲染案例

### Changed
- 更新示例中的文本翻译为中英文支持
- 抽取统一 example-panel 并替换各示例旧面板

### Fixed
- 补全 TilingScheme.flipY 类型声明
- 修复天地图 swdx 地形瓦片坐标系与解压逻辑
- 修复 WebGPU 影像 ImageBitmap 二次翻转导致的瓦片错乱
- 修复文档构建死链并改进 gh-pages 推送
- 修复示例与 Sandcastle 中天地图与标题相关问题
- 修复 HISM RTC 实例化后 CPU 拾取失效
- 修复Entity会被后处理天空遮盖的bug
- 修复data-source案例控制台报错
- 示例底图全量替换为天地图
- 图源案例服务替换修改
- 修复docs存在死链引用的问题
- 修复发版脚本提交信息不规范导致release脚本报错的bug

## [0.1.8] - 2026-07-04

本版本重点：

- **SymbolEntity 矢量标注**：落地基本渲染与渲染管线，优化文字清晰度，修复锚点遮挡与 Effect 后处理失效。
- **WebGPU 渲染模式**：完成基础瓦片地球渲染案例，接入大气效果与配置参数，修复地形开启时影像层级错乱。
- **Entity 贴地绘制与拾取**：新增贴地线、贴地多边形与点线面矢量绘制，点/线实体增加容差拾取，修复透明实体深度排序乱跳。
- **相机与大坐标**：解禁 pitch 限制可看向天空并增加安全回弹，抽取相机运行时配置（可允许穿地），参考 CesiumRTC 修复程序化植被大坐标精度抖动。
- 另修复色调映射压扁实体颜色、light-source 下地球材质反光、时间条 spring 缓动不跟手等问题，并完成 gh-pages 部署脚本。

### Added
- 实现 SymbolEntity 基本渲染
- 实现贴地多边形功能及案例
- 完成 Entity-gpu 贴地线功能
- 实现 entity 拾取优化，对于点、线实体增加容差拾取功能
- 完成 webgpu 基础瓦片地球渲染案例
- webgpu 渲染模式下添加大气效果
- 实现 entity 点线面矢量绘制功能
- 抽取相机运行时配置，可配置开启允许相机穿地
- 添加 ez-tree 集成案例

### Changed
- SymbolEntity 渲染管线优化，修复文字看上去糊、不清晰的问题
- 调整 toneMappingExposure 默认值，从 10 调整到 5

### Fixed
- 修复 SymbolEntity 锚点遮挡失效与 Symbol 案例 Effect 后处理失效的问题
- 优化 GlobeControl 相机交互逻辑，解禁 pitch 限制可以看向天空，并增加安全值回弹以解决看向天空后无法返回俯视视角的问题
- 参考 CesiumRTC 思路，修复程序化植被森林模型在大坐标下精度抖动问题
- 实现实体绘制 Pass 优化，修复透明实体深度排序乱跳的 bug
- 修复多边形绘制 fill 配置未生效的 bug
- 修复实体颜色被色调映射压扁导致偏色的 bug
- 修复时间条控件 spring 缓动效果导致 input 不跟手丢失的 bug
- 修复 webgpu 渲染模式下，地形开启时影像层级与相机高度对应不正确的 bug
- 修复 light-source 下，地球材质异常导致反射太阳光的 bug
- 修复主站点部署后文档页资源请求 404 报错的 bug
- 修复打包报错

## [0.1.7] - 2026-06-25

### Added
- 支持 Cesium Ion 地形
- 增加大气夜间光照系统与月光效果
- 支持 post-process 下保留 glTF 模型自带材质
- 瓦片材质支持运行时根据光照模式自动切换
- 增加 3dTiles 模型拾取与属性弹窗案例
- 添加高斯泼溅案例
- Viewer 初始化增加 id 字符串支持
- 添加文档页面

### Changed
- 预编译静态纹理加载方式优化，现代打包器改为零配置加载；同时保留配置可覆盖默认路径
- 默认光照模式改为 post-process
- widget 配置重构：删除 viewer 中被弃用的旧 widget 配置，新配置改为 widgets
- 增强高度采样健壮性

### Fixed
- 修复 flyToTarget 事件监听未正确卸载的 bug
- 修复瓦片材质不匹配 lightModel 的 bug
- 修复后处理模式下 3dtiles Pick 高亮效果渲染问题（临时改为 light-source 模式规避）

## [0.1.6] - 2026-06-08

无显著用户可见变更（快速修正发布）。

## [0.1.5] - 2026-06-08

### Added
- 添加 sandcastle（沙盒在线编辑器）
- 添加 3dtiles、地形混合场景高度采样案例；混合场景下高度采样性能优化

### Changed
- 高度采样性能优化，1000 个点采样时间从 4 秒优化到 0.2 秒

### Fixed
- 修复 threejs 模型加载案例单点高度采样不准确的 bug
- 修复 sandcastle 报错

## [0.1.4] - 2026-06-08

### Added
- 封装高度采样 API
- 添加 gltf 模型加载接口、示例、文档

### Changed
- 初始化时的图层配置方式优化

### Fixed
- 优化高度采样影响主渲染进程的 bug，改为 pass 异步采样

## [0.1.3] - 2026-06-07

无显著用户可见变更。

## [0.1.2] - 2026-06-07

内部变更：部署脚本更新（无用户可见变更）。

## [0.1.1] - 2026-06-07

首个发布版本。

### Added
- 大气散射效果：支持开关、参数调节、关注区域通透度
- 封装 flyToTarget 方法，支持传入 offset 参数控制看向目标的视角
- 设置面板：分组折叠、UTC 时间/dayOfYear 设置、更多大气参数
- 增加弹簧控制和云速调节
- 图层架构重构与数据源切换案例
- 默认开启星空

### Changed
- 光照架构优化，改由 takram 库提供
- 大气散射效果优化，增加关注区域通透度

### Fixed
- 修复 imageryLayer 瓦片请求层级受 terrainRange 限制的 bug
- 修复图层显隐藏控制时重新渲染所有图层的 bug
- 修复点击事件示例没有底图的 bug

[Unreleased]: https://github.com/cyanfish-x/tellux/compare/v0.1.7...HEAD
[0.1.7]: https://github.com/cyanfish-x/tellux/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/cyanfish-x/tellux/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/cyanfish-x/tellux/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/cyanfish-x/tellux/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/cyanfish-x/tellux/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/cyanfish-x/tellux/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/cyanfish-x/tellux/releases/tag/v0.1.1
