---
layout: home

hero:
  name: Tellux
  text: Three.js 3D Earth Engine
  tagline: 面向 Web 的开源三维地球引擎。
  actions:
    - theme: brand
      text: 快速开始
      link: /guide/getting-started
    - theme: alt
      text: 查看 Viewer API
      link: /api/viewer

features:
  - title: 地球与相机
    details: 通过 Viewer.create 异步初始化，使用 camera 经纬高与姿态角控制视角，并通过 coordinates 处理地理、世界与屏幕坐标转换。
  - title: 地形、影像与 3D Tiles
    details: 在 scene 下统一管理 globe / terrain、overlays、tilesets、models、entities、instances 与局部锚点 anchors。
  - title: 显式交互与高亮
    details: 鼠标事件保持零隐式拾取，按需调用 pick、pickAll 与 pickPosition，并通过 highlight 管理描边与叠加高亮。
  - title: 环境、画面效果与管线
    details: 通过 scene.environment 配置大气、天空、光照与体积云，通过 effects 调整内置画面效果，通过 pipeline 扩展双后端线性 HDR 阶段。
---

## 文档定位

Tellux 文档面向库使用者，提供从 `Viewer.create` 初始化到加载真实地理数据与扩展渲染管线的完整路径。

- **指南** 解释常见工作流和推荐写法，建议按「快速开始 → 迁移到 V2 API → Viewer 基础 → 相机控制 → 交互与拾取 → 高亮 → 地形与影像 → 3D Tiles → 实体绘制 → 坐标系与自定义对象 → 光照 → 大气、云与画面效果 → 数据源」的顺序阅读。
- **API 文档** 记录公开 TypeScript API 的参数、返回值、子入口（`tellux` / `tellux/assets` / `tellux/three`）与生命周期。
- **能力参考** 汇总底层依赖能力，帮助判断 Tellux 当前封装到什么程度。
- **能力边界** 集中说明当前版本的限制和不支持的场景，选型和排查前建议先看。
