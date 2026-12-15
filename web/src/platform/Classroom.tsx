import { profileKey } from "./host";
import { AccountContext } from "./HostTools";
import { withCourse } from "./slides/courses";
import { useContext, useEffect, useRef, useState } from "react";
import {
  workshopById,
  workshopDefaults,
  type Workshop,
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
import { InlineMath, MarkdownWithMath } from "./MarkdownWithMath";
import { MathBlock } from "./MathBlock";
import { download } from "./storage";
import { CopyLink, sharedLink } from "./CopyLink";
import { Model } from "./slides/Canvas";
import { experimentById } from "./models";

const lectureRooms = new Map<string, string>();

function Invitation({ code, lecture }: { code: string; lecture: boolean }) {
  const address = sharedLink("classroom/" + code + (lecture ? "/lecture" : ""));
  const [qr, setQR] = useState("");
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
        <CopyLink
          address={address}
          label="Адрес задания"
          className="button"
          showAddress
        />
      </div>
    </div>
  );
}

export function AudienceTask({
  model,
  question,
  editing = false,
  roomScope,
}: {
  model: WorkshopId;
  question: string;
  editing?: boolean;
  roomScope: string;
}) {
  const { session } = useContext(AccountContext);
  const learner = session.user?.role === "student";
  const task = investigations[model].find((q) => q.id === question)!;
  const roomKey = profileKey(
    "wave2d.lecture.room." + roomScope + "." + model + "." + question,
  );
  const [code, setCode] = useState(() => {
    try {
      return lectureRooms.get(roomKey) ?? sessionStorage.getItem(roomKey) ?? "";
    } catch {
      return lectureRooms.get(roomKey) ?? "";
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
    if (next) lectureRooms.set(roomKey, next);
    else lectureRooms.delete(roomKey);
    try {
      if (next) sessionStorage.setItem(roomKey, next);
      else sessionStorage.removeItem(roomKey);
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

  if (code && !editing && !learner)
    return (
      <div className="audience-live">
        <Classroom key={code} code={code} onReset={() => saveCode("")} />
      </div>
    );
  return (
    <div className="audience-task">
      <strong>{workshopById(model)!.title}</strong>
      <p>{task.prompt}</p>
      <ol>
        {task.options.map((answer, i) => (
          <li key={i}>
            <span>{String.fromCharCode(65 + i)}</span>
            {answer}
          </li>
        ))}
      </ol>
      {editing ? (
        <span>QR · {task.reading}</span>
      ) : learner ? (
        <a className="studio-btn" href={withCourse("#sandbox/" + model)}>
          Открыть опыт
        </a>
      ) : (
        <button
          type="button"
          className="studio-btn primary"
          disabled={busy}
          onClick={() => void create()}
        >
          <svg
            className="studio-icon"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 13v4h4v4M21 13v4M13 21h2" />
          </svg>
          {busy ? "Открываем…" : "Показать QR"}
        </button>
      )}
      {error && (
        <p role="alert" className="room-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function Classroom({
  code: rawCode,
  onReset,
  onQuestion,
  lecture = false,
}: {
  code: string;
  lecture?: boolean;
  onReset?: () => void;
  onQuestion?: (id: string, open: boolean) => void;
}) {
  const code = rawCode.toUpperCase();
  const [room, setRoom] = useState<Room | null>(null);
  const [token, setToken] = useState(() => roomToken(code, lecture));
  const [connectionError, setConnectionError] = useState("");
  const [expired, setExpired] = useState(false);
  const [online, setOnline] = useState(false);
  const tokenRef = useRef(token);
  const heading = useRef<HTMLDivElement>(null);
  const lastRound = useRef<number | undefined>(undefined);
  const accept = (next: Room) => setRoom((old) => newerRoom(old, next));
  useEffect(() => {
    if (room?.role === "teacher")
      onQuestion?.(room.question.id, room.phase === "open");
  }, [room?.role, room?.question.id, room?.phase]);

  useEffect(() => {
    if (!room?.round) return;
    if (lastRound.current && lastRound.current !== room.round) {
      const dialog = heading.current?.closest("dialog");
      if (dialog) dialog.scrollTop = 0;
      else heading.current?.scrollIntoView({ block: "start" });
    }
    lastRound.current = room.round;
  }, [room?.round]);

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
          lecture,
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
  }, [code, token, lecture]);

  if (expired || !room)
    return (
      <div className="room-pending">
        <p role="status">{connectionError || "Подключаемся к заданию…"}</p>
        {onReset && (
          <button className="button" onClick={onReset}>
            Вернуться к заданию
          </button>
        )}
        {!onReset && <a href="#program">Программа курса</a>}
      </div>
    );

  const workshop = workshopById(room.modelId);
  if (!workshop && room.modelId !== "lecture")
    return <p role="alert">Эта установка недоступна в вашей версии курса.</p>;
  if (onReset && room.role !== "teacher")
    return (
      <div className="room-pending">
        <p role="status">В этой вкладке нет доступа к управлению комнатой.</p>
        <button className="button" onClick={onReset}>
          Вернуться к заданию
        </button>
      </div>
    );

  return (
    <>
      <div className="room-heading" ref={heading}>
        <div>
          {onReset ? (
            <h3>{workshop?.title ?? room.title}</h3>
          ) : (
            <h1>{workshop?.title ?? room.title}</h1>
          )}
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
      {room.role === "teacher" && (
        <Invitation key={code} code={code} lecture={lecture} />
      )}
      <Round
        key={room.round}
        lecture={lecture}
        room={room}
        workshop={workshop}
        online={online}
        token={token}
        onChange={accept}
        onReset={onReset}
        onJoin={(next) => {
          saveRoomToken(code, next, false, lecture);
          tokenRef.current = next;
          setToken(next);
        }}
      />
      {!onReset && workshop && (
        <a href={`#lecture/${workshop.lesson}`}>Вернуться к лекции</a>
      )}
    </>
  );
}

// Keep only the two recorded positions. Recompute the readings from the model.
type Recorded = [boolean, boolean];
function recordedInTab(room: Room): Recorded {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem("wave2d.readings." + room.code) ?? "null",
    );
    if (saved?.expiresAt === room.expiresAt && saved.round === room.round)
      return [saved.points?.[0] === true, saved.points?.[1] === true];
  } catch {
    // A blocked or invalid store must not prevent a new measurement.
  }
  return [false, false];
}

function Round({
  room,
  workshop,
  token,
  online,
  onChange,
  onJoin,
  onReset,
  lecture,
}: {
  room: Room;
  lecture: boolean;
  workshop?: Workshop;
  token?: string;
  online: boolean;
  onChange: (next: Room) => void;
  onJoin: (token: string) => void;
  onReset?: () => void;
}) {
  const { code, round, expiresAt } = room;
  const teacher = room.role === "teacher";
  const participant = room.role === "participant";
  const experiments = workshop ? investigations[workshop.id] : [];
  const tasks = workshop ? experiments : (room.questions ?? []);
  const task = experiments.find((q) => q.id === room.question.id);
  const [ticket, setTicket] = useState("");
  const [nextQuestion, setNextQuestion] = useState(
    () =>
      tasks[
        (tasks.findIndex((q) => q.id === room.question.id) + 1) % tasks.length
      ]?.id ?? room.question.id,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<number | null>(null);
  const [recorded, setRecorded] = useState(() => recordedInTab(room));
  const activeRequest = useRef<AbortController | null>(null);
  const receipt = useRef<HTMLParagraphElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const clientId = useRef<string | null>(null);
  const confirmed = room.ownChoice ?? null;
  const editing =
    room.phase === "open" && draft !== null && draft !== confirmed;
  const choice = editing ? draft : confirmed;
  const measured = !task || recorded.every(Boolean) || confirmed !== null;
  const canVote =
    participant && room.phase === "open" && online && !busy && measured;

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (room.phase === "revealed") {
      result.current?.scrollIntoView({ block: "nearest" });
    } else if (confirmed !== null) {
      receipt.current?.scrollIntoView({ block: "nearest" });
    }
  }, [room.phase, confirmed, editing]);
  // A poll can confirm a write even when the response was lost on the way back.
  useEffect(() => {
    if (draft !== null && draft === confirmed) {
      setDraft(null);
      setError("");
    }
  }, [confirmed, draft]);

  function record(index: number) {
    const points: Recorded = [...recorded];
    points[index] = true;
    setRecorded(points);
    try {
      sessionStorage.setItem(
        "wave2d.readings." + code,
        JSON.stringify({ round, expiresAt, points }),
      );
    } catch {
      // The current tab still has both readings in memory.
    }
  }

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
      clientId.current ??= browserParticipantId(lecture ? code : undefined);
      const result = await roomRequest<{
        participantToken: string;
        room: Room;
      }>(`/rooms/${code}/join`, {
        lecture,
        signal,
        body: { clientId: clientId.current, ticket: ticket.trim() },
      });
      if (signal.aborted) return;
      onJoin(result.participantToken);
      onChange(result.room);
    });

  const submit = () =>
    perform(async (signal) => {
      const next = await roomRequest<Room>(`/rooms/${code}/answer`, {
        lecture,
        token,
        signal,
        body: { round: room.round, choice },
      });
      if (signal.aborted) return;
      setDraft(null);
      onChange(next);
    });

  const command = (action: "reveal" | "next") =>
    perform(async (signal) => {
      const nextTask = experiments.find((q) => q.id === nextQuestion);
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
        lecture,
        token,
        signal,
        body,
      });
      if (!signal.aborted) onChange(next);
    });

  return (
    <div
      className={workshop ? "room-layout" : "room-layout room-question-only"}
    >
      {room.role === "observer" && (
        <form
          className="room-join"
          onSubmit={(event) => {
            event.preventDefault();
            void join();
          }}
        >
          {room.ticketRequired && (
            <label>
              Личный код
              <input
                className="search-field"
                required
                autoComplete="off"
                maxLength={24}
                value={ticket}
                onChange={(e) => setTicket(e.target.value)}
              />
            </label>
          )}
          <button className="button primary" disabled={busy || !online}>
            Участвовать
          </button>
          {error && (
            <p className="room-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
      <div className="room-prompt">
        <p>
          <InlineMath text={room.question.prompt} />
        </p>
        {room.question.text && <MarkdownWithMath text={room.question.text} />}
        {room.question.formula && <MathBlock value={room.question.formula} />}
        {room.question.experiment &&
          experimentById(room.question.experiment) && (
            <div className="studio-mode poll-experiment">
              <Model
                key={room.code + "-" + room.round}
                slide={{
                  id: room.question.id,
                  kind: "experiment",
                  title: room.question.prompt,
                  experiment: room.question.experiment,
                  parameters: room.question.parameters,
                }}
              />
            </div>
          )}
        {room.question.extras?.map((e) =>
          e.kind === "formula" ? (
            <MathBlock key={e.id} value={e.value} />
          ) : (
            <MarkdownWithMath key={e.id} text={e.value} />
          ),
        )}
      </div>
      {teacher && workshop && onReset ? null : task && workshop ? (
        <RoomInvestigation
          task={task}
          workshop={workshop}
          parameters={room.parameters}
          recorded={recorded}
          onMeasure={record}
        />
      ) : workshop ? (
        <WorkshopScene
          id={workshop.id}
          initial={room.parameters}
          presentation
        />
      ) : null}
      {room.role !== "observer" && (
        <section className="room-vote" aria-label="Ответы">
          <h2>{teacher ? "Ответы группы" : "Ваш ответ"}</h2>
          {teacher && (
            <p>
              Участников: {room.participants} · Ответов: {room.answered}
            </p>
          )}
          {teacher && room.phase === "open" && (
            <div className="button-row room-actions">
              <button
                className="button primary"
                disabled={busy || !online}
                onClick={() => void command("reveal")}
              >
                Закрыть голосование и показать ответ
              </button>
              {!!room.tickets?.length && (
                <button
                  className="button"
                  onClick={() =>
                    download(
                      "codes-" + code + ".txt",
                      room.tickets!.join("\n"),
                      "text/plain",
                    )
                  }
                >
                  Скачать личные коды
                </button>
              )}
            </div>
          )}
          {room.question.options.map((option, i) => (
            <label className="quiz-choice" key={i}>
              {participant && (
                <input
                  type="radio"
                  name={`room-choice-${code}`}
                  aria-label={option}
                  checked={choice === i}
                  disabled={!canVote}
                  onChange={() => {
                    setDraft(i === confirmed ? null : i);
                    setError("");
                  }}
                />
              )}
              <span>
                <InlineMath text={option} />
              </span>
              {room.counts && (
                <strong className="vote-count">{room.counts[i]}</strong>
              )}
            </label>
          ))}
          {participant && room.phase === "open" && (
            <>
              {!measured && (
                <p>Чтобы ответить, запишите два показания установки.</p>
              )}
              <button
                className="button primary"
                disabled={!canVote || !editing}
                onClick={() => void submit()}
              >
                {room.ownChoice == null ? "Отправить ответ" : "Изменить ответ"}
              </button>
              {confirmed !== null && (
                <p ref={receipt} role="status">
                  {editing ? (
                    <>
                      Изменение не отправлено. Учтён ответ «
                      <InlineMath text={room.question.options[confirmed]} />
                      ».
                    </>
                  ) : (
                    "Ответ принят."
                  )}
                </p>
              )}
            </>
          )}
          {room.phase === "revealed" && (
            <div ref={result} className="quiz-explanation">
              <strong>
                Верный ответ:{" "}
                <InlineMath text={room.question.options[room.correct!]} />
              </strong>
              {participant && (
                <p>
                  {confirmed === null ? (
                    "Вы не отправили ответ."
                  ) : (
                    <>
                      {room.isCorrect ? "Верно. " : "Неверно. "}Ваш ответ:{" "}
                      <InlineMath text={room.question.options[confirmed]} />
                    </>
                  )}
                </p>
              )}
              <p>
                <InlineMath text={room.explanation} />
              </p>
            </div>
          )}
          {teacher && room.phase === "revealed" && (
            <div className="teacher-controls">
              {tasks.length > 1 && (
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
              )}
              <div className="button-row">
                <button
                  className="button"
                  disabled={busy || !online}
                  onClick={() => void command("next")}
                >
                  {nextQuestion === room.question.id
                    ? "Повторить задание"
                    : "Начать следующий вопрос"}
                </button>
                {onReset && (
                  <button className="button" disabled={busy} onClick={onReset}>
                    Новая комната
                  </button>
                )}
              </div>
            </div>
          )}
          {error && (!participant || editing) && (
            <p className="room-error" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
