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
      if (width > 0 && math.offsetWidth > 0)
        math.style.zoom = String(
          Math.max(0.3, Math.min(1, (width - 2) / math.offsetWidth)),
        );
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(math);
    void document.fonts.ready.then(() => {
      if (math.isConnected) fit();
    });
    return () => observer.disconnect();
  }, [html]);
  return (
    <div
      ref={ref}
      className="formula"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
