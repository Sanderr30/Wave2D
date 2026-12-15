import { createPortal } from "react-dom";
import {
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from "react";

// Use logical (unzoomed) sheet dimensions. Animation, late fonts, revealed text
// and moving blocks can all change the required height without a window resize.
export function useFit(
  stage: RefObject<HTMLDivElement | null>,
  sheet: RefObject<HTMLDivElement | null>,
) {
  const [size, set] = useState({
    width: 1000,
    height: 563,
    available: 1000,
    room: 563,
  });
  useLayoutEffect(() => {
    const el = stage.current!,
      page = sheet.current!;
    function update() {
      const css = getComputedStyle(el);
      const available = Math.max(
        1,
        Math.floor(
          el.clientWidth -
            parseFloat(css.paddingLeft) -
            parseFloat(css.paddingRight),
        ) - 1,
      );
      const room = Math.max(
        1,
        Math.floor(
          el.clientHeight -
            parseFloat(css.paddingTop) -
            parseFloat(css.paddingBottom),
        ) - 2,
      );
      const width = available < 670 ? available : 1000;
      const height = Math.max(1, page.offsetHeight);
      set((old) =>
        old.available === available &&
        old.room === room &&
        old.width === width &&
        old.height === height
          ? old
          : { available, room, width, height },
      );
    }
    update();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    });
    observer.observe(el);
    observer.observe(page);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [stage, sheet]);
  const wide = size.available / size.width;
  const fit = Math.min(wide, size.room / size.height);
  const narrow = size.available < 670;
  return {
    width: size.width,
    height: size.height,
    fit,
    narrow,
    auto: narrow ? 1 : Math.max(Math.min(wide, 0.7), fit),
  };
}

// Reserve the visible footprint separately. CSS zoom changes the sheet's
// own line breaks and rounded height, feeding that change back into useFit.
export function ScaledSheet({
  sheet,
  width,
  height,
  zoom,
  className,
  minHeight,
  children,
}: {
  sheet: RefObject<HTMLDivElement | null>;
  width: number;
  height: number;
  zoom: number;
  className: string;
  minHeight?: number;
  children: ReactNode;
}) {
  return (
    <div
      className="display-bounds"
      style={{ width: width * zoom, height: Math.ceil(height * zoom) }}
    >
      <div
        ref={sheet}
        className={className}
        style={{ width, transform: "scale(" + zoom + ")", minHeight }}
      >
        {children}
      </div>
    </div>
  );
}

export function Screen({
  children,
  review = false,
  toolbar,
}: {
  children: ReactNode;
  review?: boolean;
  toolbar: HTMLElement | null;
}) {
  const stage = useRef<HTMLDivElement>(null),
    sheet = useRef<HTMLDivElement>(null);
  const { width, height, auto, fit, narrow } = useFit(stage, sheet);
  const [showAll, change] = useState(false);
  const zoom = showAll ? fit : review ? Math.min(1, auto) : auto;
  return (
    <div className="screen-frame">
      <div ref={stage} className="studio-stage">
        <ScaledSheet
          sheet={sheet}
          className="display-sheet"
          width={width}
          height={height}
          zoom={zoom}
          minHeight={!narrow && !review ? (width * 9) / 16 : undefined}
        >
          {children}
        </ScaledSheet>
      </div>
      {toolbar &&
        !review &&
        (auto > fit + 0.01 || showAll) &&
        createPortal(
          <button
            aria-label={showAll ? "Читать крупнее" : "Весь слайд"}
            title={showAll ? "Читать крупнее" : "Весь слайд"}
            className="studio-icon-btn fit-screen"
            onClick={() => change((v) => !v)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              width="18"
              height="18"
              aria-hidden="true"
            >
              <circle cx="10" cy="10" r="7" />
              <path d="m15 15 6 6M6.5 10h7" />
              {showAll && <path d="M10 6.5v7" />}
            </svg>
          </button>,
          toolbar,
        )}
    </div>
  );
}
