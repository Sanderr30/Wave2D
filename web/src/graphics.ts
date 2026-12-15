// Despite its name, this official PixiJS entry point replaces run-time code
// generation with static routines so script-src can omit 'unsafe-eval'.
import "pixi.js/unsafe-eval";
export { Application, Graphics, Text } from "pixi.js";
