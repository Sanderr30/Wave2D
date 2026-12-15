# Wave2D double-slit experiment

An interactive, top-down simulation of the two-dimensional time-dependent
Schrödinger equation. It uses the split-step Fourier method (SSFM/SSFT) with
Strang splitting, a high reflecting double-slit potential, and smooth absorbing
edges.

The display is the complex wavefield on a fixed scale.

- in phase mode the HSV value is `min(|ψ|², 1)^0.36` to reveal weak fringes,
- hue is the complex phase of `ψ`,
- the silver vertical strip is the barrier and its two gaps are the slits.

## Run

```bash
python -m pip install --upgrade 'pip>=26.2'
python -m pip install -r requirements.txt
python wave2d.py
```

Controls: **Space** pauses/resumes, **R** resets, **C** switches between phase
color and density color. The buttons and speed slider do the same.

To render a headless still image after a chosen number of time steps:

```bash
MPLBACKEND=Agg python wave2d.py --snapshot double_slit.png --steps 950
```

Run the numerical checks with:

```bash
pytest -q
```

The calculation uses dimensionless units with `ℏ = m = 1`. The FFT uses
periodic boundaries. A cubic absorbing layer reduces wrap-around, with
some residual reflection. The number in the corner is the integral of
`|ψ|²` over the box. It decreases when probability leaves through the
absorber. The wall is finite, with cell-averaged potential at the edges.
The default packet and grid differ from those in the web demo.

For the longer time and grid refinement check of the web lecture settings
run `MPLBACKEND=Agg python check_convergence.py`. It reports probabilities
at a fixed time, including the same half-plane used by the web readout.
These finite-time integrals include the effects of edge absorption.

To compare the complex wavefunctions and displayed densities of the two
solvers, install Node.js 24 and run `npm --prefix ../web ci` once from this
directory. Then run `MPLBACKEND=Agg python compare_web.py`. This checks
16 packet and aperture settings at 23 times. Agreement on the same grid
does not measure the effect of spatial resolution.
