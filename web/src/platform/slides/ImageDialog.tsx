import { useContext, useEffect, useRef, useState } from "react";
import { AccountContext } from "../HostTools";
import { notify } from "../Notices";
import { Icon, Modal } from "./Visuals";
import {
  imageAccept,
  ensureCapacity,
  stageImage,
  validateImage,
  type ImageFile,
} from "./images";
import { SlideImage } from "./SlideImage";
import type { Picture } from "./deck";
import { uniqueId } from "../id";

export function ImageDialog({
  previous,
  retained,
  initial,
  accept,
  close,
}: {
  previous?: Picture;
  retained: string[];
  initial?: File;
  accept: (p: Picture) => void;
  close: () => void;
}) {
  const { serverEnabled } = useContext(AccountContext);
  const file = useRef<HTMLInputElement>(null);
  const [selected, select] = useState<File | undefined>(initial);
  const [source, set] = useState<{ image: ImageFile; url: string }>();
  const [description, describe] = useState(previous?.alt ?? "");
  const [busy, wait] = useState(false);
  const [over, highlight] = useState(false);
  const submitting = useRef<AbortController | null>(null);
  function dismiss() {
    submitting.current?.abort();
    close();
  }
  useEffect(() => {
    return () => submitting.current?.abort();
  }, []);
  useEffect(() => {
    set(undefined);
    if (!selected) return;
    let current = true,
      url = "";
    void validateImage(selected)
      .then((image) => {
        if (!current) return;
        url = URL.createObjectURL(image.blob);
        set({ image, url });
      })
      .catch((e) => {
        if (current) {
          select(undefined);
          notify(e.message, "error");
        }
      });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected]);
  function choose(list: FileList) {
    if (busy || !list.length) return;
    if (list.length > 1) {
      notify("Выберите одно изображение.", "error");
      return;
    }
    select(list[0]);
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (!e.clipboardData?.files.length) return;
      e.preventDefault();
      choose(e.clipboardData.files);
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  const value = source?.image.id ?? previous?.value;
  const label = previous ? "Применить" : "Вставить";
  async function save() {
    if (!value || submitting.current || (selected && !source)) return;
    const { signal } = (submitting.current = new AbortController());
    wait(true);
    try {
      if (source) {
        await ensureCapacity(retained, source.image, signal);
        const onServer = await stageImage(
          source.image,
          !!serverEnabled,
          signal,
        );
        if (!onServer && serverEnabled && !signal.aborted)
          notify(
            "Изображение сохранено на устройстве. После подключения сохраните материал.",
            "info",
          );
      }
      if (!signal.aborted)
        accept({
          kind: "image",
          id: previous?.id ?? uniqueId(),
          value,
          alt: description.trim(),
        });
    } catch (e) {
      if (!signal.aborted) notify((e as Error).message, "error");
    } finally {
      submitting.current = null;
      if (!signal.aborted) wait(false);
    }
  }
  return (
    <Modal
      title={previous ? "Заменить изображение" : "Добавить изображение"}
      close={dismiss}
    >
      <form
        className="image-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          type="file"
          hidden
          ref={file}
          aria-label="Файл изображения"
          accept={imageAccept}
          onChange={(e) => {
            if (e.target.files) choose(e.target.files);
            e.target.value = "";
          }}
        />
        <div
          className={"image-drop" + (over ? " is-over" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            highlight(true);
          }}
          onDragLeave={() => highlight(false)}
          onDrop={(e) => {
            e.preventDefault();
            highlight(false);
            choose(e.dataTransfer.files);
          }}
        >
          {source ? (
            <img alt="Предпросмотр" src={source.url} />
          ) : previous ? (
            <SlideImage picture={previous} zoomable={false} />
          ) : (
            <>
              <Icon name="image" />
              <p>Перетащите файл или вставьте из буфера</p>
            </>
          )}
          <button
            type="button"
            className="studio-btn"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            <Icon name="folder" />
            {source || previous ? "Заменить файл" : "Выбрать файл"}
          </button>
          <small>PNG, JPEG, GIF, WebP · до 8 МиБ</small>
        </div>
        <label>
          Описание
          <input
            type="text"
            maxLength={300}
            value={description}
            className="studio-input"
            onChange={(e) => describe(e.currentTarget.value)}
            placeholder="Что изображено на слайде"
            disabled={busy}
          />
        </label>
        <div className="image-actions">
          <button type="button" className="studio-btn" onClick={dismiss}>
            Отмена
          </button>
          <button
            type="submit"
            className="studio-btn primary"
            disabled={!value || busy || (!!selected && !source)}
          >
            {busy ? "Сохранение…" : label}
          </button>
        </div>
      </form>
    </Modal>
  );
}
