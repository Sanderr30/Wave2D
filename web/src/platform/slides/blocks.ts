import type { Slide, Layout, BlockBox } from "./deck";

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(v)));
export function adjust(
  box: BlockBox,
  dx: number,
  dy: number,
  resize: boolean,
): BlockBox {
  const { x, y, w } = box;
  if (resize) return { x, y, w: clamp(w + dx, 120, 1000 - x) };
  return { x: clamp(x + dx, 0, 1000 - w), y: clamp(y + dy, 0, 8000), w };
}
// Capture the automatic positions once. Measurements from the same viewport also
// work after browser zoom and trackpad zoom.
export function positions(root: HTMLElement, layout?: Layout): Layout {
  const r = (root.parentElement ?? root).getBoundingClientRect();
  const toUnits = (px: number) => (px / r.width) * 1000;
  const boxes: Layout = { ...layout };
  for (const el of root.querySelectorAll<HTMLElement>(
    ":scope > [data-block]",
  )) {
    const k = el.dataset.block!;

    const b = el.getBoundingClientRect();
    const x = boxes[k]?.x ?? clamp(toUnits(b.left - r.left), 0, 880);
    boxes[k] = {
      x,
      y: clamp(toUnits(b.top - r.top), 0, 8000),
      w: boxes[k]?.w ?? clamp(toUnits(b.width), 120, 1000 - x),
    };
  }
  return boxes;
}
export function removeBlock(slide: Slide, key: string): Partial<Slide> {
  const layout = { ...slide.layout };
  delete layout[key];
  const patch: Partial<Slide> = {
    layout: Object.keys(layout).length ? layout : undefined,
  };
  switch (key) {
    case "title":
      return { ...patch, title: "", noTitle: true };
    case "text":
      return { ...patch, text: undefined, noText: true, reveal: undefined };
    case "formula":
      return { ...patch, formula: undefined };
    case "visual":
      return { ...patch, visual: undefined };
    case "answers":
      return {
        ...patch,
        kind: "text",
        options: undefined,
        correct: undefined,
        explanation: undefined,
      };
    case "model":
      return {
        ...patch,
        kind: "text",
        experiment: undefined,
        parameters: undefined,
      };
    default:
      return {
        ...patch,
        extras: slide.extras?.filter((e) => "extra-" + e.id !== key),
      };
  }
}

type SizedBox = BlockBox & { height: number; id: string };
// Keep a longer formula, a wrapped label, or a revealed solution from covering
// another block, even on a different screen. Columns may sit side by side.
export function arrange(boxes: SizedBox[], gap: number): SizedBox[] {
  const placed: SizedBox[] = [];
  for (const box of boxes.slice().sort((a, b) => a.y - b.y)) {
    let y = box.y;
    for (const other of placed) {
      if (other.x + other.w > box.x + 1 && box.x + box.w > other.x + 1)
        y = Math.max(y, other.y + other.height + gap);
    }
    placed.push({ ...box, y });
  }
  return placed;
}
