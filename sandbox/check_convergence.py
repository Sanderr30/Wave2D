"""Cross-check the lecture grid with NumPy. Run outside the quick pytest suite."""

from dataclasses import replace

import numpy as np

from wave2d import DoubleSlitSimulation, SimulationConfig


# Keep the physical domain, incident packet and nominal slit geometry fixed.
# These values deliberately match web/src/physics/doubleSlit.ts, not the
# independent defaults of the Matplotlib demo.
LECTURE = SimulationConfig(
    nx=256, ny=128, dt=0.001,
    packet_x=-3.6, packet_width_x=0.5, packet_width_y=1.1, wave_number=10,
    barrier_width=0.16, barrier_height=600, slit_separation=1.5, slit_width=0.65,
    absorber_width=1, absorber_strength=160,
)


def run(config: SimulationConfig) -> DoubleSlitSimulation:
    sim = DoubleSlitSimulation(config)
    sim.step(round(0.6 / config.dt))
    right = sim.probability[:, sim.x > 0.2].sum() * sim.dx * sim.dy
    print(
        f"{config.nx:3} × {config.ny:3}  dt={config.dt:8.6f}  "
        f"P(box)={sim.norm:.10f}  P(x>0.2)={right:.10f}", flush=True
    )
    return sim


def main() -> None:
    print("Time refinement at t = 0.6")
    sequence = [run(replace(LECTURE, dt=LECTURE.dt / 2**k)) for k in range(4)]
    errors = [
        np.sqrt(np.sum(np.abs(a.psi - b.psi) ** 2) * a.dx * a.dy)
        for a, b in zip(sequence, sequence[1:])
    ]
    print("L² differences", *[f"{v:.8g}" for v in errors])
    if not all(3.8 < e / f < 4.3 for e, f in zip(errors, errors[1:])):
        raise AssertionError("Unexpected time convergence of the Strang method")

    print("Space refinement at fixed dt and t = 0.6")
    for nx, ny in [(384, 192), (512, 256), (640, 320)]:
        run(replace(sequence[-1].config, nx=nx, ny=ny))


if __name__ == "__main__":
    main()
