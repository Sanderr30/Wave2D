// Run via integration/check-https.sh. Never install a test CA in the system store.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { connect } from "node:tls";
import { chromium, expect, type Page } from "@playwright/test";
import { gif } from "../tests/imageFixtures";
import { audienceRoute } from "../tests/audienceRoute";

const port = Number(process.env.WAVE2D_HTTPS_PORT);
const httpPort = Number(process.env.WAVE2D_HTTP_PORT);
const ca = readFileSync(process.env.NODE_EXTRA_CA_CERTS!);
const presenter = "http://127.0.0.1:" + Number(process.env.WAVE2D_PORT) + "/";
const base = "https://localhost:" + port + "/";
const socket = connect({
  host: "127.0.0.1",
  port,
  servername: "localhost",
  ca,
});
socket.setTimeout(10000, () => socket.destroy(new Error("TLS timeout")));
await once(socket, "secureConnect");
assert.equal(socket.authorized, true);
assert.match(socket.getProtocol()!, /^TLSv1\.[23]$/);
const cert = socket.getPeerX509Certificate()!;
const pin = createHash("sha256")
  .update(cert.publicKey.export({ type: "spki", format: "der" }))
  .digest("base64");
console.log(socket.getProtocol(), "verified", cert.subjectAltName);
socket.end();

// The test maps the container's ordinary 80/443 to two high local ports.
// The public redirect uses standard HTTPS; verify it without leaving localhost.
const redirect = await fetch("http://localhost:" + httpPort + "/health", {
  redirect: "manual",
});
assert.equal(redirect.status, 308);
const target = new URL(redirect.headers.get("location")!);
assert.equal(target.protocol, "https:");
assert.equal(target.hostname, "localhost");
assert.equal(target.pathname, "/health");
const response = await fetch(base);
assert.equal(response.status, 200);
assert.equal(response.headers.get("x-content-type-options"), "nosniff");
assert.equal(response.headers.get("referrer-policy"), "no-referrer");
assert.equal(response.headers.has("server"), false);
assert.equal(response.headers.has("strict-transport-security"), false);
const csp = response.headers.get("content-security-policy")!;
for (const part of [
  "script-src 'self'",
  "worker-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'self'",
])
  assert.ok(
    csp
      .split(";")
      .map((s) => s.trim())
      .includes(part),
    part,
  );
assert.ok(!csp.includes("unsafe-eval"));
const problems: string[] = [];
const api = new Set<string>();
async function observe(page: Page, local = false) {
  page.setDefaultTimeout(15000);
  page.on("websocket", () => problems.push("unexpected WebSocket"));
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== new URL(local ? presenter : base).origin)
      problems.push("unexpected origin " + url.origin);
    if (url.pathname.startsWith("/api/classroom/rooms"))
      api.add(req.method() + " " + url.pathname.split("/").at(-1));
  });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (log) => {
    if (
      log.type() === "error" &&
      /Content Security Policy|Mixed Content|^CSP:/i.test(log.text())
    )
      problems.push(log.text());
  });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      console.error("CSP: " + event.violatedDirective + " " + event.blockedURI);
    });
  });
}
const browser = await chromium.launch({
  // Only for the verified, ephemeral Caddy public key in this browser process.
  args: [
    "--ignore-certificate-errors-spki-list=" + pin,
    "--use-gl=angle",
    "--use-angle=swiftshader",
  ],
});
try {
  let page = await browser.newPage({ reducedMotion: "reduce" });
  await observe(page);
  for (const [route, selector] of [
    ["polarization/pulse", ".polar-wave canvas"],
    ["atomic/orbitals", ".atomic-canvas canvas"],
    ["double-slit", ".stage canvas"],
  ]) {
    await page.goto(base + "#" + route);
    const canvas = page.locator(selector).first();
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await expect
      .poll(() =>
        canvas.evaluate(
          (el: HTMLCanvasElement) =>
            el.width > 100 &&
            el.height > 100 &&
            !!(el.getContext("webgl2") || el.getContext("webgl")),
        ),
      )
      .toBeTruthy();
    await expect(page.getByRole("alert")).toHaveCount(0);
    // On software WebGL each unnecessary frame of a stationary surface
    // can block input. Watch the real context, independently of Pixi's ticker.
    const renders = await canvas.evaluate(async (el: HTMLCanvasElement) => {
      const gl = (el.getContext("webgl2") || el.getContext("webgl"))!;
      await document.fonts.ready;
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      const clear = gl.clear;
      let n = 0;
      gl.clear = (mask) => {
        n++;
        clear.call(gl, mask);
      };
      try {
        for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        return n;
      } finally {
        gl.clear = clear;
      }
    });
    // One late worker response may replace the initial field.
    assert.ok(renders <= 1, route + " keeps rendering while paused");
    const original = await canvas.screenshot();
    if (route === "atomic/orbitals")
      await page.locator(".atomic-select select").first().selectOption("1");
    else if (route === "polarization/pulse")
      await page.locator(".polar-slider input").first().press("End");
    else await page.locator("#slit-width").fill("0");
    await expect
      .poll(async () => !(await canvas.screenshot()).equals(original), {
        timeout: 10000,
      })
      .toBeTruthy();
    console.log("WebGL pause and updated display OK:", route);
  }
  await page.goto(base + "#sandbox/quantum");
  await page.getByRole("button", { name: "Один шаг" }).click();
  await expect(page.locator(".quantum-lab .model-chip")).toHaveText(
    "t = 0,001",
  );
  console.log("Web Worker OK");
  await page.goto(base + "#author");
  await expect(page.locator(".access-panel")).toBeVisible();
  await page.getByRole("button", { name: "Аккаунт" }).click();
  await expect(page.getByRole("button", { name: "Администратор" })).toHaveCount(
    0,
  );
  await page.close();
  page = await browser.newPage({ reducedMotion: "reduce" });
  await observe(page, true);
  await page.goto(presenter + "#course");
  await page.getByRole("button", { name: "Аккаунт" }).click();
  await page.getByRole("button", { name: "Администратор" }).click();
  await expect(page.getByRole("link", { name: "Редактор" })).toBeVisible();
  await page.goto(presenter + audienceRoute(14));
  // The client has an 8s network deadline. Verify the actual response to
  // distinguish a backend failure from time spent mounting the new slide.
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === presenter + "api/classroom/rooms" &&
        response.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Показать QR" }).click(),
  ]);
  assert.ok(created.ok(), "Room creation returned HTTP " + created.status());
  const link = page.getByRole("link", { name: "Ссылка для участников" });
  await expect(link).toBeVisible({ timeout: 10000 });
  const href = (await link.getAttribute("href"))!;
  assert.equal(href.split("#")[0], base);
  const student = await browser.newPage({
    viewport: { width: 375, height: 740 },
  });
  await observe(student);
  await student.goto(href);
  await student.getByRole("button", { name: "Участвовать" }).click();
  await student.getByRole("radio").first().check();
  await student.getByRole("button", { name: "Отправить ответ" }).click();
  await expect(page.locator(".vote-count")).toHaveText(["1", "0", "0"], {
    timeout: 10000,
  });
  await page
    .getByRole("button", { name: "Закрыть голосование и показать ответ" })
    .click();
  await expect(student.getByText(/Верный ответ:/)).toBeVisible({
    timeout: 10000,
  });
  for (const op of ["POST join", "POST answer", "POST action"])
    assert.ok(api.has(op), op);
  console.log("HTTPS classroom OK");
  await page.goto(presenter + "#author");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Материалы");
  await click("Новая лекция");
  const form = page.getByRole("dialog");
  const title = "Свободные колебания";
  await form.getByLabel("Название лекции").fill(title);
  await click("Создать");
  await click("Картинка");
  await page
    .locator('.studio-dialog input[type="file"]')
    .setInputFiles({ name: "lecture.gif", mimeType: "image/gif", buffer: gif });
  await page
    .getByLabel("Описание", { exact: true })
    .fill("Иллюстрация колебаний");
  await click("Вставить");
  await expect(page.locator(".image-edit img")).toBeVisible();
  const prompt =
    "Что произойдёт с периодом пружинного маятника при увеличении массы в четыре раза при той же жёсткости?";
  await click("Вопрос с QR");
  await page.getByLabel("Текст вопроса", { exact: true }).fill(prompt);
  await page.getByLabel("Вариант 1").fill("Увеличится вдвое");
  await page.getByLabel("Вариант 2").fill("Уменьшится вдвое");
  await page.getByLabel("Верный ответ 1").check();
  await expect(page.getByRole("button", { name: "Показать QR" })).toHaveCount(
    0,
  );
  await click("Сохранить");
  await expect(page.locator(".studio-state")).toHaveText("Черновик сохранён");
  await page.reload();
  await expect(page.locator(".studio-state")).toHaveText("Черновик сохранён");
  await click("Опубликовать");
  await form.getByRole("button", { name: "Опубликовать", exact: true }).click();
  const published = form.locator('a[href*="#deck/"]');
  await expect(published).toBeVisible();
  const deck = (await published.getAttribute("href"))!;
  assert.equal(deck.split("#")[0], base);
  await student.goto(deck);
  await expect(student.getByRole("heading", { level: 1 })).toHaveText(title);
  await expect(student.locator(".slide-counter")).toHaveText("1 / 1");
  await expect(student.getByText(prompt)).toHaveCount(0);
  const illustration = student.getByRole("img", {
    name: "Иллюстрация колебаний",
  });
  await expect(illustration).toBeVisible();
  await illustration.evaluate((el: HTMLImageElement) => el.decode());
  await illustration.click();
  await student.getByRole("button", { name: "Увеличить вдвое" }).click();
  await student.keyboard.press("Escape");
  await expect(
    student.getByRole("button", { name: "Показать QR" }),
  ).toHaveCount(0);

  await click("Открыть показ");
  await expect(page.locator(".slide-counter")).toHaveText("1 / 1");
  assert.ok(page.url().startsWith(presenter + "#deck/"));
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: prompt, exact: true }),
  ).toBeVisible();
  await click("Аккаунт");
  await page.getByRole("switch", { name: "Демо для аудитории" }).click();
  await page.keyboard.press("Escape");
  await click("Показать QR");
  await expect(link).toBeVisible({ timeout: 10000 });
  const publishedInvitation = (await link.getAttribute("href"))!;
  assert.ok(publishedInvitation.startsWith(base + "#classroom/"));
  assert.notEqual(publishedInvitation, href);
  await student.goto(publishedInvitation);
  await expect(student.getByText(prompt)).toHaveCount(0);
  await student.getByRole("button", { name: "Войти как студент" }).click();
  await expect(student.locator(".room-demo-profile")).toContainText(
    "Учебный ИСУ 900001",
  );
  await student.getByRole("radio").first().check();
  await student.getByRole("button", { name: "Отправить ответ" }).click();
  await expect(page.locator(".vote-count")).toHaveText(["1", "0"], {
    timeout: 10000,
  });
  console.log(
    "Loopback editor, GIF, reload, private presentation and public HTTPS demo QR OK",
  );
} finally {
  await browser.close();
  assert.deepEqual([...new Set(problems)], []);
}
