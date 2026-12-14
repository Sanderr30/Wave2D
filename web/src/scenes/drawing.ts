import { Container, Graphics, Text } from 'pixi.js'
import { en } from '../content/en'
import type { SceneIndex } from '../content/en'
import type { Layers, VisualState } from './types'
import { drawAxis } from './renderers/primitives'
import { drawClassical } from './renderers/classical'
import { drawWavePacket } from './renderers/wavePacket'
import { drawProbabilitySurface } from './renderers/probabilitySurface'
import { drawPositionMeasurements } from './renderers/positionMeasurements'
import { drawPositionDistribution } from './renderers/positionDistribution'

/** Small renderer dispatcher; individual scenes own their drawing code. */
export class Drawing {
  container = new Container()
  private layers: Layers = {
    grid: new Graphics(), fill: new Graphics(), glow: new Graphics(),
    lines: new Graphics(), details: new Graphics(),
    label: new Text({ text: '', style: { fontFamily: 'IBM Plex Sans Variable, sans-serif', fontSize: 23, fill: 0xd7e2fa } }),
    xLabel: new Text({ text: en.x, style: { fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 20, fill: 0x8c95a7 } }),
    yLabel: new Text({ text: en.y, style: { fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 20, fill: 0x8c95a7 } }),
  }

  constructor() {
    this.container.addChild(...Object.values(this.layers))
  }

  draw(scene: SceneIndex, w: number, h: number, state: VisualState) {
    const layers = this.layers
    for (const g of [layers.grid, layers.fill, layers.glow, layers.lines, layers.details]) g.clear()
    layers.label.visible = false; layers.yLabel.visible = false
    layers.label.style.fontSize = 23
    layers.yLabel.text = en.y; layers.yLabel.style.fontSize = 20; layers.yLabel.alpha = 1
    if (scene < 3) drawAxis(layers, w, h, h * 0.56)
    if (scene === 0) drawClassical(layers, w, h, state)
    else if (scene === 1) drawPositionMeasurements(layers, w, h, state)
    else if (scene === 2) drawPositionDistribution(layers, w, h, state)
    else if (scene === 3) drawWavePacket(layers, w, h, state)
    else drawProbabilitySurface(layers, scene as 4 | 5 | 6, w, h, state)
  }

  destroy() { this.container.destroy({ children: true }) }
}
