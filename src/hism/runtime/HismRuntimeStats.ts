import { getHismLayerRuntimeStats } from '../core/HismLayer'
import type {
  HismLayer,
  HismLayerRuntimeStats,
  HismRuntimeStats
} from '../../types/hism'

interface RuntimeStatsProvider {
  collectRuntimeStats?: () => HismLayerRuntimeStats
}

export function createEmptyHismRuntimeStats(): HismRuntimeStats {
  return {
    layerCount: 0,
    clusterCount: 0,
    totalInstances: 0,
    visibleInstances: 0,
    visibleClusters: 0,
    drawCalls: 0,
    activeLodCounts: {}
  }
}

/**
 * 汇总 HISM 运行时统计，供 demo 与性能面板使用。
 *
 * Aggregates HISM runtime statistics for demos and performance panels.
 */
export function collectHismRuntimeStats(
  layers: Iterable<HismLayer>
): HismRuntimeStats {
  const stats = createEmptyHismRuntimeStats()

  for (const layer of layers) {
    stats.layerCount += 1
    stats.totalInstances += layer.instanceCount
    stats.visibleInstances += layer.visibleInstanceCount

    const layerStats =
      getHismLayerRuntimeStats(layer) ??
      (typeof (layer as RuntimeStatsProvider).collectRuntimeStats === 'function'
        ? (layer as RuntimeStatsProvider).collectRuntimeStats!()
        : null)
    if (!layerStats) continue

    stats.clusterCount += layerStats.clusterCount
    stats.visibleClusters += layerStats.visibleClusters
    stats.drawCalls += layerStats.drawCalls

    for (const [lodIndex, count] of Object.entries(layerStats.activeLodCounts)) {
      stats.activeLodCounts[lodIndex] =
        (stats.activeLodCounts[lodIndex] ?? 0) + count
    }
  }

  return stats
}
