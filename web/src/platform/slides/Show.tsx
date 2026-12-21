import { Popup } from "../Popup";
import { Feedback, notify } from "../Notices";
import { SlidePicker } from "./SlidePicker";
import { profileKey } from "../host";
import { AccountButton } from "../HostTools";
import { InlineMath } from "../MarkdownWithMath";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { Classroom } from "../Classroom";
import { saveRoomToken, pendingRoom } from "../classroomClient";
import { Screen } from "./Fit";
import { Canvas } from "./Canvas";
import { type Deck, type Slide, validId, hasQuestion, isPoll, questionPrompt } from "./deck";

import { Icon, Modal } from "./Visuals";

import {
  useAttempt,
  Question,
  Results,
  FinishTest,
  type Source,
} from "./attempt";
export type PollMode = "qr" | "tickets" | "resume" | null;
export function PollButtons({
  open,
  disabled = false,
}: {
  open: (mode: "qr" | "tickets") => void;
  disabled?: boolean;
}) {
  return (
    <div className="launch-poll">
      <button
        type="button"
        className="studio-btn primary"
        disabled={disabled}
        onClick={() => open("qr")}
        title="Голосование по открытой ссылке"
      >
        <Icon name="qr" />
        Показать QR
      </button>
      <button
        type="button"
        className="studio-btn"
        disabled={disabled}
        onClick={() => open("tickets")}
        title="Вход по личным кодам"
        aria-label="Вход по личным кодам"
      >
        <Icon name="lock" />
        <span>По кодам</span>
      </button>
    </div>
  );
}
type PollOptions = { slideId: string; tickets: number; requestId: string };
export type LaunchPoll = (
  options: PollOptions,
) => Promise<{ code: string; teacherToken: string; storageKey: string }>;

type PollSource = {
  id: string;
  revision: number;
  mutation?: string;
  dirty?: boolean;
};
export function roomKey({ id, revision, mutation }: PollSource) {
  // Draft mutations follow the content through an autosave or a checkpoint.
  // Published views use the server revision and never get the mutation.
  return profileKey(
    "wave2d.poll." + id + "." + (mutation ? "draft." + mutation : revision),
  );
}
export function savedRoom(d?: PollSource) {
  try {
    return d ? sessionStorage.getItem(roomKey(d)) || "" : "";
  } catch {
    return "";
  }
}

// Firefox can discard history.state on reload. The fragment must identify
// projector mode even if all browser storage is gone. Keep credentials, slide
// content, answer keys and invitation tickets out of this URL.
type Projection = PollSource & { slideId: string; room: string };
function markProjection(value?: Projection) {
  let hash = "#author";
  if (value) {
    const params = new URLSearchParams({
      projector: value.id,
      v: String(value.revision),
      slide: value.slideId,
    });
    if (value.room) params.set("room", value.room);
    hash += "?" + params;
  }
  if (location.hash === hash) return;
  try {
    history.replaceState(null, "", hash);
  } catch {
    location.replace(hash);
  }
}
export function resumeProjection(query: string): Projection | undefined {
  const params = new URLSearchParams(query);
  if (!params.has("projector")) return;
  const id = params.get("projector") ?? "";
  const revision = Number(params.get("v"));
  const slideId = params.get("slide") ?? "";
  const room = params.get("room") ?? "";
  if (
    validId.test(id) &&
    validId.test(slideId) &&
    params.has("v") &&
    Number.isSafeInteger(revision) &&
    revision >= 0 &&
    (!room || /^[A-F0-9]{6}$/.test(room))
  )
    return { id, revision, slideId, room };
  // This invalid marker can never match a real draft. Show the safe fallback.
  return { id: "", revision: -1, slideId: "", room: "" };
}

export function ProjectionFallback({
  code,
  close,
}: {
  code: string;
  close: () => void;
}) {
  function exit() {
    markProjection();
    close();
  }
  return (
    <div className="slide-show">
      <header className="studio-bar">
        <button className="studio-btn" onClick={exit}>
          <Icon name="back" />В редактор
        </button>
        <AccountButton />
      </header>
      <div className="projection-fallback">
        {code ? (
          <Classroom code={code} lecture onReset={exit} onReturn={exit} />
        ) : (
          <p role="status">
            При обновлении страницы изменилась версия лекции. Вернитесь в
            редактор и откройте нужную версию.
          </p>
        )}
      </div>
    </div>
  );
}

export function Show({
  deck,
  initial = 0,
  initialPoll = null,
  resumedRoom,
  exitLabel,
  navigation,
  tools,
  session,
  editorPreview = false,
  test,
  onPosition,
  close,
  source,
  launch,
}: {
  deck: Deck;
  initial?: number;
  initialPoll?: PollMode;
  resumedRoom?: string;
  exitLabel?: string;
  onPosition?: (index: number) => void;
  navigation?: {
    go: (index: number) => void;
    after?: ReactNode;
    header?: ReactNode;
  };
  tools?: ReactNode;
  session?: string;
  editorPreview?: boolean;
  test?: {
    source: Source;
    seen: Record<string, boolean>;
    open: (q: Slide) => void;
    error: string;
    expired: boolean;
    restart: () => void;
  };
  close: () => void;
  source?: PollSource;
  launch?: LaunchPoll;
}) {
  const [toolbar, setToolbar] = useState<HTMLSpanElement | null>(null);
  const attempt = useAttempt(deck, test?.source, session);
  const [position, setPosition] = useState(
    editorPreview || launch || navigation || (!test && deck.kind !== "test")
      ? initial
      : attempt.position,
  );
  const index = navigation ? initial : position;
  const move = (i: number) => {
    attempt.review(false);
    attempt.finishPage(false);
    const target = Math.max(0, Math.min(deck.slides.length - 1, i));
    if (navigation) navigation.go(target);
    else {
      setPosition(target);
      attempt.remember(target);
      onPosition?.(target);
    }
  };
  const [poll, toggle] = useState(!!initialPoll);
  const autoStart = useRef(initialPoll === "qr");
  const [room, setRoom] = useState(() =>
    launch ? (resumedRoom ?? savedRoom(source)) : "",
  );
  const [voting, setVoting] = useState<number>();

  const [ticketed, restrict] = useState(() => {
    if (room) {
      try {
        return (
          sessionStorage.getItem(profileKey("wave2d.private." + room)) === "yes"
        );
      } catch {
        /* use initial option */
      }
    }
    return initialPoll === "tickets";
  });
  const [count, changeCount] = useState("30");
  const [busy, wait] = useState(false);
  const [error, setError] = useState("");

  const storage = useRef(source ? roomKey(source) : "");
  const s = deck.slides[index];
  const atEnd = index === deck.slides.length - 1;
  const needsFinish =
    !launch &&
    deck.kind === "test" &&
    attempt.feedback === "end" &&
    attempt.total > 0 &&
    !attempt.finished &&
    !room;
  const expired = test && (test.expired || attempt.expired);
  const reviewing = expired || attempt.summary || attempt.finishing;
  const missing = attempt.questions.find(
    (q) => !Number.isInteger(attempt.choices[q.id]),
  );
  const waitingForPage =
    test && hasQuestion(s) && !Object.hasOwn(test.seen, s.id);
  useEffect(() => {
    if (waitingForPage && !reviewing) test?.open(s);
  }, [s.id, reviewing, waitingForPage]);
  function advance() {
    if (!atEnd) move(index + 1);
  }

  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (editorPreview && source)
      markProjection({
        id: source.id,
        revision: source.revision,
        slideId: s.id,
        room,
      });
  }, [room, source?.id, source?.revision, !!launch, s.id]);
  function exit() {
    if (editorPreview) markProjection();
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    close();
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch {
      notify("Полный экран недоступен.", "error");
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        expired ||
        poll ||
        document.querySelector("dialog[open], [popover]:popover-open") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as Element)?.closest("input,textarea,select,dialog")
      )
        return;
      if (reviewing && (e.key === "Escape" || e.key === "ArrowLeft")) {
        if (!attempt.busy) move(index);
      } else if (reviewing && !["Home", "End", "f", "F"].includes(e.key))
        return;
      else if (e.key === "ArrowLeft") move(index - 1);
      else if (e.key === "ArrowRight") advance();
      else if (e.key === "Home") move(0);
      else if (e.key === "End") move(deck.slides.length - 1);
      else if (e.code === "KeyF") void fullscreen();
      else if (e.key === "Escape") exit();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const start = async () => {
    if (!launch || busy) return;
    wait(true);
    setError("");
    const tickets = ticketed ? Number(count) : 0;
    const request = pendingRoom([storage.current, s.id, tickets].join("/"));
    try {
      const result = await launch({
        tickets,
        slideId: s.id,
        requestId: request.id,
      });
      saveRoomToken(result.code, result.teacherToken, true, true);
      attempt.retry();
      setRoom(result.code);
      storage.current = result.storageKey;
      try {
        sessionStorage.setItem(storage.current, result.code);
        sessionStorage.setItem(
          profileKey("wave2d.private." + result.code),
          tickets ? "yes" : "no",
        );
      } catch {
        /* room stays in memory */
      }
      request.done();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      wait(false);
    }
  };
  // Only an explicit QR click starts an open vote. A projector reload can
  // reconnect to a room, but must never create a new one.
  useEffect(() => {
    if (!poll || room || !autoStart.current) return;
    autoStart.current = false;
    void start();
  }, [poll, room]);
  return (
    <div className="slide-show" ref={stage}>
      <header className="studio-bar">
        <button className="studio-btn" onClick={exit}>
          <Icon name="back" />
          {exitLabel ?? (editorPreview ? "В редактор" : "К курсу")}
        </button>
        <strong>{deck.title}</strong>
        {navigation?.header}
        {launch && !reviewing && !room && isPoll(s) && !poll && (
          <PollButtons
            open={(mode) => {
              setError("");
              restrict(mode === "tickets");
              autoStart.current = mode === "qr";
              toggle(true);
            }}
          />
        )}
        {launch && !reviewing && room && (
          <button
            className="studio-btn primary"
            onClick={() => {
              setError("");
              toggle(true);
            }}
          >
            <Icon name="poll" />
            {"Комната " +
              room +
              (voting !== undefined ? " · слайд " + (voting + 1) : "")}
          </button>
        )}
        <span className="scale-slot" ref={setToolbar} />
        {tools && !attempt.summary && (
          <Popup
            label="Действия с тестом"
            buttonClass="studio-icon-btn"
            className="test-options"
            trigger={<Icon name="more" />}
          >
            {tools}
          </Popup>
        )}
        <button
          className="studio-icon-btn"
          title="Во весь экран"
          aria-label="Во весь экран"
          onClick={() => void fullscreen()}
        >
          <Icon name="screen" />
        </button>
        <AccountButton />
      </header>
      {room && !poll && voting !== undefined && voting !== index && (
        <div className="studio-notice" role="status">
          Идёт голосование на слайде {voting + 1}
          <button
            className="studio-link"
            onClick={() => {
              move(voting);
              toggle(true);
            }}
          >
            Вернуться к QR
          </button>
        </div>
      )}
      <Screen
        toolbar={toolbar}
        key={s.id + String(attempt.summary) + String(attempt.finishing)}
        review={reviewing}
      >
        {test && expired ? (
          <section className="slide-paper page-loading" role="status">
            <h1 className="slide-title">Попытка недоступна</h1>
            <p>Срок попытки истёк или преподаватель обновил тест.</p>
            <button
              type="button"
              className="studio-btn primary"
              onClick={test.restart}
            >
              Начать заново
            </button>
            <button type="button" className="studio-link" onClick={close}>
              {exitLabel}
            </button>
          </section>
        ) : attempt.summary ? (
          <Results
            tools={tools}
            attempt={attempt}
            go={(q) => move(deck.slides.indexOf(q))}
            reset={
              test?.restart ??
              (() => move(deck.slides.indexOf(attempt.questions[0])))
            }
          />
        ) : attempt.finishing ? (
          <FinishTest
            attempt={attempt}
            go={(q) => move(deck.slides.indexOf(q))}
          />
        ) : waitingForPage && test ? (
          <div className="slide-paper page-loading" role="status">
            {test.error || "Загрузка вопроса…"}
            {test.error && (
              <button className="studio-btn" onClick={() => test.open(s)}>
                Повторить
              </button>
            )}
          </div>
        ) : (
          <Canvas
            key={s.id}
            slide={s}
            audienceScope={source ? roomKey(source) : undefined}
          >
            {s.localCheck || (hasQuestion(s) && !launch && deck.kind === "test") ? (
              <Question
                slide={s}
                attempt={attempt}
                go={(q) => move(deck.slides.indexOf(q))}
              />
            ) : undefined}
          </Canvas>
        )}
      </Screen>
      {reviewing ? (
        <footer className="slide-control review-nav">
          {attempt.finishing && !expired && (
            <button
              className="studio-btn"
              disabled={attempt.busy}
              onClick={() => move(index)}
            >
              <Icon name="previous" />К вопросам
            </button>
          )}
        </footer>
      ) : (
        <footer className="slide-control">
          <button
            className="studio-btn"
            disabled={!index}
            onClick={() => move(index - 1)}
            aria-label="Назад"
          >
            <Icon name="previous" />
            <span>Назад</span>
          </button>
          <span className="slide-counter">
            {index + 1} / {deck.slides.length}
          </span>
          {deck.slides.length > 1 && (
            <SlidePicker slides={deck.slides} current={index} move={move} />
          )}
          {atEnd && needsFinish ? (
            <button
              className="studio-btn primary finish-button"
              disabled={attempt.busy || !!waitingForPage || missing === s}
              onClick={() =>
                missing
                  ? move(deck.slides.indexOf(missing))
                  : attempt.finishPage(true)
              }
            >
              {missing && missing !== s
                ? "К пропущенному вопросу"
                : "Завершить тест"}
            </button>
          ) : atEnd && deck.kind === "test" && attempt.finished ? (
            <button className="studio-btn" onClick={() => attempt.review(true)}>
              К итогам
            </button>
          ) : atEnd && navigation?.after ? (
            navigation.after
          ) : (
            <button
              className="studio-btn"
              disabled={atEnd}
              onClick={advance}
              aria-label="Далее"
            >
              <span>Далее</span>
              <Icon name="next" />
            </button>
          )}
        </footer>
      )}
      {poll && (
        <Modal
          title={
            room
              ? "Голосование"
              : ticketed
                ? "Вход по личным кодам"
                : "Голосование по QR"
          }
          close={() => {
            if (!busy) {
              toggle(false);
              setError("");
            }
          }}
          wide={!!room}
        >
          {room ? (
            <Classroom
              key={room}
              code={room}
              preferredQuestion={isPoll(s) ? s.id : undefined}
              lecture
              onReturn={() => toggle(false)}
              onQuestion={(id, open) => {
                const position = deck.slides.findIndex(
                  (slide) => slide.id === id,
                );
                if (position >= 0) {
                  // Revisiting a finished vote must not take the lecturer
                  // back to a previous slide when preparing the next one.
                  if (open) move(position);
                  setVoting(open ? position : undefined);
                }
              }}
              onRestart={
                isPoll(s)
                  ? () => {
                      try {
                        sessionStorage.removeItem(storage.current);
                      } catch {
                        /* local only */
                      }
                      autoStart.current = !ticketed;
                      setRoom("");
                      setVoting(undefined);
                      setError("");
                    }
                  : undefined
              }
              onReset={() => {
                try {
                  sessionStorage.removeItem(storage.current);
                  if (editorPreview && source)
                    markProjection({
                      id: source.id,
                      revision: source.revision,
                      slideId: s.id,
                      room: "",
                    });
                } catch {
                  /* local only */
                }
                autoStart.current = false;
                setRoom("");
                setVoting(undefined);
                if (!isPoll(s)) toggle(false);
              }}
            />
          ) : (
            <form
              className="poll-setup"
              onSubmit={(event) => {
                event.preventDefault();
                void start();
              }}
            >
              <h3>
                <InlineMath text={questionPrompt(s) ?? ""} />
              </h3>
              {ticketed && (
                <label>
                  Сколько кодов выдать
                  <input
                    type="number"
                    min="1"
                    max="250"
                    required
                    value={count}
                    onChange={(event) => changeCount(event.target.value)}
                  />
                </label>
              )}
              <Feedback message={error} />
              <button className="studio-btn primary" disabled={busy}>
                {busy ? "Открываем…" : "Открыть голосование"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}
