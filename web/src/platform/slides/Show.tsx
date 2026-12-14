import { useState, useRef, useEffect } from "react";
import { Classroom } from "../Classroom";
import { saveRoomToken } from "../classroomClient";
import { uniqueId } from "../id";
import { Canvas } from "./Canvas";
import { type Deck, type Version, type Slide, readDeck, validId } from "./deck";
import { slidesAPI } from "./storage";
import { Icon, Modal } from "./Visuals";
import { Access } from "./Dialogs";

type Result = { isCorrect: boolean; explanation?: string };
type Source = { id: string; revision: number };
type PollOptions = { slideId: string; tickets: number; requestId: string };
export type LaunchPoll = (
  options: PollOptions,
) => Promise<{ code: string; teacherToken: string; storageKey: string }>;

function Answer({ slide: s, source }: { slide: Slide; source?: Source }) {
  const [choice, choose] = useState<number>();
  const [answer, set] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, wait] = useState(false);
  const submit = async () => {
    if (choice === undefined || busy) return;
    wait(true);
    setError("");
    try {
      const result = source
        ? await slidesAPI<Result>("public/" + source.id + "/check", "", {
            revision: source.revision,
            slideId: s.id,
            choice,
          })
        : { isCorrect: choice === s.correct, explanation: s.explanation };
      set(result);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      wait(false);
    }
  };
  return (
    <div>
      <div className="slide-choices">
        {s.options!.map((v, i) => (
          <label className="slide-choice" key={i}>
            <input
              type="radio"
              name={s.id}
              checked={choice === i}
              disabled={busy || !!answer}
              onChange={() => choose(i)}
            />
            <span>{v}</span>
          </label>
        ))}
      </div>
      {answer ? (
        <div className="slide-result" role="status">
          <strong>{answer.isCorrect ? "Верно." : "Неверно."}</strong>{" "}
          {answer.explanation}
          <button
            className="studio-link"
            onClick={() => {
              choose(undefined);
              set(undefined);
            }}
          >
            Ещё раз
          </button>
        </div>
      ) : (
        <button
          className="studio-btn"
          disabled={choice === undefined || busy}
          onClick={() => void submit()}
        >
          Проверить ответ
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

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

export function Show({
  deck,
  initial = 0,
  close,
  source,
  launch,
  connect,
}: {
  deck: Deck;
  initial?: number;
  close: () => void;
  source?: Source;
  launch?: LaunchPoll;
  connect?: (key: string) => void;
}) {
  const [index, move] = useState(initial);
  const [poll, toggle] = useState(false);
  const [room, setRoom] = useState(() => savedRoom(source));
  const [ticketed, restrict] = useState(false);
  const [count, changeCount] = useState("30");
  const [busy, wait] = useState(false);
  const [error, setError] = useState("");
  const retry = useRef<{ signature: string; id: string } | null>(null);
  const storage = useRef(source ? roomKey(source.id, source.revision) : "");
  const s = deck.slides[index];
  const stage = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  function exit() {
    if (document.fullscreenElement)
      void document.exitFullscreen().catch(() => {});
    close();
  }
  useEffect(() => {
    if (area.current) area.current.scrollTop = 0;
  }, [index]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        poll ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target as Element)?.closest("input,textarea,select,dialog")
      )
        return;
      if (e.key === "ArrowLeft") move((n) => Math.max(0, n - 1));
      else if (e.key === "ArrowRight")
        move((n) => Math.min(deck.slides.length - 1, n + 1));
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
          {launch ? "В редактор" : "К курсу"}
        </button>
        <strong>{deck.title}</strong>
        {launch && (s.kind === "question" || room) && (
          <button
            className="studio-btn primary"
            onClick={() => {
              setError("");
              toggle(true);
            }}
          >
            <Icon name="poll" />
            {room ? "Комната " + room : "Голосование"}
          </button>
        )}
        <button
          className="studio-icon-btn"
          title="Во весь экран"
          aria-label="Во весь экран"
          onClick={async () => {
            try {
              if (document.fullscreenElement) await document.exitFullscreen();
              else await stage.current?.requestFullscreen();
            } catch {
              setError("Полный экран недоступен.");
            }
          }}
        >
          <Icon name="screen" />
        </button>
      </header>
      <div ref={area} className="studio-stage">
        <Canvas key={s.id} slide={s}>
          {s.kind === "question" &&
            (room && launch ? (
              <div className="slide-choices">
                {s.options!.map((option, i) => (
                  <div className="slide-choice" key={i}>
                    {option}
                  </div>
                ))}
              </div>
            ) : (
              <Answer slide={s} source={launch ? undefined : source} />
            ))}
        </Canvas>
      </div>
      <footer className="slide-control">
        <button
          className="studio-btn"
          disabled={!index}
          onClick={() => move(index - 1)}
        >
          <Icon name="previous" />
          Назад
        </button>
        <span>
          {index + 1} / {deck.slides.length}
        </span>
        <button
          className="studio-btn"
          disabled={index === deck.slides.length - 1}
          onClick={() => move(index + 1)}
        >
          Далее
          <Icon name="next" />
        </button>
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
                onQuestion={(id) => {
                  const position = deck.slides.findIndex(
                    (slide) => slide.id === id,
                  );
                  if (position >= 0) move(position);
                }}
                onReset={() => {
                  try {
                    sessionStorage.removeItem(storage.current);
                  } catch {
                    /* local only */
                  }
                  setRoom("");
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
                <h3>{s.title}</h3>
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
  const back = practice ? "practice" : "program";
  return version ? (
    <Show
      source={version}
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
