import { useEffect, useRef, useState } from "react";
import { course } from "./course";
import { getHost, hostConfig, sameOriginPath, type Session } from "./host";

export function HostTools({
  lessonId,
  session,
  onDemoToggle,
}: {
  lessonId?: number;
  session: Session;
  onDemoToggle?: () => void;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const config = hostConfig(),
    lesson = course.find((l) => l.id === lessonId);
  const request = useRef(0);
  useEffect(() => {
    setError("");
    setBusy(false);
    return () => {
      request.current++;
    };
  }, [lessonId]);
  const exam = async () => {
    if (!lesson || busy) return;
    const current = ++request.current;
    setBusy(true);
    try {
      const url = await getHost()!.exam(lesson.id, session.csrfToken);
      if (current === request.current)
        window.location.assign(sameOriginPath(url, location.origin));
    } catch (e) {
      if (current === request.current) {
        setError((e as Error).message);
      }
    } finally {
      if (current === request.current) setBusy(false);
    }
  };
  let login: string | undefined;
  try {
    if (config.loginPath)
      login = sameOriginPath(config.loginPath, location.origin);
  } catch {
    /* Invalid host config doesn't expose a login link. */
  }
  if (onDemoToggle) {
    return (
      <div className="host-tools">
        {session.user && (
          <span>{session.user.name} · профиль в этом браузере</span>
        )}
        <button className="button" type="button" onClick={onDemoToggle}>
          {session.user ? "Выйти из демо" : "Демо-вход"}
        </button>
      </div>
    );
  }
  if (!login && !session.user && !config.exam) return null;
  return (
    <div className="host-tools">
      {session.user ? (
        <span>{session.user.name}</span>
      ) : (
        login && (
          <a className="button" href={login}>
            Войти
          </a>
        )
      )}
      {lesson && config.exam && (
        <button className="button" disabled={busy} onClick={() => void exam()}>
          Перейти к экзамену
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
