import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Mark } from "./Mark";

// The slide and the experiment keep their own state while the native dialog
// owns focus. Zoom changes the drawing size, never the underlying simulation.
export function DetailViewer({
  caption,
  close,
  children,
  enlarged = false,
  controls,
}: {
  caption: string;
  close: () => void;
  children: ReactNode;
  enlarged?: boolean;
  controls?: ReactNode;
}) {
  const viewer = useRef<HTMLDialogElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [large, zoom] = useState(enlarged);
  useLayoutEffect(() => {
    const el = viewer.current!;
    if (!el.open) el.showModal();
  }, []);
  useLayoutEffect(() => {
    const area = pane.current!;
    function center() {
      area.scrollTo(
        (area.scrollWidth - area.clientWidth) / 2,
        (area.scrollHeight - area.clientHeight) / 2,
      );
    }
    center();
    const observer = new ResizeObserver(center);
    observer.observe(area);
    if (area.firstElementChild) observer.observe(area.firstElementChild);
    return () => observer.disconnect();
  }, [large]);

  return (
    <dialog
      ref={viewer}
      aria-label={caption}
      className="image-viewer"
      onClose={close}
    >
      <button
        type="button"
        className="viewer-zoom"
        aria-label={large ? "По размеру экрана" : "Увеличить вдвое"}
        onClick={() => zoom(!large)}
      >
        <Mark name={large ? "minus" : "plus"} />
      </button>
      <button
        type="button"
        className="viewer-close"
        aria-label="Закрыть изображение"
        onClick={() => viewer.current?.close()}
      >
        <Mark name="close" />
      </button>
      {controls}
      <div
        className={"viewer-pane" + (large ? " magnified" : "")}
        ref={pane}
        tabIndex={large ? 0 : -1}
        onClick={(e) => {
          if (e.target === e.currentTarget) viewer.current?.close();
          else zoom(!large);
        }}
      >
        {children}
      </div>
    </dialog>
  );
}
