import {
  useState,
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
  hideFormula,
  figure,
}: {
  slide: Slide;
  blocks: ContentBlock[];
  change?: (patch: Partial<Slide>) => void;
  hideFormula?: () => void;
  figure?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [selected, select] = useState("");
  const [moving, move] = useState<Layout>();
  const layout = moving ?? slide.layout;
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
      const resolved = arrange(boxes, 6);
      let bottom = 0;
      for (const b of resolved) {
        const el = placed.find((e) => e.dataset.block === b.id)!;
        el.style.setProperty("--shift", (b.y - layout![b.id].y) * scale + "px");
        const tools = el.querySelector<HTMLElement>(":scope > .block-actions");
        if (tools) {
          // A narrow block near either edge must keep all actions on the sheet.
          const right = (b.x + b.w) * scale;
          el.style.setProperty(
            "--tools-right",
            Math.min(0, right - tools.offsetWidth - 1) + "px",
          );
          el.toggleAttribute(
            "data-tools-below",
            b.y * scale < tools.offsetHeight + 8,
          );
        }
        bottom = Math.max(bottom, (b.y + b.height) * scale);
      }
      root.style.setProperty("--bottom", Math.ceil(bottom) + "px");
    };
    const observer = new ResizeObserver(measure);
    placed.forEach((el) => observer.observe(el));
    measure();
    return () => observer.disconnect();
  }, [layout, blocks, manual]);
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
        ),
      };
      if (commit) change?.({ layout: result });
      else move(result);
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
      layout: { ...boxes, [id]: adjust(boxes[id], dx, dy, handle, heights) },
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
                <button
                  type="button"
                  className="studio-icon-btn"
                  title="Заполнить свободное место"
                  aria-label={"Заполнить свободное место · " + name}
                  onClick={() =>
                    change({ layout: fillBlock(ref.current!, id, layout) })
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
