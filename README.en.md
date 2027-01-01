# Tellux

[中文](./README.md) | English

[![npm version](https://img.shields.io/npm/v/tellux?style=flat-square)](https://www.npmjs.com/package/tellux) [![npm downloads](https://img.shields.io/npm/dm/tellux?style=flat-square)](https://www.npmjs.com/package/tellux) [![license](https://img.shields.io/npm/l/tellux?style=flat-square)](LICENSE) [![WebGL/WebGPU](https://img.shields.io/badge/render-WebGL%20%7C%20WebGPU-black?style=flat-square)]()

Tellux is an open-source 3D Earth engine for the web. Use it to build digital globes, digital twins, 3D maps, and other 3D Earth applications on real geographic coordinates and physical scale.

It builds on Three.js rendering and the broader open-source ecosystem, integrating mature community projects (see [Acknowledgments](#-acknowledgments)) into a unified API for globe cameras, Cesium Quantized Mesh terrain, multi-source imagery and vector layers, 3D Tiles, 3D models, atmospheric sky, volumetric clouds, and post-processing. Developers can focus on modern web apps ranging from lightweight visualization to complex 3D Earth scenes.

![](https://picture.cyanfish.site/202607201619427.png)

---

[🌐 Examples](https://tellux.cyanfish.site) | [📚 Docs](https://tellux.cyanfish.site/docs/) | [🧪 Sandcastle](https://tellux.cyanfish.site/sandcastle.html) | [💻 GitHub](https://github.com/cyanfish-x/tellux)

---

## 🚀 Quick start

### Install

Tellux is an ESM package. When using a module bundler such as Vite, Webpack, or Rollup, install Tellux and its peer dependencies:

```bash
npm install tellux three 3d-tiles-renderer @takram/three-geospatial @takram/three-geospatial-effects @takram/three-atmosphere @takram/three-clouds postprocessing
```

Install optional dependencies when using MVT vector tiles:

```bash
npm install @mapbox/vector-tile pbf
```

### Minimal example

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

Advanced native Three.js interop, RTC helpers, `PositionPipeline`, and HISM vegetation/wind-sway material utilities are exposed from the `tellux/three` sub-entry:

```ts
import { createWindSwayLeavesMaterial, applyRTCInstancing } from 'tellux/three'
```

### Next steps

- Read the [Getting Started guide](https://tellux.cyanfish.site/docs/guide/getting-started) for Draco decoders, per-instance `resources`, and Viewer lifecycle.
- Upgrading from an earlier API? See the [V2 Migration Guide](https://tellux.cyanfish.site/docs/guide/migration-v2).
- Explore the [guides](https://tellux.cyanfish.site/docs/guide/viewer) for cameras, interaction, terrain, imagery, 3D Tiles, models, entities, anchors, atmosphere, effects, and custom pipelines.
- Browse and edit runnable examples in [Sandcastle](https://tellux.cyanfish.site/sandcastle.html). Most feature demos start in daylight at the camera location. Adjust the time with `clock.currentTime`.
- Consult the [Viewer API](https://tellux.cyanfish.site/docs/api/viewer) and [type reference](https://tellux.cyanfish.site/docs/api/types).
- Interested in contributing? Read the [Contributing Guide](CONTRIBUTING.en.md), then open an issue or pull request. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

## ✨ Features

- **Terrain & Imagery**: Cesium Quantized Mesh and Tianditu swdx terrain via `scene.globe.terrain`, plus XYZ, WMS, WMTS, Cesium Ion imagery and draped GeoJSON / MVT vector layers via `scene.overlays`, with per-overlay day/night opacity and native pixel alignment for maximum-zoom XYZ imagery on terrain.
- **Entity & Anchor**: Point, polyline, and polygon graphics plus screen-space icons and text labels via `scene.entities`; attach native Three.js subtrees to local geographic frames (`+X` East, `+Y` Up, `-Z` North at zero attitude) via `scene.anchors`.
- **3D Tiles, Models & Instances**: Load URL or Cesium Ion 3D Tiles via `scene.tilesets`, glTF / GLB models with animation via `scene.models`, large-scale HISM instancing via `scene.instances`, and 3D Gaussian Splatting scenes.
- **Environment, Effects & Pipeline**: Control atmosphere, sky, lighting, and volumetric clouds under `scene.environment`; configure exposure, tone mapping, bloom, lens flare, anti-aliasing, and dithering under `effects`; extend linear HDR stages on both backends via `pipeline`.
- **Explicit interaction & coordinates**: `click` and `mousemove` perform zero implicit picking—call `pick`, `pickAll`, or `pickPosition` explicitly; convert across geographic, ECEF world, and screen spaces via `coordinates`; manage outline and overlay selection via `highlight`.
- **WebGL & WebGPU**: WebGL by default, plus an experimental WebGPU path; advanced RTC and HISM vegetation helpers live under the `tellux/three` sub-entry.

## 🌍 Data sources

Tellux is a runtime and rendering engine for 3D Earth apps. It does not bind to or host base geospatial data. Combine freely:

- Cesium Quantized Mesh terrain
- XYZ / WMS / WMTS imagery
- GeoJSON / MVT vector data
- 3D Tiles scenes
- glTF / GLB models
- 3D Gaussian Splatting scenes

The example site's homepage uses NASA Blue Marble z0–z1 tiles bundled with the site. See [examples/README.md](examples/README.md) for tile generation and map source configuration.

## 🧩 Architecture

Tellux is not a simple globe widget; it is an engine layer for 3D Earth applications.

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

        subgraph nav["Navigation & Space"]
            direction LR
            camera["camera / controls"]
            coordinates["coordinates"]
            clock["clock"]
        end

        subgraph out["Rendering & Highlight"]
            direction LR
            renderer["renderer"]
            effects["effects"]
            pipeline["pipeline"]
            highlight["highlight"]
        end

        subgraph aux["Host Facades"]
            direction LR
            resources["resources (readonly)"]
            widgets["widgets"]
        end
    end

    subgraph runtime["Runtime<br> "]
        direction TB
        three["Three.js"]
        tileslib["3d-tiles-renderer"]
        takram["takram"]
        pplib["postprocessing"]
    end

    gpu["WebGL / WebGPU"]
    viewer --> runtime --> gpu
```

## 🌱 Acknowledgments

Tellux is built on these open-source projects, with thanks to all contributors:

- [Three.js](https://github.com/mrdoob/three.js)
- [@takram/three-geospatial](https://github.com/takram-design-engineering/three-geospatial)
- [@takram/three-atmosphere](https://github.com/takram-design-engineering/three-atmosphere)
- [@takram/three-clouds](https://github.com/takram-design-engineering/three-clouds)
- [3D Tiles Renderer](https://github.com/NASA-AMMOS/3DTilesRendererJS)
- [postprocessing](https://github.com/pmndrs/postprocessing)

Thanks to everyone advancing the modern Web 3D ecosystem, and to every developer who keeps sharing and creating. ❤️

## ⚖️ License

[MIT](./LICENSE). Tellux is free for commercial and non-commercial use.
