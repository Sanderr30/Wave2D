import { getCopy } from '../../content/i18n'
import { gaussian } from '../../physics/gaussian'
import { measurementMomentum, measurementSigma } from '../measurements'
import type { Layers, Point, VisualState } from '../types'
import { colors, drawAxis, mapX, path } from './primitives'

/** Two synchronized views of one exact state, at the same x and t. */
export function drawWavePacket(layers: Layers, w: number, h: number, state: VisualState) {
  const waveBase = h * 0.47, densityBase = h * 0.74
  const time = state.time * 0.15
  const amplitude = Math.min(h * 0.16, 115)
  const densityScale = Math.min(h * 0.32, 240)
  drawAxis(layers, w, h, waveBase, false)
  drawAxis(layers, w, h, densityBase, false)
  const re: Point[] = [], im: Point[] = [], density: Point[] = []
  for (let i = 0; i <= 440; i++) {
    const x = -6 + 12 * i / 440
    const psi = gaussian(x, time, 0, measurementSigma, measurementMomentum)
    const px = mapX(x, w)
    re.push([px, waveBase - amplitude * psi.re])
    im.push([px, waveBase - amplitude * psi.im])
    density.push([px, densityBase - densityScale * psi.density])
  }
  layers.fill.moveTo(density[0][0], densityBase)
  for (const point of density) layers.fill.lineTo(...point)
  layers.fill.lineTo(density[density.length - 1][0], densityBase).closePath().fill({ color: colors.comparison, alpha: 0.07 })
  path(layers.glow, re, colors.trace, 8, 0.04)
  path(layers.lines, im, colors.comparison, 1.5, 0.6)
  path(layers.lines, re, colors.trace, 2.4)
  path(layers.lines, density, colors.comparison, 2.4)
  // A shared center guide makes the relationship between the two plots visible.
  const centerX = mapX(measurementMomentum * time, w)
  layers.details.moveTo(centerX, waveBase + 18).lineTo(centerX, densityBase - 12).stroke({ color: colors.comparison, alpha: 0.1, width: 1 })
  layers.yLabel.text = getCopy().waveFormula
  layers.yLabel.position.set(w * 0.1, waveBase - Math.min(h * 0.15, 102))
  layers.yLabel.visible = true; layers.yLabel.style.fontSize = 20
  layers.label.text = getCopy().densityTimeFormula
  layers.label.position.set(w * 0.1, densityBase - Math.min(h * 0.15, 102))
  layers.label.style.fontSize = 20; layers.label.visible = true
}
