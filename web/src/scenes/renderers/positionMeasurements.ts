import { getCopy } from '../../content/i18n'
import type { Layers, VisualState } from '../types'
import { colors, mapX } from './primitives'

export function drawMeasuredPosition(layers: Layers, w: number, h: number, state: VisualState, history = false) {
  // The reset value x=0 is not a measurement.
  if (!state.measurementCount) return
  const base = h * 0.56
  const px = mapX(state.measurementPosition, w)
  const age = state.measurementAge
  const opacity = Math.max(0.3, 1 - age * 0.8)
  if (history) {
    const previous = state.observations.slice(-9, -1)
    for (const [i, x] of previous.entries()) layers.details.circle(mapX(x, w), base, 2.5).fill({ color: colors.trace, alpha: 0.045 + i * 0.009 })
  }
  for (let r = 30; r > 7; r -= 4) layers.glow.circle(px, base, r).fill({ color: colors.comparison, alpha: 0.015 * opacity })
  layers.lines.circle(px, base, 6).fill({ color: 0xcce8a4, alpha: opacity })
  layers.lines.circle(px, base, 2.5).fill({ color: 0xffffff, alpha: opacity })
  if (age < 0.5) layers.details.circle(px, base, 10 + age * 28).stroke({ color: colors.comparison, width: 1, alpha: (0.5 - age) * 0.45 })
}

export function drawPositionMeasurements(layers: Layers, w: number, h: number, state: VisualState) {
  drawMeasuredPosition(layers, w, h, state, true)
  layers.label.text = state.measurementCount ? `${getCopy().measurement} ${state.measurementCount}   ·   x = ${state.measurementPosition.toFixed(2)}` : getCopy().measurementReady
  layers.label.style.fontSize = 16
  layers.label.position.set((w - layers.label.width) / 2, h * 0.56 + 60)
  layers.label.visible = true
}
