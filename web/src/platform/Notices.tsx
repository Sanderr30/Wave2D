import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Mark } from "./Mark";

type NoticeKind = "success" | "error" | "info";
type Action = { label: string; run: () => void };
type Entry = { id: number; text: string; kind: NoticeKind; action?: Action };
let counter = 0;
const dismissals = new Set<(id: number) => void>();
const listeners = new Set<(entry: Entry) => void>();
export function notify(
  text: string,
  kind: NoticeKind = "success",
  action?: Action,
) {
  if (!text) return;
  const entry = { id: ++counter, text, kind, action };
  for (const append of listeners) append(entry);
  return entry.id;
}
function dismiss(id: number) {
  for (const remove of dismissals) remove(id);
}
// A slow request can outlive several edits. Use the latest callback without
// restarting the timer or freezing the document at the start of the request.
export function usePendingNotice(
  pending: boolean,
  message: string,
  label: string,
  run: () => void,
) {
  const current = useRef(run);
  useLayoutEffect(() => {
    current.current = run;
  }, [run]);
  useEffect(() => {
    if (!pending) return;
    let id: number | undefined;
    const timer = setTimeout(() => {
      id = notify(message, "info", { label, run: () => current.current() });
    }, 2500);
    return () => {
      clearTimeout(timer);
      if (id) dismiss(id);
    };
  }, [pending, message, label]);
}
// Use this for transient feedback. Keep field labels, progress, and actions
// that are needed to resolve a conflict attached to their controls.
export function useNotice(text?: string, kind: NoticeKind = "error") {
  useEffect(() => {
    if (!text) return;
    const id = notify(text, kind);
    // A field or page error stops being useful as soon as the underlying
    // problem is resolved or the user moves to a different screen.
    if (kind === "error" && id) {
      return () => dismiss(id);
    }
  }, [text, kind]);
}
export function Feedback({
  message,
  kind,
}: {
  message?: string;
  kind?: NoticeKind;
}) {
  useNotice(message, kind);
  return null;
}

function layer() {
  return (
    Array.from(document.querySelectorAll("dialog[open]")).at(-1) ??
    document.fullscreenElement ??
    document.body
  );
}

function ToastLayer({ children }: { children: ReactNode }) {
  const [target, set] = useState(layer);
  useLayoutEffect(() => {
    const sync = () => set(layer());
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ["open"],
      childList: true,
      subtree: true,
    });
    document.addEventListener("fullscreenchange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", sync);
    };
  }, []);
  return createPortal(<div className="toast-stack">{children}</div>, target);
}
function Toast({
  entry,
  remove,
}: {
  entry: Entry;
  remove: (id: number) => void;
}) {
  const [paused, pause] = useState(false);
  useEffect(() => {
    if (paused || entry.action) return;
    const timeout = setTimeout(
      () => remove(entry.id),
      entry.kind === "error" ? 7200 : 3400,
    );
    return () => clearTimeout(timeout);
  }, [entry, paused]);
  return (
    <div
      role={entry.kind === "error" ? "alert" : "status"}
      className={"wave-toast " + entry.kind}
      onPointerEnter={() => pause(true)}
      onPointerLeave={() => pause(false)}
      onFocus={() => pause(true)}
      onBlur={() => pause(false)}
    >
      <Mark
        name={
          entry.kind === "error"
            ? "warning"
            : entry.kind === "info"
              ? "clock"
              : "check"
        }
      />
      <div>
        <span>{entry.text}</span>
        {entry.action && (
          <button
            type="button"
            className="toast-action"
            onClick={entry.action.run}
          >
            {entry.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => remove(entry.id)}
        aria-label="Закрыть уведомление"
      >
        <Mark name="close" />
      </button>
    </div>
  );
}
export function Notices() {
  const [items, set] = useState<Entry[]>([]);
  useLayoutEffect(() => {
    const append = (entry: Entry) =>
      set((prev) => [
        ...prev.filter((p) => p.text !== entry.text).slice(-2),
        entry,
      ]);
    const dismiss = (id: number) =>
      set((prev) => prev.filter((item) => item.id !== id));
    listeners.add(append);
    dismissals.add(dismiss);
    return () => {
      listeners.delete(append);
      dismissals.delete(dismiss);
    };
  }, []);
  return items.length ? (
    <ToastLayer>
      {items.map((entry) => (
        <Toast
          key={entry.id}
          entry={entry}
          remove={(id) => set((prev) => prev.filter((p) => p.id !== id))}
        />
      ))}
    </ToastLayer>
  ) : null;
}
