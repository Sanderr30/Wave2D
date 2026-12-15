import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  BlobReader,
  BlobWriter,
  ZipWriter,
} from "@zip.js/zip.js/lib/zip-core-native.js";
import {
  makeBackup,
  readArchive,
  importBackup,
} from "../src/platform/slides/backup";
import {
  inspectFile,
  ensureCapacity,
  maxImageBytes,
} from "../src/platform/slides/images";
import { checkImageBounds } from "../src/platform/slides/imageBounds";
import { imageIDs, readDeck, type Deck } from "../src/platform/slides/deck";
import { png, gif } from "./imageFixtures";

const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const still = sha(png),
  moving = sha(gif);
const files = new Map([
  [still, png],
  [moving, gif],
]);
const get = async (id: string) => new Blob([new Uint8Array(files.get(id)!)]);
const deck: Deck = {
  title: "Колебания / демонстрация",
  slides: [
    {
      id: "start",
      kind: "text",
      title: "Рисунок",
      formula: "T=2\\pi/\\omega",
      extras: [{ kind: "image", id: "fig", alt: "Рисунок 1", value: still }],
      layout: { "extra-fig": { x: 35, y: 165, w: 450, h: 220 } },
    },
    {
      id: "end",
      kind: "text",
      title: "Колебания",
      extras: [
        { kind: "image", id: "fig", value: still },
        { kind: "image", id: "anim", alt: "Два кадра", value: moving },
      ],
    },
  ],
};
const json = JSON.stringify({ version: 1, deck });
const archive = async (...entries: [string, Blob][]) => {
  const zip = new ZipWriter(new BlobWriter(), {
    level: 0,
    useWebWorkers: false,
  });
  for (const [name, blob] of entries) await zip.add(name, new BlobReader(blob));
  return zip.close();
};

test("a portable ZIP deduplicates images and preserves layout, captions and animation bytes", async () => {
  const seen: string[] = [];
  const backup = await makeBackup(deck, async (key) => {
    seen.push(key);
    return get(key);
  });
  assert.equal(backup.name, "Колебания - демонстрация.zip");
  assert.equal(backup.file.type, "application/zip");
  assert.deepEqual(seen, [still, moving]);
  const restored = await readArchive(backup.file, inspectFile);
  assert.deepEqual(restored.decks, [deck]);
  assert.deepEqual(imageIDs(restored.decks[0]), seen);
  assert.equal(restored.images.length, 2);
  for (const { id, blob } of restored.images) {
    assert.equal(blob.type, id === still ? "image/png" : "image/gif");
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), files.get(id));
  }
});
test("JSON remains the interchange format for slides without pictures", async () => {
  const simple = readDeck({
    title: "Лекция",
    slides: [{ id: "start", kind: "text", title: "Задача" }],
  });
  const { name, file } = await makeBackup(simple);
  assert.equal(name, "Лекция.json");
  assert.deepEqual(await importBackup(await file.text(), false, () => {}), [
    simple,
  ]);
  await assert.rejects(
    importBackup(json, false, () => {}),
    /весь ZIP/,
  );
  await assert.rejects(
    makeBackup(deck, () => get(moving)),
    /не совпадает/,
  );
  for (const image of [
    { kind: "image", id: "fig", value: "photo.jpg" },
    { kind: "image", id: "fig", value: still, alt: "а".repeat(301) },
  ]) {
    assert.throws(() =>
      readDeck({ ...deck, slides: [{ ...deck.slides[0], extras: [image] }] }),
    );
  }
});
test("partial, mislabelled, damaged or unrelated archive members are rejected", async () => {
  const manifest: [string, Blob] = ["deck.json", new Blob([json])];
  const a: [string, Blob] = ["media/" + still + ".png", await get(still)];
  const b: [string, Blob] = ["media/" + moving + ".gif", await get(moving)];
  const bad = [
    await archive(a, b),
    await archive(manifest, a),
    await archive(manifest, a, b, ["extra.txt", new Blob(["extra"])]),
    await archive(manifest, a, [b[0].replace(".gif", ".jpg"), b[1]]),
    await archive(manifest, a, [b[0], a[1]]),
    await archive(manifest, b, ["images/" + still + ".png", a[1]]),
    await archive(manifest, b, a, [a[0].replace(".png", ".gif"), a[1]]),
    (await archive(manifest, a, b)).slice(0, 40),
  ];
  for (const file of bad)
    await assert.rejects(readArchive(file, inspectFile), /ZIP/);
});
test("media budgets are applied to unique contents and checked before browser decode", async () => {
  const file = await inspectFile(new Blob([png], { type: "text/plain" }));
  assert.equal(file.blob.type, "image/png");
  await ensureCapacity(Array(80).fill(still), file);
  await assert.rejects(
    ensureCapacity(
      Array.from({ length: 64 }, (_, i) => sha(Buffer.of(i))),
      file,
    ),
    /64 изобр/,
  );
  await assert.rejects(
    inspectFile(new Blob([new Uint8Array(maxImageBytes + 1)])),
    /8 МиБ/,
  );
  await assert.rejects(inspectFile(new Blob(["<svg/>"])), /PNG/);
  await assert.rejects(inspectFile(new Blob([gif.subarray(0, 15)])), /Поврежд/);
  const large = Buffer.from(png);
  large.writeUInt32BE(8193, 16);
  assert.throws(() => checkImageBounds(large, "image/png"), /8192/);
  const sequence = Buffer.from(png);
  sequence.write("acTL", 37, "ascii");
  assert.throws(() => checkImageBounds(sequence, "image/png"), /GIF/);
  const control = gif.indexOf(Buffer.from([33, 249, 4]));
  const frames = Buffer.concat([
    gif.subarray(0, control),
    ...Array(129).fill(gif.subarray(control, -1)),
    gif.subarray(-1),
  ]);
  assert.throws(() => checkImageBounds(frames, "image/gif"), /256/);
});

test("a DEFLATE-compressed ZIP imports with canonical names and cancellation stops unpacking", async () => {
  const zip = new ZipWriter(new BlobWriter(), {
    level: 6,
    useWebWorkers: false,
  });
  await zip.add("deck.json", new BlobReader(new Blob([json])));
  for (const [id, b] of files)
    await zip.add(
      "media/" + id + (id === moving ? ".gif" : ".png"),
      new BlobReader(new Blob([new Uint8Array(b)])),
    );
  const f = await zip.close();
  assert.deepEqual((await readArchive(f, inspectFile)).decks, [readDeck(deck)]);
  const controller = new AbortController();
  let decoded = 0;
  await assert.rejects(
    readArchive(
      f,
      async (...args) => {
        decoded++;
        controller.abort();
        return inspectFile(...args);
      },
      controller.signal,
    ),
  );
  assert.equal(decoded, 1);
});
