// Despite its name, this official PixiJS entry point replaces run-time code
// generation with static routines so script-src can omit 'unsafe-eval'.
import "pixi.js/unsafe-eval";
import type { Application, Ticker } from "pixi.js";
export { Application, Graphics, Text } from "pixi.js";

// Keep the clock for worker results, camera input and transitions. Pixi's
// automatic render would resubmit even a paused 32,768-vertex surface.
export function startScene(
  app: Application,
  host: HTMLDivElement,
  draw: (ticker: Ticker, invalidated: boolean) => boolean,
) {
  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === app.screen.width && height === app.screen.height) return;
    app.renderer.resize(width, height);
    invalidate();
  };
  host.appendChild(app.canvas);
  app.canvas.setAttribute("aria-hidden", "true");
  app.canvas.addEventListener("webglcontextrestored", invalidate);
  const observer = new ResizeObserver(resize);
  resize();
  observer.observe(host);
  app.ticker.maxFPS = 60;
  app.ticker.remove(app.render, app);
  app.ticker.add((ticker) => {
    if (draw(ticker, dirty)) {
      app.render();
      dirty = false;
    }
  });
  app.start();
  return () => {
    app.stop();
    observer.disconnect();
    app.canvas.removeEventListener("webglcontextrestored", invalidate);
  };
}
