import matplotlib.pyplot as plt
import numpy as np
import pytest

from wave2d import DoubleSlitSimulation, SimulationConfig, SimulationViewer, phase_density_rgb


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


def test_closed_barrier_suppresses_return_through_periodic_boundary():
    sim = DoubleSlitSimulation(SimulationConfig(slit_width=0))
    sim.step(900)
    assert np.sum(sim.probability[:, sim.x < -0.1]) * sim.dx * sim.dy > 0.98
    sim.step(700)
    assert np.sum(sim.probability[:, sim.x > 0.1]) * sim.dx * sim.dy < 0.0002


@pytest.mark.parametrize("ny", [64, 128, 240])
def test_wall_area_and_zero_width_slits_on_grid_nodes(ny):
    for width in [0, 0.01, 0.25, 0.52, 1.15]:
        c = SimulationConfig(nx=128, ny=ny, slit_width=width, slit_separation=1.5)
        sim = DoubleSlitSimulation(c)
        integral = np.sum(sim.potential) * sim.dx * sim.dy
        expected = c.barrier_height * c.barrier_width * (8 - 2 * width)
        assert integral == pytest.approx(expected, abs=1e-10)
        if not width:
            assert np.all(sim.potential[:, c.nx // 2] == c.barrier_height)


def test_periodic_solver_is_unitary_and_time_reversible_with_real_potential():
    sim = DoubleSlitSimulation(SimulationConfig(nx=128, ny=64, absorber_strength=0))
    sim.step(600)
    assert sim.norm == pytest.approx(1.0, abs=2e-12)
    sim.psi = sim.psi.conjugate()
    sim.step(600)
    np.testing.assert_allclose(sim.psi.conjugate(), sim.initial_state, atol=2e-12)


def test_phase_palette_does_not_amplify_the_residual_packet():
    mask = np.array([[False]])
    psi = np.array([[0.5 + 0.2j]])
    rgb = phase_density_rgb(psi, mask)
    faded = phase_density_rgb(0.01 * psi, mask)
    np.testing.assert_allclose(faded, rgb * (0.01 ** 2) ** 0.36)


def test_plot_centres_and_controls_follow_the_current_complex_field():
    sim = small_simulation()
    viewer = SimulationViewer(sim)
    try:
        viewer.fig.canvas.draw()
        assert sim.time == 0
        x0, x1, y0, y1 = viewer.image.get_extent()
        np.testing.assert_allclose(
            x0 + (np.arange(sim.config.nx) + 0.5) * (x1 - x0) / sim.config.nx, sim.x
        )
        np.testing.assert_allclose(
            y0 + (np.arange(sim.config.ny) + 0.5) * (y1 - y0) / sim.config.ny, sim.y
        )
        assert viewer.image.origin == "lower"
        viewer.speed_slider.set_val(3)
        viewer._update(0)
        viewer._toggle_pause()
        viewer._update(1)
        assert sim.time == pytest.approx(3 * sim.config.dt)
        assert "PAUSED" in viewer.status.get_text()
        viewer._toggle_palette()
        np.testing.assert_allclose(
            viewer.image.get_array(), phase_density_rgb(sim.psi, sim.wall_mask, True)
        )
        viewer._reset()
        assert sim.time == 0
        np.testing.assert_allclose(
            viewer.image.get_array(), phase_density_rgb(sim.initial_state, sim.wall_mask, True)
        )
        viewer._toggle_pause()
        viewer._update(2)
        assert sim.time == pytest.approx(3 * sim.config.dt)
    finally:
        plt.close(viewer.fig)
