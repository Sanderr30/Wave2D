import { useContext, useState } from "react";
import { AccountContext } from "../HostTools";
import { CopyLink, sharedLink } from "../CopyLink";
import { courseHref, withCourse } from "./courses";
import type { Draft } from "./deck";
import { usePublic } from "./publicData";
import { Icon, Modal } from "./Visuals";

type Visibility = { visible: boolean; hidden: boolean; published: number };

export function Publication({
  draft,
  busy,
  blocked,
  unsafe,
  attachFailed,
  close,
  save,
}: {
  draft: Draft;
  busy: boolean;
  blocked: boolean;
  unsafe: boolean;
  attachFailed: boolean;
  close: () => void;
  save: (mode: "publish" | "unpublish") => void;
}) {
  const { publicURL } = useContext(AccountContext);
  const [retry, refresh] = useState(0);
  const { data, error } = usePublic<Visibility>(
    draft.published && !busy ? "editor/" + draft.id + "/visibility" : undefined,
    draft.published + ":" + retry,
  );
  const current = data && data.published === draft.published;
  const visible = current && data.visible;
  const changes = draft.revision !== draft.published || draft.dirty;
  const address = sharedLink("deck/" + draft.id, publicURL);
  const progress =
    draft.pending?.mode === "unpublish"
      ? "Снимаем с публикации…"
      : draft.pending?.mode === "publish"
        ? "Публикуем…"
        : draft.pending
          ? "Сохраняем черновик…"
          : "Обновляем курс…";
  const audience = error
    ? "Не удалось проверить доступ"
    : !data
      ? "Проверяем доступ…"
      : !current
        ? "Публикация изменилась в другой вкладке"
        : data.hidden
          ? "Скрыто в программе курса"
          : !data.visible
            ? "Ждёт публикации курса"
            : changes
              ? "У студентов предыдущая публикация"
              : "Доступно студентам";

  // Preserve the host's session and port. The student link may point to a
  // separate public origin where the private presenter role does not exist.
  function present() {
    if (unsafe && !confirm("Изменения не сохранены. Выйти?")) return;
    location.hash = withCourse("#deck/" + draft.id, draft.courseId);
  }
  return (
    <Modal title="Публикация" close={busy ? undefined : close}>
      <div className="studio-share">
        {draft.published > 0 ? (
          <>
            <div className="publication-status">
              <p role="status" className={visible ? "is-public" : ""}>
                {busy ? progress : audience}
              </p>
              {error && (
                <button
                  className="studio-link"
                  onClick={() => refresh((n) => n + 1)}
                >
                  Повторить
                </button>
              )}
            </div>
            {visible && (
              <div className="publication-link">
                <Icon name="link" />
                <a
                  className="publication-url"
                  title={address}
                  href={address}
                  target="_blank"
                  rel="noreferrer"
                >
                  {address}
                </a>
                <CopyLink
                  compact
                  address={address}
                  label={
                    draft.deck.kind === "test"
                      ? "Адрес теста"
                      : "Адрес презентации"
                  }
                  className="studio-icon-btn"
                />
              </div>
            )}
            <div className="publication-actions">
              {current && (
                <button
                  className={"studio-btn" + (changes ? "" : " primary")}
                  disabled={busy}
                  onClick={present}
                >
                  <Icon name="play" />
                  {draft.deck.kind === "test"
                    ? "Открыть тест"
                    : "Открыть показ"}
                </button>
              )}
              {changes && (
                <button
                  className="studio-btn primary"
                  disabled={blocked || !current}
                  onClick={() => save("publish")}
                >
                  <Icon name="share" />
                  Опубликовать изменения
                </button>
              )}
            </div>
            {!busy && (
              <div className="studio-doc-tools publication-management">
                {draft.courseId && (
                  <a className="studio-link" href={courseHref(draft.courseId)}>
                    <Icon name="back" />К курсу
                  </a>
                )}
                {(!draft.courseId || !visible || attachFailed) && (
                  <a
                    className="studio-link"
                    href={
                      "#manage?add=" +
                      draft.id +
                      (draft.courseId ? "&course=" + draft.courseId : "")
                    }
                  >
                    <Icon name={draft.courseId ? "folder" : "plus"} />
                    {draft.courseId
                      ? "Открыть состав курса"
                      : "Добавить в курс"}
                  </a>
                )}
                <button
                  className="studio-link danger"
                  disabled={blocked || !current}
                  onClick={() => save("unpublish")}
                >
                  <Icon name="hidden" />
                  {data && !visible
                    ? "Снять с публикации"
                    : "Скрыть от студентов"}
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p role="status">
              {busy
                ? progress
                : draft.courseId
                  ? "Материал появится в выбранном курсе."
                  : "Доступ по ссылке"}
            </p>
            <button
              className="studio-btn primary"
              disabled={blocked}
              onClick={() => save("publish")}
            >
              <Icon name="share" />
              {draft.courseId ? "Опубликовать в курсе" : "Опубликовать"}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
