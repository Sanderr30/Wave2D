import { test, expect, type Page } from "@playwright/test";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gif, png } from "../tests/imageFixtures";
import { localRole } from "../tests/localRole";
import { reloadTest } from "../tests/reloadTest";
import { makeBackup, readArchive } from "../src/platform/slides/backup";
import { inspectFile } from "../src/platform/slides/images";

const title = (p: Page) => p.getByLabel("Название лекции", { exact: true });
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const input = (p: Page) => p.locator('.studio-dialog input[type="file"]');
const signature = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
const caption = "Бегущая волна";
const animation = { name: "волна.gif", mimeType: "image/gif", buffer: gif };
const still = { name: "точка.png", mimeType: "image/png", buffer: png };
const editable = (p: Page) =>
  p.locator(".slide-paper.editable .image-edit img");

async function enter(page: Page) {
  await localRole(page, "admin");
  await page.goto("./#author");
  const name = "Волны " + randomUUID().slice(0, 8);
  await title(page).fill(name);
  await page.locator(".slide-mini").nth(1).click();
  return name;
}
async function add(page: Page, file = animation) {
  await btn(page, "Картинка").click();
  await input(page).setInputFiles(file);
  await page.getByLabel("Описание", { exact: true }).fill(caption);
  await btn(page, "Вставить").click();
  await expect(editable(page).first()).toHaveAttribute("alt", caption);
}
async function save(page: Page) {
  await btn(page, "Сохранить").click();
  await expect(page.locator(".studio-state")).toHaveAttribute(
    "data-revision",
    /^[1-9]/,
  );
  await expect(page.locator(".studio-state")).not.toContainText("Сохранение");
}
async function download(page: Page) {
  await btn(page, "Материалы").click();
  const [backup] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Скачать копию" })
      .click(),
  ]);
  expect(backup.suggestedFilename()).toMatch(/\.zip$/);
  const bytes = await readFile(await backup.path());
  await page.keyboard.press("Escape");
  return bytes;
}
async function publish(page: Page) {
  await btn(page, "Опубликовать").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /^Опубликовать/ }).click();
  const link = dialog.locator('a[href*="#deck/"]');
  await expect(link).toBeVisible();
  return (await link.getAttribute("href"))!;
}

test("edit, resize, replace, delete and undo a picture, then open a GIF and a formula in a new browser", async ({
  page,
  browser,
}) => {
  const name = await enter(page);
  await add(page, still);
  await editable(page).first().click();
  await btn(page, "Заменить изображение · " + caption).click();
  await input(page).setInputFiles(animation);
  await btn(page, "Применить").click();
  const picture = editable(page);
  await expect(picture).toBeVisible();
  const photo = page.locator(".slide-block:has(.image-edit)");
  // Fit-to-window re-scales the whole paper when the image gets smaller.
  const height = () => photo.evaluate((el) => (el as HTMLElement).offsetHeight);
  const before = await height();
  const border = btn(page, "Нижняя граница · Изображение · блок 1");
  await border.focus();
  await border.press("Shift+ArrowUp");
  await expect.poll(height).toBeLessThan(before);
  await btn(page, "Удалить блок · Изображение · блок 1").click();
  await expect(picture).toHaveCount(0);
  await btn(page, "Отменить").click();
  await expect(picture).toBeVisible();
  await save(page);
  await reloadTest(page);
  await expect(title(page)).toHaveValue(name);
  await expect(picture).toBeVisible();
  const bytes = await download(page);
  const copy = await readArchive(
    new Blob([new Uint8Array(bytes)]),
    inspectFile,
  );
  expect(copy.images.map((i) => i.id)).toEqual([signature(gif)]);
  expect(Buffer.from(await copy.images[0].blob.arrayBuffer())).toEqual(gif);
  const slide = copy.decks[0].slides[1];
  expect(slide.layout!["extra-" + slide.extras![0].id].h).toBeGreaterThan(0);
  const author = await browser.newPage();
  const mobile = await browser.newPage({
    viewport: { width: 360, height: 720 },
  });
  try {
    await enter(author);
    await btn(author, "Материалы").click();
    await input(author).setInputFiles({
      name: "copy.zip",
      mimeType: "application/zip",
      buffer: bytes,
    });
    await expect(title(author)).toHaveValue(name);
    await author.locator(".slide-mini").nth(1).click();
    await expect(editable(author)).toBeVisible();
    const url = await publish(author);
    const delivery = mobile.waitForResponse((r) =>
      r.url().endsWith("/media/read"),
    );
    await mobile.goto(url);
    await btn(mobile, "Далее").click();
    const image = mobile.getByRole("img", { name: caption });
    await expect(image).toBeVisible();
    const response = await delivery;
    expect(response.headers()["content-type"]).toBe("image/gif");
    // Chromium can omit fetch-to-blob bodies from its network inspector.
    // Read the same object URL that the slide actually decoded.
    const decoded = await image.evaluate(async (el: HTMLImageElement) => {
      await el.decode();
      return Array.from(
        new Uint8Array(await (await fetch(el.src)).arrayBuffer()),
      );
    });
    expect(Buffer.from(decoded)).toEqual(gif);
    await expect(mobile.locator(".equation-area .katex")).toBeVisible();
    await expect(mobile.locator(".equation-area .formula")).toHaveCSS(
      "border-left-width",
      "0px",
    );
    await image.click();
    const dialog = mobile.getByRole("dialog", { name: caption });
    await expect(dialog).toBeVisible();
    await btn(mobile, "Увеличить вдвое").click();
    await expect
      .poll(async () => (await dialog.locator("img").boundingBox())!.width)
      .toBeGreaterThan(600);
    await mobile.keyboard.press("ArrowRight");
    await mobile.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(image).toBeVisible();
    await btn(author, "Скрыть от студентов").click();
    await expect(
      author.getByText("Публикация снята", { exact: true }),
    ).toBeVisible();
    await reloadTest(mobile);
    await expect(mobile.getByRole("status")).toContainText("не опубликована");
    await expect(image).toHaveCount(0);
  } finally {
    await author.close();
    await mobile.close();
  }
});

test("incomplete ZIP, a bare manifest and invalid images leave the current slide unchanged", async ({
  page,
}) => {
  const name = await enter(page);
  await add(page);
  const bytes = await download(page);
  await btn(page, "Материалы").click();
  await input(page).setInputFiles({
    name: "bad.zip",
    mimeType: "application/zip",
    buffer: bytes.subarray(0, bytes.length - 50),
  });
  await expect(page.getByText(/Проверьте ZIP/)).toBeVisible();
  const copy = await readArchive(
    new Blob([new Uint8Array(bytes)]),
    inspectFile,
  );
  await input(page).setInputFiles({
    name: "deck.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, deck: copy.decks[0] })),
  });
  await expect(page.getByText(/Откройте весь ZIP/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(title(page)).toHaveValue(name);
  await expect(editable(page)).toHaveCount(1);
  await editable(page).first().click();
  await btn(page, "Заменить изображение · " + caption).click();
  await input(page).setInputFiles({
    ...animation,
    buffer: Buffer.from("invalid file"),
  });
  await expect(
    page.getByText("Выберите изображение PNG, JPEG, GIF или WebP."),
  ).toBeVisible();
  await input(page).setInputFiles({
    ...still,
    buffer: Buffer.alloc(8 * 1024 * 1024 + 1),
  });
  await expect(page.getByText("Изображение больше 8 МиБ.")).toBeVisible();
  await page.keyboard.press("Escape");
  const same = await readArchive(
    new Blob([new Uint8Array(await download(page))]),
    inspectFile,
  );
  expect(same.decks).toEqual(copy.decks);
  expect(same.images.map((i) => i.id)).toEqual([signature(gif)]);
});

test("local media survives losing the API, changing tabs and restoring connectivity without a conflict", async ({
  page,
}) => {
  const name = await enter(page);
  // A fresh image for every run. Mutate the delay in both GIF control records.
  const buffer = Buffer.from(gif);
  const delay = Buffer.from(randomUUID().slice(0, 8), "hex");
  let offset = 0;
  for (let i = 0; i < 2; i++) {
    offset = buffer.indexOf(Buffer.from([33, 249, 4]), offset) + 4;
    delay.copy(buffer, offset, 2 * i, 2 * i + 2);
  }
  await save(page);
  let interrupted = true;
  await page.route("**/api/slides/**", async (route) => {
    const req = route.request();
    if (
      interrupted &&
      (req.url().endsWith("/media/upload") || req.method() === "PUT")
    )
      return route.abort("connectionfailed");
    return route.continue();
  });
  await add(page, { ...animation, buffer });
  await expect(
    page.getByText(/Изображение сохранено на устройстве/),
  ).toBeVisible();
  await reloadTest(page);
  await expect(title(page)).toHaveValue(name);
  await expect(editable(page)).toBeVisible();
  const local = await readArchive(
    new Blob([new Uint8Array(await download(page))]),
    inspectFile,
  );
  expect(local.images.map((i) => i.id)).toEqual([signature(buffer)]);
  interrupted = false;
  const sent = page.waitForResponse(
    (r) => r.url().endsWith("/media/upload") && r.ok(),
    { timeout: 10000 },
  );
  await btn(page, "Сохранить").click();
  expect((await (await sent).json()).id).toBe(signature(buffer));
  await expect(page.locator(".studio-state")).toHaveAttribute(
    "data-revision",
    /^[2-9]/,
  );
  await expect(page.getByText(/На сервере уже есть другая версия/)).toHaveCount(
    0,
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("paste and drop reuse a file, and cancelling an insertion does not add a block", async ({
  page,
}) => {
  await enter(page);
  for (const action of ["paste", "drop", "paste"]) {
    await page.locator(".slide-paper.editable").evaluate(
      (container, { action, bytes }) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([new Uint8Array(bytes)], "diagram.png", {
            type: "image/png",
          }),
        );
        const ev = new Event(action, { bubbles: true, cancelable: true });
        Object.defineProperty(
          ev,
          action === "paste" ? "clipboardData" : "dataTransfer",
          { value: transfer },
        );
        container.dispatchEvent(ev);
      },
      { action, bytes: Array.from(png) },
    );
    await expect(page.getByRole("img", { name: "Предпросмотр" })).toBeVisible();
    if ((await editable(page).count()) === 2) await btn(page, "Отмена").click();
    else await btn(page, "Вставить").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(editable(page)).toHaveCount(2);
  const saved = await readArchive(
    new Blob([new Uint8Array(await download(page))]),
    inspectFile,
  );
  expect(saved.images).toHaveLength(1);
  expect(saved.decks[0].slides[1].extras?.length).toBe(2);
});

test("JPEG larger than the normal request limit and a course WebP round-trip through the proxy and ZIP", async ({
  page,
  browser,
}) => {
  await enter(page);
  // A real, reproducible JPEG rather than a padded file or a large repository fixture.
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 768;
    const c = canvas.getContext("2d")!,
      pixels = c.createImageData(canvas.width, canvas.height);
    let s = 13;
    for (let i = 0; i < pixels.data.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      pixels.data[i] = i % 4 === 3 ? 255 : s >>> 24;
    }
    c.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.96).split(",")[1];
  });
  const jpeg = Buffer.from(data, "base64");
  expect(jpeg.length).toBeGreaterThan(512 * 1024);
  const webp = await readFile("public/sources/figures/lecture-01-page-22.webp");
  const files = [
    { name: "данные.jpg", mimeType: "image/jpeg", buffer: jpeg },
    { name: "схема.webp", mimeType: "image/webp", buffer: webp },
  ];
  for (const [index, file] of files.entries()) {
    await page
      .locator(".slide-mini")
      .nth(index + 1)
      .click();
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/media/upload"),
    );
    await add(page, file);
    expect((await response).status()).toBe(200);
  }
  await save(page);
  const bytes = await download(page);
  const copy = await readArchive(
    new Blob([new Uint8Array(bytes)]),
    inspectFile,
  );
  expect(copy.images.map((i) => i.id).sort()).toEqual(
    [signature(jpeg), signature(webp)].sort(),
  );
  const url = await publish(page);
  const browser2 = await browser.newPage();
  try {
    await browser2.goto(url);
    for (const file of files) {
      const delivery = browser2.waitForResponse((r) =>
        r.url().endsWith("/media/read"),
      );
      await btn(browser2, "Далее").click();
      const response = await delivery;
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe(file.mimeType);
      expect(Number(response.headers()["content-length"])).toBe(
        file.buffer.length,
      );
      const img = browser2.getByRole("img", { name: caption });
      await expect(img).toBeVisible();
      await img.evaluate((el: HTMLImageElement) => el.decode());
    }
  } finally {
    await browser2.close();
  }
});

test("cancelling an import leaves the current draft in place and an offline ZIP resumes with every attachment", async ({
  page,
}) => {
  const before = await enter(page);
  const after = "Колебания " + randomUUID().slice(0, 7);
  const files = [gif, png];
  const values = files.map(signature);
  const backup = await makeBackup(
    {
      title: after,
      slides: [
        {
          id: "start",
          kind: "text",
          title: "Волны",
          extras: [
            { id: "arrow", kind: "image", value: values[0] },
            { id: "plot", kind: "image", value: values[1] },
          ],
        },
      ],
    },
    async (id) => new Blob([new Uint8Array(files[values.indexOf(id)])]),
  );
  const zip = {
    name: backup.name,
    mimeType: "application/zip",
    buffer: Buffer.from(await backup.file.arrayBuffer()),
  };
  let paused = true,
    offline = true,
    uploads = 0;
  let resume!: () => void;
  const gate = new Promise<void>((ready) => {
    resume = ready;
  });
  await page.route("**/api/slides/**", async (route) => {
    const r = route.request();
    if (r.url().endsWith("/media/upload")) {
      uploads++;
      if (paused) await gate;
      if (offline) return route.abort("connectionfailed");
    }
    if (offline && r.method() === "PUT") return route.abort("connectionfailed");
    return route.continue();
  });
  const start = async () => {
    await btn(page, "Материалы").click();
    await input(page).setInputFiles(zip);
  };
  await start();
  try {
    await expect.poll(() => uploads).toBe(1);
    await btn(page, "Отменить импорт").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    paused = false;
    resume();
  }
  await expect(title(page)).toHaveValue(before);
  await expect(editable(page)).toHaveCount(0);
  await start();
  await expect(
    page.getByText(/изображений сохранена только на устройстве/),
  ).toBeVisible();
  expect(uploads).toBe(2);
  await expect(title(page)).toHaveValue(after);
  await reloadTest(page);
  await expect(editable(page)).toHaveCount(2);
  expect(
    (
      await readArchive(
        new Blob([new Uint8Array(await download(page))]),
        inspectFile,
      )
    ).images
      .map((i) => i.id)
      .sort(),
  ).toEqual([...values].sort());
  offline = false;
  await save(page);
  await clearMediaCache(page);
  await reloadTest(page);
  await expect(title(page)).toHaveValue(after);
  await expect(editable(page)).toHaveCount(2);
});

async function clearMediaCache(page: Page) {
  // Remove this disposable context's local cache to require a real server read.
  await page.evaluate(async () => {
    await new Promise<void>((ok, fail) => {
      const task = indexedDB.deleteDatabase("wave2d.media.v1");
      task.onsuccess = () => ok();
      task.onerror = () => fail(task.error);
    });
  });
}

test("a slow attachment or export can be cancelled and retried without changing the slide", async ({
  page,
}) => {
  const original = await enter(page);
  let releaseUpload!: () => void;
  const paused = new Promise<void>((ok) => (releaseUpload = ok));
  await page.route(
    "**/api/slides/media/upload",
    async (route) => {
      await paused;
      await route.abort("connectionfailed");
    },
    { times: 1 },
  );
  await btn(page, "Картинка").click();
  await input(page).setInputFiles(animation);
  const started = page.waitForRequest("**/api/slides/media/upload");
  await btn(page, "Вставить").click();
  await started;
  try {
    await btn(page, "Отмена").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally {
    releaseUpload();
  }
  await expect(title(page)).toHaveValue(original);
  await expect(editable(page)).toHaveCount(0);
  await add(page, still);
  await save(page);
  await clearMediaCache(page);
  const downloads: string[] = [];
  page.on("download", (e) => downloads.push(e.suggestedFilename()));
  let resume!: () => void;
  const held = new Promise<void>((ok) => (resume = ok));
  await page.route(
    "**/api/slides/media/read",
    async (r) => {
      await held;
      await r.abort("connectionfailed");
    },
    { times: 1 },
  );
  await btn(page, "Материалы").click();
  const reading = page.waitForRequest("**/api/slides/media/read");
  await btn(page, "Скачать копию").click();
  await reading;
  try {
    await expect(page.getByText("Упаковка 1 из 1")).toBeVisible();
    await btn(page, "Отменить скачивание").click();
    await expect(btn(page, "Скачать копию")).toBeEnabled();
  } finally {
    resume();
  }
  await page.keyboard.press("Escape");
  const file = await readArchive(
    new Blob([new Uint8Array(await download(page))]),
    inspectFile,
  );
  expect(downloads).toEqual([original + ".zip"]);
  expect(file.decks[0].title).toBe(original);
  expect(file.images.map((i) => i.id)).toEqual([signature(png)]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("import waits for the previous autosave and never overwrites either deck", async ({
  page,
}) => {
  const after = "Импорт " + randomUUID().slice(0, 7);
  const archive = await makeBackup(
    {
      title: after,
      slides: [
        {
          id: "start",
          kind: "text",
          title: "Волна",
          extras: [
            { id: "movie", kind: "image", value: signature(gif), alt: caption },
          ],
        },
      ],
    },
    async () => new Blob([new Uint8Array(gif)]),
  );
  const zip = {
    name: archive.name,
    mimeType: "application/zip",
    buffer: Buffer.from(await archive.file.arrayBuffer()),
  };
  let resume!: () => void;
  const gate = new Promise<void>((ready) => {
    resume = ready;
  });
  let saving = false;
  await page.route("**/api/slides/**", async (route) => {
    if (route.request().method() === "PUT") {
      saving = true;
      await gate;
    }
    await route.continue();
  });
  const before = await enter(page);
  await btn(page, "Материалы").click();
  try {
    await expect.poll(() => saving).toBe(true);
    await input(page).setInputFiles(zip);
    await expect(
      page.getByText("Сохраняем предыдущий материал…", { exact: true }),
    ).toBeVisible({ timeout: 3000 });
    await expect(title(page)).toHaveValue(before);
  } finally {
    resume();
  }
  await expect(title(page)).toHaveValue(after);
  await expect(editable(page)).toHaveAttribute("alt", caption);
  await save(page);
  await btn(page, "Материалы").click();
  await page
    .getByRole("dialog")
    .getByText(before, { exact: true })
    .first()
    .click();
  await expect(title(page)).toHaveValue(before);
  await expect(editable(page)).toHaveCount(0);
  await btn(page, "Материалы").click();
  await page
    .getByRole("dialog")
    .getByText(after, { exact: true })
    .first()
    .click();
  await expect(title(page)).toHaveValue(after);
  await expect(editable(page)).toHaveAttribute("alt", caption);
});
