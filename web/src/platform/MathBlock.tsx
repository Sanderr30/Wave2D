import { useMemo, useRef, useLayoutEffect } from "react";
import katex from "katex";

export const mathOptions = {
  output: "htmlAndMathml",
  throwOnError: false,
  trust: false,
  strict: "error",
  maxExpand: 1000,
  maxSize: 20,
} as const;

export function validFormula(value: string) {
  if (!value.trim()) return true;
  try {
    katex.renderToString(value, { ...mathOptions, throwOnError: true });
    return true;
  } catch {
    return false;
  }
}

/** Only KaTeX generates markup; external HTML is never accepted. */
export function MathBlock({ value }: { value: string }) {
  const html = useMemo(() => katex.renderToString(value, mathOptions), [value]);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    const math = box.querySelector<HTMLElement>(".katex");
    if (!math || !box.closest(".slide-paper")) return;
    const fit = () => {
      const css = getComputedStyle(box);
      const width =
        box.clientWidth -
        parseFloat(css.paddingLeft) -
        parseFloat(css.paddingRight);
      if (width <= 0) return;
      // Measuring at the previous zoom can oscillate as the renderer rounds
      // individual glyph metrics. Start at the intrinsic size on every fit.
      math.style.zoom = "1";
      if (!math.offsetWidth) return;
      let scale = Math.max(0.3, Math.min(1, (width - 2) / math.offsetWidth));
      for (let pass = 0; pass < 4; pass++) {
        math.style.zoom = String(scale);
        const actual = math.offsetWidth * scale;
        if (scale === 0.3 || actual <= width - 1) break;
        scale = Math.max(0.3, (scale * (width - 3)) / actual);
      }
    };
    fit();
    // Changing zoom can resize both observed boxes. Take the measurement
    // outside the observer's delivery cycle, once per frame.
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(box);
    observer.observe(math);
    void document.fonts.ready.then(() => {
      if (math.isConnected) fit();
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [html]);
  return (
    <div
      ref={ref}
      className="formula"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
