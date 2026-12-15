import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { getHost, hostConfig, type Session } from "./host";
import { copyText } from "./CopyLink";
import { contextText, type AssistantContext } from "./assistantContext";
import { askStudy, useStudyAvailable } from "./study";
import { MarkdownWithMath } from "./MarkdownWithMath";
export const HostSessionContext = createContext<Session>({ user: null });
export function AssistantPanel({
  getContext,
  onCapture,
  label = "ИИ-помощник",
}: {
  getContext: (question: string) => AssistantContext;
  onCapture?: () => void;
  label?: string;
}) {
  const session = useContext(HostSessionContext);
  const [open, setOpen] = useState(false),
    [question, setQuestion] = useState(""),
    [snapshot, setSnapshot] = useState<AssistantContext | null>(null),
    [answer, setAnswer] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [copyStatus, setCopyStatus] = useState("");
  const request = useRef(0),
    config = hostConfig(),
    trigger = useRef<HTMLButtonElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    abort = useRef<AbortController | null>(null);
  const heading = useId();
  const teacher = !!config.assistant && !!(window.wave2dHost || config.apiBase);
  const demo = useStudyAvailable(open && !teacher);
  const connected = teacher || demo;
  useEffect(
    () => () => {
      request.current++;
      abort.current?.abort();
    },
    [],
  );
  const capture = () => {
    onCapture?.();
    const value = getContext(question);
    setSnapshot(value);
    return value;
  };
  const ask = async () => {
    if (!connected || !question.trim() || busy) return;
    const current = ++request.current,
      value = capture();
    setBusy(true);
    setAnswer("");
    setError("");
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const trimmed = question.trim();
    try {
      const text = teacher
        ? await getHost()!.ask(
            {
              question: trimmed,
              ...(value.topicId ? { lessonId: value.topicId } : {}),
              context: contextText(value),
              snapshot: value,
            },
            session.csrfToken,
          )
        : await askStudy(trimmed, value, controller.signal);
      if (current === request.current) setAnswer(text);
    } catch (e) {
      if (current === request.current)
        setError(
          e instanceof Error
            ? e.message
            : "Не удалось получить ответ. Попробуйте ещё раз.",
        );
    } finally {
      if (current === request.current) setBusy(false);
    }
  };
  return (
    <div className="context-assistant">
      <button
        ref={trigger}
        type="button"
        className="button"
        aria-haspopup="dialog"
        onClick={() => {
          capture();
          setAnswer("");
          setError("");
          setCopyStatus("");
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        className="assistant-drawer"
        aria-labelledby={heading}
        onKeyDown={(event) => event.stopPropagation()}
        onClose={() => {
          request.current++;
          abort.current?.abort();
          setBusy(false);
          setOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }}
      >
        <header className="assistant-drawer-header">
          <h2 id={heading}>ИИ-помощник</h2>
          <button
            type="button"
            className="button"
            onClick={() => dialog.current?.close()}
          >
            Закрыть
          </button>
        </header>
        {open && (
          <section className="assistant-panel">
            <h3>{snapshot?.title}</h3>
            <p>
              Вместе с вопросом будут переданы показанные ниже условия и
              материалы. Ответ относится к этому снимку опыта.
            </p>
            {!connected && (
              <p className="assistant-connection" role="status">
                ИИ-помощник ещё не подключён. Вопрос можно скопировать вместе с
                контекстом.
              </p>
            )}
            {!teacher && demo && (
              <p className="quiet-note">
                Вопрос и условия опыта получит настроенный сервис ИИ.
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void ask();
              }}
            >
              <label className="assistant-question-label">
                Ваш вопрос
                <textarea
                  value={question}
                  rows={3}
                  maxLength={4000}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Например: почему здесь получился минимум?"
                />
              </label>
              <div className="button-row">
                <button
                  className="button primary"
                  disabled={!connected || busy || !question.trim()}
                >
                  {busy ? "Ожидание ответа…" : "Отправить вопрос"}
                </button>
                <button
                  type="button"
                  className="button"
                  onClick={async (event) => {
                    const value = capture();
                    if (
                      await copyText(
                        event.currentTarget,
                        `${question.trim()}\n\n${contextText(value)}`,
                      )
                    ) {
                      setCopyStatus("Вопрос и контекст скопированы.");
                    } else {
                      setCopyStatus(
                        "Копирование недоступно. Контекст можно выделить в блоке ниже.",
                      );
                    }
                  }}
                >
                  Скопировать вопрос
                </button>
              </div>
            </form>
            {snapshot && (
              <details className="context-preview">
                <summary>Что получит ИИ-помощник: {snapshot.title}</summary>
                {snapshot.graph && (
                  <p>
                    Выбранная точка: {snapshot.graph.xLabel} ={" "}
                    {snapshot.graph.selected[0].toPrecision(5)}{" "}
                    {snapshot.graph.xUnit}; {snapshot.graph.yLabel} ={" "}
                    {snapshot.graph.selected[1].toPrecision(5)}{" "}
                    {snapshot.graph.yUnit}.
                  </p>
                )}
                {snapshot.parameters && (
                  <ul>
                    {snapshot.parameters.map((p) => (
                      <li key={p.key}>
                        {p.label}: {p.value.toLocaleString("ru-RU")} {p.unit}
                      </li>
                    ))}
                  </ul>
                )}
                <p>{snapshot.assumptions}</p>
                <div className="context-sources">
                  {snapshot.sources.map((s) => (
                    <a
                      key={s.id}
                      href={s.href}
                      target={s.href.startsWith("#") ? undefined : "_blank"}
                      rel="noreferrer"
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
                {snapshot.kind === "reference" &&
                  snapshot.sources.length === 0 && (
                    <p>
                      В вопросе пока не нашлось терминов из интерактивного
                      справочника. Укажите название явления в вопросе.
                    </p>
                  )}
                <details>
                  <summary>Полный текст контекста</summary>
                  <pre>{contextText(snapshot)}</pre>
                </details>
              </details>
            )}
            {copyStatus && <p role="status">{copyStatus}</p>}
            {error && (
              <p role="alert" className="assistant-error">
                {error}
              </p>
            )}
            {answer && (
              <div className="assistant-answer" role="status">
                <h4>Ответ ИИ-помощника</h4>
                <MarkdownWithMath text={answer} />
              </div>
            )}
          </section>
        )}
      </dialog>
    </div>
  );
}
