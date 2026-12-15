// Render with the pinned local KaTeX and Playwright versions, offline.
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const web = createRequire(
  new URL("../../../web/package.json", import.meta.url),
);
const { chromium } = web("@playwright/test");
const katex = new URL("./", pathToFileURL(web.resolve("katex"))).href;
const style = new URL("./style.css", import.meta.url).href;
const method = execFileSync("pandoc", ["--help"], {
  encoding: "utf8",
}).includes("--math-method")
  ? "--math-method=katex:"
  : "--katex=";
const docs = [
  ["01-polarization", "Polarization", "en"],
  ["02-atomic-structure", "Atomic Structure and Quantum Numbers", "en"],
  ["interactive-lecture-plans", "Планы интерактивных лекций", "ru"],
];
const browser = await chromium.launch();
const tmp = await mkdtemp(join(tmpdir(), "wave2d-notes-"));
try {
  const files = [];
  for (const [name, title, lang] of docs) {
    const wide = name === "interactive-lecture-plans";
    const html = execFileSync(
      "pandoc",
      [
        name + ".md",
        "-f",
        "markdown+pipe_tables+tex_math_dollars+raw_html",
        "-t",
        "html5",
        "-s",
        method + katex,
        "-c",
        style,
        "--metadata",
        "title=" + title,
        "--metadata",
        "lang=" + lang,
      ],
      { encoding: "utf8" },
    );
    const doc = join(tmp, name + ".html");
    await writeFile(doc, html.replace(/<colgroup>[\s\S]*?<\/colgroup>/g, ""));
    // Match the printable width of the A4 page so clipping fails the build.
    const page = await browser.newPage({
      offline: true,
      viewport: {
        width: Math.floor(((wide ? 277 : 178) * 96) / 25.4),
        height: 1000,
      },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ media: "print" });
    await page.goto(pathToFileURL(doc).href);
    if (!wide)
      await page.addStyleTag({
        content:
          "@page { size: A4 portrait; margin: 18mm 16mm } body {font-size:10.5pt} table {font-size:9pt}",
      });
    const check = await page.evaluate(async () => {
      await document.fonts.ready;
      return {
        count: document.querySelectorAll(".math .katex").length,
        missing: Array.from(
          document.querySelectorAll(".math:not(:has(.katex)), .katex-error"),
          (el) => el.textContent,
        ),
        clipped: Array.from(
          document.querySelectorAll("td, th, .katex-display, body, pre"),
          (el) =>
            el.scrollWidth > el.clientWidth + 2
              ? el.outerHTML.slice(0, 115)
              : "",
        ).filter(Boolean),
      };
    });
    if (
      errors.length ||
      !check.count ||
      check.missing.length ||
      check.clipped.length
    )
      throw Error(name + " " + JSON.stringify({ errors, ...check }));
    const pdf = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    files.push([name + ".pdf", pdf]);
    console.log(name, check.count, "formulas,", pdf.length, "bytes");
    await page.close();
  }
  for (const [name, pdf] of files) await writeFile(name, pdf);
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
