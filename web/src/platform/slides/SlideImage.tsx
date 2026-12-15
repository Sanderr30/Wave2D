import { createContext, useContext, useEffect, useRef, useState } from "react";
import { DetailViewer } from "../DetailViewer";
import { AccountContext } from "../HostTools";
import { loadImage, type ReaderScope } from "./images";
import type { Picture } from "./deck";

export const MediaScope = createContext<ReaderScope>({});

// Keep the blob URL alive only while this particular view is mounted. A
// reader never receives a reusable bucket URL, profile token or public path.
export function SlideImage({
  picture,
  thumbnail = false,
  zoomable = true,
  edit,
}: {
  picture: Picture;
  thumbnail?: boolean;
  zoomable?: boolean;
  edit?: () => void;
}) {
  const { canEdit } = useContext(AccountContext);
  const { room, deck, token } = useContext(MediaScope);
  const holder = useRef<HTMLSpanElement>(null);
  const [expanded, expand] = useState(false);
  const [visible, show] = useState(!thumbnail);
  const [retry, refresh] = useState(0);
  const [src, set] = useState("");
  const [failed, fail] = useState(false);
  const id = picture.value;
  useEffect(() => {
    if (!thumbnail || !holder.current) return;
    const io = new IntersectionObserver(([entry]) =>
      show(entry.isIntersecting),
    );
    io.observe(holder.current);
    return () => io.disconnect();
  }, [thumbnail]);
  useEffect(() => {
    set("");
    fail(false);
    if (!visible || (!canEdit && !room && !deck)) return;
    const controller = new AbortController();
    let url = "";
    void loadImage(id, { room, deck, token }, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        set(url);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, room, deck, token, retry, canEdit, visible]);
  const caption = picture.alt || "Иллюстрация";
  const content = (
    <span
      ref={holder}
      className={"slide-image" + (thumbnail ? " image-thumbnail" : "")}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={thumbnail ? "" : caption}
          onError={() => fail(true)}
          draggable={false}
        />
      ) : thumbnail ? null : failed ? (
        <span className="image-failed">
          {caption} · {edit ? "Заменить изображение" : "Изображение недоступно"}
        </span>
      ) : (
        <span role="status">Загрузка…</span>
      )}
      {failed && !thumbnail && !edit && (
        <button
          type="button"
          className="studio-btn"
          onClick={() => refresh((n) => n + 1)}
        >
          Загрузить ещё раз
        </button>
      )}
    </span>
  );
  if (zoomable && !edit && !thumbnail && src && !failed) {
    return (
      <>
        <button
          type="button"
          className="image-zoom"
          aria-label={"Увеличить изображение · " + caption}
          aria-haspopup="dialog"
          onClick={() => expand(true)}
        >
          {content}
        </button>
        {expanded && (
          <DetailViewer caption={caption} close={() => expand(false)}>
            <img
              src={src}
              alt={caption}
              onLoad={({ currentTarget: img }) => {
                img.style.setProperty(
                  "--aspect",
                  String(img.naturalWidth / img.naturalHeight),
                );
              }}
            />
          </DetailViewer>
        )}
      </>
    );
  }
  return edit ? (
    <button
      type="button"
      className="image-edit"
      aria-label={"Изменить изображение · " + caption}
      title="Заменить изображение или изменить описание"
      onClick={edit}
    >
      {content}
    </button>
  ) : (
    content
  );
}
