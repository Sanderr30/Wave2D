"""Interactive 2-D double-slit Schrodinger simulation using the SSFM.

The units are dimensionless (hbar = mass = 1).  The simulation is intended as
an educational visualisation: a Gaussian matter-wave packet travels from left
to right and diffracts through two apertures in a finite potential barrier.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import matplotlib.pyplot as plt
from matplotlib.animation import FuncAnimation
from matplotlib.colors import hsv_to_rgb
from matplotlib.widgets import Button, Slider
import numpy as np


@dataclass(frozen=True)
class SimulationConfig:
    """Numerical and geometric parameters for the dimensionless experiment."""

    nx: int = 360
    ny: int = 240
    x_min: float = -6.0
    x_max: float = 6.0
    y_min: float = -4.0
    y_max: float = 4.0
    dt: float = 0.0005
    packet_x: float = -3.7
    packet_width_x: float = 0.55
    packet_width_y: float = 1.15
    wave_number: float = 15.0
    barrier_x: float = 0.0
    barrier_width: float = 0.13
    barrier_height: float = 800.0
    slit_separation: float = 1.35
    slit_width: float = 0.52
    absorber_width: float = 0.7
    absorber_strength: float = 240.0


def _coverage(offset: np.ndarray, width: float, spacing: float) -> np.ndarray:
    """Fraction of each finite grid cell inside a centred interval."""
    half_sum = (width + spacing) / 2
    return np.clip((half_sum - np.abs(offset)) / spacing, 0, min(1, width / spacing))


class DoubleSlitSimulation:
    """State and split-step Fourier evolution for the double-slit setup."""

    def __init__(self, config: SimulationConfig | None = None) -> None:
        self.config = config or SimulationConfig()
        c = self.config
        if not (
            c.nx >= 2 and c.ny >= 2
            and c.dt > 0 and c.x_max > c.x_min and c.y_max > c.y_min
            and c.packet_width_x > 0 and c.packet_width_y > 0
            and c.absorber_width > 0 and c.absorber_strength >= 0
            and c.barrier_width >= 0 and 0 <= c.slit_width <= c.slit_separation
        ):
            raise ValueError("Invalid grid, packet or barrier geometry")
        self.x = np.linspace(c.x_min, c.x_max, c.nx, endpoint=False)
        self.y = np.linspace(c.y_min, c.y_max, c.ny, endpoint=False)
        self.dx = (c.x_max - c.x_min) / c.nx
        self.dy = (c.y_max - c.y_min) / c.ny
        self.xx, self.yy = np.meshgrid(self.x, self.y)

        kx = 2.0 * np.pi * np.fft.fftfreq(c.nx, d=self.dx)
        ky = 2.0 * np.pi * np.fft.fftfreq(c.ny, d=self.dy)
        kxx, kyy = np.meshgrid(kx, ky)
        # exp(-i T dt), where T = -(1/2) laplacian and hbar = mass = 1.
        self.kinetic_step = np.exp(-0.5j * (kxx**2 + kyy**2) * c.dt)

        # Average V over each cell so that the requested geometry is preserved
        # on grid refinement. A zero-width slit must be closed even on a node.
        wall = _coverage(self.xx - c.barrier_x, c.barrier_width, self.dx)
        opening = sum(
            _coverage(self.yy - centre, c.slit_width, self.dy)
            for centre in (-c.slit_separation / 2, c.slit_separation / 2)
        )
        self.potential = c.barrier_height * wall * np.clip(1 - opening, 0, 1)
        self.wall_mask = self.potential > 0.5 * c.barrier_height

        # A smooth complex absorbing potential suppresses FFT wrap-around at
        # the outer boundary. It contributes real attenuation to this factor.
        edge_x = np.maximum(
            np.maximum(c.x_min + c.absorber_width - self.xx, 0.0),
            np.maximum(self.xx - (c.x_max - c.absorber_width), 0.0),
        ) / c.absorber_width
        edge_y = np.maximum(
            np.maximum(c.y_min + c.absorber_width - self.yy, 0.0),
            np.maximum(self.yy - (c.y_max - c.absorber_width), 0.0),
        ) / c.absorber_width
        absorbing_rate = c.absorber_strength * (edge_x**3 + edge_y**3)
        self.potential_half_step = np.exp(
            (-0.5 * absorbing_rate - 0.5j * self.potential) * c.dt
        )

        self.initial_state = self._make_initial_state()
        self.psi = self.initial_state.copy()
        self.time = 0.0

    def _make_initial_state(self) -> np.ndarray:
        c = self.config
        envelope = np.exp(
            -((self.xx - c.packet_x) ** 2) / (4 * c.packet_width_x**2)
            -(self.yy**2) / (4 * c.packet_width_y**2)
        )
        psi = envelope.astype(np.complex128) * np.exp(1j * c.wave_number * self.xx)
        norm = np.sqrt(np.sum(np.abs(psi) ** 2) * self.dx * self.dy)
        return psi / norm

    @property
    def probability(self) -> np.ndarray:
        return np.abs(self.psi) ** 2

    @property
    def norm(self) -> float:
        return float(np.sum(self.probability) * self.dx * self.dy)

    def reset(self) -> None:
        self.psi = self.initial_state.copy()
        self.time = 0.0

    def step(self, count: int = 1) -> None:
        """Advance with Strang splitting: A(dt/2) T(dt) A(dt/2)."""
        for _ in range(count):
            self.psi *= self.potential_half_step
            self.psi = np.fft.ifft2(np.fft.fft2(self.psi) * self.kinetic_step)
            self.psi *= self.potential_half_step
            self.time += self.config.dt


def phase_density_rgb(
    psi: np.ndarray, wall_mask: np.ndarray, probability_only: bool = False
) -> np.ndarray:
    """Map complex phase to hue and probability density to luminance."""
    density = np.abs(psi) ** 2
    # A fixed scale keeps an almost absorbed packet from appearing bright again.
    value = np.clip(density, 0.0, 1.0) ** 0.36

    if probability_only:
        # Inferno-like black -> red -> gold palette without an extra dependency.
        rgb = plt.get_cmap("inferno")(value)[..., :3]
        rgb *= value[..., None] ** 0.28
    else:
        hue = (np.angle(psi) + np.pi) / (2.0 * np.pi)
        saturation = np.full_like(value, 0.88)
        rgb = hsv_to_rgb(np.stack((hue, saturation, value), axis=-1))

    # Metallic wall, visually distinct from the quantum field.
    rgb[wall_mask] = (0.72, 0.77, 0.84)
    return rgb


def draw_field(ax, sim: DoubleSlitSimulation):
    """Keep the pixel centres on the FFT nodes in both views."""
    # imshow expects outer edges. The right end of each FFT interval is
    # excluded, so using (x_min, x_max) directly shifts every pixel by dx/2.
    return ax.imshow(
        phase_density_rgb(sim.psi, sim.wall_mask),
        origin="lower",
        extent=(
            sim.x[0] - sim.dx / 2, sim.x[-1] + sim.dx / 2,
            sim.y[0] - sim.dy / 2, sim.y[-1] + sim.dy / 2,
        ),
        interpolation="bilinear",
        aspect="equal",
    )


class SimulationViewer:
    PHASE_LEGEND = r"HSV value $=\min(|\psi|^2, 1)^{0.36}$   •   hue = phase"

    """Matplotlib animation and controls for a DoubleSlitSimulation."""

    def __init__(self, simulation: DoubleSlitSimulation, steps_per_frame: int = 8):
        self.sim = simulation
        self.steps_per_frame = steps_per_frame
        self.running = True
        self.probability_only = False

        self.fig, self.ax = plt.subplots(figsize=(13, 7.8), facecolor="#071019")
        self.fig.subplots_adjust(left=0.055, right=0.985, top=0.90, bottom=0.15)
        self.ax.set_facecolor("#020509")
        self.image = draw_field(self.ax, self.sim)
        self.ax.set_xlabel("x", color="#b8c7d9")
        self.ax.set_ylabel("y", color="#b8c7d9")
        self.ax.tick_params(colors="#8495a8")
        for spine in self.ax.spines.values():
            spine.set_color("#34495e")
        self.ax.set_title(
            "DOUBLE-SLIT QUANTUM WAVE  •  TOP VIEW",
            color="#e8f3ff",
            fontsize=15,
            fontweight="bold",
            pad=14,
        )
        self.status = self.ax.text(
            0.015,
            0.975,
            "",
            transform=self.ax.transAxes,
            va="top",
            color="white",
            fontsize=10,
            bbox={"facecolor": "#071019", "alpha": 0.72, "edgecolor": "none"},
        )
        self.legend = self.ax.text(
            0.985,
            0.025,
            self.PHASE_LEGEND,
            transform=self.ax.transAxes,
            ha="right",
            va="bottom",
            color="#dce9f7",
            fontsize=9,
            bbox={"facecolor": "#071019", "alpha": 0.68, "edgecolor": "none"},
        )

        pause_ax = self.fig.add_axes((0.065, 0.045, 0.105, 0.047))
        reset_ax = self.fig.add_axes((0.18, 0.045, 0.105, 0.047))
        palette_ax = self.fig.add_axes((0.295, 0.045, 0.13, 0.047))
        speed_ax = self.fig.add_axes((0.51, 0.054, 0.36, 0.027), facecolor="#172534")
        self.pause_button = Button(pause_ax, "Pause", color="#172534", hovercolor="#29435d")
        self.reset_button = Button(reset_ax, "Reset", color="#172534", hovercolor="#29435d")
        self.palette_button = Button(
            palette_ax, "Density", color="#172534", hovercolor="#29435d"
        )
        self.speed_slider = Slider(
            speed_ax, "speed", 1, 18, valinit=steps_per_frame, valstep=1, color="#41b6e6"
        )
        for button in (self.pause_button, self.reset_button, self.palette_button):
            button.label.set_color("white")
        self.speed_slider.label.set_color("#b8c7d9")
        self.speed_slider.valtext.set_color("#b8c7d9")
        self.pause_button.on_clicked(self._toggle_pause)
        self.reset_button.on_clicked(self._reset)
        self.palette_button.on_clicked(self._toggle_palette)
        self.speed_slider.on_changed(self._set_speed)
        self.fig.canvas.mpl_connect("key_press_event", self._on_key)

        self.animation = FuncAnimation(
            self.fig, self._update, init_func=self._draw, interval=32,
            blit=False, cache_frame_data=False
        )

    def _toggle_pause(self, _event=None) -> None:
        self.running = not self.running
        if self.running:
            self.animation.resume()
        else:
            self.animation.pause()
        self.pause_button.label.set_text("Pause" if self.running else "Resume")
        self._refresh()

    def _reset(self, _event=None) -> None:
        self.sim.reset()
        self._refresh()

    def _toggle_palette(self, _event=None) -> None:
        self.probability_only = not self.probability_only
        self.palette_button.label.set_text("Phase color" if self.probability_only else "Density")

        self.legend.set_text(
            "Probability density (0…1, nonlinear color scale)"
            if self.probability_only
            else self.PHASE_LEGEND
        )
        self._refresh()

    def _refresh(self) -> None:
        # A stopped animation has no timer to repaint after a keyboard shortcut.
        self._draw()
        self.fig.canvas.draw_idle()

    def _set_speed(self, value: float) -> None:
        self.steps_per_frame = int(value)

    def _on_key(self, event) -> None:
        if event.key == " ":
            self._toggle_pause()
        elif event.key and event.key.lower() == "r":
            self._reset()
        elif event.key and event.key.lower() == "c":
            self._toggle_palette()

    def _update(self, _frame):
        if self.running:
            self.sim.step(self.steps_per_frame)
            return self._draw()
        return self.image, self.status

    def _draw(self):
        self.image.set_data(
            phase_density_rgb(
                self.sim.psi, self.sim.wall_mask, self.probability_only
            )
        )
        state = "RUNNING" if self.running else "PAUSED"
        self.status.set_text(
            f"{state}   t = {self.sim.time:7.4f}   probability in box = {self.sim.norm:.4f}"
        )
        return self.image, self.status

    def show(self) -> None:
        plt.show()


def save_snapshot(sim: DoubleSlitSimulation, path: Path, steps: int) -> None:
    """Evolve headlessly and save the top-down field to a PNG."""
    sim.step(steps)
    fig, ax = plt.subplots(figsize=(12, 8), facecolor="#071019")
    draw_field(ax, sim)
    ax.set_title(f"Double-slit quantum wave — t = {sim.time:.4f}", color="white")
    ax.text(
        0.015, 0.025, SimulationViewer.PHASE_LEGEND, transform=ax.transAxes,
        color="#dce9f7", bbox={"facecolor": "#071019", "alpha": 0.68, "edgecolor": "none"},
    )
    ax.set_xlabel("x", color="#b8c7d9")
    ax.set_ylabel("y", color="#b8c7d9")
    ax.tick_params(colors="#8495a8")
    fig.tight_layout()
    fig.savefig(path, dpi=170, facecolor=fig.get_facecolor())
    plt.close(fig)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--snapshot", type=Path, help="save a PNG instead of opening the animation"
    )
    parser.add_argument(
        "--steps", type=int, default=950, help="simulation steps for --snapshot (default: 950)"
    )
    parser.add_argument(
        "--steps-per-frame", type=int, default=8, help="initial animation speed"
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    sim = DoubleSlitSimulation()
    if args.snapshot:
        save_snapshot(sim, args.snapshot, args.steps)
        print(f"Saved {args.snapshot} (t={sim.time:.4f}, probability={sim.norm:.5f})")
    else:
        SimulationViewer(sim, steps_per_frame=args.steps_per_frame).show()


if __name__ == "__main__":
    main()
