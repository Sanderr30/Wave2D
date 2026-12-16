import { workshops } from "../workshops";
import { audienceIndex } from "../assessment";
import { useState, useRef, useEffect } from "react";
import { Icon, Modal, Thumb } from "./Visuals";
import type { Slide } from "./deck";
import { visuals } from "./templates";

export function slideLabel(s: Slide) {
  const step = visuals.get(s.visual ?? "")?.step;
  if (step?.kind === "audience") {
    const label = workshops.find((w) => w.id === step.workshop)?.title;
    const list = audienceIndex[step.workshop];
    return (
      "QR · " +
      (label ?? "Вопрос для аудитории") +
      (list.length > 1 ? " · " + (list.indexOf(step.question) + 1) : "")
    );
  }
  return s.title || s.question || s.text?.split("\n")[0] || "Слайд";
}
export function SlidePicker({
  slides,
  current,
  move,
}: {
  slides: Slide[];
  current: number;
  move: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  };
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const selected =
        grid.current?.querySelector<HTMLButtonElement>("[aria-current]");
      selected?.focus({ preventScroll: true });
      selected?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="studio-btn slide-picker"
        aria-label="Выбрать слайд"
        aria-haspopup="dialog"
        aria-expanded={open}
        ref={trigger}
        title={slideLabel(slides[current])}
        onClick={() => setOpen(true)}
      >
        <Icon name="grid" />
        <span>{slideLabel(slides[current])}</span>
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="m3 10 5-5 5 5" />
        </svg>
      </button>
      {open && (
        <Modal title="Слайды" wide close={close}>
          <div
            ref={grid}
            className="jump-grid"
            onKeyDown={(event) => {
              const root = event.currentTarget;
              const buttons = Array.from(root.querySelectorAll("button"));
              const n = buttons.indexOf(event.target as HTMLButtonElement);
              if (n === -1) return;
              const cols =
                getComputedStyle(root).gridTemplateColumns.split(" ").length;
              const target = (
                {
                  ArrowLeft: n - 1,
                  ArrowRight: n + 1,
                  ArrowUp: n - cols,
                  ArrowDown: n + cols,
                  Home: 0,
                  End: slides.length - 1,
                } as Record<string, number>
              )[event.key];
              if (target === undefined) return;
              event.preventDefault();
              buttons[
                Math.max(0, Math.min(slides.length - 1, target))
              ]?.focus();
            }}
          >
            {slides.map((slide, i) => (
              <button
                type="button"
                key={slide.id}
                aria-current={i === current ? "step" : undefined}
                aria-label={i + 1 + ". " + slideLabel(slide)}
                onClick={() => {
                  close();
                  move(i);
                }}
              >
                <Thumb slide={slide} />
                <span className="jump-caption">
                  <b>{i + 1}</b>
                  <span>{slideLabel(slide)}</span>
                </span>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
