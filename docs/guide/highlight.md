# 高亮

Tellux 提供统一的 `viewer.highlight` 门面，按目标类型自动选择描边或叠加几何实现。初始化配置 `options.highlight` 与运行时 `viewer.highlight` 同构。

| 目标 | 视觉 | 实现 |
| --- | --- | --- |
| `Object3D` / 绑定对象（模型根节点、自定义 mesh 等） | 轮廓描边 | WebGL 后处理 `OutlineEffect` |
| `HismPickResult` / `PickResult`（`instance`） | 轮廓描边 | 不可见 proxy Mesh + `OutlineEffect` |
| `Picked3DTilesFeature` / `PickResult`（`tilesFeature`） | 半透明叠加几何 | 按 featureId 抽三角面或整 mesh 贴膜 |

## 快速上手

```ts
viewer.on('click', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.set(hit) // 传 null 等价 clear()
})

viewer.on('mousemove', ({ screenPosition }) => {
  const hit = viewer.pick(screenPosition, { layers: ['tilesFeature'] })
  viewer.highlight.setHover(hit) // 传 null 仅清除悬停，保留选中
})
```

整对象描边（传入 `root` 时默认只测 `object` 层）：

```ts
const hit = viewer.pick(screenPosition, { root: model.root })
if (hit?.type === 'object') viewer.highlight.set(model.root)
```

HISM 单实例描边：

```ts
const hit = viewer.pick(screenPosition, { layers: ['instance'] })
viewer.highlight.set(hit)
```

## 初始化与运行时配置

```ts
const viewer = await Viewer.create(container, {
  highlight: {
    outline: {
      enabled: true, // 仅 WebGL
      color: '#7cff5b',
      hiddenColor: '#7cff5b',
      edgeStrength: 1.5,
      xray: true
    },
    overlay: {
      enabled: true,
      color: '#7cff5b',
      opacity: 0.55,
      hoverColor: '#38bdf8',
      hoverOpacity: 0.42
    }
  }
})

// 运行时调整
viewer.highlight.outline.color = '#38bdf8'
viewer.highlight.overlay.opacity = 0.4
```

## API

| 方法 | 说明 |
| --- | --- |
| `set(target \| null)` | 设置选中高亮（单选替换）；传入 `null` 等价 `clear()` |
| `clear()` | 清除选中高亮 |
| `setHover(target \| null)` | 设置或仅清除悬停高亮（保留选中） |
| `get()` / `getHover()` | 读取当前选中或悬停目标；为空时返回 `null` |

## 错误语义与能力边界

- 无效目标、已移除句柄或当前后端不支持所需样式时，`set()` / `setHover()` 会**抛出错误**，并保留原有选中与悬停状态。
- **描边仅 WebGL**：WebGPU 下无 `OutlineEffect`，对整对象或实例调用高亮会抛错；3D Tiles feature 叠加高亮在双后端均可用。
- 目标从场景移除后，引擎会自动清理指向该目标的选中与悬停引用。
- 选中与悬停可并存，同一目标同时选中与悬停时优先显示选中态。
- HISM 描边贴合实例变换矩阵，不同步风摆顶点形变。
- 3D Tiles 叠加依赖瓦片几何上的 `_BATCHID` / `_FEATURE_ID_*` 属性；缺失时退化为整 mesh 贴膜或包围盒。
