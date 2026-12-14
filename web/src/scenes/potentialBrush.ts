import { config } from '../physics/doubleSlit'
import type { Point } from './types'

export const brushRadius = 0.18

export { floorPosition } from './projection'

/** Paint distance to a segment, so fast pointer strokes leave no gaps. */
export function paintPotential(field: Float32Array, from: Point, to: Point, erase: boolean) {
  const result = field.slice()
  const { nx, ny, width, height, barrierHeight } = config
  const dx = width / nx, dy = height / ny
  const minI = Math.max(0, Math.ceil((Math.min(from[0], to[0]) - brushRadius + width / 2) / dx))
  const maxI = Math.min(nx - 1, Math.floor((Math.max(from[0], to[0]) + brushRadius + width / 2) / dx))
  const minJ = Math.max(0, Math.ceil((Math.min(from[1], to[1]) - brushRadius + height / 2) / dy))
  const maxJ = Math.min(ny - 1, Math.floor((Math.max(from[1], to[1]) + brushRadius + height / 2) / dy))
  const vx = to[0] - from[0], vy = to[1] - from[1], length = vx * vx + vy * vy
  for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) {
    const x = -width / 2 + i * dx, y = -height / 2 + j * dy
    const t = length ? Math.max(0, Math.min(1, ((x - from[0]) * vx + (y - from[1]) * vy) / length)) : 0
    if ((x - from[0] - t * vx) ** 2 + (y - from[1] - t * vy) ** 2 <= brushRadius ** 2) result[j * nx + i] = erase ? 0 : barrierHeight
  }
  return result
}
