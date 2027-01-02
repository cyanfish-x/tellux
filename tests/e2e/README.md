# Tellux 三站 E2E 测试套件

覆盖门户站（`index.html`、`gallery.html`）、文档站（`/docs/`）和沙盒站（`sandcastle.html` + `runner.html` + 独立示例抽样），直接复用仓库已安装的 `playwright`，零额外依赖。

## 常用命令

```bash
# 本地构建态快回归（默认双轮：无 token 降级 + 有 token）
pnpm test:e2e:smoke

# 本地构建态全量矩阵（跑全部文档路由与全部生产 Sandcastle 示例）
pnpm test:e2e:full

# 线上站点巡检（默认 https://tellux.cyanfish.site）
pnpm test:e2e:live

# 开发态双端口（5173 ↔ 5174）互跳与实验页角标验证
pnpm test:e2e:dev
```

先确保本地构建产物是最新的：

```bash
pnpm build:examples
```

## 自定义参数

```bash
# 只跑某一个站点
node tests/e2e/runner.mjs --target=local --suite=docs --mode=full
node tests/e2e/runner.mjs --target=local --suite=portal
node tests/e2e/runner.mjs --target=local --suite=sandcastle --example=basic,terrain

# 指定线上预览域名 + 仅无 token
node tests/e2e/runner.mjs --target=live --base-url=https://preview.example.com --token=none

# 仅用环境变量里的 Cesium Ion token（不写入任何报告或日志）
node tests/e2e/runner.mjs --target=local --suite=sandcastle --token=env
```

## Token 与安全约定

- Token 读取优先级：`E2E_CESIUM_ION_TOKEN` 环境变量 → 仓库根 `.env` 中的 `VITE_CESIUM_ION_TOKEN`。
- 仅在测试进程内存中通过 `addInitScript` 注入 `localStorage['tellux:cesium-ion-token']`，**禁止**打印到控制台或写入报告。
- 日志与 `summary.json` 会自动打码 `tk`、`token`、`access_token`、`api_key`、`key` 等 query 参数与 token 原文。

## 结果状态分类

- `PASS`：真实断言通过。
- `FAIL`：本站代码、注入、样式、404、SPA 路由劫持、实验页泄漏或非预期白屏/黑屏（退出码为 1，阻断发版）。
- `ENV_BLOCKED`：受无 Ion token、无 WebGPU 硬件或外部第三方网络/限流阻塞（**不计为通过**，单列审阅）。
- `SKIPPED`：有意按范围跳过。

报告与失败截图输出至 `artifacts/e2e/<timestamp>-<target>-<mode>/`（已被 `.gitignore` 忽略）。

## 维护约定

- 无需硬编码示例列表或文档路由：脚本分别从 Sandcastle 运行时列表和 VitePress `window.__VP_HASH_MAP__` 动态枚举。
- 新增特殊前置条件的示例（如需要 Ion token 或 WebGPU）时，在 `example-expectations.mjs` 中登记原因；禁止用来屏蔽代码 bug。
