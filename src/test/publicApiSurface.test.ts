import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import * as Tellux from '../index'
import * as TelluxThree from '../three'
import {
  PUBLIC_TYPE_EXPORTS,
  PUBLIC_VALUE_EXPORTS,
  THREE_TYPE_EXPORTS,
  THREE_VALUE_EXPORTS,
  findBannedApiSurfaceHits,
  parseBarrelExports
} from '../build/publicApiSurface'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const indexSource = readFileSync(resolve(root, 'src/index.ts'), 'utf8')
const threeSource = readFileSync(resolve(root, 'src/three.ts'), 'utf8')

describe('stable public export baseline', () => {
  it('freezes named value and type exports from src/index.ts', () => {
    const parsed = parseBarrelExports(indexSource)
    expect(parsed.values).toEqual([...PUBLIC_VALUE_EXPORTS])
    expect(parsed.types).toEqual([...PUBLIC_TYPE_EXPORTS])
  })

  it('freezes runtime module keys for tellux', () => {
    expect(Object.keys(Tellux).sort()).toEqual([...PUBLIC_VALUE_EXPORTS])
    expect(Tellux.default).toBe(Tellux.tellux)
  })

  it('freezes named value and type exports from src/three.ts', () => {
    const parsed = parseBarrelExports(threeSource)
    expect(parsed.values).toEqual([...THREE_VALUE_EXPORTS])
    expect(parsed.types).toEqual([...THREE_TYPE_EXPORTS])
  })

  it('freezes runtime module keys for tellux/three', () => {
    expect(Object.keys(TelluxThree).sort()).toEqual([...THREE_VALUE_EXPORTS])
  })

  it('keeps tellux/three helper values out of the main tellux barrel', () => {
    const mainValues = new Set<string>(PUBLIC_VALUE_EXPORTS)
    for (const name of THREE_VALUE_EXPORTS) {
      expect(mainValues.has(name)).toBe(false)
    }
  })

  it('detects banned internal members in declaration text', () => {
    const hits = findBannedApiSurfaceHits([
      {
        file: 'HighlightManager.d.ts',
        source: 'export declare class HighlightManager { private syncStyleFromSettings(): void }'
      },
      {
        file: 'AtmosphereSettings.d.ts',
        source: 'export declare class AtmosphereSettings { private apply(): void }'
      },
      {
        file: 'HismManager.d.ts',
        source: 'export declare class HismLayerImpl {}'
      },
      {
        file: 'Camera.d.ts',
        source: 'export declare class Camera { onAllowUndergroundChange(): void }'
      },
      {
        file: 'Entity.d.ts',
        source: 'export interface EntityPickGraphics {}'
      }
    ])
    expect(hits.map((hit) => hit.pattern).sort()).toEqual([
      'EntityPickGraphics',
      'HismLayerImpl',
      'Settings.apply',
      'onAllowUndergroundChange',
      'syncStyleFromSettings'
    ])
  })
})
