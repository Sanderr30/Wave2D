import { cosPi } from "../physics/angles";
import type { Experiment, Control, Parameters } from "./models";

// CODATA units used by the controls below. The exponential in Planck's law
// is hc/(λkT), with λ in micrometres. The Compton wavelength is h/(m_e c).
const kEV = 8.617333262145e-5;
const wien = 2897.771955;
const c2 = 14387.768775;
const compton = 2.426310235;
const rad = (angle: number) => (angle * Math.PI) / 180;
function control(
  key: string,
  label: string,
  unit: string,
  min: number,
  max: number,
  step: number,
  initial: number,
): Control {
  return { key, label, unit, min, max, step, initial };
}

export const atomicExperiments: Experiment[] = [
  {
    id: "attenuation",
    title: "Поглощение света",
    category: "Оптика",
    description:
      "Сравните, какая доля света проходит через слои разной толщины.",
    assumption:
      "Однородная среда, монохроматический свет. Рассеяние и отражение на границах не учитываются. Коэффициент задан для интенсивности.",
    formula: String.raw`I(x)/I_0=\exp(-\alpha x)`,
    xLabel: "Толщина слоя",
    xUnit: "см",
    yLabel: "Доля света",
    yUnit: "",
    controls: [
      control("alpha", "Коэффициент поглощения", "см⁻¹", 0, 3, 0.05, 0.65),
    ],
    domain: () => [0, 6],
    value: (x, p) => Math.exp(-p.alpha * x),
    presets: [
      { title: "Прозрачная среда", values: { alpha: 0 } },
      { title: "Сильное поглощение", values: { alpha: 2 } },
    ],
  },
  {
    id: "blackbody",
    title: "Спектр чёрного тела",
    category: "Квантовая физика",
    description:
      "Нагрейте тело и найдите, куда сдвигается максимум спектра по длине волны.",
    assumption:
      "Спектральная яркость по длине волны нормирована на собственный максимум при каждой температуре. Высоту пиков разных спектров здесь сравнивать нельзя.",
    formula: String.raw`B_\lambda(T)=\frac{2hc^2}{\lambda^5}\frac{1}{e^{hc/(\lambda k_BT)}-1}`,
    xLabel: "Длина волны",
    xUnit: "мкм",
    yLabel: "Bλ / Bмакс",
    yUnit: "",
    controls: [
      control("temperature", "Температура", "К", 1500, 7500, 50, 4000),
    ],
    domain: () => [0.1, 4],
    value: (lambda, p) => {
      const peak = wien / p.temperature;
      return (
        ((peak / lambda) ** 5 * Math.expm1(c2 / wien)) /
        Math.expm1(c2 / (lambda * p.temperature))
      );
    },
    presets: [
      { title: "Нить накала", values: { temperature: 2800 } },
      { title: "5800 К", values: { temperature: 5800 } },
    ],
  },
  {
    id: "compton",
    title: "Рассеяние фотона",
    category: "Квантовая физика",
    description:
      "Сравните длины волн при рассеянии вперёд, под прямым углом и назад.",
    assumption:
      "Одиночное комптоновское рассеяние на свободном электроне, изначально покоящемся в лабораторной системе.",
    formula: String.raw`\lambda'=\lambda+\frac{h}{m_ec}(1-\cos\theta)`,
    xLabel: "Угол рассеяния",
    xUnit: "°",
    yLabel: "Длина волны λ′",
    yUnit: "пм",
    controls: [control("lambda", "Длина волны λ", "пм", 1, 30, 0.1, 5)],
    domain: () => [0, 180],
    value: (a, p) => p.lambda + compton * (1 - Math.cos(rad(a))),
    presets: [
      { title: "2 пм", values: { lambda: 2 } },
      { title: "10 пм", values: { lambda: 10 } },
    ],
  },
  {
    id: "qubit",
    title: "Измерение кубита в базисе X",
    category: "Квантовая физика",
    description:
      "Сравните вероятность исхода «+» при разных относительных фазах.",
    assumption:
      "Чистое состояние на сфере Блоха. θ отсчитывается от оси +Z, φ от оси +X. Идеальное проективное измерение вдоль X.",
    formula: String.raw`P(+)=\tfrac12(1+\sin\theta\cos\varphi)`,
    xLabel: "Полярный угол θ",
    xUnit: "°",
    yLabel: "P(+)",
    yUnit: "",
    controls: [control("phase", "Фаза φ", "°", 0, 360, 1, 0)],
    domain: () => [0, 180],
    value: (theta, p) =>
      (1 + Math.sin(rad(theta)) * Math.cos(rad(p.phase))) / 2,
    presets: [
      { title: "φ = 0°", values: { phase: 0 } },
      { title: "φ = 90°", values: { phase: 90 } },
      { title: "φ = 180°", values: { phase: 180 } },
    ],
  },
  {
    id: "bell",
    title: "Корреляции пары кубитов",
    category: "Квантовая физика",
    description:
      "Поверните ось измерения первого кубита. При каких углах результаты всегда совпадают?",
    assumption:
      "Пара в состоянии Φ⁺. Обе оси лежат в плоскости XZ сферы Блоха, углы отсчитываются от +Z. Речь идёт о совпадениях в паре измерений.",
    formula: String.raw`|\Phi^+\rangle=\frac{|00\rangle+|11\rangle}{\sqrt{2}},\quad P(a=b)=\cos^2\frac{\alpha-\beta}{2}`,
    xLabel: "Вторая ось β",
    xUnit: "°",
    yLabel: "P(a = b)",
    yUnit: "",
    controls: [control("angle", "Первая ось α", "°", 0, 360, 1, 45)],
    domain: () => [0, 360],
    value: (beta, p) => cosPi((p.angle - beta) / 360) ** 2,
    presets: [
      { title: "Ось Z", values: { angle: 0 } },
      { title: "Ось X", values: { angle: 90 } },
    ],
  },
  {
    id: "morse",
    title: "Потенциал двухатомной молекулы",
    category: "Квантовая физика",
    description:
      "Найдите равновесное расстояние и сравните сжатие связи с её растяжением.",
    assumption:
      "Потенциал Морзе. Равновесное расстояние равно 1 Å. x — отклонение от него. Ноль энергии соответствует раздельным атомам. Dₑ отсчитывается от минимума.",
    formula: String.raw`U(x)=D_e\bigl(1-e^{-ax}\bigr)^2-D_e`,
    xLabel: "Смещение x",
    xUnit: "Å",
    yLabel: "Энергия",
    yUnit: "эВ",
    controls: [
      control("depth", "Глубина Dₑ", "эВ", 1, 8, 0.1, 4),
      control("scale", "Параметр a", "Å⁻¹", 1, 3, 0.1, 2),
    ],
    domain: () => [-0.3, 3],
    value: (x, p) => p.depth * (Math.expm1(-p.scale * x) ** 2 - 1),
    presets: [
      { title: "Широкая яма", values: { scale: 1 } },
      { title: "Узкая яма", values: { scale: 3 } },
    ],
  },
  {
    id: "fermi",
    title: "Распределение Ферми — Дирака",
    category: "Квантовая физика",
    description:
      "Измените температуру и проследите заполнение состояний около химического потенциала.",
    assumption:
      "Фермионы в равновесии. Энергия отсчитывается от химического потенциала при выбранной температуре. Рассматривается одно состояние с заданным спином.",
    formula: String.raw`f(E)=\frac{1}{e^{(E-\mu)/(k_BT)}+1}`,
    xLabel: "Энергия E − μ",
    xUnit: "эВ",
    yLabel: "Заполнение",
    yUnit: "",
    controls: [control("temperature", "Температура", "К", 10, 1000, 10, 300)],
    domain: () => [-0.35, 0.35],
    value: (x, p) => 1 / (Math.exp(x / (kEV * p.temperature)) + 1),
    presets: [
      { title: "50 К", values: { temperature: 50 } },
      { title: "800 К", values: { temperature: 800 } },
    ],
  },
  {
    id: "intrinsic",
    title: "Носители в полупроводнике",
    category: "Квантовая физика",
    description:
      "Измените ширину запрещённой зоны и сравните термическое возбуждение электронов.",
    assumption:
      "Собственный невырожденный полупроводник. На графике концентрация поделена на геометрическое среднее эффективных плотностей состояний при той же температуре. Ширина зоны постоянна.",
    formula: String.raw`\frac{n_i}{\sqrt{N_cN_v}}=\exp\left(-\frac{E_g}{2 k_B T}\right)`,
    xLabel: "Температура",
    xUnit: "К",
    yLabel: "nᵢ / √(NсNᵥ)",
    yUnit: "",
    controls: [control("gap", "Ширина зоны Eɡ", "эВ", 0.6, 1.8, 0.01, 1.12)],
    domain: () => [250, 800],
    value: (t, p) => Math.exp(-p.gap / (2 * kEV * t)),
    presets: [
      { title: "0,7 эВ", values: { gap: 0.7 } },
      { title: "1,4 эВ", values: { gap: 1.4 } },
    ],
  },
  {
    id: "diode",
    title: "Вольт-амперная характеристика диода",
    category: "Квантовая физика",
    description:
      "Смените полярность напряжения и сравните прямой и обратный ток.",
    assumption:
      "Идеальный p–n-переход при 300 К. Коэффициент идеальности равен единице. Последовательное сопротивление, пробой и нагрев не учитываются.",
    formula: String.raw`I=I_s\left(e^{eU/(k_BT)}-1\right)`,
    xLabel: "Напряжение",
    xUnit: "мВ",
    yLabel: "Ток",
    yUnit: "нА",
    controls: [control("saturation", "Ток насыщения", "нА", 0.1, 5, 0.1, 1)],
    domain: () => [-150, 100],
    value: (v, p) => p.saturation * Math.expm1((v * 0.001) / (300 * kEV)),
    presets: [
      { title: "0,5 нА", values: { saturation: 0.5 } },
      { title: "2 нА", values: { saturation: 2 } },
    ],
  },
];
export function atomicReadings(
  id: string,
  p: Parameters,
): [string, number, string][] {
  switch (id) {
    case "blackbody":
      return [
        ["Пик спектра", wien / p.temperature, "мкм"],
        ["Поток с 1 м²", (5.670374419e-8 * p.temperature ** 4) / 1e6, "МВт"],
      ];
    case "attenuation":
      return p.alpha > 0
        ? [["Слой половинного ослабления", Math.log(2) / p.alpha, "см"]]
        : [];
    case "compton":
      return [["Наибольший сдвиг", 2 * compton, "пм"]];
    case "morse":
      return [["Энергия в минимуме", -p.depth, "эВ"]];
    case "fermi":
      return [["Тепловая энергия", kEV * p.temperature, "эВ"]];
    case "diode":
      return [["Тепловое напряжение", kEV * 300 * 1e3, "мВ"]];
    default:
      return [];
  }
}
