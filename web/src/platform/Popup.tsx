import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

// The browser owns light dismissal, keyboard focus and the top layer. Anchor
// inside the viewport even in a scrolling editor, dialog or fullscreen stage.
export function Popup({
  trigger,
  label,
  title,
  buttonClass = "button",
  className = "",
  children,
  disabled = false,
  onOpen,
  closeOnSelect = true,
}: {
  trigger: ReactNode;
  label: string;
  title?: string;
  buttonClass?: string;
  className?: string;
  children: ReactNode;
  disabled?: boolean;
  onOpen?: () => void;
  closeOnSelect?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, toggle] = useState(false);
  const id = useId();
  useLayoutEffect(() => {
    if (!open || !panel.current || !button.current) return;
    const popup = panel.current,
      anchor = button.current;
    const align = () => {
      const rect = anchor.getBoundingClientRect();
      const w = document.documentElement.clientWidth,
        h = window.innerHeight;
      const below = h - rect.bottom - 16,
        above = rect.top - 16;
      const flip = below < popup.scrollHeight && above > below;
      popup.style.maxHeight = Math.max(80, flip ? above : below) + "px";
      popup.style.left =
        Math.max(8, Math.min(w - 8, rect.right) - popup.offsetWidth) + "px";
      popup.style.top =
        Math.max(
          8,
          flip ? rect.top - 8 - popup.offsetHeight : rect.bottom + 8,
        ) + "px";
      popup.style.visibility = "visible";
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(popup);
    observer.observe(anchor);
    const close = () => popup.hidePopover();
    window.addEventListener("hashchange", close);
    window.addEventListener("scroll", align, true);
    window.addEventListener("resize", align);
    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", close);
      window.removeEventListener("scroll", align, true);
      window.removeEventListener("resize", align);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        className={buttonClass}
        ref={button}
        popoverTarget={id}
        aria-label={label}
        title={title ?? label}
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
      >
        {trigger}
      </button>
      <div
        id={id}
        ref={panel}
        popover="auto"
        className={"wave-popup " + className}
        role="group"
        aria-label={label}
        onBeforeToggle={(e) => {
          if (e.newState === "open")
            e.currentTarget.style.visibility = "hidden";
        }}
        onToggle={(e) => {
          const opened = e.currentTarget.matches(":popover-open");
          toggle(opened);
          if (opened) onOpen?.();
        }}
        onClick={(e) => {
          if (
            closeOnSelect &&
            (e.target as Element).closest("a,button:not(:disabled)")
          )
            e.currentTarget.hidePopover?.();
        }}
      >
        {children}
      </div>
    </>
  );
}

export function ActionMenu({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <Popup
      label={label}
      className="action-file-list"
      trigger={
        <>
          {label}
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            aria-hidden
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="m4 6 4 4 4-4" />
          </svg>
        </>
      }
    >
      {children}
    </Popup>
  );
}
