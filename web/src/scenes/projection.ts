import type { Point } from './types'

export interface Camera { yaw: number; elevation: number }
export const defaultCamera: Camera = { yaw: 0, elevation: 0.48 }

export function rotateCamera(camera: Camera, dx: number, dy: number): Camera {
  return {
    yaw: Math.atan2(Math.sin(camera.yaw + dx * Math.PI * 2), Math.cos(camera.yaw + dx * Math.PI * 2)),
    elevation: Math.max(0.18, Math.min(1.2, camera.elevation - dy * 2)),
  }
}

/** Orthographic floor basis shared by rendering and pointer hit testing. */
function basis(w: number, h: number, expansion: number, camera: Camera) {
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw)
  const horizontal = w * 0.8 / 12, shear = w * 0.017 * expansion
  const vertical = h * 0.19 / 4 * expansion * Math.sin(camera.elevation) / Math.sin(defaultCamera.elevation)
  let a = horizontal * c + shear * s, b = -horizontal * s + shear * c
  // Canvas rows increase downwards. At yaw=0 positive y recedes upwards,
  // matching both the plan view and the coordinates in the density CSV.
  let d = -vertical * s, e = -vertical * c
  // Keep the whole floor on screen while orbiting, including portrait viewports.
  const fit = Math.min(1, w * 0.47 / (6 * Math.abs(a) + 4 * Math.abs(b)), h * 0.27 / (6 * Math.abs(d) + 4 * Math.abs(e)))
  a *= fit; b *= fit; d *= fit; e *= fit
  return { a, b, d, e, z: fit * Math.cos(camera.elevation) / Math.cos(defaultCamera.elevation) }
}

/** z encodes drawn density height, not an extra physical dimension. */
export function planeProjection(w: number, h: number, expansion: number, camera: Camera = defaultCamera) {
  const { a, b, d, e, z: scaleZ } = basis(w, h, expansion, camera)
  return (x: number, y: number, z = 0): Point => [w * 0.5 + a * x + b * y, h * 0.54 + d * x + e * y - z * scaleZ]
}

export function floorPosition(px: number, py: number, w: number, h: number, camera: Camera = defaultCamera): Point {
  const { a, b, d, e } = basis(w, h, 1, camera)
  const x = px - w * 0.5, y = py - h * 0.54, determinant = a * e - b * d
  return [(e * x - b * y) / determinant, (a * y - d * x) / determinant]
}
