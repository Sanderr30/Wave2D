import { gaussian } from '../../physics/gaussian'
import { binWidth, measurementMomentum, measurementSigma, positionHistogram } from '../measurements'
import type { Layers, Point, VisualState } from '../types'
import { colors, mapX, path } from './primitives'
import { drawMeasuredPosition } from './positionMeasurements'

export function drawPositionDistribution(layers: Layers, w: number, h: number, state: VisualState) {
  const base = h * 0.56
  const observations = state.samples.length ? [...state.observations, ...state.samples] : state.observations
  const bins = positionHistogram(observations)
  // Sparse batches can have a bin above 1. Fit theory and observations together.
  const scale = Math.min(h * 0.43 / Math.max(1, ...bins), 310)
  const densityAlpha = state.densityMix
  const waveAlpha = 1 - densityAlpha
  for (let i = 0; densityAlpha > 0 && i < bins.length; i++) {
    const x = -6 + i * binWidth
    const left = mapX(x, w), right = mapX(x + binWidth, w)
    layers.fill.rect(left + 1, base - bins[i] * scale, Math.max(1, right - left - 2), bins[i] * scale)
      .fill({ color: colors.comparison, alpha: densityAlpha * 0.33 })
  }
  const re: Point[] = [], im: Point[] = [], probability: Point[] = []
  const amplitude = Math.min(h * 0.22, 160)
  for (let i = 0; i <= 440; i++) {
    const x = -6 + i * 12 / 440
    const psi = gaussian(x, 0, 0, measurementSigma, measurementMomentum)
    probability.push([mapX(x, w), base - psi.density * scale])
    re.push([mapX(x, w), base - psi.re * amplitude])
    im.push([mapX(x, w), base - psi.im * amplitude])
  }
  // Switch opacity only. Interpolating ψ with |ψ|² could produce a negative
  // "density" and would mix quantities of different dimensions.
  const theory = densityAlpha * (state.samples.length ? 1 : state.progress)
  path(layers.glow, probability, colors.comparison, 8, theory * 0.06)
  path(layers.lines, probability, colors.comparison, 2.4, theory)
  path(layers.lines, re, colors.trace, 2.4, waveAlpha)
  path(layers.lines, im, colors.comparison, 1.5, waveAlpha * 0.65)
  if (densityAlpha === 1) drawMeasuredPosition(layers, w, h, state)
  layers.label.text = densityAlpha > 0.5 ? `N = ${observations.length}` : 'ψ(x,0)'
  layers.label.style.fontSize = 15
  layers.label.position.set((w - layers.label.width) / 2, base + 60); layers.label.visible = true
}
