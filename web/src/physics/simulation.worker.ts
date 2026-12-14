import { stepsToLimit } from './simulationLimit'
import { config, DoubleSlit } from './doubleSlit'

let simulation = new DoubleSlit()
// Request-driven stepping keeps pause exact and prevents a queue of stale frames.
self.onmessage = (event: MessageEvent<{ type: 'reset' | 'step'; count?: number; endTime?: number; slitWidth?: number; potential?: Float32Array; generation: number }>) => {
  const { type, generation } = event.data
  if (type === 'reset') simulation = new DoubleSlit({ slitWidth: event.data.slitWidth, potential: event.data.potential })
  else simulation.step(stepsToLimit(simulation.time, event.data.endTime ?? config.endTime, event.data.count ?? 2))
  const density = simulation.density()
  self.postMessage({ density, time: simulation.time, norm: simulation.norm(), generation }, { transfer: [density.buffer] })
}
