import { useEffect, useId, useRef, useState } from "react";
import { LessonClassroom } from "./Classroom";
import { workshops } from "./workshops";

export const hasLecturePoll = (id: number) =>
  workshops.some((workshop) => workshop.lesson === id);

export function LecturePoll({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  if (!hasLecturePoll(id)) return null;
  return (
    <>
      <button className="button" onClick={() => setOpen(true)}>
        Задание для аудитории
      </button>
      <dialog
        className="lecture-poll-dialog"
        ref={dialog}
        aria-labelledby={heading}
        onKeyDown={(e) => e.stopPropagation()}
        onClose={() => setOpen(false)}
      >
        <header className="lecture-poll-header">
          <h2 id={heading}>Задание для аудитории</h2>
          <button
            className="button"
            autoFocus
            onClick={() => dialog.current?.close()}
          >
            Закрыть
          </button>
        </header>
        {open && <LessonClassroom key={id} lesson={id} />}
      </dialog>
    </>
  );
}

export function PresentationLaunch({
  id,
  step = 0,
  library=false,
}: {
  id: number;
  step?: number;
  library?:boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [withRoom, setWithRoom] = useState(false);
  const target = "#show/"+id+"/"+step+(library?"?library=1":"");
  if (!hasLecturePoll(id))
    return (
      <a className="button" href={target}>
        {library?"Показать":"Показать по шагам"}
      </a>
    );
  return (
    <>
      <button
        className="button"
        aria-haspopup="dialog"
        onClick={() => {
          setWithRoom(false);
          dialog.current?.showModal();
        }}
      >
        {library?"Показать":"Показать по шагам"}
      </button>
      <dialog
        className="lecture-poll-dialog presentation-launch-dialog"
        ref={dialog}
        aria-labelledby={heading}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current?.close();
            location.hash = withRoom ? target+(library?"&":"?")+"poll=1" : target;
          }}
        >
          <h2 id={heading}>Режим показа</h2>
          <fieldset className="presentation-options">
            <legend>Задания для аудитории</legend>
            <label>
              <input
                type="radio"
                name={heading}
                checked={!withRoom}
                onChange={() => setWithRoom(false)}
                autoFocus
              />
              <span>Без заданий для аудитории</span>
            </label>
            <label>
              <input
                type="radio"
                name={heading}
                checked={withRoom}
                onChange={() => setWithRoom(true)}
              />
              <span>С заданиями для аудитории</span>
            </label>
          </fieldset>
          {withRoom && (
            <p>
              Во время показа можно открыть комнату и выдать аудитории задание с
              симуляцией.
            </p>
          )}
          <div className="button-row">
            <button className="button primary">Начать показ</button>
            <button
              type="button"
              className="button"
              onClick={() => dialog.current?.close()}
            >
              Отмена
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
