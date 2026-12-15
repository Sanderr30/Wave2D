import { checkImageBounds } from "./imageBounds";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { demoHeaders, profileKey } from "../host";
import { imageIDs, mediaId, type Deck } from "./deck";

export const maxImageBytes = 8 * 1024 * 1024;
export const maxImages = 64;
export const maxMediaBytes = 64 * 1024 * 1024;
export const imageAccept = "image/png,image/jpeg,image/gif,image/webp";
export type ImageFile = { id: string; blob: Blob };
export type ReaderScope = { deck?: string; room?: string; token?: string };
const unsupported = "Выберите изображение PNG, JPEG, GIF или WebP.";
const unavailable =
  "Не удалось загрузить изображение. Проверьте соединение и повторите попытку.";

function fileType(data: Uint8Array) {
  const ascii = (i: number, n: number) =>
    String.fromCharCode(...data.subarray(i, i + n));
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (data[0] === 255 && data[1] === 216 && data[2] === 255)
    return "image/jpeg";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  throw new Error(unsupported);
}

// The digest is computed locally too, including on HTTP classroom networks
// where crypto.subtle is not available. Never infer type from a filename.
export async function inspectFile(
  file: Blob,
  expected?: string,
): Promise<ImageFile> {
  if (file.size > maxImageBytes) throw new Error("Изображение больше 8 МиБ.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = fileType(bytes);
  checkImageBounds(bytes, type);
  const id = bytesToHex(sha256(bytes));
  if (expected && id !== expected)
    throw new Error("Содержимое изображения не совпадает с файлом лекции.");
  const blob = file.type === type ? file : file.slice(0, file.size, type);
  return { id, blob };
}

export async function validateImage(file: Blob, expected?: string) {
  const image = await inspectFile(file, expected);
  const preview = new Image();
  const address = URL.createObjectURL(image.blob);
  try {
    preview.src = address;
    try {
      await preview.decode();
    } catch {
      throw new Error("Повреждённое изображение. Выберите другой файл.");
    }
    const { naturalWidth: w, naturalHeight: h } = preview;
    if (!w || !h || w > 8192 || h > 8192 || w * h > 9000000)
      throw new Error(
        "Изображение больше 9 мегапикселей или длиннее 8192 пикселей.",
      );
  } finally {
    URL.revokeObjectURL(address);
  }
  return image;
}

// Only the author's local preview and backup use the private browser cache.
// Student views, test attempts and rooms always re-check access on the API.
async function local(
  id: string,
  put?: Blob,
  key = profileKey("img." + id),
): Promise<Blob | undefined> {
  // WebKit's private browsing database may reject file-backed Blobs. Copy
  // the bytes before opening the transaction so it stays synchronous.
  const bytes = await put?.arrayBuffer();
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("wave2d.media.v1", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("images");
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error("Обновите вкладку редактора."));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("images", put ? "readwrite" : "readonly");
        const table = tx.objectStore("images");
        const result = bytes ? table.put(bytes, key) : table.get(key);
        tx.oncomplete = () => {
          const value = put ?? result.result;
          resolve(
            value instanceof ArrayBuffer
              ? new Blob([value])
              : value instanceof Blob
                ? value
                : undefined,
          );
        };
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
async function cached(id: string) {
  try {
    const blob = await local(id);
    if (blob instanceof Blob) return (await inspectFile(blob, id)).blob;
  } catch {
    /* The server can restore a missing or evicted local copy. */
  }
}

class ImageError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
async function request(
  path: "read" | "check" | "upload",
  payload: Blob | object,
  signal?: AbortSignal,
) {
  const raw = payload instanceof Blob;
  const timeout = AbortSignal.timeout(25000);
  let response: Response;
  try {
    response = await fetch("./api/slides/media/" + path, {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      redirect: "error",
      headers: {
        "Content-Type": raw ? "application/octet-stream" : "application/json",
        ...demoHeaders(),
      },
      body: raw ? payload : JSON.stringify(payload),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    throw new ImageError(0, unavailable);
  }
  if (!response.ok) {
    const info = await response.json().catch(() => null);
    throw new ImageError(
      response.status,
      info?.error ||
        (response.status === 413 ? "Файл слишком большой." : unavailable),
    );
  }
  return response;
}
async function upload(file: ImageFile, signal?: AbortSignal) {
  const res = await request("upload", file.blob, signal);
  const data = await res.json().catch(() => null);
  if (data?.id !== file.id || data?.type !== file.blob.type)
    throw new Error("Сервер не подтвердил загрузку изображения.");
}

// A file may be used on multiple slides. Count its bytes once, and do
// not let a replacement produce a draft that cannot be exported or saved.
export async function ensureCapacity(
  ids: string[],
  next: ImageFile,
  signal?: AbortSignal,
) {
  const unique = new Set([...ids, next.id]);
  if (unique.size > maxImages)
    throw new Error("В одном материале допустимо до 64 изображений.");
  if (unique.size * maxImageBytes <= maxMediaBytes) return;
  unique.delete(next.id);
  let total = next.blob.size;
  const remote: string[] = [];
  for (const id of unique) {
    signal?.throwIfAborted();
    const file = await local(id).catch(() => undefined);
    if (file instanceof Blob) total += file.size;
    else remote.push(id);
  }
  if (remote.length) {
    const result = await (
      await request("check", { ids: remote }, signal)
    ).json();
    if (
      !Number.isSafeInteger(result.bytes) ||
      result.bytes < 0 ||
      result.missing?.length !== 0
    )
      throw new Error("Проверьте доступность изображений в материале.");
    total += result.bytes;
  }
  if (total > maxMediaBytes)
    throw new Error(
      "Изображения занимают больше 64 МиБ. Выберите файл поменьше.",
    );
}

export async function stageImage(
  file: ImageFile,
  server: boolean,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const key = profileKey("img." + file.id);
  let remote = false;
  if (server) {
    try {
      await upload(file, signal);
      remote = true;
    } catch (e) {
      if (!(e instanceof ImageError) || (e.status > 0 && e.status < 500))
        throw e;
    }
  }
  signal?.throwIfAborted();
  try {
    await local(file.id, file.blob, key);
  } catch {
    if (!remote)
      throw new Error(
        "Не удалось сохранить изображение ни на сервере, ни в браузере. Освободите место или повторите загрузку.",
      );
  }
  return remote;
}
export async function loadImage(
  id: string,
  scope: ReaderScope = {},
  signal?: AbortSignal,
) {
  if (!mediaId.test(id)) throw new Error(unsupported);
  const author = !scope.deck && !scope.room;
  const key = profileKey("img." + id);
  if (author) {
    const existing = await cached(id);
    if (existing) return existing;
  }
  const response = await request("read", { id, ...scope }, signal);
  const { blob } = await inspectFile(await response.blob(), id);
  if (author && !signal?.aborted) void local(id, blob, key).catch(() => {});
  return blob;
}

// A draft may have been made offline, or the server may have changed storage.
// Resolve missing keys before the atomic JSON write. Do not mark a media
// transfer failure as a conflicting revision.
export async function syncImages(deck: Deck) {
  const ids = imageIDs(deck);
  if (!ids.length) return;
  const check = await request("check", { ids });
  const { missing } = await check.json();
  if (!Array.isArray(missing) || !missing.every((id) => ids.includes(id)))
    throw new Error(unavailable);
  for (const id of missing) {
    const blob = await cached(id);
    if (!blob)
      throw new Error(
        "Не хватает изображения. Верните его из ZIP или замените на слайде.",
      );
    await upload({ id, blob });
  }
}

export function filename(file: ImageFile) {
  return (
    "media/" + file.id + "." + file.blob.type.slice(6).replace("jpeg", "jpg")
  );
}
