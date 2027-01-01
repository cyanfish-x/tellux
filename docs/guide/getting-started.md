# 快速开始

Tellux 是面向 Web 的开源三维地球引擎，公开包名为 `tellux`。它用于在浏览器中快速构建基于真实经纬坐标系和物理尺度的数字地球、数字孪生、三维地图等各类 3D Earth 应用。

它建立在 Three.js 强大的渲染能力与丰富的开源生态之上，通过整合社区成熟开源项目能力，提供统一的 API 来组织地球相机、Cesium Quantized Mesh 地形、多源影像与矢量图层、3D Tiles、三维模型、局部锚点、天空大气、体积云、画面效果与自定义渲染管线。

## 安装

```bash
npm install tellux three 3d-tiles-renderer @takram/three-geospatial @takram/three-geospatial-effects @takram/three-atmosphere @takram/three-clouds postprocessing
```

`three`、`3d-tiles-renderer` 和 Takram 相关包是 Tellux 的 peer dependency。应用侧需要显式安装，便于你控制版本和打包策略。使用 MVT 矢量瓦片时再安装可选依赖 `@mapbox/vector-tile` 与 `pbf`。

## 创建 Viewer

Tellux V2 统一使用异步工厂 `Viewer.create()`，托管门面类均不可公开 `new`。

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('viewer', {
  scene: {
    globe: {
      terrain: {
        type: 'url',
        url: 'https://example.com/terrain/'
      }
    },
    environment: {
      atmosphere: { show: true },
      lighting: { mode: 'light-source' },
      clouds: { show: false }
    },
    overlays: [
      {
        id: 'base',
        source: {
          type: 'xyz',
          url: 'https://example.com/imagery/{z}/{x}/{y}.png',
          levels: 19
        }
      }
    ]
  },
  camera: {
    position: [121.4737, 31.2304, 1200],
    pitch: -25
  },
  clock: {
    currentTime: '2026-09-01T04:00:00Z',
    shouldAnimate: false
  }
})

// 仅承诺首帧合格提交，不等待地形或模型等业务资源全部加载
await viewer.when('firstRender')
```

::: tip 从旧版本升级
从 0.3/0.4 升级到 V2 API，请参考 [迁移到 V2 API](/guide/migration-v2)。
:::

## 资源路径（按实例隔离）

Tellux 默认从 `/draco/` 加载 **完整** Draco 解码器（同时支持 glTF mesh 和点云）。应用侧需要把 three.js 的 `examples/jsm/libs/draco/` 解码器文件放到对应公开目录。

在 V2 中，资源路径通过创建期的 `options.resources` 按 Viewer 实例隔离，运行时通过只读 `viewer.resources` 查询：

```ts
const viewer = await Viewer.create(container, {
  resources: {
    baseUrl: '/static/tellux/',
    dracoDecoderPath: '/assets/draco/'
  }
})

console.log(viewer.resources.baseUrl, viewer.resources.dracoDecoderPath)
```

`/draco/gltf/` 是体积更小的 glTF 专用 decoder，只能解三角网格，**不能**解 Draco 压缩的点云（`.pnts`）。只有确定不加载点云时才改用它。

### 内置大气与云静态资源（Vite 开发环境）

大气散射（STBN）、体积云噪声与星空内置资源（`local_weather.png`、`turbulence.png`、`shape.bin`、`shape_detail.bin`、`stbn.bin`、`stars.bin`）默认由打包器按 `new URL('./assets/tellux/...', import.meta.url)` 自动解析输出，通常无需手动拷贝。

如果你在应用中使用 **Vite**，开发服务器（`vite dev`）默认会将 `tellux` 预构建到 `node_modules/.vite/deps/`，但不会一并复制包内二进制资源，导致开发模式下请求这些贴图返回 `404`。请在应用的 `vite.config.ts` 中将 `tellux` 排除出依赖预构建：

```ts
export default defineConfig({
  optimizeDeps: {
    exclude: ['tellux']
  }
})
```

## 子入口说明

Tellux 提供三个包导出入口：

- `tellux`：日常应用开发主入口。
- `tellux/assets`：内置静态资源文件名与 URL 映射。
- `tellux/three`：高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质工具。

## 销毁

不再使用 Viewer 时（例如单页应用路由切换、组件卸载），调用幂等的 `destroy()` 释放 WebGL/WebGPU 资源、控制器、已加载纹理和事件监听器：

```ts
viewer.destroy()
```

在 React / Vue 等框架中，注意处理异步创建未完成即卸载的竞态：

```ts
useEffect(() => {
  let disposed = false
  let viewer: Viewer | null = null

  void Viewer.create(container, options).then((instance) => {
    if (disposed) {
      instance.destroy()
      return
    }
    viewer = instance
  })

  return () => {
    disposed = true
    viewer?.destroy()
  }
}, [])
```

::: tip 页面关闭时的兜底
页面卸载（`beforeunload` / `pagehide`）时浏览器已经在回收标签页，同步的 GPU 资源释放通常不可靠，**不要把销毁只挂在页面关闭事件上**。优先在组件卸载或路由切换时销毁；如需兜底，可额外监听 `pagehide`。
:::
