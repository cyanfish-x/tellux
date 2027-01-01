# HISM 大规模实例化（`scene.instances`）

HISM（Hierarchical Instanced Static Mesh）是 Tellux 内置的大规模静态网格实例化框架，面向森林、岩石场、城市道具等重复静态网格场景，通过 **`viewer.scene.instances`** 管理，并提供：

- **空间簇分桶**与**视锥剔除**
- **簇级 LOD 切换**
- **RTC 高精度定位**
- **BVH 加速拾取**

高级材质与管线辅助函数（`createWindSwayLeavesMaterial`、`PositionPipeline`、`HismCluster`、`HismPickMarker` 等）从 **`tellux/three`** 子入口导入。

完整性能演示见 [`hism/hism-forest.html`](../../hism/hism-forest.html)。

## 快速上手

```ts
import { Viewer, type HismArchetype } from 'tellux'
import { createWindSwayLeavesMaterial } from 'tellux/three'

const viewer = await Viewer.create('viewer', {
  scene: {
    globe: {
      terrain: { type: 'cesium-ion', assetId: 1, apiToken: token }
    },
    environment: {
      lighting: { mode: 'light-source' }
    }
  }
})

// 1. 定义原型（archetype）：与简化 source 互斥
const archetypes: HismArchetype[] = [
  {
    name: 'tree',
    parts: [
      { geometry: branchesGeometry, material: branchesMaterial },
      { geometry: leavesGeometry, material: leavesMaterial }
    ]
  }
]

// 2. 采样地表高度（无数据返回 null，0 为有效高度）
const heights = await viewer.scene.sampleHeightMostDetailed(
  placements.map((p) => [p.longitude, p.latitude])
)

const layer = viewer.scene.instances.add({
  id: 'forest',
  archetypes,
  instances: placements.map((p, i) => ({
    coordinates: [p.longitude, p.latitude, heights[i] ?? 0],
    heading: p.heading,
    scale: p.scale,
    archetype: 0
  })),
  clusterCellSizeMeters: 512,
  referenceLongitude: centerLon,
  referenceLatitude: centerLat
})

await layer.ready
console.log(layer.instanceCount, layer.visibleInstanceCount)

layer.remove()
```

也可以使用简化 glTF 来源（与 `archetypes` 互斥，不可同时传入）：

```ts
const forest = viewer.scene.instances.add({
  id: 'trees',
  source: { type: 'gltf', url: 'https://example.com/models/tree.glb' },
  instances: [
    { coordinates: [121.47, 31.23, 0], scale: 1.2, archetype: 0 }
  ]
})
```

## 多 LOD 原型

当单个原型需要远近不同 mesh 时，用 `lodLevels` 代替 `parts`（二者互斥）：

```ts
const archetypes: HismArchetype[] = [
  {
    name: 'tree',
    lodLevels: [
      {
        maxDistanceMeters: 600,
        parts: [
          { geometry: branchesGeometry, material: branchesMaterial },
          { geometry: leavesGeometry, material: leavesMaterial }
        ]
      },
      {
        maxDistanceMeters: Number.POSITIVE_INFINITY,
        parts: [{ geometry: impostorGeometry, material: impostorMaterial }]
      }
    ]
  }
]
```

## 风摆与 PositionPipeline（`tellux/three`）

```ts
import { createWindSwayLeavesMaterial } from 'tellux/three'

const leavesMaterial = createWindSwayLeavesMaterial({
  map: ezLeavesMaterial.map,
  color: ezLeavesMaterial.color,
  alphaTest: 0.5,
  rtcUniforms: viewer.scene.instances.rtcUniforms
})

viewer.scene.instances.add({
  // ...
  onUpdate: (_delta, elapsed) => {
    tree.update(elapsed)
  }
})
```

## 拾取与高亮

```ts
viewer.on('click', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['instance'] })
  if (!hit || hit.type !== 'instance') {
    viewer.highlight.clear()
    return
  }

  viewer.highlight.set(hit) // WebGL 后处理描边
  console.log(hit.target.layerId, hit.instanceId, hit.target.lodIndex)
})
```

描边仅在 WebGL 后端可用；WebGPU 下调用描边高亮会抛出错误。

## 运行时统计与集合管理

```ts
const { instances } = viewer.scene

const stats = instances.getRuntimeStats()
// stats.layerCount / totalInstances / visibleInstances / visibleClusters / clusterCount / drawCalls / activeLodCounts

instances.get('forest')    // HismLayer | null
instances.has('forest')    // boolean
instances.list()           // HismLayer[]
instances.remove('forest') // boolean
instances.removeAll()
```

## 与自定义 `InstancedMesh` 的关系

若你已使用 `tellux/three` 导出的 `applyRTCInstancing()` / `setRTCMatrixAt()` 手动管理 `InstancedMesh`，可继续沿用。

```ts
import { applyRTCInstancing, setRTCMatrixAt } from 'tellux/three'
```

## 相关示例与基准

| 示例 | 说明 |
| --- | --- |
| [`hism/hism-forest.html`](../../hism/hism-forest.html) | HISM 实例化森林（LOD、拾取、岩石第二层） |
| [`hism/hism-compare.html`](../../hism/hism-compare.html) | Legacy vs HISM 独立基准对比页 |

```bash
pnpm benchmark:hism
pnpm benchmark:hism:pick
```
