# 三站 E2E 验收与障碍台账

> 2027-01-02 基线：`98f4432` 之后建立首套三站（门户站、文档站、沙盒站）Playwright E2E 资产（`tests/e2e/`），完成本地构建态、本地双端口开发态与线上站 `https://tellux.cyanfish.site` 实测扫雷。本文不记录 `.env` 或任何 token 值；原始报告与截图落盘 `artifacts/e2e/`（Git 忽略）。

## 1. 测试资产与运行入口

测试目录：`tests/e2e/`（直接复用仓库已安装的 `playwright`，零新依赖，详细参数见 [tests/e2e/README.md](../../tests/e2e/README.md)）。

| 命令 | 覆盖范围 |
| --- | --- |
| `pnpm test:e2e:smoke` | 本地构建态（`vite preview`）快回归，默认双轮：无 Ion token 降级 + `.env` token |
| `pnpm test:e2e:full` | 本地构建态全量矩阵（门户 + 26 篇文档 + 23 个生产 Sandcastle 示例 + 4 个独立页） |
| `pnpm test:e2e:live` | 线上站（默认 `https://tellux.cyanfish.site`）巡检；传 `--base-url=...` 可测预发布域名 |
| `pnpm test:e2e:dev` | 本地双端口开发态（examples ↔ docs 互跳、实验页角标与运行） |

设计要点：

- **动态枚举**：文档路由解析自 VitePress `window.__VP_HASH_MAP__`；Sandcastle 示例枚举自运行时侧栏列表，新增示例或文档无需手改清单。
- **页级隔离**：`sandcastle.spec.mjs` 每个示例与独立页使用独立的 `page` 实例并在结束后销毁，避免上一页面的异步回调/报错串扰下一个用例。
- **安全上下文 WebGPU 探测**：`navigator.gpu` 在 `about:blank` 下不可用；`probeBrowserCapabilities` 通过 `page.route` 在目标 origin 上执行检测，本机 RTX 3060 Ti 无头 Chrome 可真实开启 `WebGPU=true`。
- **结果分级**：`PASS` / `FAIL`（阻断发版，退出码 1）/ `ENV_BLOCKED`（缺 token、无 WebGPU 或外网限流，不算通过）/ `SKIPPED`。
- **脱敏**：Token 仅从 `E2E_CESIUM_ION_TOKEN` 或 `.env` 的 `VITE_CESIUM_ION_TOKEN` 读取至内存，不打印不落盘；日志与 `summary.json` 自动打码 `tk`/`token`/`access_token`/`api_key`/`key`。

## 2. 本轮发版前已发现并修复的缺陷

| # | 位置 | 症状与根因 | 修复 |
| --- | --- | --- | --- |
| 1 | [examples/showcase.ts](../../examples/showcase.ts#L130) | Gallery 页搜索无匹配时提示文案永不显示（本地与线上均复现）：HTML 是 `data-gallery-empty-result`，JS 查询 `[data-gallery-empty]` | 修正选择器为 `[data-gallery-empty-result]` |
| 2 | [examples/3d-tiles.ts](../../examples/3d-tiles.ts#L164) | 本地有 token 打开 `3d-tiles` 抛未捕获异常 `Cannot flyTo tileset handle before it is ready.`：调用 `viewer.camera.flyTo(layer)` 前未等待 `layer.ready` | 改为等待 `layer.ready` 且核对 `activeLayer === layer` 后再飞行，catch 吞掉未捕获 rejection（错误仍由图层状态提示） |
| 3 | [examples/point-cloud-3d-tiles.ts](../../examples/point-cloud-3d-tiles.ts#L166) | 同源隐患：非墨尔本 asset 下 `flyTo(activeLayer)` 未等待 `ready` | 同样改为等待 `layer.ready` 且核对 `activeLayer === targetLayer` |
| 4 | [examples/example-panel-leva.ts](../../examples/example-panel-leva.ts#L81) | 面板销毁或重建后异步回调调用 `setStatus` 抛 `TypeError: Cannot set properties of undefined (setting 'message')` | `setStatus` 增加 `disposed \|\| !gui \|\| !options.statusPath` 守卫，`setControlValue` 增加中间路径判空 |
| 5 | [examples/instanced-horses.ts](../../examples/instanced-horses.ts#L168)、[examples/mixed-height-sampling-horses.ts](../../examples/mixed-height-sampling-horses.ts#L194) | 页面切换或重建触发高度采样取消（`AbortError`）时误走 `console.error` 并提示“采样失败” | 对 `error.name === "AbortError"` 提前安静返回 |
| 6 | [docs/.vitepress/config.ts](../../docs/.vitepress/config.ts) | `guide/3d-tiles.md`、`guide/hism.md`、`guide/rendering-prototypes.md` 中指向示例站的 `../../xxx.html` 正文链接缺少 `target="_self"`，点击会被 VitePress 客户端路由拦截渲染 404（与历史 `logoLink`/`nav` 同根因） | 在 `markdown.config` 添加 `link_open` 规则，构建态自动为 `../../.../*.html` 链接注入 `target="_self"` 与 `rel="noopener"` |

## 3. 待发版 / 待拍板事项（未在本次擅自改动）

| # | 影响范围 | 实测证据 | 建议动作 |
| --- | --- | --- | --- |
| A | 线上门户站 `/blue-marble/` | 线上 `https://tellux.cyanfish.site/blue-marble/0/0/0.jpg` 返回 `200 text/html`（SPA fallback），导致线上 Hero 地球 `std=3.13`（几乎纯黑）；本地 `examples/dist` 正常（`std=31.33`） | 本次发版重新部署含 `examples/public/blue-marble/` 的最新构建后复跑 `pnpm test:e2e:live` |
| B | 线上 `threejs-interop`（WebGPU） | 线上旧部署报 `WebGPUTextureUtils: Texture already initialized.`；本地最新 `examples/dist`（依赖升级后）未复现 | 随本次构建更新线上后用 `node tests/e2e/runner.mjs --target=live --suite=sandcastle --example=threejs-interop --token=none` 复核 |
| C | 线上 `/docs/` 快速切换 503 | 线上连续巡检 26 路由时多页 `/docs/assets/*.js` 触发 HTTP 503，但紧接着单发请求均返回 `200 application/javascript` | 疑为源站/CDN 对高频并发预取限流；发版后视托管策略观察，并在 `docs.spec.mjs` 区分并发限流与真 404 |
| D | `docs/design/`、`docs/intent/`、`docs/guide/migration-1.0` | 这 5 个页面未挂进 sidebar 却被构建进 `/docs/` 并进入本地搜索索引；`design/*.md` 中指向 `../../src/*.ts` 与 `../../../notes/*` 的链接在线上与本地均为 SPA fallback 死链（`internalDocIssues`） | 拍板是否通过 VitePress `srcExclude` 排除内部文档、迁回 `notes/` 或将源码链接改为 GitHub 绝对链接 |
| E | `examples/3d-tiles.ts` 本地 `vite preview` CORS | `https://data.cyanfish.site/3dtiles/hk/tileset.json` 返回 `Access-Control-Allow-Origin: https://tellux.cyanfish.site`；本地 `pnpm preview`（`127.0.0.1:4173`）直连该 URL 会触发 CORS `Failed to fetch` | 预期线上同源白名单行为，不应破坏线上直连地址；本地验证香港 3D Tiles 时走 `pnpm dev`（经 `/3dtiles` 代理） |
| F | `examples/gaussian-splat/cesiumEvaluationToken.ts` | 注释标注 CesiumJS 公开评估 token 将于 2026-11-01 删除（当前 2027-01-02 实测仍有 `2 external warnings` 但主画面可渲染） | 发版前关注该公开评估 token 是否仍稳定，必要时核对 CesiumJS 上游最新评估策略 |
| G | 构建警告 | `pnpm build:examples` 提示 `dist/assets/sandcastle-*.js` 约 5,966 kB 超过 `chunkSizeWarningLimit: 5600`，且 `workerpool` 触发 Node 内置模块 externalize 警告 | 非阻断项，后续独立优化分包 |

## 4. 平台与环境差异备注

- **Cloudflare Pages Clean URLs**：线上 `/sandcastle.html` 会 `308` 重定向到 `/sandcastle`，测试脚本已兼容 `/sandcastle(?:\.html)?`。
- **开发态跨端口链接**：`pnpm dev` 下文档站（5174）指向 Sandcastle（5173）为跨源链接，VitePress 默认带 `target="_blank"` 打开新标签页。
- **生产态实验页隔离**：`EXPERIMENTAL_EXAMPLE_IDS`（6 个实验页）在 `pnpm preview` 中不进 Sandcastle 列表、源码被清空，仅在 `pnpm dev` 展示“实验”角标。

## 5. 发版前复核清单

1. `pnpm type-check && pnpm test:run && pnpm build:examples && pnpm check:showcase`
2. `pnpm test:e2e:full`（确认 `FAIL=0`，逐项审阅 `ENV_BLOCKED`）
3. `pnpm test:e2e:dev`（确认双端口互跳与实验页角标正常）
4. 部署预览/正式站后执行 `pnpm test:e2e:live`（或传 `--base-url=<预览域名>`），重点核对 `/blue-marble/` 非 HTML 回退、`gallery` 空态、文档站跨站链接与 WebGPU `threejs-interop`。
