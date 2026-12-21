import type { Slide, Layout, BlockBox } from "./deck";

const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(v)));
export type Handle = "move" | "n" | "e" | "s" | "w" | "nw" | "ne" | "sw" | "se";
export type Heights = { height: number; minimum: number };

export function minimumWidth(id: string, width: number) {
  const pixels = id === "answers" || id === "model" ? 220 : 120;
  return width > 0
    ? Math.min(1000, Math.max(120, Math.ceil((pixels * 1000) / width)))
    : 120;
}

// Small displays may need more than the authored fraction of the canvas.
// Preserve the anchor and keep this display adjustment out of the saved deck.
export function fittedLayout(
  boxes: Layout | undefined,
  width: number,
  models: readonly string[] = [],
) {
  if (!boxes || width <= 0) return boxes;
  let result = boxes;
  for (const [id, b] of Object.entries(boxes)) {
    const w = minimumWidth(models.includes(id) ? "model" : id, width);
    if (b.w >= w) continue;
    if (result === boxes) result = { ...boxes };
    result[id] = { ...b, w, x: Math.round((b.x * (1000 - w)) / (1000 - b.w)) };
  }
  return result;
}

// Dragging a side keeps its opposite side still. Height is a minimum so a
// longer answer or a narrower student screen can always reflow the text.
export function adjust(
  box: BlockBox,
  dx: number,
  dy: number,
  handle: Handle,
  { height, minimum }: Heights = { height: box.h ?? 32, minimum: 32 },
  minWidth = 120,
): BlockBox {
  const { x, y, w } = box;
  if (handle === "move")
    return { ...box, x: clamp(x + dx, 0, 1000 - w), y: clamp(y + dy, 0, 8000) };
  const next = { ...box };
  const min = Math.min(w, minWidth);
  if (handle.includes("e")) next.w = clamp(w + dx, min, 1000 - x);
  if (handle.includes("w")) {
    next.x = clamp(x + dx, 0, x + w - min);
    next.w = x + w - next.x;
  }
  if (height <= 563 && dy !== 0) {
    if (handle.includes("s")) next.h = clamp(height + dy, minimum, 563);
    if (handle.includes("n")) {
      next.y = clamp(
        y + dy,
        Math.max(0, y + height - 563),
        Math.min(8000, y + height - minimum),
      );
      next.h = y + height - next.y;
    }
  }
  return next;
}

export function blockHeights(el: HTMLElement, scale: number): Heights {
  const measure = () =>
    Math.max(1, Math.ceil(el.getBoundingClientRect().height * scale - 0.1));
  const height = measure();
  if (el.querySelector(":scope > .image-edit")) return { height, minimum: 48 };
  const previous = el.style.minHeight;
  if (!previous) return { height, minimum: height };
  el.style.minHeight = "0";
  const minimum = Math.min(height, measure());
  el.style.minHeight = previous;
  return { height, minimum };
}
// Capture the automatic positions once. Measurements from the same viewport also
// work after browser zoom and trackpad zoom.
export function positions(root: HTMLElement, layout?: Layout): Layout {
  const r = root.getBoundingClientRect();
  const paper = root.parentElement ?? root;
  const top =
    paper.getBoundingClientRect().top +
    (paper.clientTop * r.width) / root.offsetWidth;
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
      y: clamp(toUnits(b.top - top), 0, 8000),
      w: boxes[k]?.w ?? clamp(toUnits(b.width), 120, 1000 - x),
      ...(boxes[k]?.h ? { h: boxes[k].h } : {}),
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
      delete layout.question;
      return {
        ...patch,
        layout: Object.keys(layout).length ? layout : undefined,
        kind: slide.kind === "question" ? "text" : slide.kind,
        question: undefined,
        localCheck: undefined,
        options: undefined,
        correct: undefined,
        explanation: undefined,
      };
    case "model":
      return {
        ...patch,
        kind: slide.kind === "experiment" ? "text" : slide.kind,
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

// Expand into the largest clear rectangle around the selected block without
// moving neighbouring columns. Heights remain a minimum when text reflows.
export function freeArea(
  target: BlockBox,
  height: number,
  others: (BlockBox & { height: number })[],
): BlockBox {
  const gap = 10;
  const top = Math.max(0, Math.min(20, target.y));
  const bottom = Math.max(540, Math.ceil(target.y + height));
  const left = Math.max(0, Math.min(20, target.x));
  const right = Math.min(1000, Math.max(980, target.x + target.w));
  let best = {
    x: target.x,
    y: target.y,
    w: target.w,
    h: Math.min(563, Math.ceil(height)),
  };
  const starts = [
    top,
    target.y,
    ...others.map((b) => Math.ceil(b.y + b.height + gap)),
  ];
  const ends = [
    bottom,
    Math.ceil(target.y + height),
    ...others.map((b) => b.y - gap),
  ];
  for (const y of starts) {
    if (y < top || y > target.y) continue;
    for (const end of ends) {
      if (end > bottom || end < target.y + height - 1) continue;
      let x = left,
        max = right;
      for (const other of others) {
        // Automatic flow can have two adjacent rows with no gap yet.
        // arrange() already supplies the clearance between these rows.
        if (
          other.y >= end + gap ||
          other.y + other.height <= y - gap + 0.01 ||
          (y === target.y && other.y + other.height <= y + 1) ||
          (end === Math.ceil(target.y + height) && other.y >= end - 1)
        )
          continue;
        if (other.x + other.w <= target.x + 1)
          x = Math.max(x, Math.min(target.x, other.x + other.w + gap));
        else if (other.x >= target.x + target.w - 1)
          max = Math.min(max, Math.max(target.x + target.w, other.x - gap));
        else {
          max = x;
          break;
        }
      }
      const w = max - x,
        h = Math.min(563, Math.round(end - y));
      if (w >= 120 && w * h > best.w * best.h) best = { x, y, w, h };
    }
  }
  return best;
}
export function fillBlock(
  root: HTMLElement,
  key: string,
  layout?: Layout,
): Layout {
  const boxes = positions(root, layout);
  const toUnits = 1000 / root.getBoundingClientRect().width;
  const elements = Array.from(
    root.querySelectorAll<HTMLElement>(":scope > [data-block]"),
  );
  const measured = elements.map((el) => ({
    id: el.dataset.block!,
    ...boxes[el.dataset.block!],
    height: el.getBoundingClientRect().height * toUnits,
  }));
  const target = measured.find((b) => b.id === key)!;
  boxes[key] = freeArea(
    boxes[key],
    target.height,
    measured.filter((b) => b !== target),
  );
  return boxes;
}
