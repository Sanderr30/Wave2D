import { courseHref, fromCourse, testExit } from "./courses";
import { SlidePicker } from "./SlidePicker";
import { hostConfig, profileKey } from "../host";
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
import { type Deck, type Version, readDeck, validId } from "./deck";
import { slidesAPI } from "./storage";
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

type PollSource = Source & { mutation?: string; dirty?: boolean };
export function roomKey({ id, revision, dirty, mutation }: PollSource) {
  // Unsaved edits share the previous server revision. A room always uses
  // the exact question snapshot that was sent when it opened.
  const suffix = mutation && (dirty || !revision) ? "." + mutation : "";
  return profileKey("wave2d.poll." + id + "." + revision + suffix);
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
type Projection = Source & { slideId: string; room: string };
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
  modeChoice = false,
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
  modeChoice?: boolean;
  close: () => void;
  source?: PollSource;
  launch?: LaunchPoll;
}) {
  const [toolbar, setToolbar] = useState<HTMLSpanElement | null>(null);
  const attempt = useAttempt(deck, launch ? undefined : source, session);
  const [position, setPosition] = useState(
    launch || navigation ? initial : attempt.position,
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
      if (room) onPosition?.(target);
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
    attempt.feedback === "end" &&
    attempt.total > 0 &&
    !attempt.finished &&
    !room;
  const reviewing = attempt.summary || attempt.finishing;
  function advance() {
    if (atEnd && needsFinish) attempt.finishPage(true);
    else if (!atEnd) move(index + 1);
  }

  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (launch && source)
      markProjection({
        id: source.id,
        revision: source.revision,
        slideId: s.id,
        room,
      });
  }, [room, source?.id, source?.revision, !!launch, s.id]);
  function exit() {
    if (launch) markProjection();
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    close();
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.current?.requestFullscreen();
    } catch {
      setError("Полный экран недоступен.");
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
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
    const request = pendingRoom(
      [storage.current, source?.mutation, s.id, tickets].join("/"),
    );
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
          {exitLabel ?? (launch ? "В редактор" : "К курсу")}
        </button>
        <strong>{deck.title}</strong>
        {navigation?.header}
        {launch && !reviewing && !room && s.kind === "question" && !poll && (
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
      {((!reviewing && modeChoice) || (tools && !attempt.finishing)) && (
        <div className="test-mode">
          {modeChoice && !reviewing && (
            <label>
              Разбор
              <select
                aria-label="Когда показывать разбор"
                value={attempt.feedback}
                disabled={!!attempt.graded || attempt.busy}
                onChange={(e) =>
                  attempt.switchMode(e.target.value === "each" ? "each" : "end")
                }
              >
                <option value="each">После вопроса</option>
                <option value="end">В конце</option>
              </select>
            </label>
          )}
          {tools}
        </div>
      )}
      <Screen
        toolbar={toolbar}
        key={s.id + String(attempt.summary) + String(attempt.finishing)}
        review={reviewing}
      >
        {attempt.summary ? (
          <Results
            attempt={attempt}
            go={(q) => move(deck.slides.indexOf(q))}
            reset={() => move(deck.slides.indexOf(attempt.questions[0]))}
          />
        ) : attempt.finishing ? (
          <FinishTest
            attempt={attempt}
            go={(q) => move(deck.slides.indexOf(q))}
          />
        ) : (
          <Canvas key={s.id} slide={s}>
            {s.kind === "question" && !(room && launch) ? (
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
          {attempt.finishing && (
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
              onClick={advance}
            >
              Завершить тест
            </button>
          ) : atEnd && attempt.finished ? (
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
          {error && !poll && <span role="alert">{error}</span>}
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
              lecture
              onReturn={() => toggle(false)}
              onQuestion={(id, open) => {
                const position = deck.slides.findIndex(
                  (slide) => slide.id === id,
                );
                if (position >= 0) {
                  move(position);
                  setVoting(open ? position : undefined);
                }
              }}
              onRestart={
                s.kind === "question"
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
                  if (launch && source)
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
                if (s.kind !== "question") toggle(false);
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
                <InlineMath text={s.title} />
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
              {error && <p role="alert">{error}</p>}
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
export function PublishedDeck({
  id,
  practice = false,
}: {
  id: string;
  practice?: boolean;
}) {
  const [version, setVersion] = useState<Version>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    if (!validId.test(id)) {
      setError("Лекция не найдена.");
      return;
    }
    slidesAPI<Version>("public/" + id)
      .then((v) => {
        const deck = readDeck(v.deck);
        if (practice)
          deck.slides = deck.slides.filter((s) => s.kind === "question");
        if (!deck.slides.length)
          throw new Error("В этой лекции больше нет вопросов.");
        if (live) setVersion({ ...v, deck });
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, practice]);
  const from = fromCourse();
  const back =
    practice || version?.deck.kind === "test" || !version
      ? testExit(practice || hostConfig().menuTests === true)
      : from
        ? { href: courseHref(from), label: "К курсу" }
        : { href: "#course", label: "К курсам" };
  return version ? (
    <Show
      source={version}
      session={practice ? "questions" : "slides"}
      exitLabel={back.label}
      deck={version.deck}
      close={() => {
        location.hash = back.href;
      }}
    />
  ) : (
    <div className="studio-loading">
      <p role="status">{error || "Открываем лекцию…"}</p>
      <a href={back.href}>{back.label}</a>
    </div>
  );
}
