# Schrödinger MVP

This is only an MVP of the application. Do not spend significant time designing an elaborate architecture or abstraction layer.

The goal is to produce something visually polished enough that I can already show it to a physics lecturer as a demonstration of the product concept.

Prioritize:

1. Visual clarity
2. Smooth animation
3. Correct basic physics representation
4. Fast iteration

Architecture comes after that.

## General Requirements

- Build a basic React application.
- Use a dark visual design.
- Keep the interface minimal. The visualization should occupy most of the screen.
- Avoid dashboard-like UI, large cards, sidebars, unnecessary borders, or excessive explanatory text.
- Text should be stored separately from scene implementation so translations can be added later.
- For now, only English is required.
- Implement a small scene selector/navigation control near the bottom of the screen.
- Navigation should remain visually unobtrusive so that it does not distract from the visualization.
- Any scene must be directly accessible in any order.
- Scenes must therefore initialize independently and must not depend on the user having viewed a previous scene.
- Animations should feel like lecture visuals rather than ordinary web UI animations.

## Scenes

| Scene | Purpose | What is shown | Minimal text | Animation / interaction |
|---|---|---|---|---|
| **1. Classical particle** | Establish the familiar classical model | A particle moving along a 1D axis. At every moment it has a concrete position \(x(t)\). | `Position: x` | Continuously animate the particle moving along the axis. |
| **2. Quantum particle** | Replace the idea of one definite position with a wave function | Start with a particle-like point and visually transform it into a 1D wave packet \(\psi(x)\). | `State: ψ(x)` | Smooth point → distributed wave-function transition. This animation happens entirely inside this scene. |
| **3. Probability** | Connect the wave function with observable position probabilities | Show a wave function \(\psi(x)\) and then emphasize/transform it into \( |\psi(x)|^2 \). | `Probability density: |ψ(x)|²` | Allow switching or smoothly morphing between the wave-function representation and probability density. Optionally show several sampled measurement positions. |
| **4. Evolution** | Introduce time evolution and the role of the Schrödinger equation | A 1D wave packet evolves over time, moving and spreading. | `ψ(x,t)` and the time-dependent Schrödinger equation | Play / pause / reset. The wave packet should visibly evolve over time. An analytic or simplified physically meaningful solution is sufficient for the MVP. |
| **5. From 1D to 2D** | Show the central conceptual transition from a 1D wave function to a spatial 2D field | Begin with a 1D probability curve and transform it into a 2D probability-density field \( |\psi(x,y)|^2 \). | `ψ(x,t) → ψ(x,y,t)` | Make this a strong visual transition. The 1D axis/curve should appear to expand into a 2D plane rather than simply switching between unrelated views. This entire transition must work independently inside this scene. |
| **6. Double-slit simulation** | Demonstrate that the application can visualize an actual quantum simulation rather than only predefined animations | A 2D wave packet propagates toward a barrier containing two slits, passes through the openings, and produces an interference pattern. Visualize \( |\psi(x,y,t)|^2 \). | `Double-slit experiment` | Play / pause / reset. Ultimately this scene should use a real numerical simulation based on the split-step Fourier method. |

## Physics / Visualization Scope

Scenes 1–5 do not require a general-purpose Schrödinger solver.

For the MVP, analytic solutions, procedural animation, or simplified numerical representations are acceptable as long as they communicate the intended physics correctly.

Scene 6 is different: the goal is eventually to demonstrate an actual numerical quantum simulation.

The rendering layer should conceptually receive a 2D field representing the wave function or probability density and visualize it.

For example:

```text
simulation
    ↓
complex ψ(x, y)
    ↓
|ψ(x, y)|²
    ↓
2D density visualization
```

Do not over-engineer this interface for the MVP.

## Design Direction

The application should feel closer to an interactive scientific presentation than to a conventional website.

Think:

- dark background
- large central visualization
- smooth motion
- very little text
- equations integrated into the visual composition
- subtle controls
- no unnecessary UI chrome

The visualization is the interface.
