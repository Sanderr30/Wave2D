# Wave2D double-slit experiment

An interactive, top-down simulation of the two-dimensional time-dependent
Schrödinger equation. It uses the split-step Fourier method (SSFM/SSFT) with
Strang splitting, a high reflecting double-slit potential, and smooth absorbing
edges.

The display is a colored complex wavefield, not a line graph:

- brightness is probability density, `|ψ|²`;
- hue is the complex phase of `ψ`;
- the silver vertical strip is the barrier and its two gaps are the slits.

## Run

```bash
python -m pip install -r requirements.txt
python wave2d.py
```

Controls: **Space** pauses/resumes, **R** resets, **C** switches between phase
color and probability-only color. The buttons and speed slider do the same.

To render a headless still image after a chosen number of time steps:

```bash
MPLBACKEND=Agg python wave2d.py --snapshot double_slit.png --steps 950
```

Run the numerical checks with:

```bash
pytest -q
```

The calculation uses dimensionless units with `ℏ = m = 1`.
