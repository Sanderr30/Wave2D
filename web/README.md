> Актуальный интерфейс и запуск: [README в корне](../README.md). Ниже сохранён технический справочник исходных сцен. Описанные здесь старое меню, числовые клавиши и переключатель языка относятся к исходнику: в новой версии сцены встроены в русскоязычный курс, со своей общей навигацией. Расчёты и границы применимости описаны в [проверке физики](../PHYSICS.md).

# Wave2D Web

An interactive physics lecture collection. Choose Polarization of light (7 scenes), The Schrödinger equation (7 scenes), or Atomic structure and bonding (11 scenes) from the opening menu. Every scene is independently accessible. React + TypeScript + Vite, PixiJS graphics, and GSAP transitions.

## Atomic structure lecture

Open `/#atomic/rutherford`, or choose the atomic physics card. The lecture follows `docs/lectures/02-atomic-structure.md`, with the sp³/methane bridge described in `docs/lectures/interactive-lecture-plans.md`. English and Russian are both available through the existing home-page switch.

The eleven scenes are Rutherford scattering, classical collapse, Bohr states, transitions and spectra, Franck–Hertz, hydrogen orbitals, Stern–Gerlach, Pauli shell filling, Zeeman splitting/selection rules, the sp³ basis, and methane assembly.

- Use the scene dropdown to jump to any scene, including scenes 10–11. Arrow keys move between scenes; 1–9 select the first nine. Space toggles playback; R resets the current scene; F toggles fullscreen. R/F also work with a Russian keyboard layout.
- Animated explanations stop after six seconds for discussion. Play replays completed explanations. Reduced-motion preferences start paused. Static orbital, Pauli, and Zeeman views have reset controls and direct manipulation.
- Scattering: compare a schematic Thomson model with analytic repulsive Coulomb paths; vary signed impact parameter. The enlarged nucleus and animation speed are illustrative.
- Bohr: choose n = 1–6 and Z = 1–3 for a one-electron ion. Radii use a₀ = 52.9177 pm, and energies use −13.605693 Z²/n² eV. The level ladder rescales with Z². Orbits are explicitly historical, not modern electron trajectories.
- Spectra: choose valid upper/lower levels; read photon energy and wavelength. The logarithmic axis spans 90–8000 nm. Lines share the selected final level, including the infrared series through n = 5. The energies assume a fixed nucleus. Emit photon replays the transition. These are gross hydrogen lines, with sublevel selection rules introduced later.
- Franck–Hertz: a 4.9 eV excitation threshold gives discrete electron energy losses; the collector curve is explicitly schematic and not experimental data.
- Orbitals: choose valid n, l, m (up to n = 4), then drag to rotate. The cloud uses deterministic inverse-CDF samples of normalized hydrogen radial functions and complex spherical harmonics. ±m densities agree; these are not the real pₓ/pᵧ basis. Samples stay fixed under rotation. Radial nodes, angular momentum, and shell capacity update with the state.
- Stern–Gerlach: vary the signed field gradient; zero merges the two silver-atom branches. This demonstrates spin projections, not a spinning charged sphere.
- Pauli: add ↑/↓ to orbital boxes; duplicate states and a third electron are rejected. Carbon and neon presets show 2p² and 2p⁶; clear or select s/p/d to build a subshell manually. Hund’s rule is explained separately from Pauli exclusion.
- Zeeman: vary B = 0–10 T and compare 2p→1s, 2s→1s, 3d→2p, and 3d→1s, including spin flip. The orbital model uses ΔE = μB m B, neglects spin/fine structure, and enlarges the splitting. “Forbidden” refers specifically to electric-dipole transitions.
- sp³ and methane: scrub the basis/assembly view, drag to rotate, and toggle hybrid lobes. Four orthonormal hybrid combinations point toward tetrahedral directions with pairwise angle arccos(−1/3). Lobe surfaces and assembly are schematic, not an electronic-structure calculation or a reaction simulation.

Implementation: `src/content/atomic.ts` and `atomic-ru.ts` hold text; `src/atomic/physics.ts` contains formulas and sampling; `useAtomicLecture.ts` manages independent scene state; SVG handles explanatory diagrams and PixiJS handles orbital/molecular views. Tests check orbital normalization, sampling distributions, spectral wavelengths, scattering geometry, exclusion, orthogonality, selection rules, dependent controls, deep links, keyboard menus, localization, and animation cleanup.

Background checks: [Franck–Hertz lab notes](https://web.physics.utah.edu/~detar/phys6720/handouts/fh/franck_hertz.html), [OpenStax hydrogen states](https://openstax.org/books/university-physics-volume-3/pages/8-1-the-hydrogen-atom), [electron spin](https://openstax.org/books/university-physics-volume-3/pages/8-3-electron-spin), [selection rules](https://openstax.org/books/university-physics-volume-3/pages/8-5-atomic-spectra-and-x-rays), and [methane hybridization](https://openstax.org/books/organic-chemistry/pages/1-6-sp3-hybrid-orbitals-and-the-structure-of-methane).

## Polarization lecture

Open `/#polarization/pulse`, or choose the optics card in the lecture menu. The header’s **Lectures** link returns to the collection. Existing Schrödinger bookmarks such as `/#double-slit` continue to work.

The lecture follows `docs/lectures/01-polarization.md`:

1. **A finite pulse**: animate a localized wave packet and change emission duration; the length readout uses ℓ = c Δt.
2. **Linear polarization**: rotate the transverse electric field, with a synchronized end-on vector view.
3. **Through a polarizer**: rotate an ideal analyzer and compare the projected field with Malus’s-law intensity.
4. **Degree of polarization**: vary a polarized/unpolarized mixture and rotate its analyzer. Play sweeps the analyzer; dragging its slider pauses the sweep. The contrast measures the degree of linear polarization. Zero contrast gives half-intensity at every angle, also for circular polarization.
5. **Circular & elliptical**: adjust relative component phase and amplitude, or use the three presets. The end-on trace represents the electric-field tip at a fixed position.
6. **The Nicol prism**: an optical schematic shows ordinary-ray reflection and absorption and extraordinary-ray transmission.
7. **Brewster reflection**: adjust incidence and glass index; Snell’s law determines refraction and Fresnel equations determine s/p reflectance. **Set Brewster angle** sets the p-reflection zero for the selected index.

Arrow keys, 1–7, Space, R, and F use the same lecture controls. Static prism/reflection diagrams have reset controls; animated scenes also have play/pause. Reduced-motion preferences start animations paused. Each scene initializes independently, and reset restores its controls.

Optical diagrams are teaching schematics, not ray tracing through a fully anisotropic crystal. The ideal vacuum pulse uses the intensity-envelope FWHM as its duration. Its carrier and envelope move together. Brewster’s angle is calculated from the selected refractive index rather than fixed to the approximate value in the notes. The formulas follow [OpenStax’s polarization treatment](https://openstax.org/books/university-physics-volume-3/pages/1-7-polarization).

Polarization copy lives in `src/content/polarization.ts`, formulas in `src/polarization/physics.ts`, and rendering/controls in `src/polarization/`. Wave scenes use PixiJS; optical diagrams and the intensity plot use SVG. `src/components/LectureLibrary.tsx` and `src/library.css` implement the collection menu.

## Run

```sh
cd web
npm install
npm run dev
```

Open the local URL printed by Vite. Use Node.js 22.18+ (or 24+) for the TypeScript physics tests.

```sh
npm run build
npm run preview
npm test
```

## Lecture controls

- Bottom-right menu button: open a dropdown and select any independently initialized scene. Scene names and titles stay in the menu.
- Move the pointer to the top edge to reveal the compact header and fullscreen button. Keyboard focus also reveals it; touch users can tap the top edge.
- Small play/pause and reset buttons sit in the bottom-left corner.
- **← / →**: previous / next. **1–7**: select a scene.
- **Space**: play / pause. **R**: reset. **F**: fullscreen.
- Scene 2: the particle appears at a new independently measured position every 0.72 seconds. These are repeated preparations, not one particle following a random path.
- Scene 3: measured positions build a normalized histogram. The predicted density appears gradually; switch to the wave function or add 48 more independent samples.
- Scene 4: two synchronized plots show the evolving wave function above and its position probability density below. Play/pause and reset affect both together.
- The 1D-to-2D transformation plays automatically. Use the transport controls to pause or replay.
- Evolution and Double slit stop at the end of their runs. Play starts a new run.
- Scene URLs are bookmarkable, e.g. `/#double-slit`.
- Reduced-motion preferences start scenes paused; Play enables animation.
- Scene 6: change both slit opening widths using the glass slider. Widths are dimensionless, from 0 to 1.15 in increments of 0.01. Each change starts the same incident packet again with the new barrier geometry; pausing is preserved.
- Scene 7: select Draw, Eraser, or Rotate and drag on the tilted plane to paint a finite potential barrier. Drawing pauses and restarts the packet; press Play to evolve it. Reset replays the packet while retaining the drawing. Drawings also persist when switching scenes, until the page is reloaded. Direct entry: `/#potential`.
- Scenes 6 and 7: drag to orbit the view (select Rotate in scene 7), or use Reset view to restore the original angle. Rotation changes the projection while retaining the wave field and painted potential. Drawing uses the inverse of the current projection.
- The **End t** input controls the simulation time limit for scenes 6 and 7. Enter a positive value and press Enter or leave the input to apply it. Limits are quantized to the solver timestep (0.001). Increasing a completed run’s limit allows Play to continue from its current state; decreasing below the current time pauses it. Reset retains the selected limit. Longer runs use the same absorbing edges, so outgoing probability fades as it leaves the finite domain.
- Scene navigation uses a brief blur/fade, with the new scene initialized between its two phases. The 5 → 6 geometric transformation bypasses this effect. Reduced-motion preferences disable blur transitions.

## Physics

Scenes 2–4 share the same Gaussian prepared state (initial position standard deviation 1.15, mean position zero, momentum 1.65 in dimensionless units). Each position outcome is independent. Scene 3's histogram uses measured frequencies divided by sample count and bin width; the smooth curve is the predicted density. The histogram combines up to 480 recent automatic outcomes with up to 480 manual outcomes in batches of 48. N counts only the displayed sample. The wave-function view hides the bins. Blue shows Re ψ and cyan shows Im ψ; neither signed component is a probability. Density is their squared magnitude. Scene 4 uses the exact free Gaussian with ℏ = m = 1, including motion, spreading, and phase chirp. The top plot contains Re ψ and Im ψ; the lower plot shows their squared magnitude at the same x and t. A shared center guide connects the views. The finite display window may eventually clip the packet; the state itself is not renormalized.

Scene 5 expands a Gaussian cross-section into a separable 2D Gaussian state. Height and brightness encode density; height is not a third physical dimension. This is a conceptual transition, not numerical time evolution.

Scene 6 runs an actual 2D split-step Fourier Schrödinger simulation in a Web Worker, adapted from `../sandbox/wave2d.py`. Strang splitting applies a high finite double-slit potential and kinetic propagator on a 256 × 128 grid. The imaginary potential has a cubic ramp over the last dimensionless unit at each edge, with strength 160. It suppresses periodic FFT wrap-around. Remaining probability decreases as waves leave the domain; reflection at the wall is retained. Brightness encodes |ψ|² with a fixed nonlinear transfer function to reveal weaker diffraction fringes.

Scenes 5 and 6 share one canvas and one tilted-plane projection. Going from 5 to 6 moves and reshapes the Gaussian into the incident packet, raises the density surface, and introduces the slit barrier before numerical propagation begins. The floor and raised graph both sample the same numerical density. Height is linear in |ψ|² with a fixed scale; it does not represent a third spatial dimension. The layout transition is an explanatory animation, separate from the physical time evolution. Direct entry to scene 6 starts with its own incident packet.

Parameters are chosen for a responsive demonstration, not precision research. Tests cover FFT behavior, Gaussian normalization and spreading, position sampling, histogram normalization, unitary free evolution, slit geometry, reflection, transmission, symmetry, and interference contrast. Presentation regression checks cover menu clicks, focus loss, keyboard access, actual scene/URL navigation, transition continuity, direct scene entry, pausing, resetting, worker cleanup, stale replies, and field interpolation.

The slit-width setting is shared by the solver and barrier renderer. Wider/narrower openings change the finite potential used during numerical evolution. Rapid slider changes discard older worker frames. The potential is averaged over each grid cell in both directions. Below one grid cell, the aperture cell receives a progressively higher effective potential as the width approaches zero; zero produces a fully closed finite barrier. This is a grid approximation, not a precision model of sub-cell apertures.

Scene 7 uses the same numerical solver and incident packet with a custom painted potential instead of a double slit. Draw paints V = 600 and Eraser restores V = 0. The fixed brush radius is 0.18 in dimensionless units. Painted barriers appear in pale violet on the floor; the blue/cyan surface is probability density. Pointer coordinates are mapped to the floor plane, independently of surface height. Each completed stroke submits the potential to the worker; transient previews invalidate older frames without rebuilding the solver on every pointer move.

## Language and typography

The home-page **English / Русский** switch translates the collection and both lectures, including menus, controls, screen-reader descriptions, and canvas/diagram labels. The choice is saved in `localStorage` under `wave2d.language`, applies to direct scene links, and updates the document language and title. English is the default. If storage is unavailable, switching still works for the current visit. R/F shortcuts also work with a Russian keyboard layout.

English and Russian dictionaries live in `src/content/`. Translation types require the same keys and scene structure. `i18n.ts` supplies reactive React hooks and a draw-time accessor for Pixi labels; it does not translate scene IDs or equations.

The application bundles Onest for the interface and JetBrains Mono for instrument readings, with local Cyrillic subsets. KaTeX renders equations. Click a formula in the editor to change its LaTeX source.

## Visual design

Slide controls and experiments share a dark graphite background, visible focus rings and compact line icons. Rose and green distinguish the main and comparison traces. Orange marks actions, potentials and selected physical features. Spectrum plots retain wavelength-specific colours.

Shared theme tokens live in `src/styles.css` and `src/platform/platform.css`. The editor exports [portable backups](../AUTHORING.md) containing original image data. The [server](../STORAGE.md) can store those attachments on disk or in a private S3 bucket. `src/components/glass.css` retains the existing surface class name but now defines flat, opaque instrument controls. The scene menu and presentation chrome use the same neutral styling.

## Files

- `src/content/en.ts`: English UI and lecture text.
- `src/App.tsx`: presentation composition.
- `src/components/`: header, scene dropdown, playback, probability controls, potential editor, equations, and their styles.
- `src/hooks/`: lecture state/keyboard navigation and persistent Pixi canvas lifecycle.
- `src/scenes/SceneRuntime.ts`: animation timing and worker lifecycle.
- `src/scenes/projection.ts`: orbit projection and inverse floor coordinates.
- `src/scenes/transitions.ts`: blur/fade timing and the 5 → 6 exception.
- `src/scenes/renderers/`: classical particle, 1D wave packet, shared 2D/3D density surface, and drawing/sampling helpers.
- `src/physics/`: analytic Gaussian, FFT, numerical solver, and worker.

No backend or account is needed. Fonts are bundled locally; the lecture needs no external network requests at runtime. Deploy the static `dist/` folder after building.
