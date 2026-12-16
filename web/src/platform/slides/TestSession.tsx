import { Mark } from "../Mark";
import { MediaScope } from "./SlideImage";
import { Feedback } from "../Notices";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { AccountButton } from "../HostTools";
import { profileKey } from "../host";
import { type Deck, type Slide, readDeck, hasQuestion } from "./deck";
import { type Source } from "./attempt";
import { Show } from "./Show";
import { SlideError, slidesAPI } from "./storage";
import { Icon } from "./Visuals";
import { questionCount } from "./CourseArt";

type Started = {
  token: string;
  revision: number;
  deck: Deck;
  seen: Record<string, boolean>;
  checked: Source["checked"];
};
type Back = { label: string; href: string };

function readToken(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

// A course card and a shared test URL load only the outline. Starting or
// continuing is an explicit action, independent of the teacher's QR rooms.
export function TestSession({
  path,
  title,
  count,
  feedback,
  back,
  tools,
}: {
  path: string;
  title: string;
  count: number;
  feedback?: Deck["feedback"];
  back: Back;
  tools?: ReactNode;
}) {
  const key = profileKey("wave2d.test." + path);
  const [previous, remember] = useState(() => readToken(key));
  const [attempt, set] = useState<Started>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function start(token = "") {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      const v = await slidesAPI<Started>(path + "/start", { token });
      if (!live.current) return;
      const deck = readDeck(v.deck);
      if (
        deck.kind !== "test" ||
        !v.token ||
        !v.seen ||
        !Array.isArray(v.checked) ||
        !v.revision
      )
        throw Error("Не удалось открыть тест.");
      set({ ...v, deck });
      remember(v.token);
      try {
        sessionStorage.setItem(key, v.token);
        history.replaceState({ ...history.state, waveTest: key }, "");
      } catch {
        /* This tab can continue in memory. */
      }
    } catch (e) {
      if (!live.current) return;
      if (e instanceof SlideError && (e.status === 410 || e.status === 409)) {
        remember("");
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* Optional. */
        }
      }
      warn((e as Error).message);
    } finally {
      if (live.current) wait(false);
      lock.current = false;
    }
  }
  // Restore a running test after a reload of this history entry only. A new
  // visit from the course shows the launch card even if the tab has a token.
  useEffect(() => {
    if (previous && history.state?.waveTest === key) void start(previous);
  }, []);
  if (attempt) {
    return (
      <RunningTest
        key={attempt.token}
        initial={attempt}
        path={path}
        back={back}
        tools={tools}
        restart={() => {
          set(undefined);
          void start();
        }}
      />
    );
  }
  return (
    <div className="slide-show test-intro">
      <header className="studio-bar">
        <a className="studio-btn" href={back.href}>
          <Icon name="back" />
          {back.label}
        </a>
        <AccountButton />
      </header>
      <div className="test-intro-body">
        <section className="test-start-card">
          <div className="test-signal" aria-hidden>
            {Array.from({ length: 42 }, (_, i) => (
              <i
                key={i}
                style={{
                  height:
                    6 +
                    Math.pow(Math.sin(i * 0.22), 2) *
                      Math.exp(-((i - 24) ** 2) / 340) *
                      88 +
                    "%",
                }}
              />
            ))}
          </div>
          <div className="test-kicker">
            <Mark name="quiz" />
            Тест · {questionCount(count)}
          </div>
          <h1>{title}</h1>
          <p>
            {feedback === "each"
              ? "Разбор после каждого вопроса"
              : "Разбор в конце теста"}
          </p>
          <div className="studio-doc-tools">
            <button
              className="studio-btn primary"
              disabled={busy}
              onClick={() => void start(previous)}
            >
              <Icon name="start" />
              {busy ? "Загрузка…" : previous ? "Продолжить" : "Начать тест"}
            </button>
            {previous && (
              <button
                className="studio-link"
                disabled={busy}
                onClick={() => void start()}
              >
                Начать заново
              </button>
            )}
          </div>
          <Feedback message={error} />
          {tools && <div className="test-intro-tools">{tools}</div>}
        </section>
      </div>
    </div>
  );
}

function RunningTest({
  initial,
  path,
  back,
  tools,
  restart,
}: {
  initial: Started;
  path: string;
  back: Back;
  tools?: ReactNode;
  restart: () => void;
}) {
  const [state, set] = useState(initial);
  const [error, warn] = useState("");
  const requests = useRef(new Set<string>());
  const current = useRef("");
  const [expired, expire] = useState(false);
  const { token, revision, deck, seen } = state;
  const source: Source = {
    id: path.split("/")[1],
    token,
    revision,
    path,
    checked: initial.checked,
  };
  async function open(q: Slide) {
    current.current = q.id;
    if (expired) return;
    if (requests.current.has(q.id)) return;
    requests.current.add(q.id);
    warn("");
    try {
      const next = await slidesAPI<Slide>(path + "/page", {
        token,
        revision,
        slideId: q.id,
      });
      const page = readDeck({ title: deck.title, slides: [next] }).slides[0];
      if (
        !hasQuestion(page) ||
        page.id !== q.id ||
        page.correct !== undefined
      )
        throw Error("Не удалось загрузить вопрос.");
      set((prev) => ({
        ...prev,
        seen: { ...prev.seen, [q.id]: true },
        deck: {
          ...prev.deck,
          slides: prev.deck.slides.map((s) => (s.id === q.id ? page : s)),
        },
      }));
    } catch (e) {
      if (e instanceof SlideError && [410, 409].includes(e.status))
        expire(true);
      if (current.current === q.id) warn((e as Error).message);
    } finally {
      requests.current.delete(q.id);
    }
  }
  return (
    <MediaScope.Provider value={{ deck: source.id, token }}>
      <Show
        deck={deck}
        session={token}
        test={{ source, open, seen, error, restart, expired }}
        close={() => {
          location.hash = back.href;
        }}
        exitLabel={back.label}
        tools={tools}
      />
    </MediaScope.Provider>
  );
}
