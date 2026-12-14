import { useEffect, useRef, useState } from "react";
export function useSceneClock(autoplay = true) {
  const root = useRef<HTMLDivElement>(null),
    [visible, setVisible] = useState(true),
    [running, setRunning] = useState(
      () =>
        autoplay &&
        !(
          typeof matchMedia === "function" &&
          matchMedia("(prefers-reduced-motion: reduce)").matches
        ),
    ),
    [time, setTime] = useState(0);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !root.current) return;
    const observer = new IntersectionObserver(([e]) =>
      setVisible(e.isIntersecting),
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!running || !visible) return;
    let raf = 0,
      previous = performance.now();
    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - previous) / 1000));
      previous = now;
      if (!document.hidden) setTime((t) => t + dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, visible]);
  return { root, time, setTime, running, setRunning };
}
