# Tellux 公共 API 设计交接

2026-12-21 · 分支 `dev` · 设计对照基线 `653796e` · 设计评审阶段

**D1–D5（含 `whenLoaded()` 保留）与 P0 基线摸底均已于 2026-12-26 完成（见 [P0 基线报告](./tellux-api-p0-baseline.md)）；下一步可进入 P1（资源隔离）、P2（集合契约）或并行启动 P3 原型 A（Anchor）与 P4 原型 B（Pipeline）。** 已经完成 V1、Gemini 独立评审、逐项答辩、V2 整合与 P0 基线审计。尚未修改源码或决定具体发布版本。现有用户继续以 [当前 API 文档](../../docs/api/viewer.md) 和[已采纳决策](../decisions/API稳定版设计决策.md)为准。

## 换机后从哪里开始

已有仓库先执行 `git status --short --branch`。工作区干净时切换到 `dev` 并执行 `git pull --ff-only origin dev`。如本机有改动或分支已分叉，先检查差异，保留本机工作。首次下载可执行 `git clone --branch dev https://github.com/cyanfish-x/tellux.git`。仅阅读方案无需安装依赖。

1. 先看 [V2 决策摘要](./tellux-api-design-v2.md#decisions)和[目标结构树](./tellux-api-design-v2.md#tree)，分清结构共识、作者建议与待实测能力。
2. 接着看 [Anchor 契约](./tellux-api-design-v2.md#space)及[原型 A 和 B 的验收条件](./tellux-api-design-v2.md#gates)。讨论 D2 时同时对照 [Viewer 当前地理矩阵](../../src/Viewer.ts#L986)和[局部光照决策](../decisions/0004-local-vs-globe-lighting.md)。
3. 按需查 [Gemini 的 F-01 至 F-13、Q-01 至 Q-02 处理记录](./tellux-api-design-v2.md#review)、[迁移对照](./tellux-api-design-v2.md#migration)与[逐符号清单](./tellux-api-design-v2.md#exports)。外部评审和答辩结论已整合，不需要原聊天及本机附件。
4. [V1 归档](../archive/tellux-api-design-v1.md)保留最初的使用示例和设计理由。其“最终版”“0.5”措辞属于当时设想。两稿有差异时以 V2 作为讨论起点。

## 已达成的结构共识

推广前优先降低公开 API 的长期变动成本。目标架构可以从零设计，既有用户的迁移代价单独评估。设计阶段不要求维持全部旧路径，发布阶段仍须尊重已采纳的稳定承诺。

- 内容归入 `scene`。地形放在 `scene.globe.terrain`，自然环境放在 `scene.environment`。六个集合为 `overlays`、`tilesets`、`models`、`entities`、`instances`、`anchors`。
- 引擎加载模型走 `models`，应用已有的 Three.js 对象走 `scene.anchors.add(...).bind(object)`。锚点承担局部空间转换，不再加 `objects` 集合。
- 全局转换归 `viewer.coordinates`，显式写出来源和目标。拾取保留在 Viewer。保留 `camera.controls`，高亮样式与操作集中管理，不增加 `interaction`。
- `renderer` 管基础渲染，`effects` 管默认内置效果，`pipeline` 负责高级运行时扩展。创建 Viewer 无需手动注册 Stage，初始化选项不包含 `pipeline`。

## 待确认的五项取舍

| 顺序 | V2 建议 | 讨论时需要回答 |
|---|---|---|
| D2 | **已确认**：零姿态 `+X` 东、`+Y` 上、`-Z` 北，默认局部光照 | 已接受现有对象坐标绕 Y 轴相差半圈的迁移代价；glTF 自身前向（`+Z`）单独处理，WebGPU 下标注无 `LightingMaskPass` |
| D1 | **已确认**：`firstRender` 表示首个有效尺寸帧提交，资源分别等待 `ready` 和 `whenLoaded()` | 已确认替换 V1 的 `load`；流式等待方法保留 `whenLoaded()`（与 `isLoaded` / `loadend` 同口径） |
| D3 | **已确认**：保留只读 `resources` 和可操作的 `widgets` | 保持初始化与运行时同构，便于查询最终生效路径和动态开关挂件 |
| D4 | **已确认**：全项目空值契约（查询无果/当前为空统一 `null`，可选配置保留 `undefined`），高亮名用 `highlight`，`on` 返回退订函数 `() => void` | 迁移指南须重点标出 `undefined → null`（高度 `0` 有效）与 `on()` 返回值变更 |
| D5 | **已确认**：统一异步工厂 `Viewer.create`，一次切换 | 不再长期并存 `new Viewer` 与旧门面；具体版本号在原型验收与发版前独立审批 |

每次确认一项，在 V2 中同步修订决策状态、结构树、用例和迁移表。未确认的建议保持原状态。只有准备替代既有决策时才更新 ADR。

## 验证边界与后续顺序

- 已按源码基线核对 51 个值导出、167 个类型导出，检查 V2 的示例语法与文档链接。清单描述建议去向，不能据此删除未出现在主示例中的导出。
- 已用本地依赖计算对象和相机坐标轴，并对照 Float32 下 0.12 米偏移的数值精度。尚未实测 GPU 抖动、阴影、灯光、双后端阶段、性能与完整示例。不能把普通 Mesh 必然抖动或跨后端完全等价当作已证实结论。
- 实施获准后从 P0 核对真实发布面和消费者，再独立推进资源隔离、集合身份、Anchor 与 Pipeline 原型。重点验证双 Viewer 交错销毁、旧句柄误删、贴地句柄、手动首帧、鼠标事件零隐式拾取，以及双后端只有一次输出变换。
- [产物门禁](../../src/test/distApiSurface.test.ts#L20)已存在。后续扩展真实包消费与声明生成。运行项目命令使用 pnpm，按[工程规则](../../AGENTS.md)执行对应验证。当前交接只涉及维护者文档。

## 可直接用于新对话的开场

> 继续 Tellux 公共 API 设计。先读 notes/proposals/tellux-api-handoff.md 和其中链接的 V2 决策摘要。沿用已确定的领域边界，先讨论 D2。请拿同一台设备向东移动 100 米、向北移动 50 米的例子，对照现有 OBJECT_FRAME 与候选轴向，解释对原生 Three.js、模型朝向、局部光照及已有资产的影响，给出推荐和验证方法。先讨论，暂不修改源码或发布。
