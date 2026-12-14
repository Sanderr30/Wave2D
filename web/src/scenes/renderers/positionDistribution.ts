import { getCopy } from '../../content/i18n'
import { gaussian } from '../../physics/gaussian'
import { binWidth, measurementMomentum, measurementSigma, positionHistogram } from '../measurements'
import type { Layers, Point, VisualState } from '../types'
import { colors, mapX, path } from './primitives'
import { drawMeasuredPosition } from './positionMeasurements'

export function drawPositionDistribution(layers: Layers, w: number, h: number, state: VisualState) {
  const base = h * 0.56
  const scale = Math.min(h * 0.43, 310)
  const observations = state.samples.length ? [...state.observations, ...state.samples] : state.observations
  const bins = positionHistogram(observations)
  for (let i = 0; i < bins.length; i++) {
    const x = -6 + i * binWidth
    const left = mapX(x, w), right = mapX(x + binWidth, w)
    layers.fill.rect(left + 1, base - bins[i] * scale, Math.max(1, right - left - 2), bins[i] * scale)
      .fill({ color: colors.cyan, alpha: 0.08 + state.densityMix * 0.25 })
  }
  const re: Point[] = [], im: Point[] = []
  const amplitude = Math.min(h * 0.22, 160)
  for (let i = 0; i <= 440; i++) {
    const x = -6 + i * 12 / 440
    const psi = gaussian(x, 0, 0, measurementSigma, measurementMomentum)
    re.push([mapX(x, w), base - psi.density * scale * state.densityMix - psi.re * amplitude * (1 - state.densityMix)])
    im.push([mapX(x, w), base - psi.im * amplitude])
  }
  path(layers.glow, re, colors.cyan, 8, state.progress * 0.06)
  path(layers.lines, re, state.densityMix > 0.5 ? colors.cyan : colors.blue, 2.4, state.progress)
  path(layers.lines, im, colors.cyan, 1.5, state.progress * (1 - state.densityMix) * 0.65)
  drawMeasuredPosition(layers, w, h, state)
  layers.label.text = `${observations.length} ${getCopy().measurements}`
  layers.label.style.fontSize = 15
  layers.label.position.set((w - layers.label.width) / 2, base + 60); layers.label.visible = true
}
