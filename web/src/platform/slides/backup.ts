import {
  BlobReader,
  BlobWriter,
  TextReader,
  ZipReader,
  ZipWriter,
  type FileEntry,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import { imageIDs, importDecks, maxBackupBytes, type Deck } from "./deck";
import {
  filename,
  inspectFile,
  validateImage,
  loadImage,
  maxImageBytes,
  maxImages,
  maxMediaBytes,
  stageImage,
  type ImageFile,
} from "./images";

const maxZipBytes = maxBackupBytes + maxMediaBytes + 1024 * 1024;
const formatError = "Проверьте ZIP. Нужна полная копия материала из редактора.";
const imageName = /^media\/([0-9a-f]{64})\.(png|jpg|gif|webp)$/;
const manifest = "deck.json";

export async function makeBackup(
  deck: Deck,
  load: (id: string) => Promise<Blob> = loadImage,
) {
  const body = JSON.stringify({ version: 1, deck }, null, 2);
  if (new TextEncoder().encode(body).length > maxBackupBytes)
    throw new Error("Слишком большой файл лекции.");
  const name = (deck.title.trim() || "Лекция")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
    .slice(0, 100);
  const ids = imageIDs(deck);
  if (!ids.length)
    return {
      name: name + ".json",
      file: new Blob([body], { type: "application/json" }),
    };
  if (ids.length > maxImages)
    throw new Error("В одном материале допустимо до 64 изображений.");
  // The media files are already compressed. STORE also works without a worker,
  // a secure context or an implementation of Deflate on a lecturer's laptop.
  const zip = new ZipWriter(new BlobWriter("application/zip"), {
    level: 0,
    useWebWorkers: false,
  });
  await zip.add(manifest, new TextReader(body));
  let total = 0;
  for (const id of ids) {
    const file = await inspectFile(await load(id), id);
    total += file.blob.size;
    if (total > maxMediaBytes)
      throw new Error("Изображения занимают больше 64 МиБ.");
    await zip.add(filename(file), new BlobReader(file.blob));
  }
  return { name: name + ".zip", file: await zip.close() };
}

// Meter the actual output stream as well as central directory lengths. Never
// extract paths onto disk, even temporarily. Only canonical names are accepted.
async function bounded(entry: FileEntry, limit: number, signal?: AbortSignal) {
  if (entry.uncompressedSize <= 0 || entry.uncompressedSize > limit)
    throw new Error(formatError);
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  await entry.getData(
    new WritableStream<Uint8Array>({
      write(part) {
        size += part.byteLength;
        if (size > limit || size > entry.uncompressedSize)
          throw new Error(formatError);
        chunks.push(new Uint8Array(part).buffer);
      },
    }),
    {
      checkSignature: true,
      checkOverlappingEntry: true,
      useWebWorkers: false,
      signal,
    },
  );
  if (size !== entry.uncompressedSize) throw new Error(formatError);
  return new Blob(chunks);
}
export async function readArchive(
  file: Blob,
  verify = validateImage,
  signal?: AbortSignal,
) {
  if (file.size > maxZipBytes) throw new Error("Архив больше 71 МиБ.");
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries = new Map<string, FileEntry>();
    let total = 0;
    let meta: FileEntry | undefined;
    for await (const entry of zip.getEntriesGenerator()) {
      signal?.throwIfAborted();
      if (
        entry.directory ||
        entry.encrypted ||
        ![0, 8].includes(entry.compressionMethod) ||
        entry.filename.length > 80
      )
        throw new Error(formatError);
      if (entry.filename === manifest) {
        if (meta) throw new Error(formatError);
        meta = entry;
        continue;
      }
      const match = imageName.exec(entry.filename);
      if (
        !match ||
        entries.has(match[1]) ||
        entries.size >= maxImages ||
        entry.uncompressedSize > maxImageBytes
      )
        throw new Error(formatError);
      total += entry.uncompressedSize;
      if (total > maxMediaBytes) throw new Error(formatError);
      entries.set(match[1], entry);
    }
    if (!meta) throw new Error(formatError);
    const decks = importDecks(
      await (await bounded(meta, maxBackupBytes, signal)).text(),
    );
    if (decks.length !== 1) throw new Error(formatError);
    const ids = imageIDs(decks[0]);
    if (ids.length !== entries.size) throw new Error(formatError);
    const images: ImageFile[] = [];
    for (const id of ids) {
      const entry = entries.get(id);
      if (!entry) throw new Error(formatError);
      signal?.throwIfAborted();
      const img = await verify(await bounded(entry, maxImageBytes, signal), id);
      if (entry.filename !== filename(img)) throw new Error(formatError);
      images.push(img);
    }
    return { decks, images };
  } catch {
    throw new Error(formatError);
  } finally {
    await zip.close();
  }
}

export async function importBackup(
  file: File | string,
  server: boolean,
  progress: (value: string) => void,
  options?: { signal: AbortSignal; offline: () => void },
) {
  const signal = options?.signal;
  if (
    typeof file !== "string" &&
    (/\.zip$/i.test(file.name) || (await file.slice(0, 2).text()) === "PK")
  ) {
    const { decks, images } = await readArchive(file, validateImage, signal);
    // Do not change the active material until every member was validated and
    // has at least one durable copy. Interrupted staging is safe to repeat.
    let connected = server;
    for (const [index, image] of images.entries()) {
      signal?.throwIfAborted();
      progress("Загрузка " + (index + 1) + " из " + images.length);
      // A single offline timeout is enough. Finish staging on this device,
      // and the usual save path will sync any missing files on reconnect.
      connected = await stageImage(image, connected, signal);
    }
    signal?.throwIfAborted();
    if (server && !connected) options?.offline();
    return decks;
  }
  if (typeof file !== "string" && file.size > maxBackupBytes)
    throw new Error("Файл больше 6 МиБ.");
  const decks = importDecks(
    typeof file === "string" ? file : await file.text(),
  );
  if (decks.some((d) => imageIDs(d).length))
    throw new Error("Откройте весь ZIP с изображениями.");
  return decks;
}
