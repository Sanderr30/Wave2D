import { profileKey } from "./host";
import { uniqueId } from "./id";
import {
  experimentById,
  sampleExperiment,
  sanitizeParameters,
  type Parameters,
  type Point,
} from "./models";
export interface Run {
  version: 1;
  id: string;
  createdAt: string;
  title: string;
  experiment: string;
  parameters: Parameters;
  data: Point[];
}
const KEY = "wave2d.experiments.v1";
export function makeRun(
  experiment: string,
  parameters: Parameters,
  title?: string,
): Run {
  const e = experimentById(experiment);
  if (!e) throw new Error("Неизвестный эксперимент.");
  const p = sanitizeParameters(e, parameters);
  return {
    version: 1,
    id: uniqueId(),
    createdAt: new Date().toISOString(),
    title: title?.trim().slice(0, 100) || e.title,
    experiment,
    parameters: p,
    data: sampleExperiment(e, p),
  };
}
export function parseRun(text: string): Run {
  if (text.length > 2_000_000)
    throw new Error("Файл слишком большой. Максимум — 2 МБ.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Не удалось прочитать JSON-файл.");
  }
  if (!value || typeof value !== "object")
    throw new Error("Неверный формат эксперимента.");
  const r = value as Partial<Run>;
  if (
    r.version !== 1 ||
    typeof r.experiment !== "string" ||
    typeof r.title !== "string"
  )
    throw new Error("Версия или формат файла не поддерживаются.");
  const e = experimentById(r.experiment);
  if (!e) throw new Error("Модель из файла недоступна в этой версии.");
  const p = sanitizeParameters(e, r.parameters);
  // Model version 1 is deterministic. Recompute rather than trust arbitrary imported curves.
  return makeRun(e.id, p, r.title);
}
export function loadRuns(): Run[] {
  try {
    const raw = JSON.parse(localStorage.getItem(profileKey(KEY)) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 20).flatMap((value) => {
      try {
        const parsed = parseRun(JSON.stringify(value));
        return [
          {
            ...parsed,
            id: typeof value.id === "string" ? value.id : parsed.id,
            createdAt:
              typeof value.createdAt === "string" &&
              !Number.isNaN(Date.parse(value.createdAt))
                ? value.createdAt
                : parsed.createdAt,
          },
        ];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}
export function saveRuns(runs: Run[]) {
  try {
    localStorage.setItem(profileKey(KEY), JSON.stringify(runs.slice(0, 20)));
  } catch {
    throw new Error(
      "Браузер не смог сохранить запуск. Скачайте файл эксперимента, чтобы не потерять его.",
    );
  }
}
const cell = (value: string | number) =>
  `"${String(value)
    .replace(/^[=+@\-\t\r]/, "'$&")
    .replace(/"/g, '""')}"`;
export function csv(run: Run) {
  const e = experimentById(run.experiment)!;
  const headers = [
    e.xLabel + (e.xUnit ? " (" + e.xUnit + ")" : ""),
    e.yLabel + (e.yUnit ? " (" + e.yUnit + ")" : ""),
    ...e.controls.map((c) => `${c.label}${c.unit ? ` (${c.unit})` : ""}`),
  ];
  return (
    "\uFEFF" +
    headers.map(cell).join(",") +
    "\r\n" +
    run.data
      .map(([x, y]) =>
        [x, y, ...e.controls.map((c) => run.parameters[c.key])]
          .map((v) => Number(v.toPrecision(12)))
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
export function download(name: string, content: string | Blob, type: string) {
  const url = URL.createObjectURL(
      content instanceof Blob ? content : new Blob([content], { type }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
