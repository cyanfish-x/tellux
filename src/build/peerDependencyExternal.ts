export const EXTERNAL_PACKAGE_ROOTS = [
  '3d-tiles-renderer',
  '@takram/three-atmosphere',
  '@takram/three-clouds',
  '@takram/three-geospatial',
  '@takram/three-geospatial-effects',
  'postprocessing',
  'three'
] as const

function matchesPackageRoot(id: string, packageRoot: string) {
  return id === packageRoot || id.startsWith(`${packageRoot}/`)
}

/**
 * 判断模块 specifier 是否属于必须保持 external（不内联打进 dist）的依赖包
 *（包括宿主 peer `three` 与核心运行时依赖 `3d-tiles-renderer` / `@takram/*` / `postprocessing`）。
 *
 * Determines whether a module specifier belongs to a dependency that must stay
 * external to the library bundle (the `three` peer dependency and core runtime
 * dependencies such as `3d-tiles-renderer`, `@takram/*`, and `postprocessing`).
 */
export function isPeerDependencyExternal(id: string) {
  return EXTERNAL_PACKAGE_ROOTS.some((packageRoot) => matchesPackageRoot(id, packageRoot))
}

/**
 * 检查 Rollup chunk 的模块 id 是否来自本应保持 external 的依赖包。
 *
 * Checks whether a Rollup chunk module id comes from a package that should
 * have remained external.
 */
export function isBundledExternalModule(moduleId: string) {
  const normalizedId = moduleId.replace(/\\/g, '/')

  return EXTERNAL_PACKAGE_ROOTS.some((packageRoot) => {
    const marker = `/node_modules/${packageRoot}`
    const markerIndex = normalizedId.lastIndexOf(marker)
    if (markerIndex === -1) return false

    const boundary = normalizedId[markerIndex + marker.length]
    return boundary === undefined || boundary === '/' || boundary === '?'
  })
}
