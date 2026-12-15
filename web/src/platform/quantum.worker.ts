import { DoubleSlit } from "../physics/doubleSlit";
import { stepsToLimit } from "../physics/simulationLimit";
import type { WaveSettings, WaveRun } from "./quantumFiles";
let simulation: DoubleSlit | undefined,
  generation = 0;
const scope = self as unknown as DedicatedWorkerGlobalScope;
type Message =
  | {
      type: "init";
      generation: number;
      potential: Float32Array;
      settings: WaveSettings;
      run?: WaveRun;
    }
  | { type: "step"; generation: number; single?: boolean }
  | { type: "capture"; generation: number };
function sendFrame() {
  if (!simulation) return;
  const density = simulation.density();
  scope.postMessage(
    {
      type: "frame",
      generation,
      density,
      time: simulation.time,
      norm: simulation.norm(),
    },
    [density.buffer],
  );
}
scope.onmessage = (event: MessageEvent<Message>) => {
  const m = event.data;
  try {
    if (m.type === "init") {
      generation = m.generation;
      simulation = new DoubleSlit({
        potential: m.potential,
        packet: m.settings,
        absorb: m.settings.absorb,
      });
      if (m.run) {
        simulation.re.set(m.run.re);
        simulation.im.set(m.run.im);
        simulation.time = m.run.time;
      }
      sendFrame();
    } else if (simulation && m.generation === generation) {
      if (m.type === "step") {
        simulation.step(stepsToLimit(simulation.time, 1.2, m.single ? 1 : 6));
        sendFrame();
      } else
        scope.postMessage({
          type: "state",
          generation,
          re: Array.from(simulation.re),
          im: Array.from(simulation.im),
          time: simulation.time,
        });
    }
  } catch (error) {
    scope.postMessage({
      type: "error",
      generation,
      message: (error as Error).message,
    });
  }
};
