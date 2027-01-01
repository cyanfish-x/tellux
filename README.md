# Tellux

中文 | [English](./README.en.md)

[![npm version](https://img.shields.io/npm/v/tellux?style=flat-square)](https://www.npmjs.com/package/tellux) [![npm downloads](https://img.shields.io/npm/dm/tellux?style=flat-square)](https://www.npmjs.com/package/tellux) [![license](https://img.shields.io/npm/l/tellux?style=flat-square)](LICENSE) [![WebGL/WebGPU](https://img.shields.io/badge/render-WebGL%20%7C%20WebGPU-black?style=flat-square)]()

Tellux 是面向 Web 的开源三维地球引擎，用于在浏览器中快速构建基于真实经纬坐标系和物理尺度的数字地球、数字孪生、三维地图等各类 3D Earth 应用。

它建立在 Three.js 强大的渲染能力与丰富的开源生态之上，通过整合社区成熟开源项目能力（详见 [开源致谢](#-开源致谢)），提供统一的 API 来组织地球相机、Cesium Quantized Mesh 地形、多源影像与矢量图层、3D Tiles、三维模型、天空大气、体积云及后处理效果，让开发者能够专注于构建从轻量级可视化到复杂三维地球场景的现代 Web 应用。

![](https://picture.cyanfish.site/202607201619427.png)

---

[🌐 示例](https://tellux.cyanfish.site) | [📚 文档](https://tellux.cyanfish.site/docs/) | [🧪 Sandcastle](https://tellux.cyanfish.site/sandcastle.html) | [💻 GitHub](https://github.com/cyanfish-x/tellux)

---

## 🚀 快速开始

### 安装

Tellux 是 ESM 包。使用 Vite、Webpack、Rollup 等模块打包器时，需要同时安装 Tellux 及其 peer 依赖：

```bash
npm install tellux three 3d-tiles-renderer @takram/three-geospatial @takram/three-geospatial-effects @takram/three-atmosphere @takram/three-clouds postprocessing
```

使用 MVT 矢量瓦片时，再安装可选依赖：

```bash
npm install @mapbox/vector-tile pbf
```

### 最小示例

```ts
import { Viewer } from 'tellux'

const viewer = await Viewer.create('viewer', {
  scene: {
    environment: {
      atmosphere: { show: true },
      lighting: { mode: 'light-source' },
      clouds: { show: false }
    },
    overlays: [
      {
        id: 'base',
        source: { type: 'xyz', url: 'https://example.com/imagery/{z}/{x}/{y}.png', levels: 19 }
      }
    ]
  },
  camera: {
    position: [121.4737, 31.2304, 1500],
    pitch: -30
  },
  clock: {
    currentTime: new Date('2026-09-01T04:00:00Z'),
    shouldAnimate: false
  }
})

await viewer.when('firstRender')
```

高级原生 Three.js 互操作、RTC、`PositionPipeline` 与 HISM 植被/风吹材质工具位于 `tellux/three` 子入口：

```ts
import { createWindSwayLeavesMaterial, applyRTCInstancing } from 'tellux/three'
```

### 继续学习

- 查看[快速开始](https://tellux.cyanfish.site/docs/guide/getting-started)，了解 Draco 解码器、实例资源路径 `resources` 与 Viewer 生命周期。
- 从旧版本升级？请阅读 [V2 迁移指南](https://tellux.cyanfish.site/docs/guide/migration-v2)。
- 阅读[指南](https://tellux.cyanfish.site/docs/guide/viewer)，配置相机、交互、地形、影像、3D Tiles、模型、实体、锚点、大气、画面效果与自定义管线。
- 在 [Sandcastle](https://tellux.cyanfish.site/sandcastle.html) 中浏览并编辑可运行示例。普通功能示例预设了镜头所在地的白天时间，可通过 `clock.currentTime` 调整。
- 查看 [API 参考](https://tellux.cyanfish.site/docs/api/viewer) 与 [类型参考](https://tellux.cyanfish.site/docs/api/types)。
- 希望参与开发？请阅读[贡献指南](CONTRIBUTING.md)，然后提交 Issue 或 Pull Request；提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/v1.0.0/)。

## ✨ 特性

- **Terrain & Imagery**：通过 `scene.globe.terrain` 与 `scene.overlays` 支持 Cesium Quantized Mesh 和天地图 swdx 地形、XYZ、WMS、WMTS、Cesium Ion 影像，以及 GeoJSON、MVT 贴地矢量图层。地形上的最高层级 XYZ 影像支持源像素对齐，影像可按向阳面 / 背光面分别设置透明度。
- **Entity & Anchor**：通过 `scene.entities` 支持点、折线、多边形矢量图形及屏幕空间图标与文字标注；通过 `scene.anchors` 将原生 Three.js 对象绑定到局部地理参考系（零姿态 `+X` 东、`+Y` 上、`-Z` 北）。
- **3D Tiles & Models & Instances**：通过 `scene.tilesets`、`scene.models` 与 `scene.instances` 支持 URL / Cesium Ion 3D Tiles、glTF / GLB 模型动画、HISM 大规模实例化与 3D Gaussian Splatting 场景。
- **Environment & Effects & Pipeline**：通过 `scene.environment` 管理大气、天空、光照与体积云，通过 `effects` 调整曝光、色调映射、Bloom、镜头光晕、抗锯齿与抖动，通过 `pipeline` 扩展双后端线性 HDR 渲染阶段。
- **显式交互与空间转换**：`click` / `mousemove` 保持零隐式拾取，按需调用 `pick`、`pickAll` 与 `pickPosition`；`coordinates` 统一处理地理 / 世界 / 屏幕转换，`highlight` 统一描边与叠加高亮。
- **WebGL & WebGPU**：默认使用 WebGL，同时提供实验性的 WebGPU 渲染路径；`tellux/three` 子入口提供高级 RTC 与 HISM 植被材质互操作工具。

## 🌍 数据源

Tellux 是面向三维地球应用的运行时与渲染引擎，不绑定特定数据源，也不托管基础地理数据，你可以自由组合：

- Cesium Quantized Mesh 地形
- XYZ / WMS / WMTS 影像
- GeoJSON / MVT 矢量数据
- 3D Tiles 场景数据
- glTF / GLB 三维模型
- 3D Gaussian Splatting 场景数据

示例站首页使用随站点发布的 NASA Blue Marble z0–z1 静态瓦片；本地生成和图源配置见 [examples/README.md](examples/README.md)。

## 🧩 架构

Tellux 并不是一个简单的地球组件，而是一个面向三维地球应用的引擎层。

```mermaid
%%{init: {"flowchart": {"subGraphTitleMargin": {"top": 8, "bottom": 16}}}}%%
flowchart TB
    subgraph viewer["Viewer"]
        direction TB

        subgraph scene["scene"]
            direction LR
            globe["globe / terrain / tileLoading"]
            env["environment (atmosphere / sky / lighting / clouds)"]
            collections["overlays / tilesets / models / entities / instances / anchors"]
        end

        subgraph nav["导航与空间"]
            direction LR
            camera["camera / controls"]
            coordinates["coordinates"]
            clock["clock"]
        end

        subgraph out["渲染与交互"]
            direction LR
            renderer["renderer"]
            effects["effects"]
            pipeline["pipeline"]
            highlight["highlight"]
        end

        subgraph aux["辅助入口"]
            direction LR
            resources["resources (readonly)"]
            widgets["widgets"]
        end
    end

    subgraph runtime["运行时<br> "]
        direction TB
        three["Three.js"]
        tileslib["3d-tiles-renderer"]
        takram["takram"]
        pplib["postprocessing"]
    end

    gpu["WebGL / WebGPU"]
    viewer --> runtime --> gpu
```

## 🌱 开源致谢

Tellux 基于以下优秀开源项目构建，并向所有贡献者表示感谢：

- [Three.js](https://github.com/mrdoob/three.js)
- [@takram/three-geospatial](https://github.com/takram-design-engineering/three-geospatial)
- [@takram/three-atmosphere](https://github.com/takram-design-engineering/three-atmosphere)
- [@takram/three-clouds](https://github.com/takram-design-engineering/three-clouds)
- [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS)
- [postprocessing](https://github.com/pmndrs/postprocessing)

感谢所有推动现代 Web 3D 生态发展的开源贡献者，以及所有持续分享与创造的开发者们~❤️ 

## ⚖️ License

[MIT](./LICENSE)。Tellux 可用于商业和非商业项目。
