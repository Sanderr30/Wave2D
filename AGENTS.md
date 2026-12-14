# Wave2D Web

Wave2D Web is an interactive presentation platform for teaching physics.

The goal is to provide lecturers with a presentation medium that can do things traditional PowerPoint slides cannot do well: progressive explanations, animation, interactive diagrams, simulations, and other dynamic content.

The platform complements the blackboard rather than replacing it. Mathematics, derivations, and live reasoning can remain on the board, while the projector is used for prepared visual and interactive material.

## Product philosophy

We are **not** trying to invent new physical interpretations or meanings.

Visualizations, simulations, animations, diagrams, and analogies are tools for explaining concepts. They should follow the abstractions and simplifications already used for teaching.

A presentation may progressively build an idea:

`initial concept → add detail → animate → interact → continue explanation`

rather than presenting a sequence of disconnected static slides.

## Current stage

We are building an MVP by creating a short interactive presentation for a lecture about the Schrödinger equation.

The goal of the MVP is to demonstrate the **lecture experience**, not to build a comprehensive quantum-physics simulator.

The MVP should be usable by a lecturer in a real classroom and demonstrate why an interactive web presentation can be useful compared with ordinary slides.

## Technology

The presentation should feel polished, fluid, and visually engaging.

Our primary stack is:

React for the presentation structure, UI, controls, and application state.

PixiJS for rich 2D graphics and interactive scenes.

GSAP for animations, transitions, and progressive visual explanations.

Do not use PixiJS merely because it is available. Ordinary presentation content and UI should remain in React/HTML/CSS when appropriate. PixiJS is intended for scenes that benefit from canvas rendering, animation, or rich interaction.

Additional technologies should be introduced only when they solve a concrete problem required by the presentation.
