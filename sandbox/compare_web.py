"""Cross-check the actual TypeScript solver against NumPy on the lecture grid."""

from dataclasses import replace
from itertools import product
from pathlib import Path
import subprocess

import numpy as np

from check_convergence import LECTURE
from wave2d import DoubleSlitSimulation

WEB = Path(__file__).resolve().parents[1] / "web"
FRAMES, STEPS = 23, 50


def compare(k: int, sx: float, sy: float, slit: float) -> np.ndarray:
    config = replace(
        LECTURE, wave_number=k, packet_width_x=sx, packet_width_y=sy, slit_width=slit
    )
    sim = DoubleSlitSimulation(config)
    # One packet at a time. Both processes run on the same host. Each record
    # contains t, integral, Re ψ, Im ψ and the displayed float32 density.
    records = subprocess.check_output(
        ["node", "--import", "tsx", "scripts/propagation.ts",
         *map(str, (k, sx, sy, slit, FRAMES, STEPS))],
        cwd=WEB,
    )
    frames = np.frombuffer(records, dtype=np.float64).reshape(
        FRAMES, 2 + 3 * config.nx * config.ny
    )
    if not np.isfinite(frames).all() or np.max(np.diff(np.r_[1, frames[:, 1]])) > 1e-10:
        raise AssertionError("Nonfinite state or increasing probability")
    errors = np.zeros(5)
    for frame in frames:
        sim.step(STEPS)
        np.testing.assert_allclose(frame[0], sim.time, rtol=0, atol=1e-12)
        re, im, density = frame[2:].reshape(3, config.ny, config.nx)
        reference = sim.probability
        # The y-grid starts at -4 and excludes +4. Reflect about the actual y=0.
        np.testing.assert_allclose(density[1:], density[:0:-1], rtol=0, atol=1e-6)
        cell = sim.dx * sim.dy
        difference = density - reference
        errors = np.maximum(errors, [
            abs(frame[1] - sim.norm),
            abs(difference[:, sim.x > 0.2].sum() * cell),
            abs(density.max() - reference.max()),
            np.abs(difference).max(),
            np.sqrt(np.sum(np.abs(re + 1j * im - sim.psi) ** 2) * cell),
        ])
    return errors


def main() -> None:
    maximum = np.zeros(5)
    packets = list(product([6, 14], [0.35, 0.8], [0.6, 1.5], [0, 0.65]))
    for packet in packets:
        errors = compare(*packet)
        print("k, σx, σy, slit", packet, "absolute differences", errors, flush=True)
        if not (errors < [1e-8, 1e-8, 2e-7, 2e-7, 2e-7]).all():
            raise AssertionError(f"Web and NumPy fields differ for {packet}")
        maximum = np.maximum(maximum, errors)
    print(f"{len(packets) * FRAMES} states. Max errors in P, P(x>0.2), "
          f"peak, density, L²(ψ): {maximum}")


if __name__ == "__main__":
    main()
