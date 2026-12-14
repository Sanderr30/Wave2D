import numpy as np
import pytest

from wave2d import DoubleSlitSimulation, SimulationConfig, phase_density_rgb


def small_simulation() -> DoubleSlitSimulation:
    return DoubleSlitSimulation(SimulationConfig(nx=96, ny=64, dt=0.0005))


def test_initial_state_is_normalized_and_finite():
    sim = small_simulation()
    assert np.isfinite(sim.psi).all()
    assert abs(sim.norm - 1.0) < 1e-12


def test_slit_geometry_has_two_separate_openings():
    sim = small_simulation()
    wall_column = sim.wall_mask[:, np.argmin(np.abs(sim.x))]
    open_runs = []
    in_run = False
    for is_open in ~wall_column:
        if is_open and not in_run:
            open_runs.append(1)
            in_run = True
        elif not is_open:
            in_run = False
    # Domain beyond the finite grid wall is irrelevant; at this x column the
    # only open cells must form exactly the two slit runs.
    assert len(open_runs) == 2


def test_ssfm_step_changes_state_without_numerical_growth():
    sim = small_simulation()
    initial = sim.psi.copy()
    sim.step(12)
    assert sim.time == pytest.approx(12 * sim.config.dt)
    assert not np.allclose(sim.psi, initial)
    assert 0.999 < sim.norm <= 1.0000001
    assert np.isfinite(sim.psi).all()


def test_rgb_renderer_returns_bounded_image_and_marks_wall():
    sim = small_simulation()
    rgb = phase_density_rgb(sim.psi, sim.wall_mask)
    assert rgb.shape == (sim.config.ny, sim.config.nx, 3)
    assert np.all((rgb >= 0.0) & (rgb <= 1.0))
    assert np.allclose(rgb[sim.wall_mask][0], (0.72, 0.77, 0.84))
