import { profileKey } from "./host";
import { uniqueId } from "./id";
import { barrierField, config } from "../physics/doubleSlit";
export interface WaveSettings {
  k: number;
  sigmaX: number;
  sigmaY: number;
  absorb: boolean;
}
export interface WaveRun {
  version: 1;
  kind: "wave2d";
  id: string;
  title: string;
  createdAt: string;
  settings: WaveSettings;
  potential: number[];
  re: number[];
  im: number[];
  time: number;
}
export const initialWave: WaveSettings = {
  k: config.k,
  sigmaX: config.sigmaX,
  sigmaY: config.sigmaY,
  absorb: true,
};
export const WAVE_KEY = "wave2d.quantum.v1";
const count = config.nx * config.ny;
export function wavePotential(preset: string, height = config.barrierHeight) {
  if (preset === "barrier") return barrierField(0, height);
  if (preset === "slits") return barrierField(config.slitWidth, height);
  return new Float32Array(count);
}
export function parseWave(text: string): WaveRun {
  if (text.length > 8_000_000) throw new Error("Файл больше 8 МБ.");
  let r: WaveRun;
  try {
    r = JSON.parse(text);
  } catch {
    throw new Error("Не удалось прочитать файл эксперимента.");
  }
  if (
    !r ||
    r.kind !== "wave2d" ||
    r.version !== 1 ||
    typeof r.title !== "string"
  )
    throw new Error("Неподдерживаемый формат двумерного опыта.");
  const s = r.settings;
  if (
    !s ||
    !Number.isFinite(s.k) ||
    s.k < 6 ||
    s.k > 14 ||
    !Number.isFinite(s.sigmaX) ||
    s.sigmaX < 0.35 ||
    s.sigmaX > 0.8 ||
    !Number.isFinite(s.sigmaY) ||
    s.sigmaY < 0.6 ||
    s.sigmaY > 1.5 ||
    typeof s.absorb !== "boolean"
  )
    throw new Error("Недопустимые параметры волнового пакета.");
  for (const key of ["potential", "re", "im"] as const) {
    const a = r[key];
    if (
      !Array.isArray(a) ||
      a.length !== count ||
      a.some(
        (v) =>
          !Number.isFinite(v) ||
          (key === "potential" ? v < 0 || v > 600 : Math.abs(v) > 20),
      )
    )
      throw new Error("Повреждённые данные сетки.");
  }
  if (!Number.isFinite(r.time) || r.time < 0 || r.time > 1.201)
    throw new Error("Неверное время расчёта.");
  const norm =
    (((r.re.reduce((sum, v, i) => sum + v * v + r.im[i] * r.im[i], 0) *
      config.width) /
      config.nx) *
      config.height) /
    config.ny;
  if (norm < 1e-12 || norm > 1.001)
    throw new Error("Нарушена нормировка состояния.");
  return {
    ...r,
    id: typeof r.id === "string" ? r.id : uniqueId(),
    title: r.title.slice(0, 100),
    createdAt:
      typeof r.createdAt === "string" && !Number.isNaN(Date.parse(r.createdAt))
        ? r.createdAt
        : new Date().toISOString(),
    settings: { k: s.k, sigmaX: s.sigmaX, sigmaY: s.sigmaY, absorb: s.absorb },
  };
}
export function loadWaves(): WaveRun[] {
  try {
    const r = JSON.parse(localStorage.getItem(profileKey(WAVE_KEY)) || "[]");
    return Array.isArray(r)
      ? r.slice(0, 3).flatMap((v) => {
          try {
            return [parseWave(JSON.stringify(v))];
          } catch {
            return [];
          }
        })
      : [];
  } catch {
    return [];
  }
}
export function saveWave(run: WaveRun) {
  try {
    localStorage.setItem(
      profileKey(WAVE_KEY),
      JSON.stringify(
        [run, ...loadWaves().filter((r) => r.id !== run.id)].slice(0, 3),
      ),
    );
  } catch {
    throw new Error("Не хватило места в браузере. Скачайте файл состояния.");
  }
}
export function removeWave(id: string) {
  localStorage.setItem(
    profileKey(WAVE_KEY),
    JSON.stringify(loadWaves().filter((r) => r.id !== id)),
  );
}
export function waveCSV(
  density: Float32Array,
  potential: Float32Array,
  time: number,
  settings: WaveSettings,
) {
  const rows = [
    "x [L],y [L],density [L^-2],V [E],time [T],k [L^-1],sigma_x [L],sigma_y [L],absorber,hbar,m,dx [L],dy [L],dt [T]",
  ];
  for (let j = 0; j < config.ny; j++)
    for (let i = 0; i < config.nx; i++) {
      const k = j * config.nx + i;
      rows.push(
        [
          -config.width / 2 + (i * config.width) / config.nx,
          -config.height / 2 + (j * config.height) / config.ny,
          density[k],
          potential[k],
          time,
          settings.k,
          settings.sigmaX,
          settings.sigmaY,
          +settings.absorb,
          1,
          1,
          config.width / config.nx,
          config.height / config.ny,
          config.dt,
        ]
          .map((v) => Number(v.toPrecision(10)))
          .join(","),
      );
    }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}
