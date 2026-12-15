import type { Graphics } from 'pixi.js'
import type { Layers, Point } from '../types'

export const colors = { trace: 0xff729c, comparison: 0xa8cd77, muted: 0x454759 }
export const mapX = (x: number, width: number) => width * (0.1 + (x + 6) / 12 * 0.8)

export function path(g: Graphics, points: Point[], color: number, width = 2, alpha = 1) {
  if (points.length < 2 || alpha === 0) return
  g.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i])
  g.stroke({ color, width, alpha })
}

export function drawAxis(layers: Layers, w: number, h: number, y: number, guides = true) {
  const left = w * 0.1, right = w * 0.9
  layers.grid.moveTo(left, y).lineTo(right, y).stroke({ color: colors.muted, width: 1 })
  for (let x = -6; x <= 6; x++) {
    const px = mapX(x, w)
    layers.grid.moveTo(px, y - 4).lineTo(px, y + 4).stroke({ color: colors.muted, alpha: 0.8, width: 1 })
    if (guides && x !== 0) layers.grid.moveTo(px, y - h * 0.2).lineTo(px, y + h * 0.14).stroke({ color: colors.muted, alpha: 0.12, width: 1 })
  }
  layers.details.moveTo(right - 7, y - 4).lineTo(right, y).lineTo(right - 7, y + 4).stroke({ color: 0x69758d, width: 1 })
  layers.xLabel.position.set(right + 14, y - 12)
}

export { planeProjection } from '../projection'
