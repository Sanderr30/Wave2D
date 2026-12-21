import { Feedback } from "./Notices";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { course } from "./course";
import { Popup } from "./Popup";
import {
  audienceDemo,
  setAudienceDemo,
  clearOldAccess,
  profiles,
  type Profile,
  getHost,
  hostConfig,
  sameOriginPath,
  type Session,
} from "./host";

export const AccountContext = createContext<{
  session: Session;
  canEdit?: boolean;
  accessUnavailable?: boolean;
  isu?: string;
  canPresent?: boolean;
  publicURL?: string;
  presenterLink?: string;
  serverEnabled?: boolean;
  legacyArchive?: boolean;
  lessonId?: number;
  onSwitch?: (role: Profile | null) => void;
}>({ session: { user: null } });
function safePath(url?: string) {
  try {
    return url ? sameOriginPath(url, location.origin) : undefined;
  } catch {
    return undefined;
  }
}
export function AccountButton({ locked = false }: { locked?: boolean }) {
  const {
    session,
    lessonId,
    onSwitch,
    canPresent,
    isu,
    accessUnavailable,
    presenterLink,
  } = useContext(AccountContext);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const config = hostConfig(),
    lesson = course.find((l) => l.id === lessonId);
  const [demo, setDemo] = useState(audienceDemo);
  const request = useRef(0);
  useEffect(() => {
    setError("");
    setBusy(false);
    return () => {
      request.current++;
    };
  }, [lessonId, session]);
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
  const login = safePath(config.loginPath);
  const logout = safePath(config.logoutPath);
  const { user } = session;
  const role = profiles.find((p) => p.role === user?.role)?.title;
  const name = accessUnavailable
    ? "Профиль недоступен"
    : user?.name.trim() || (user ? "Пользователь" : "Гость");
  return (
    <Popup
      buttonClass="account-avatar"
      label="Аккаунт"
      title={name + " · Аккаунт"}
      trigger={
        user ? (
          name
            .split(/\s+/)
            .slice(0, 2)
            .map((p) => p[0])
            .join("")
            .toUpperCase()
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            width="21"
            height="21"
          >
            <circle cx="12" cy="8" r="3.75" />
            <path d="M4.6 20c.4-3.7 3.2-5.8 7.4-5.8s7 2.1 7.4 5.8" />
          </svg>
        )
      }
      className="account-popup"
      closeOnSelect={false}
    >
      <div className="account-id">
        <strong>{name}</strong>
        {role && <span>{role}</span>}
        {isu && name !== "ИСУ " + isu && <span>ИСУ {isu}</span>}
      </div>
      {accessUnavailable && !locked && (
        <button type="button" onClick={() => location.reload()}>
          Проверить доступ ещё раз
        </button>
      )}
      {onSwitch && (
        <>
          <small>ITMO ID · тестовый режим</small>
          {profiles.map((p) => (
            <button
              type="button"
              key={p.role}
              aria-pressed={p.role === user?.role}
              disabled={locked || p.role === user?.role}
              onClick={(e) => {
                e.currentTarget
                  .closest<HTMLElement>("[popover]")
                  ?.hidePopover();
                onSwitch(p.role);
              }}
            >
              {p.title}
              {p.role === user?.role ? <span aria-hidden>✓</span> : null}
            </button>
          ))}
          {canPresent && (
            <div className="account-audience">
              <button
                type="button"
                className="demo-toggle"
                role="switch"
                aria-checked={demo}
                onClick={() => {
                  setAudienceDemo(!demo);
                  setDemo(!demo);
                }}
              >
                Демо для аудитории
                <span aria-hidden />
              </button>
              <small>
                В новых комнатах студенты получают учебный ИСУ по QR.
              </small>
            </div>
          )}
          {user && (
            <button
              className="account-exit"
              disabled={locked}
              type="button"
              onClick={(e) => {
                e.currentTarget
                  .closest<HTMLElement>("[popover]")
                  ?.hidePopover();
                onSwitch(null);
              }}
            >
              Выйти
            </button>
          )}
        </>
      )}
      {presenterLink && !locked && (
        <a href={presenterLink}>Вход для ведущего</a>
      )}
      {!onSwitch && !locked && !user && login && <a href={login}>Войти</a>}
      {!onSwitch && !locked && user && logout && (
        <a href={logout} onClick={clearOldAccess}>
          Выйти
        </a>
      )}
      {locked && <small>Перед сменой профиля сохраните изменения.</small>}
      {lesson && config.exam && (
        <button type="button" disabled={busy} onClick={() => void exam()}>
          Перейти к экзамену
        </button>
      )}
      <Feedback message={error} />
    </Popup>
  );
}
