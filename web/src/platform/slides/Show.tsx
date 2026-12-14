import { InlineMath } from "../MarkdownWithMath";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type ReactNode,
} from "react";
import { Classroom } from "../Classroom";
import { saveRoomToken } from "../classroomClient";
import { uniqueId } from "../id";
import { Screen } from "./Fit";
import { Canvas } from "./Canvas";
import { type Deck, type Version, readDeck, validId } from "./deck";
import { slidesAPI } from "./storage";
import { Icon, Modal } from "./Visuals";
import { Access } from "./Dialogs";

import { useAttempt, Question, Results, type Source } from "./attempt";
type PollOptions = { slideId: string; tickets: number; requestId: string };
export type LaunchPoll = (
  options: PollOptions,
) => Promise<{ code: string; teacherToken: string; storageKey: string }>;

export function roomKey(id: string, revision: number) {
  return "wave2d.poll." + id + "." + revision;
}
function savedRoom(d?: Source) {
  try {
    return d ? sessionStorage.getItem(roomKey(d.id, d.revision)) || "" : "";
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
      </header>
      <div className="projection-fallback">
        {code ? (
          <Classroom code={code} lecture onReset={exit} />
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
  initialPoll = false,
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
  connect,
}: {
  deck: Deck;
  initial?: number;
  initialPoll?: boolean;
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
  source?: Source;
  launch?: LaunchPoll;
  connect?: (key: string) => void;
}) {
  const attempt = useAttempt(deck, launch ? undefined : source, session);
  const [position, setPosition] = useState(
    launch || navigation ? initial : attempt.position,
  );
  const index = navigation ? initial : position;
  const move = (i: number) => {
    attempt.review(false);
    const target = Math.max(0, Math.min(deck.slides.length - 1, i));
    if (navigation) navigation.go(target);
    else {
      setPosition(target);
      attempt.remember(target);
      if (room) onPosition?.(target);
    }
  };
  const [poll, toggle] = useState(initialPoll);
  const [room, setRoom] = useState(() =>
    launch ? (resumedRoom ?? savedRoom(source)) : "",
  );
  const [voting, setVoting] = useState<number>();

  const [ticketed, restrict] = useState(false);
  const [count, changeCount] = useState("30");
  const [busy, wait] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ signature: string; id: string } | null>(null);
  const storage = useRef(source ? roomKey(source.id, source.revision) : "");
  const s = deck.slides[index];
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
        document.querySelector("dialog[open]") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as Element)?.closest("input,textarea,select,dialog")
      )
        return;
      if (e.key === "ArrowLeft") move(index - 1);
      else if (e.key === "ArrowRight") move(index + 1);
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
    const signature = s.id + "/" + tickets;
    if (retry.current?.signature !== signature)
      retry.current = { signature, id: uniqueId() };
    try {
      const result = await launch({
        tickets,
        slideId: s.id,
        requestId: retry.current.id,
      });
      saveRoomToken(result.code, result.teacherToken, true, true);
      attempt.retry();
      setRoom(result.code);
      storage.current = result.storageKey;
      try {
        sessionStorage.setItem(storage.current, result.code);
      } catch {
        /* room stays in memory */
      }
      retry.current = null;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      wait(false);
    }
  };
  return (
    <div className="slide-show" ref={stage}>
      <header className="studio-bar">
        <button className="studio-btn" onClick={exit}>
          <Icon name="back" />
          {exitLabel ?? (launch ? "В редактор" : "К курсу")}
        </button>
        <strong>{deck.title}</strong>
        {navigation?.header}
        {launch && (s.kind === "question" || room) && (
          <button
            className="studio-btn primary"
            onClick={() => {
              setError("");
              toggle(true);
            }}
          >
            <Icon name="poll" />
            {room
              ? "Комната " +
                room +
                (voting !== undefined ? " · слайд " + (voting + 1) : "")
              : "Голосование"}
          </button>
        )}
        <button
          className="studio-icon-btn"
          title="Во весь экран"
          aria-label="Во весь экран"
          onClick={() => void fullscreen()}
        >
          <Icon name="screen" />
        </button>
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
      {(modeChoice || tools) && (
        <div className="test-mode">
          {modeChoice && (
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
      <Screen key={s.id + String(attempt.summary)} review={attempt.summary}>
        {attempt.summary ? (
          <Results
            attempt={attempt}
            go={(q) => move(deck.slides.indexOf(q))}
            reset={() => move(deck.slides.indexOf(attempt.questions[0]))}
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
          <select
            className="slide-picker"
            aria-label="Этап лекции"
            value={index}
            onChange={(e) => move(Number(e.currentTarget.value))}
          >
            {deck.slides.map((entry, i) => (
              <option value={i} key={entry.id}>
                {i + 1}. {entry.title || "Слайд"}
              </option>
            ))}
          </select>
        )}
        {index === deck.slides.length - 1 && navigation?.after ? (
          navigation.after
        ) : (
          <button
            className="studio-btn"
            disabled={index === deck.slides.length - 1}
            onClick={() => move(index + 1)}
            aria-label="Далее"
          >
            <span>Далее</span>
            <Icon name="next" />
          </button>
        )}
        {error && !poll && <span role="alert">{error}</span>}
      </footer>
      {poll && connect && !room ? (
        <Access close={() => toggle(false)} enter={connect} />
      ) : (
        poll && (
          <Modal
            title="Голосование"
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
                onQuestion={(id, open) => {
                  const position = deck.slides.findIndex(
                    (slide) => slide.id === id,
                  );
                  if (position >= 0) {
                    move(position);
                    setVoting(open ? position : undefined);
                  }
                }}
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
                <label>
                  <input
                    type="radio"
                    name="access"
                    checked={!ticketed}
                    onChange={() => restrict(false)}
                  />{" "}
                  Вход по QR-коду
                </label>
                <label>
                  <input
                    type="radio"
                    name="access"
                    checked={ticketed}
                    onChange={() => restrict(true)}
                  />{" "}
                  По личным кодам
                </label>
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
        )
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
  const from = new URLSearchParams(location.hash.split("?")[1]).get("course");
  const back =
    from && validId.test(from)
      ? "course/" + from
      : practice
        ? "practice"
        : "presentations";
  return version ? (
    <Show
      source={version}
      session={practice ? "questions" : "slides"}
      exitLabel={from ? "К курсу" : practice ? "К тестам" : "Презентации"}
      deck={version.deck}
      close={() => {
        location.hash = back;
      }}
    />
  ) : (
    <div className="studio-loading">
      <p role="status">{error || "Открываем лекцию…"}</p>
      <a href={"#" + back}>К курсу</a>
    </div>
  );
}
