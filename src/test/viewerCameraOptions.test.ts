import { describe, expect, it } from 'vitest'

import { DEFAULT_CAMERA } from '../constants'
import { resolveViewerCameraOptions } from '../ViewerOptionsResolver'

describe('resolveViewerCameraOptions', () => {
  it('keeps the default position when only projection is provided', () => {
    const options = resolveViewerCameraOptions({
      projection: { far: 50_000_000 }
    })

    expect(options.position).toEqual(DEFAULT_CAMERA.destination)
    expect(options.heading).toBe(DEFAULT_CAMERA.orientation.heading)
    expect(options.pitch).toBe(DEFAULT_CAMERA.orientation.pitch)
    expect(options.roll).toBe(DEFAULT_CAMERA.orientation.roll)
    expect(options.projection.fov).toBe(DEFAULT_CAMERA.projection.fov)
    expect(options.projection.far).toBe(50_000_000)
  })

  it('reads a position tuple with required height', () => {
    const options = resolveViewerCameraOptions({
      position: [139.8, 35.6812, 1200],
      heading: 45
    })

    expect(options.position).toEqual({
      longitude: 139.8,
      latitude: 35.6812,
      height: 1200
    })
    expect(options.heading).toBe(45)
    expect(options.pitch).toBe(DEFAULT_CAMERA.orientation.pitch)
  })
})
