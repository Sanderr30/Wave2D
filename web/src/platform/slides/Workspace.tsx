import {
  useRef,
  useLayoutEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { ScaledSheet, useFit } from "./Fit";
import { Icon } from "./Visuals";

const limit = (z: number) => Math.max(0.25, Math.min(2.5, z));
type Anchor = { x: number; y: number; left: number; top: number };
export function Workspace({
  stage,
  slideId,
  children,
  index,
  total,
  select,
  free,
  allowOverlap,
  toggleOverlap,
  reset,
}: {
  stage: RefObject<HTMLDivElement | null>;
  slideId: string;
  children: ReactNode;
  index: number;
  total: number;
  select: (index: number) => void;
  free: boolean;
  allowOverlap: boolean;
  toggleOverlap: () => void;
  reset: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const { width, height, fit, auto } = useFit(stage, sheet);
  const [scale, scaleTo] = useState<number | null>();
  // Don't refit or recenter the canvas under a pointer in mid-drag.
  const [frozen, freeze] = useState<{ zoom: number; height: number }>();
  const zoom = frozen?.zoom ?? (scale === null ? fit : (scale ?? auto));
  const anchor = useRef<Anchor | null>(null);
  const pan = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const lastWheel = useRef({ sum: 0, last: 0, locked: false });
  const [grip, hand] = useState(false);
  const [dragging, drag] = useState(false);
  function change(next: number | null, x?: number, y?: number) {
    const el = stage.current!,
      sr = el.getBoundingClientRect(),
      r = sheet.current!.getBoundingClientRect();
    const left = x ?? sr.left + el.clientWidth / 2,
      top = y ?? sr.top + el.clientHeight / 2;
    anchor.current =
      next === null
        ? null
        : {
            x: (left - r.left) / r.width,
            y: (top - r.top) / r.height,
            left,
            top,
          };
    if (next === null) el.scrollTo(0, 0);
    scaleTo(next !== null ? limit(next) : null);
  }
  useLayoutEffect(() => {
    const a = anchor.current,
      el = stage.current!,
      r = sheet.current!.getBoundingClientRect();
    if (a) {
      el.scrollLeft += r.left + r.width * a.x - a.left;
      el.scrollTop += r.top + r.height * a.y - a.top;
    }
    anchor.current = null;
  }, [zoom, stage]);
  useLayoutEffect(() => {
    const el = stage.current!;
    el.scrollTo(Math.max(0, (el.scrollWidth - el.clientWidth) / 2), 0);
  }, [slideId, stage]);
  useLayoutEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        change(zoom * Math.exp(-e.deltaY * 0.004), e.clientX, e.clientY);
        return;
      }
      if (
        e.shiftKey ||
        e.altKey ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        !e.deltaY ||
        (e.target as Element)?.closest(
          "input,textarea,select,canvas,.slide-model,.scene-player,.workshop-scene,.formula",
        )
      )
        return;
      const w = lastWheel.current,
        now = performance.now();
      if (now - w.last > 190) {
        w.sum = 0;
        w.locked = false;
      }
      w.last = now;
      const down = e.deltaY > 0;
      if (
        down
          ? el.scrollTop + el.clientHeight < el.scrollHeight - 1
          : el.scrollTop > 1
      ) {
        w.locked = true;
        return;
      }
      if (w.locked || (typeof scale === "number" && zoom > auto + 0.01)) return;
      w.sum += e.deltaY * (e.deltaMode === 1 ? 20 : 1);
      if (Math.abs(w.sum) >= 65) {
        const next = index + Math.sign(w.sum);
        if (next >= 0 && next < total) select(next);
        w.locked = true;
      }
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") freeze(undefined);
      if (document.querySelector("dialog[open]")) return;
      if (e.metaKey || e.ctrlKey) {
        if (
          [
            "Equal",
            "Minus",
            "Digit0",
            "NumpadAdd",
            "NumpadSubtract",
            "Numpad0",
          ].includes(e.code)
        ) {
          e.preventDefault();
          change(
            e.key === "0"
              ? null
              : zoom *
                  (["Minus", "NumpadSubtract"].includes(e.code)
                    ? 1 / 1.2
                    : 1.2),
          );
        }
        return;
      }
      if (
        (e.target as Element)?.closest(
          "input,textarea,button,select,a,[contenteditable=true]",
        )
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        hand(true);
      }
      if (e.key === "PageDown" || e.key === "PageUp") {
        e.preventDefault();
        select(
          Math.min(
            total - 1,
            Math.max(0, index + (e.key === "PageDown" ? 1 : -1)),
          ),
        );
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") hand(false);
    };
    const cancel = () => {
      hand(false);
      drag(false);
      pan.current = null;
      freeze(undefined);
    };
    function gesture(e: TouchEvent) {
      if (e.touches.length !== 2) {
        pinch.current = null;
        return;
      }
      const [a, b] = [e.touches[0], e.touches[1]];
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (!distance) return;
      if (e.cancelable) e.preventDefault();
      if (!pinch.current) pinch.current = { distance, scale: zoom };
      else
        change(
          (pinch.current.scale * distance) / pinch.current.distance,
          (a.clientX + b.clientX) / 2,
          (a.clientY + b.clientY) / 2,
        );
    }
    for (const event of [
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
    ] as const)
      el.addEventListener(event, gesture, { passive: false });
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", cancel);
    return () => {
      for (const event of [
        "touchstart",
        "touchmove",
        "touchend",
        "touchcancel",
      ] as const)
        el.removeEventListener(event, gesture);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", cancel);
    };
  });
  return (
    <div className="workspace">
      <div
        ref={stage}
        className={
          "studio-stage editor-stage" +
          (dragging ? " panning" : grip ? " pan-ready" : "")
        }
        tabIndex={0}
        aria-label="Рабочая область"
        onPointerDownCapture={(e) => {
          const el = e.currentTarget;
          if (e.button !== 1 && !(e.button === 0 && grip)) {
            if (
              e.button === 0 &&
              (e.target as Element).closest(".block-handle")
            )
              freeze({ zoom, height });
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          el.setPointerCapture(e.pointerId);
          pan.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            left: el.scrollLeft,
            top: el.scrollTop,
          };
          drag(true);
        }}
        onPointerMove={(e) => {
          const p = pan.current;
          if (p?.id === e.pointerId)
            e.currentTarget.scrollTo(
              p.left + p.x - e.clientX,
              p.top + p.y - e.clientY,
            );
        }}
        onLostPointerCapture={(e) => {
          freeze(undefined);
          if (pan.current?.id === e.pointerId) {
            pan.current = null;
            drag(false);
          }
        }}
      >
        <ScaledSheet
          className="workspace-sheet"
          sheet={sheet}
          width={width}
          height={frozen?.height ?? height}
          zoom={zoom}
        >
          {children}
        </ScaledSheet>
      </div>
      <div className="workspace-zoom" role="group" aria-label="Масштаб">
        <button
          className="studio-btn overlap-toggle"
          aria-pressed={allowOverlap}
          aria-label="Разрешить наложение блоков"
          title="Разрешить наложение блоков на этом слайде"
          onClick={toggleOverlap}
        >
          <Icon name="overlap" />
          <span>Наложение</span>
        </button>
        {free && (
          <button
            className="studio-btn"
            onClick={reset}
            title="Сбросить положение и размеры блоков"
          >
            Авторасстановка
          </button>
        )}
        <button
          className="studio-icon-btn"
          title="Уменьшить"
          aria-label="Уменьшить"
          disabled={zoom <= 0.25}
          onClick={() => change(zoom / 1.2)}
        >
          <Icon name="minus" />
        </button>
        <button
          className="studio-btn zoom-percent"
          aria-label="Масштаб 100%"
          title="Масштаб 100%"
          onClick={() => change(1)}
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          className="studio-icon-btn"
          title="Увеличить"
          aria-label="Увеличить"
          disabled={zoom >= 2.5}
          onClick={() => change(zoom * 1.2)}
        >
          <Icon name="plus" />
        </button>
        <button
          className="studio-icon-btn"
          title="Вписать в окно"
          aria-pressed={scale === null || (scale === undefined && fit === auto)}
          aria-label="Вписать в окно"
          onClick={() => change(null)}
        >
          <Icon name="fit" />
        </button>
      </div>
    </div>
  );
}
