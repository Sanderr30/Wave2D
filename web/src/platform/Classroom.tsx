import { MediaScope, SlideImage } from "./slides/SlideImage";
import { useNotice } from "./Notices";
import { profileKey } from "./host";
import { AccountContext } from "./HostTools";
import { useContext, useEffect, useRef, useState } from "react";
import { workshopById, workshopDefaults, type WorkshopId } from "./workshops";
import { usePublic } from "./slides/publicData";
import { resultsCSV, type RoomReport } from "./roomResults";
import { Icon } from "./slides/Visuals";
import {
  roomRequest,
  pendingRoom,
  newerRoom,
  roomToken,
  saveRoomToken,
  browserParticipantId,
  RoomError,
  type Room,
} from "./classroomClient";
import { InlineMath, MarkdownWithMath } from "./MarkdownWithMath";
import { MathBlock } from "./MathBlock";
import { download } from "./storage";
import { CopyLink, sharedLink } from "./CopyLink";
import { Model } from "./slides/Canvas";
import { slideExperimentById } from "./slides/slideExperiments";

const lectureRooms = new Map<string, string>();

function Invitation({
  code,
  lecture,
  demo,
}: {
  code: string;
  lecture: boolean;
  demo?: boolean;
}) {
  const { publicURL } = useContext(AccountContext);
  const address = sharedLink(
    "classroom/" + code + (lecture ? "/lecture" : ""),
    publicURL,
  );
  const [qr, setQR] = useState("");
  useEffect(() => {
    let live = true;
    void import("qrcode")
      .then(({ toDataURL }) =>
        toDataURL(address, {
          width: 704,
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
      {demo && <span className="demo-badge">Демо для аудитории</span>}
      {qr && (
        <img
          width={176}
          height={176}
          src={qr}
          alt={`QR-код для входа в комнату ${code}`}
        />
      )}
      <a
        className="room-code"
        href={address}
        target="_blank"
        rel="noreferrer"
        aria-label="Ссылка для участников"
        title="Открыть ссылку для участников"
      >
        {code}
        <Icon name="link" />
      </a>
      <CopyLink
        address={address}
        label="Адрес задания"
        className="room-button copy-room"
      />
      {["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(
        new URL(address).hostname,
      ) && <small>Ссылка доступна только на этом компьютере.</small>}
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
  const { canPresent } = useContext(AccountContext);
  const { data: task, error: loadError } = usePublic<{
    prompt: string;
    options: string[];
    fixed: Record<string, number>;
  }>(canPresent ? "present/audience/" + model + "/" + question : undefined);
  // All questions about this experiment are rounds in the same room.
  // Creation retries, on the other hand, must refer to the exact first question.
  const roomKey = profileKey("wave2d.lecture.room." + roomScope + "." + model);
  const [code, setCode] = useState(() => {
    try {
      return lectureRooms.get(roomKey) ?? sessionStorage.getItem(roomKey) ?? "";
    } catch {
      return lectureRooms.get(roomKey) ?? "";
    }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useNotice(error);
  const [paused, pause] = useState(false);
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
    if (controller.current || !task) return;
    const signal = new AbortController();
    controller.current = signal;
    setBusy(true);
    setError("");
    try {
      const request = pendingRoom(roomKey + "." + question);
      const result = await roomRequest<{ code: string; teacherToken: string }>(
        "/rooms",
        {
          signal: signal.signal,
          body: {
            modelId: model,
            questionId: question,
            requestId: request.id,
            parameters: {
              ...workshopDefaults(workshopById(model)!),
              ...task.fixed,
            },
          },
        },
      );
      if (signal.signal.aborted) return;
      saveRoomToken(result.code, result.teacherToken, true);
      request.done();
      saveCode(result.code);
    } catch (e) {
      if (!signal.signal.aborted) setError((e as Error).message);
    } finally {
      if (!signal.signal.aborted) setBusy(false);
      controller.current = null;
    }
  };

  if (!canPresent) return null;
  if (code && !paused && !editing)
    return (
      <div className="audience-live">
        <Classroom
          key={code}
          code={code}
          preferredQuestion={question}
          onReturn={() => pause(true)}
          onReset={() => saveCode("")}
          onRestart={() => {
            saveCode("");
            void create();
          }}
        />
      </div>
    );
  if (!task)
    return (
      <div className="audience-task" role="status">
        {loadError || "Загрузка вопроса…"}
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
      {!editing && (
        <button
          type="button"
          className="studio-btn primary"
          disabled={busy}
          onClick={() => (code ? pause(false) : void create())}
        >
          <Icon name="qr" />
          {busy ? "Открываем…" : code ? "Вернуться к QR" : "Показать QR"}
        </button>
      )}
    </div>
  );
}

export function Classroom({
  code: rawCode,
  onReturn,
  onReset,
  onRestart,
  onQuestion,
  preferredQuestion,
  lecture = false,
}: {
  code: string;
  lecture?: boolean;
  onReturn?: () => void;
  onReset?: () => void;
  onRestart?: () => void;
  onQuestion?: (id: string, open: boolean) => void;
  preferredQuestion?: string;
}) {
  const code = rawCode.toUpperCase();
  const [room, setRoom] = useState<Room | null>(null);
  const [token, setToken] = useState(() => roomToken(code, lecture));
  const [connectionError, setConnectionError] = useState("");
  const [expired, setExpired] = useState(false);
  const [attempt, retry] = useState(0);
  const reconnect = () => {
    setExpired(false);
    setConnectionError("");
    retry((current) => current + 1);
  };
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
          setExpired(false);
          setOnline(true);
          setConnectionError("");
        }
      } catch (e) {
        if (!controller.signal.aborted && tokenRef.current === token) {
          setOnline(false);
          setConnectionError(
            e instanceof RoomError && (e.status === 0 || e.status >= 500)
              ? "Не удалось связаться с сервисом голосования. Восстанавливаем соединение…"
              : (e as Error).message,
          );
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
    window.addEventListener("online", visible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", visible);
    };
  }, [code, token, lecture, attempt]);

  if (expired || !room)
    return (
      <div className="room-pending">
        <p role="status">{connectionError || "Подключаемся к заданию…"}</p>
        <div className="room-actions">
          {connectionError && /^[A-F0-9]{6}$/.test(code) && (
            <button className="room-button primary" onClick={reconnect}>
              Повторить подключение
            </button>
          )}
          {expired && onRestart && (
            <button className="room-button" onClick={onRestart}>
              Открыть новую комнату
            </button>
          )}
          {connectionError && onReturn && (
            <button className="room-button" onClick={onReturn}>
              Вернуться к заданию
            </button>
          )}
        </div>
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
        <button className="room-button" onClick={onReset}>
          Вернуться к заданию
        </button>
      </div>
    );

  const host = room.role === "teacher";
  const Title = onReset ? "h3" : "h1";
  return (
    <div className={"room-board " + (host ? "room-host" : "room-student")}>
      <div className="room-heading" ref={heading}>
        <Title>
          <span className="room-heading-icon">
            <Icon name="poll" />
          </span>
          {workshop?.title ?? room.title}
        </Title>
        <span className={"room-state " + (!online ? "offline" : room.phase)}>
          Задание {room.round} ·{" "}
          {!online
            ? "Нет связи"
            : room.phase === "open"
              ? "Приём ответов открыт"
              : "Разбор"}
        </span>
      </div>
      {connectionError && (
        <div className="room-error" role="status">
          {connectionError}
          <button type="button" className="room-button" onClick={reconnect}>
            Повторить подключение
          </button>
        </div>
      )}
      <div className="room-columns">
        {host && (
          <Invitation
            key={code}
            code={code}
            lecture={lecture}
            demo={room.demoLogin}
          />
        )}
        <Round
          key={room.round}
          preferredQuestion={preferredQuestion}
          lecture={lecture}
          room={room}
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
      </div>
      {!onReset && workshop && (
        <a className="room-return" href={`#lecture/${workshop.lesson}`}>
          Вернуться к лекции
        </a>
      )}
    </div>
  );
}

function Round({
  room,
  token,
  online,
  onChange,
  onJoin,
  onReset,
  lecture,
  preferredQuestion,
}: {
  preferredQuestion?: string;
  room: Room;
  lecture: boolean;
  token?: string;
  online: boolean;
  onChange: (next: Room) => void;
  onJoin: (token: string) => void;
  onReset?: () => void;
}) {
  const { code } = room;
  const teacher = room.role === "teacher";
  const participant = room.role === "participant";
  const tasks = room.questions ?? [];
  const [ticket, setTicket] = useState("");
  const [nextQuestion, setNextQuestion] = useState(() => {
    if (
      (!lecture || room.phase === "revealed") &&
      preferredQuestion &&
      preferredQuestion !== room.question.id &&
      tasks.some((task) => task.id === preferredQuestion)
    )
      return preferredQuestion;
    return (
      tasks[
        (tasks.findIndex((q) => q.id === room.question.id) + 1) % tasks.length
      ]?.id ?? room.question.id
    );
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useNotice(error);
  const [draft, setDraft] = useState<number | null>(null);
  const activeRequest = useRef<AbortController | null>(null);
  const response = useRef<HTMLFormElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const clientId = useRef<string | null>(null);
  const confirmed = room.ownChoice ?? null;
  const editing =
    room.phase === "open" && draft !== null && draft !== confirmed;
  const choice = editing ? draft : confirmed;
  const open = room.phase === "open";
  // Defer mounting the simulation until it is opened. Keep its values
  // when the learner collapses it to answer on a small screen.
  const [showModel, setModel] = useState<boolean>();
  const model =
    room.question.experiment && slideExperimentById(room.question.experiment);
  const observer = room.role === "observer";
  const demoEntrance = observer && open && room.demoLogin;
  const canVote = !teacher && open && online && !busy;

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (room.phase === "revealed") {
      result.current?.scrollIntoView({ block: "nearest" });
    } else if (confirmed !== null) {
      response.current?.scrollIntoView({ block: "nearest" });
    }
  }, [room.phase, confirmed, editing]);
  // A poll can confirm a write even when the response was lost on the way back.
  useEffect(() => {
    if (draft !== null && draft === confirmed) {
      setDraft(null);
      setError("");
    }
  }, [confirmed, draft]);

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
  const join = async (signal: AbortSignal) => {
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
    // A presenter answering in a demo keeps the teacher session on screen.
    if (!teacher) {
      onJoin(result.participantToken);
      onChange(result.room);
    }
    return result;
  };

  const presenterVote =
    teacher && room.demoLogin && !room.identified && !room.ticketRequired;
  const submit = (answer: number) =>
    perform(async (signal) => {
      if (teacher && !presenterVote) return;
      let seat = token;
      if (observer || presenterVote) {
        const joined = await join(signal);
        if (
          !joined ||
          joined.room.round !== room.round ||
          joined.room.phase !== "open"
        )
          return;
        seat = joined.participantToken;
      }
      const next = await roomRequest<Room>(`/rooms/${code}/answer`, {
        lecture,
        token: seat,
        signal,
        body: { round: room.round, choice: answer },
      });
      if (signal.aborted) return;
      if (presenterVote) {
        // Only the teacher view includes the distribution during a round.
        const view = await roomRequest<Room>(`/rooms/${code}`, { lecture, token, signal });
        if (!signal.aborted) onChange(view);
        return;
      }
      setDraft(null);
      onChange(next);
    });

  useEffect(() => {
    if (!presenterVote || !open || !online || busy) return;
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented || event.repeat || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !/^[1-6]$/.test(event.key) ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable=true]"))
      ) return;
      const index = Number(event.key) - 1;
      if (index >= room.question.options.length) return;
      event.preventDefault();
      void submit(index);
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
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
        lecture,
        token,
        signal,
        body,
      });
      if (!signal.aborted) onChange(next);
    });

  const exportResults = () =>
    perform(async (signal) => {
      const report = await roomRequest<RoomReport>(
        "/rooms/" + code + "/results",
        { lecture, signal, token },
      );
      if (!signal.aborted)
        download(
          "Wave2D-" + code + ".csv",
          resultsCSV(report),
          "text/csv;charset=utf-8",
        );
    });

  return (
    <div className="room-layout">
      {room.demoIsu && (
        <p className="room-demo-profile">
          Студент · Учебный ИСУ {room.demoIsu}
        </p>
      )}
      <div className="room-prompt">
        {demoEntrance ? (
          <div className="demo-entry">
            <span className="demo-badge">Демонстрация</span>
            <h2>Вход в аудиторию</h2>
            <p>
              В этой комнате вы получите учебный номер ИСУ. Он будет виден
              преподавателю вместе с ответами.
            </p>
          </div>
        ) : (
          <p>
            {room.question.prompt ? (
              <InlineMath text={room.question.prompt} />
            ) : open ? (
              "Войдите в комнату, чтобы увидеть вопрос"
            ) : (
              "Голосование закрыто"
            )}
          </p>
        )}
        {room.question.text && <MarkdownWithMath text={room.question.text} />}
        {room.question.formula && <MathBlock value={room.question.formula} />}
        {model && (
          <button
            type="button"
            className="room-model-toggle"
            aria-expanded={!!showModel}
            onClick={() => setModel(!showModel)}
          >
            <Icon name="experiment" />
            {model.title}
            <Icon name={showModel ? "up" : "down"} />
          </button>
        )}
        {model && showModel !== undefined && (
          <div className="studio-mode poll-experiment" hidden={!showModel}>
            <Model
              active={showModel}
              key={room.code + "-" + room.round}
              slide={{
                experiment: room.question.experiment,
                parameters: room.question.parameters,
              }}
            />
          </div>
        )}
        {room.question.extras?.map((e) =>
          e.kind === "image" ? (
            <MediaScope.Provider key={e.id} value={{ room: room.code, token }}>
              <SlideImage picture={e} />
            </MediaScope.Provider>
          ) : e.kind === "formula" ? (
            <MathBlock key={e.id} value={e.value} />
          ) : e.kind === "experiment" ? (
            <details className="studio-mode poll-experiment" key={room.question.id + "/" + e.id}>
              <summary>{slideExperimentById(e.value)?.title || "Опыт"}</summary>
              <Model slide={{ experiment: e.value, parameters: e.parameters }} />
            </details>
          ) : (
            <MarkdownWithMath key={e.id} text={e.value} />
          ),
        )}
      </div>
      <section className="room-vote" aria-label="Ответы">
        {teacher && (
          <div className="room-summary">
            <h2>Ответы группы</h2>
            <span>
              <Icon name="users" />
              Участников: {room.participants} · Ответов: {room.answered}
            </span>
          </div>
        )}
        <div className="room-options">
          {room.question.options.map((option, i) => {
            const correct = room.correct === i;
            const count = room.counts?.[i];
            const pct =
              count && room.answered ? (count * 100) / room.answered : 0;
            return (
              <label
                className={
                  "room-option" +
                  (choice === i ? " chosen" : "") +
                  (correct ? " correct" : "") +
                  (choice === i && !correct && !open ? " incorrect" : "")
                }
                key={i}
              >
                {pct > 0 && (
                  <span
                    className="response-bar"
                    style={{ width: pct + "%" }}
                    aria-hidden="true"
                  />
                )}
                {!teacher && (
                  <input
                    type="radio"
                    name={"room-choice-" + code}
                    aria-label={option}
                    checked={choice === i}
                    disabled={!canVote}
                    onChange={() => {
                      setDraft(i === confirmed ? null : i);
                      setError("");
                    }}
                  />
                )}
                <span aria-hidden="true" className="room-letter">
                  {correct ? (
                    <Icon name="check" />
                  ) : (
                    String.fromCharCode(65 + i)
                  )}
                </span>
                <span>
                  <InlineMath text={option} />
                </span>
                {count !== undefined && (
                  <span className="room-tally">
                    {room.answered ? <small>{Math.round(pct)}%</small> : null}
                    <strong className="vote-count">{count}</strong>
                  </span>
                )}
              </label>
            );
          })}
        </div>
        {!teacher && open && (
          <form
            ref={response}
            className="room-join"
            onSubmit={(event) => {
              event.preventDefault();
              if (observer && choice === null)
                void perform(async (signal) => {
                  await join(signal);
                });
              else if (editing && draft !== null) void submit(draft);
            }}
          >
            {observer && room.ticketRequired && (
              <label>
                Личный код
                <input
                  className="search-field"
                  required
                  autoComplete="off"
                  maxLength={24}
                  value={ticket}
                  onChange={(e) => {
                    setTicket(e.target.value);
                    setError("");
                  }}
                />
              </label>
            )}
            {observer && room.identified && (
              <small>Ведущий получит ваш номер ИСУ вместе с ответами.</small>
            )}
            {confirmed !== null && (
              <p
                role="status"
                className={"room-receipt" + (editing ? " pending" : "")}
              >
                {editing ? (
                  "Сейчас учтён вариант " +
                  String.fromCharCode(65 + confirmed) +
                  "."
                ) : (
                  <>
                    <Icon name="check" />
                    Ответ принят.
                  </>
                )}
              </p>
            )}
            {(confirmed === null || editing) && (
              <button
                className="room-button primary"
                disabled={!canVote || (participant && !editing)}
              >
                {confirmed !== null
                  ? "Изменить ответ"
                  : observer && choice === null
                    ? demoEntrance
                      ? "Войти как студент"
                      : "Участвовать"
                    : "Отправить ответ"}
              </button>
            )}
          </form>
        )}
        {!open && observer && room.identified && (
          <button
            type="button"
            className="room-button primary"
            disabled={!online || busy}
            onClick={() =>
              void perform(async (signal) => {
                await join(signal);
              })
            }
          >
            Открыть свой разбор
          </button>
        )}
        {!open && !observer && (
          <div
            className="quiz-explanation room-explanation"
            ref={teacher ? undefined : result}
          >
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
            {room.explanation && (
              <p>
                <InlineMath text={room.explanation} />
              </p>
            )}
          </div>
        )}
        {teacher && (
          <div className="teacher-controls" ref={result}>
            {!open && tasks.length > 1 && (
              <label className="next-task">
                <span>Следующее задание</span>
                <select
                  value={nextQuestion}
                  onChange={(e) => setNextQuestion(e.target.value)}
                  aria-label="Следующее задание"
                >
                  {tasks.map((q, i) => (
                    <option value={q.id} key={q.id}>
                      {i + 1}. {q.prompt}
                    </option>
                  ))}
                </select>
                <Icon name="down" />
              </label>
            )}
            <div className="room-actions">
              {open ? (
                <button
                  className="room-button primary"
                  disabled={busy || !online}
                  onClick={() => void command("reveal")}
                >
                  <Icon name="check" /> Закрыть голосование и показать ответ
                </button>
              ) : (
                <button
                  className="room-button primary"
                  disabled={busy || !online}
                  onClick={() => void command("next")}
                >
                  {nextQuestion === room.question.id
                    ? "Повторить задание"
                    : "Начать следующий вопрос"}
                  <Icon name="next" />
                </button>
              )}
              {(!open || room.round > 1) && (
                <button
                  className="room-button"
                  disabled={busy || !online}
                  onClick={() => void exportResults()}
                  title="Ответы по всем завершённым вопросам, CSV"
                >
                  <Icon name="download" />
                  Скачать результаты
                </button>
              )}
              {open && !!room.tickets?.length && (
                <button
                  className="room-button"
                  onClick={() =>
                    download(
                      "codes-" + code + ".txt",
                      room.tickets!.join("\n"),
                      "text/plain",
                    )
                  }
                >
                  <Icon name="download" />
                  Скачать личные коды
                </button>
              )}
              {!open && onReset && (
                <button
                  className="room-button room-action-quiet"
                  onClick={onReset}
                  disabled={busy}
                >
                  Новая комната
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
