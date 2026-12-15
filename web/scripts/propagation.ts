// Paired with sandbox/compare_web.py. Write local, native-endian float64
// records to a pipe. Never store the full run or round the phase for display.
import { once } from "node:events";
import { config, DoubleSlit } from "../src/physics/doubleSlit.ts";

const [k, sigmaX, sigmaY, slitWidth, frames, steps] = process.argv
  .slice(2)
  .map(Number);
const sim = new DoubleSlit({ packet: { k, sigmaX, sigmaY }, slitWidth });
const n = config.nx * config.ny;
for (let i = 0; i < frames; i++) {
  sim.step(steps);
  const frame = new Float64Array(2 + 3 * n);
  frame[0] = sim.time;
  frame[1] = sim.norm();
  frame.set(sim.re, 2);
  frame.set(sim.im, 2 + n);
  frame.set(sim.density(), 2 + 2 * n);
  if (!process.stdout.write(Buffer.from(frame.buffer)))
    await once(process.stdout, "drain");
}
