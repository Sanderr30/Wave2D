import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Icon } from "./Visuals";
export function SlideMenu({
  index,
  active,
  select,
  children,
}: {
  index: number;
  active: boolean;
  select: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [position, set] = useState<{ left: number; top: number }>();
  function open() {
    select();
    const r = ref.current!.getBoundingClientRect();
    set({ left: r.right + 5, top: r.top - 4 });
  }
  useLayoutEffect(() => {
    const el = menu.current;
    if (!el || !position) return;
    el.style.left =
      Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, position.left)) +
      "px";
    el.style.top =
      Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, position.top)) +
      "px";
    el.querySelector<HTMLButtonElement>("button:enabled")?.focus({
      preventScroll: true,
    });
  }, [active, position]);
  useEffect(() => {
    const row = ref.current!.parentElement!;
    const context = (e: MouseEvent) => {
      e.preventDefault();
      open();
    };
    row.addEventListener("contextmenu", context);
    return () => row.removeEventListener("contextmenu", context);
  });
  useEffect(() => {
    if (!position) return;
    if (!active) {
      set(undefined);
      return;
    }
    const close = () => set(undefined);
    const outside = (e: Event) => {
      if (
        !menu.current?.contains(e.target as Node) &&
        !ref.current?.contains(e.target as Node)
      )
        close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        ref.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    const scroll = (e: Event) => {
      if ((e.target as Element)?.closest?.(".slide-strip")) close();
    };
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", esc);
    };
  }, [active, position]);
  return (
    <>
      <button
        className="studio-icon-btn slide-more"
        ref={ref}
        title="Действия со слайдом"
        aria-label={"Меню слайда " + (index + 1)}
        aria-expanded={!!position}
        onClick={() => (position ? set(undefined) : open())}
      >
        <Icon name="more" />
      </button>
      {position && active && (
        <div
          className="slide-menu"
          ref={menu}
          role="group"
          aria-label="Действия со слайдом"
          style={position}
          onClick={() => set(undefined)}
        >
          {children}
        </div>
      )}
    </>
  );
}
