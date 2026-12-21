import {
  useState,
  useMemo,
  useRef,
  useLayoutEffect,
  type ReactNode,
  type CSSProperties,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import { Icon } from "./Visuals";
import {
  adjust,
  arrange,
  positions,
  removeBlock,
  fillBlock,
  fittedLayout,
  minimumWidth,
  blockHeights,
  type Heights,
  type Handle,
} from "./blocks";
import type { Slide, Layout } from "./deck";

export type ContentBlock = {
  id: string;
  name: string;
  node: ReactNode;
  required?: boolean;
  experiment?: boolean;
  action?: { label: string; run: () => void };
  copyable?: boolean;
};
const handles = {
  n: "Верхняя граница",
  e: "Изменить ширину",
  s: "Нижняя граница",
  w: "Левая граница",
  nw: "Верхний левый угол",
  ne: "Верхний правый угол",
  sw: "Нижний левый угол",
  se: "Нижний правый угол",
  move: "Переместить",
};
const edges = Object.keys(handles).filter(
  (k): k is Exclude<Handle, "move"> => k !== "move",
);
type Drag = {
  boxes: Layout;
  key: string;
  handle: Handle;
  heights: Heights;
  pointer: number;
  x: number;
  y: number;
  scale: number;
};
export function BlockPlane({
  slide,
  blocks,
  change,
  copyBlock,
  hideFormula,
  figure,
}: {
  slide: Slide;
  blocks: ContentBlock[];
  change?: (patch: Partial<Slide>) => void;
  copyBlock?: (id: string) => void;
  hideFormula?: () => void;
  figure?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [selected, select] = useState("");
  const [moving, move] = useState<Layout>();
  const [canvasWidth, setCanvasWidth] = useState(0);
  useLayoutEffect(() => {
    const root = ref.current!;
    const size = () => setCanvasWidth(root.clientWidth);
    const observer = new ResizeObserver(size);
    observer.observe(root);
    size();
    return () => observer.disconnect();
  }, []);
  const authored = moving ?? slide.layout;
  const modelBlocks = useMemo(
    () => (slide.extras ?? []).flatMap((e) => e.kind === "experiment" ? ["extra-" + e.id] : []),
    [slide.extras],
  );
  const minWidth = (id: string) =>
    minimumWidth(modelBlocks.includes(id) ? "model" : id, canvasWidth);
  const layout = useMemo(
    () => fittedLayout(authored, canvasWidth, modelBlocks),
    [authored, canvasWidth, modelBlocks],
  );
  // Moving one block on a phone must not overwrite neighbouring positions
  // with the wider, temporarily stacked layout needed by that device.
  const keepOthers = (id: string, boxes: Layout): Layout => ({
    ...boxes,
    ...slide.layout,
    [id]: boxes[id],
  });

  const manual = !!layout && !!Object.keys(layout).length;
  // Unplaced blocks keep flowing just below the manually positioned ones.
  useLayoutEffect(() => {
    const root = ref.current!;
    if (!manual) {
      root.style.removeProperty("--bottom");
      return;
    }
    const placed = Array.from(
      root.querySelectorAll<HTMLElement>(":scope > .placed"),
    );
    const measure = () => {
      const scale = root.clientWidth / 1000;
      if (!scale) return;
      const boxes = placed.map((el) => {
        const id = el.dataset.block!;
        return { id, ...layout![id], height: el.offsetHeight / scale };
      });
      const resolved = slide.allowOverlap ? boxes : arrange(boxes, 6);
      let bottom = 0;
      for (const b of resolved) {
        const el = placed.find((e) => e.dataset.block === b.id)!;
        el.style.setProperty("--shift", (b.y - layout![b.id].y) * scale + "px");
        bottom = Math.max(bottom, (b.y + b.height) * scale);
      }
      root.style.setProperty("--bottom", Math.ceil(bottom) + "px");
    };
    const observer = new ResizeObserver(measure);
    placed.forEach((el) => observer.observe(el));
    measure();
    return () => observer.disconnect();
  }, [layout, blocks, manual, slide.allowOverlap]);
  // Tool buttons stay at screen size while the slide scales. Clamp them to
  // both the paper and the visible portion of a zoomed or scrolled canvas.
  useLayoutEffect(() => {
    const root = ref.current!;
    const stage = root.closest<HTMLElement>(".editor-stage");
    const bounds = root.closest<HTMLElement>(".display-bounds");
    if (!change || moving || !stage || !bounds) return;
    const items = Array.from(
      root.querySelectorAll<HTMLElement>(
        ":scope > [data-block] > .block-actions",
      ),
    );
    const position = () => {
      const frame = stage.getBoundingClientRect();
      const page = bounds.getBoundingClientRect();
      const zoom =
        page.width / (bounds.firstElementChild as HTMLElement).offsetWidth;
      if (!zoom) return;
      const left = Math.max(page.left, frame.left) + 4;
      const right = Math.min(page.right, frame.left + stage.clientWidth) - 4;
      const top = Math.max(page.top, frame.top) + 3;
      const bottom = Math.min(page.bottom, frame.top + stage.clientHeight) - 4;
      const factor = Math.min(1, Math.max(0.55, (right - left) / 108));
      const boxes = items.map((tools) => {
        const side = tools.hasAttribute("data-side");
        return {
          rect: tools.parentElement!.getBoundingClientRect(),
          width: (side ? tools.offsetHeight : tools.offsetWidth) * factor,
          height: (side ? tools.offsetWidth : tools.offsetHeight) * factor,
        };
      });
      items.forEach((tools, i) => {
        const { rect, width, height } = boxes[i];
        // The grips extend five slide pixels past the border. Bridge only
        // the remaining gap so the hover area never eats a resize gesture.
        const gap = Math.max(7, 5 * zoom + 2);
        tools.style.setProperty("--bridge", (gap - 4 * zoom) / factor + "px");
        const clamp = (v: number, min: number, max: number) =>
          Math.max(min, Math.min(v, max));
        const x = clamp(rect.right, left + width, right);
        const above = rect.top - height - gap;
        const under = rect.bottom + gap;
        const vertical = clamp(
          rect.top + (rect.height - width) / 2,
          top,
          bottom - width,
        );
        // Keep the controls next to the selection, outside other blocks.
        // Tight rows can use the side gutter as a column of square buttons.
        const candidates = [
          { x, y: above, side: "" },
          { x, y: under, side: "" },
          { x: rect.right + gap + height, y: vertical, side: "right" },
          { x: rect.left - gap, y: vertical, side: "left" },
        ];
        const clear = ({ x, y, side }: (typeof candidates)[number]) => {
          const w = side ? height : width,
            h = side ? width : height;
          return (
            x <= right &&
            x - w >= left &&
            y >= top &&
            y + h <= bottom &&
            boxes.every(
              ({ rect: b }, j) =>
                j === i ||
                !b.width ||
                !b.height ||
                b.left >= x ||
                b.right <= x - w ||
                b.top >= y + h ||
                b.bottom <= y,
            )
          );
        };
        // A phone can have a column of full-width fields with no gutter.
        // Use the nearest empty margin instead of covering the next line.
        const nearby = candidates.find(clear);
        const margin =
          !nearby &&
          [top, bottom - height]
            .sort((a, b) => Math.abs(rect.top - a) - Math.abs(rect.top - b))
            .map((y) => ({ x, y, side: "" }))
            .find(
              (c) =>
                (c.y + height <= rect.top - gap || c.y >= rect.bottom + gap) &&
                clear(c),
            );
        const position = nearby ||
          margin || {
            x,
            y: clamp(above < top ? under : above, top, bottom - height),
            side: "",
          };
        tools.toggleAttribute("data-detached", !!margin);
        tools.style.top = (position.y - rect.top) / zoom + "px";
        tools.style.right = (rect.right - position.x) / zoom + "px";
        tools.style.transform = "scale(" + factor / zoom + ")";
        tools.toggleAttribute("data-below", position.y === under);
        if (position.side) tools.dataset.side = position.side;
        else delete tools.dataset.side;
      });
    };
    const observer = new ResizeObserver(position);
    observer.observe(bounds);
    observer.observe(stage);
    items.forEach((tool) => observer.observe(tool.parentElement!));
    stage.addEventListener("scroll", position);
    position();
    return () => {
      observer.disconnect();
      stage.removeEventListener("scroll", position);
    };
  }, [blocks, layout, !!change, moving]);
  function cancel() {
    drag.current = null;
    move(undefined);
  }
  useLayoutEffect(() => {
    if (!change) return;
    function outside(e: globalThis.PointerEvent) {
      if (
        !ref.current?.contains(e.target as Node) ||
        !(e.target as Element).closest("[data-block]")
      )
        select("");
    }
    function key(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        cancel();
        select("");
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
    };
  }, [!!change]);
  function remove(id: string) {
    if (id === "formula") hideFormula?.();
    change?.(removeBlock(slide, id));
    select("");
  }
  function start(
    e: PointerEvent<HTMLButtonElement>,
    key: string,
    handle: Handle,
  ) {
    if (e.button !== 0 || drag.current) return;
    const root = ref.current!;
    e.preventDefault();
    const scale = 1000 / root.getBoundingClientRect().width;
    const block = e.currentTarget.closest<HTMLElement>("[data-block]")!;
    // Transfer focus from the text field before capturing the drag. This
    // removes the insertion caret and leaves arrow keys on the active grip.
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      key,
      handle,
      heights: blockHeights(block, scale),
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      scale,
      boxes: positions(root, layout),
    };
    select(key);
  }
  function update(e: PointerEvent<HTMLButtonElement>, commit = false) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = d.handle === "n" || d.handle === "s" ? 0 : e.clientX - d.x,
      dy = d.handle === "w" || d.handle === "e" ? 0 : e.clientY - d.y;
    if (Math.hypot(dx, dy) > 2) {
      const result = {
        ...d.boxes,
        [d.key]: adjust(
          d.boxes[d.key],
          dx * d.scale,
          dy * d.scale,
          d.handle,
          d.heights,
          minWidth(d.key),
        ),
      };
      if (commit) change?.({ layout: keepOthers(d.key, result) });
      else move(keepOthers(d.key, result));
    } else if (!commit) move(undefined);
    if (commit) cancel();
  }
  const keyboard = (
    e: KeyboardEvent<HTMLButtonElement>,
    id: string,
    handle: Handle,
  ) => {
    if (!e.key.startsWith("Arrow")) return;
    e.stopPropagation();
    e.preventDefault();
    if (drag.current) return;
    const boxes = positions(ref.current!, layout);
    const step = e.shiftKey ? 10 : 1;
    const dx =
      e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
    const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
    const el = e.currentTarget.closest<HTMLElement>("[data-block]")!;
    const heights = blockHeights(
      el,
      1000 / ref.current!.getBoundingClientRect().width,
    );
    change?.({
      layout: keepOthers(id, {
        ...boxes,
        [id]: adjust(
          boxes[id],
          dx,
          dy,
          handle,
          heights,
          minWidth(id),
        ),
      }),
    });
  };
  function handle(block: ContentBlock, side: Handle) {
    const label = handles[side] + " · " + block.name;
    return (
      <button
        key={side}
        type="button"
        className={
          side === "move"
            ? "studio-icon-btn block-handle move-handle"
            : "block-handle block-edge edge-" + side
        }
        tabIndex={["move", "e", "s"].includes(side) ? 0 : -1}
        title={label}
        aria-label={label}
        onPointerDown={(e) => start(e, block.id, side)}
        onPointerMove={(e) => update(e)}
        onPointerUp={(e) => update(e, true)}
        onPointerCancel={cancel}
        onLostPointerCapture={(e) => {
          if (drag.current?.pointer === e.pointerId) cancel();
        }}
        onKeyDown={(e) => keyboard(e, block.id, side)}
      >
        {side === "move" && <Icon name="drag" />}
      </button>
    );
  }
  return (
    <div
      ref={ref}
      className={
        "slide-content" +
        (manual ? " arranged" : figure ? " with-figure" : "") +
        (moving ? " moving" : "")
      }
    >
      {blocks.map((block) => {
        const { id, name, node } = block;
        const b = layout?.[id];
        return (
          <div
            key={id}
            data-block={id}
            data-experiment={block.experiment ? "" : undefined}
            className={
              "slide-block" +
              (b ? " placed" : "") +
              (b?.h ? " filled" : "") +
              (selected === id ? " selected" : "")
            }
            style={
              b
                ? ({
                    left: b.x / 10 + "%",
                    top: "calc(" + b.y / 10 + "cqw + var(--shift, 0px))",
                    width: b.w / 10 + "%",
                    "--box-width": b.w / 10 + "cqw",
                    "--image-height": b.h ? b.h / 10 + "cqw" : undefined,
                    minHeight: b.h ? b.h / 10 + "cqw" : undefined,
                  } as CSSProperties)
                : undefined
            }
            onPointerDownCapture={change ? () => select(id) : undefined}
            onFocusCapture={change ? () => select(id) : undefined}
            onKeyDown={
              change
                ? (e) => {
                    if (
                      drag.current ||
                      block.required ||
                      selected !== id ||
                      !["Delete", "Backspace"].includes(e.key) ||
                      (e.target as Element).closest(
                        "input,textarea,select,[contenteditable=true]",
                      )
                    )
                      return;
                    e.preventDefault();
                    remove(id);
                  }
                : undefined
            }
          >
            {node}
            {change && edges.map((edge) => handle(block, edge))}
            {change && (
              <div
                className="block-actions"
                role="group"
                aria-label={"Действия · " + name}
              >
                {handle(block, "move")}
                {block.action && (
                  <button
                    type="button"
                    className="studio-icon-btn"
                    title={block.action.label}
                    aria-label={block.action.label}
                    onClick={block.action.run}
                  >
                    <Icon name="image" />
                  </button>
                )}
                {block.copyable && copyBlock && (
                  <button
                    type="button"
                    className="studio-icon-btn"
                    title={"Копировать блок · " + name}
                    aria-label={"Копировать блок · " + name}
                    onClick={() => copyBlock(id)}
                  >
                    <Icon name="copy" />
                  </button>
                )}
                <button
                  type="button"
                  className="studio-icon-btn"
                  title="Заполнить свободное место"
                  aria-label={"Заполнить свободное место · " + name}
                  onClick={() =>
                    change({
                      layout: keepOthers(
                        id,
                        fillBlock(ref.current!, id, layout),
                      ),
                    })
                  }
                >
                  <Icon name="screen" />
                </button>
                {!block.required && (
                  <button
                    className="studio-icon-btn delete-block"
                    title={"Удалить блок · " + name}
                    aria-label={"Удалить блок · " + name}
                    onClick={() => remove(id)}
                  >
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
