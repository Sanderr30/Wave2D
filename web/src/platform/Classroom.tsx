import { useEffect, useRef, useState } from "react";
import {
  workshops,
  workshopById,
  workshopDefaults,
  type WorkshopId,
} from "./workshops";
import { investigations } from "./investigations";
import { RoomInvestigation } from "./RoomInvestigation";
import {
  roomRequest,
  newerRoom,
  roomToken,
  saveRoomToken,
  browserParticipantId,
  RoomError,
  type Room,
} from "./classroomClient";
import { uniqueId } from "./id";
import { WorkshopScene } from "./WorkshopScene";

const lectureRooms = new Map<number, string>();

function inviteAddress(code: string) {
  const url = new URL(location.href);
  url.hash = `classroom/${code}`;
  return url.href;
}

function Invitation({ code }: { code: string }) {
  const address = inviteAddress(code);
  const [qr, setQR] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    void import("qrcode")
      .then(({ toDataURL }) =>
        toDataURL(address, {
          width: 352,
          margin: 4,
          errorCorrectionLevel: "M",
        }),
      )
      .then((data) => {
        if (live) setQR(data);
      })
      .catch(() => {
        /* The clickable address remains available. */
      });
    return () => {
      live = false;
    };
  }, [address]);
  return (
    <div className="room-invitation">
      {qr && (
        <img
          width={176}
          height={176}
          src={qr}
          alt={`QR-код для входа в комнату ${code}`}
        />
      )}
      <div>
        <strong className="room-code">{code}</strong>
        <p>Откройте задание с телефона.</p>
        {["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && (
          <p className="quiet-note">
            Для входа с телефона откройте сайт по адресу компьютера в вашей
            сети.
          </p>
        )}
        <a href={address} target="_blank" rel="noreferrer">
          Ссылка для участников
        </a>
        <input
          className="search-field room-share-address"
          aria-label="Адрес задания"
          readOnly
          value={address}
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          className="button"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(address);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Ссылка скопирована" : "Скопировать ссылку"}
        </button>
      </div>
    </div>
  );
}

export function LessonClassroom({ lesson }: { lesson: number }) {
  const models = workshops.filter((w) => w.lesson === lesson);
  const [model, setModel] = useState<WorkshopId>(models[0].id);
  const [question, setQuestion] = useState(investigations[model][0].id);
  const [code, setCode] = useState(() => {
    try {
      return (
        lectureRooms.get(lesson) ??
        sessionStorage.getItem(`wave2d.lecture.room.${lesson}`) ??
        ""
      );
    } catch {
      return lectureRooms.get(lesson) ?? "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ signature: string; id: string } | undefined>(
    undefined,
  );
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const saveCode = (next: string) => {
    setCode(next);
    if (next) lectureRooms.set(lesson, next);
    else lectureRooms.delete(lesson);
    try {
      if (next) sessionStorage.setItem(`wave2d.lecture.room.${lesson}`, next);
      else sessionStorage.removeItem(`wave2d.lecture.room.${lesson}`);
    } catch {
      /* The open tab keeps its room in memory. */
    }
  };

  const create = async () => {
    if (controller.current) return;
    const signal = new AbortController();
    controller.current = signal;
    setBusy(true);
    setError("");
    try {
      const signature = `${model}/${question}`;
      if (request.current?.signature !== signature)
        request.current = { signature, id: uniqueId() };
      const task = investigations[model].find((q) => q.id === question)!;
      const result = await roomRequest<{ code: string; teacherToken: string }>(
        "/rooms",
        {
          signal: signal.signal,
          body: {
            modelId: model,
            questionId: question,
            requestId: request.current.id,
            parameters: {
              ...workshopDefaults(workshopById(model)!),
              ...task.fixed,
            },
          },
        },
      );
      if (signal.signal.aborted) return;
      saveRoomToken(result.code, result.teacherToken, true);
      request.current = undefined;
      saveCode(result.code);
    } catch (e) {
      if (!signal.signal.aborted) setError((e as Error).message);
    } finally {
      if (!signal.signal.aborted) setBusy(false);
      controller.current = null;
    }
  };

  if (code)
    return <Classroom key={code} code={code} onReset={() => saveCode("")} />;
  return (
    <form
      className="room-start"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
    >
      {models.length > 1 && (
        <label>
          Установка
          <select
            value={model}
            onChange={(e) => {
              const next = e.target.value as WorkshopId;
              setModel(next);
              setQuestion(investigations[next][0].id);
            }}
          >
            {models.map((w) => (
              <option key={w.id} value={w.id}>
                {w.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Задание
        <select value={question} onChange={(e) => setQuestion(e.target.value)}>
          {investigations[model].map((q) => (
            <option value={q.id} key={q.id}>
              {q.prompt}
            </option>
          ))}
        </select>
      </label>
      <p>Участники откроют модель, снимут два показания и отправят ответ.</p>
      <button className="button primary" disabled={busy}>
        {busy ? "Запускаем…" : "Запустить задание"}
      </button>
      {error && (
        <p className="room-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

export function Classroom({
  code: rawCode,
  onReset,
}: {
  code: string;
  onReset?: () => void;
}) {
  const code = rawCode.toUpperCase();
  const [room, setRoom] = useState<Room | null>(null);
  const [token, setToken] = useState(() => roomToken(code));
  const [error, setError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [expired, setExpired] = useState(false);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<number | null>(null);
  const [notice, setNotice] = useState("");
  const [nextQuestion, setNextQuestion] = useState("");
  const [measurements, setMeasurements] = useState<
    [number | null, number | null]
  >([null, null]);
  const tokenRef = useRef(token);
  const activeRequest = useRef<AbortController | null>(null);
  const clientId = useRef<string | null>(null);
  const lastRound = useRef(0);
  const accept = (next: Room) => setRoom((old) => newerRoom(old, next));

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (!/^[A-F0-9]{6}$/.test(code)) {
      setConnectionError("Проверьте код комнаты в ссылке.");
      return;
    }
    const controller = new AbortController();
    let pending = false,
      ended = false;
    const poll = async () => {
      if (pending || ended || document.hidden) return;
      pending = true;
      try {
        const next = await roomRequest<Room>(`/rooms/${code}`, {
          token,
          signal: controller.signal,
        });
        if (!controller.signal.aborted && tokenRef.current === token) {
          accept(next);
          setOnline(true);
          setConnectionError("");
        }
      } catch (e) {
        if (!controller.signal.aborted && tokenRef.current === token) {
          setOnline(false);
          setConnectionError((e as Error).message);
          if (e instanceof RoomError && e.status === 404) {
            ended = true;
            setExpired(true);
          }
        }
      } finally {
        pending = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2500);
    const visible = () => void poll();
    document.addEventListener("visibilitychange", visible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [code, token]);

  useEffect(() => {
    if (!room || lastRound.current === room.round) return;
    lastRound.current = room.round;
    setChoice(room.ownChoice ?? null);
    setNotice("");
    setError("");
    setMeasurements([null, null]);
    const tasks = investigations[room.modelId as WorkshopId] ?? [];
    setNextQuestion(
      tasks.find((q) => q.id !== room.question.id)?.id ?? room.question.id,
    );
  }, [room]);

  const perform = async (action: (signal: AbortSignal) => Promise<void>) => {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setError("");
    try {
      await action(controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      activeRequest.current = null;
    }
  };
  const join = () =>
    perform(async (signal) => {
      clientId.current ??= browserParticipantId();
      const result = await roomRequest<{
        participantToken: string;
        room: Room;
      }>(`/rooms/${code}/join`, {
        signal,
        body: { clientId: clientId.current },
      });
      if (signal.aborted) return;
      saveRoomToken(code, result.participantToken);
      tokenRef.current = result.participantToken;
      setToken(result.participantToken);
      accept(result.room);
      setChoice(result.room.ownChoice ?? null);
    });

  if (expired || !room)
    return (
      <div className="room-pending">
        <p role="status">{connectionError || "Подключаемся к заданию…"}</p>
        {onReset && (
          <button className="button" onClick={onReset}>
            К выбору задания
          </button>
        )}
        {!onReset && <a href="#program">Программа курса</a>}
      </div>
    );

  const workshop = workshopById(room.modelId);
  if (!workshop)
    return <p role="alert">Эта установка недоступна в вашей версии курса.</p>;
  const teacher = room.role === "teacher";
  const participant = room.role === "participant";
  const needsJoin = !teacher && !participant;
  const tasks = investigations[workshop.id];
  const task = tasks.find((q) => q.id === room.question.id);
  const measured =
    !task || measurements.every((v) => v !== null) || room.ownChoice != null;
  const canVote =
    participant && room.phase === "open" && online && !busy && measured;

  const submit = () =>
    perform(async (signal) => {
      const next = await roomRequest<Room>(`/rooms/${code}/answer`, {
        token,
        signal,
        body: { round: room.round, choice },
      });
      if (signal.aborted) return;
      accept(next);
      if (lastRound.current === next.round) setNotice("Ответ принят.");
    });

  const command = (action: "reveal" | "next") =>
    perform(async (signal) => {
      const nextTask = tasks.find((q) => q.id === nextQuestion);
      const body =
        action === "reveal"
          ? { round: room.round, action }
          : {
              round: room.round,
              action,
              questionId: nextQuestion,
              parameters: { ...room.parameters, ...nextTask?.fixed },
            };
      const next = await roomRequest<Room>(`/rooms/${code}/action`, {
        token,
        signal,
        body,
      });
      if (!signal.aborted) accept(next);
    });

  return (
    <>
      <div className="room-heading">
        <div>
          {onReset ? <h3>{workshop.title}</h3> : <h1>{workshop.title}</h1>}
          <p>
            Задание {room.round} ·{" "}
            {room.phase === "open" ? "Приём ответов открыт" : "Разбор"}
          </p>
        </div>
      </div>
      {connectionError && (
        <p className="room-error" role="status">
          {connectionError}
        </p>
      )}
      {teacher && <Invitation code={code} />}
      <div className="room-layout" key={room.round}>
        <p className="room-prompt">{room.question.prompt}</p>
        {task ? (
          <RoomInvestigation
            task={task}
            workshop={workshop}
            parameters={room.parameters}
            measurements={measurements}
            onMeasure={(index, value) =>
              setMeasurements(([a, b]) =>
                index === 0 ? [value, b] : [a, value],
              )
            }
          />
        ) : (
          <WorkshopScene
            id={workshop.id}
            initial={room.parameters}
            presentation
          />
        )}
        <section className="room-vote" aria-label="Ответы">
          <h2>{teacher ? "Ответы группы" : "Ваш ответ"}</h2>
          {teacher && (
            <p>
              Участников: {room.participants} · Ответов: {room.answered}
            </p>
          )}
          {needsJoin ? (
            <button
              className="button primary"
              disabled={busy || !online}
              onClick={() => void join()}
            >
              Участвовать
            </button>
          ) : (
            room.question.options.map((option, i) => (
              <label className="quiz-choice" key={i}>
                {participant && (
                  <input
                    type="radio"
                    name={`room-choice-${code}`}
                    checked={choice === i}
                    disabled={!canVote}
                    onChange={() => setChoice(i)}
                  />
                )}
                <span>{option}</span>
                {room.counts && (
                  <strong className="vote-count">{room.counts[i]}</strong>
                )}
              </label>
            ))
          )}
          {participant && room.phase === "open" && (
            <>
              {!measured && (
                <p>Чтобы ответить, запишите два показания установки.</p>
              )}
              <button
                className="button primary"
                disabled={!canVote || choice === null}
                onClick={() => void submit()}
              >
                {room.ownChoice == null ? "Отправить ответ" : "Изменить ответ"}
              </button>
            </>
          )}
          {room.phase === "revealed" && (
            <div className="quiz-explanation">
              <strong>
                Верный ответ: {room.question.options[room.correct!]}
              </strong>
              <p>{room.explanation}</p>
            </div>
          )}
          {teacher && (
            <div className="teacher-controls">
              <button
                className="button primary"
                disabled={busy || !online || room.phase === "revealed"}
                onClick={() => void command("reveal")}
              >
                Закрыть голосование и показать ответ
              </button>
              {tasks.length > 1 && (
                <>
                  <label>
                    Следующее задание
                    <select
                      value={nextQuestion}
                      onChange={(e) => setNextQuestion(e.target.value)}
                    >
                      {tasks.map((q) => (
                        <option value={q.id} key={q.id}>
                          {q.prompt}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="button"
                    disabled={busy || !online}
                    onClick={() => void command("next")}
                  >
                    Начать следующий вопрос
                  </button>
                </>
              )}
            </div>
          )}
          {error && (
            <p className="room-error" role="alert">
              {error}
            </p>
          )}
          <p role="status">{notice}</p>
        </section>
      </div>
      {!onReset && (
        <a href={`#lecture/${workshop.lesson}`}>Вернуться к лекции</a>
      )}
    </>
  );
}
