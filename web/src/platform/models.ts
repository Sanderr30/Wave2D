import { sinPi, cosPi } from "../physics/angles";
import { atomicExperiments, atomicReadings } from "./atomicModels";
import { energy as hydrogenEnergy } from "../atomic/physics";
export type Parameters = Record<string, number>;
export type Point = [number, number];
export interface Control {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  initial: number;
}
export interface Experiment {
  id: string;
  title: string;
  category: string;
  description: string;
  formula: string;
  assumption: string;
  xLabel: string;
  yLabel: string;
  xUnit: string;
  yUnit: string;
  controls: Control[];
  domain: (p: Parameters) => [number, number];
  value: (x: number, p: Parameters) => number;
  presets: { title: string; values: Parameters }[];
}
const c = (
  key: string,
  label: string,
  unit: string,
  min: number,
  max: number,
  step: number,
  initial: number,
): Control => ({ key, label, unit, min, max, step, initial });
export const sinc = (x: number) =>
  Math.abs(x) < 1e-8 ? 1 - (x * x) / 6 : sinPi(x / Math.PI) / x;
export function quantumDensity(x: number, n: number, omega: number) {
  const u = Math.sqrt(omega) * x;
  let a = 1,
    b = 2 * u,
    factorial = 1;
  for (let k = 2; k <= n; k++) {
    const next = 2 * u * b - 2 * (k - 1) * a;
    a = b;
    b = next;
  }
  for (let k = 2; k <= n; k++) factorial *= k;
  return (
    (Math.sqrt(omega / Math.PI) * Math.exp(-u * u) * (n === 0 ? 1 : b * b)) /
    (2 ** n * factorial)
  );
}
// x(0) = A, v(0) = 0. Both observables use the same analytic solution.
export function springState(t: number, p: Parameters) {
  const b = p.damping,
    w2 = p.stiffness / p.mass,
    d = w2 - b * b;
  let c: number, s: number;
  if (Math.abs(d) < 1e-10) {
    c = Math.exp(-b * t);
    s = t * c;
  } else if (d > 0) {
    const w = Math.sqrt(d),
      decay = Math.exp(-b * t);
    c = decay * cosPi((w * t) / Math.PI);
    s = (decay * sinPi((w * t) / Math.PI)) / w;
  } else {
    const w = Math.sqrt(-d);
    const slow = Math.exp((-w2 * t) / (b + w)),
      fast = Math.exp((-b - w) * t);
    c = (slow + fast) / 2;
    s = (slow - fast) / (2 * w);
  }
  const x = p.amplitude * (c + b * s),
    v = -p.amplitude * w2 * s;
  return {
    x,
    v,
    kinetic: (p.mass * v * v) / 2,
    potential: (p.stiffness * x * x) / 2,
  };
}
export function oscillator(t: number, p: Parameters) {
  return springState(t, p).x;
}

function coherentCenter(p: Parameters) {
  return p.amplitude === 0 ? 0 : p.amplitude * cosPi(2 * p.time);
}
export function coherentState(p: Parameters) {
  return {
    x: coherentCenter(p),
    momentum:
      p.time % 0.5 === 0 || p.amplitude === 0
        ? 0
        : -p.amplitude * p.omega * Math.sin(2 * Math.PI * p.time),
    sigma: 1 / Math.sqrt(2 * p.omega),
    energy: (p.omega + (p.amplitude * p.omega) ** 2) / 2,
  };
}
export function transmission(e: number, v: number, a: number) {
  // ℏ = m = 1; identical zero potentials on both sides of a rectangular barrier.
  if (a === 0 || v === 0) return 1;
  if (e <= 0) return 0;
  const delta = v - e;
  // Divide by the wave number analytically. Both branches have the same
  // finite limit at E=V and no constant plateau around the barrier top.
  const z = a * Math.sqrt(2 * Math.abs(delta));
  if (delta > 0 && z > 350) return 0;
  const factor = delta > 0 ? Math.sinh(z) / z : sinc(z);
  return 1 / (1 + (v * a * factor) ** 2 / (2 * e));
}
export const experiments: Experiment[] = [
  {
    id: "quantum-oscillator",
    title: "Квантовый гармонический осциллятор",
    category: "Квантовая физика",
    description:
      "Сравните плотности стационарных состояний в параболическом потенциале.",
    formula:
      "V=\\frac{\\omega^2x^2}{2};\\quad E_n=\\omega\\left(n+\\frac12\\right)",
    assumption:
      "ℏ = m = 1. Точное решение через полиномы Эрмита, без приближения классической траекторией. График — плотность вероятности, а не энергия. Классические точки поворота: x = ±√((2n + 1)/ω).",
    xLabel: "Координата",
    yLabel: "Плотность вероятности",
    xUnit: "усл. ед.",
    yUnit: "усл. ед.⁻¹",
    controls: [
      c("state", "Номер состояния n", "", 0, 8, 1, 0),
      c("omega", "Угловая частота ω", "усл. ед.⁻¹", 0.5, 3, 0.1, 1),
    ],
    domain: (p) => [
      -Math.sqrt((2 * p.state + 1) / p.omega) - 4 / Math.sqrt(p.omega),
      Math.sqrt((2 * p.state + 1) / p.omega) + 4 / Math.sqrt(p.omega),
    ],
    value: (x, p) => quantumDensity(x, p.state, p.omega),
    presets: [
      { title: "Основное состояние", values: { state: 0 } },
      { title: "Первое возбуждённое", values: { state: 1 } },
      { title: "Восьмое возбуждённое", values: { state: 8 } },
    ],
  },
  {
    id: "coherent-oscillator",
    title: "Гармонический осциллятор · волновой пакет",
    category: "Квантовая физика",
    description:
      "Сместите основное состояние и запустите время. Центр пакета колеблется, а ширина остаётся постоянной.",
    formula:
      "\\rho=\\sqrt{\\omega/\\pi}\\,e^{-\\omega(x-A\\cos\\omega t)^2},\\quad T=2\\pi/\\omega",
    assumption:
      "ℏ = m = 1, V = ω²x²/2. Когерентное состояние в одном измерении, начальный средний импульс равен нулю. При A = 0 получается основное состояние. Маркер показывает координату на графике плотности, движение центра описывает ⟨x⟩.",
    xLabel: "Координата",
    yLabel: "Плотность вероятности",
    xUnit: "усл. ед.",
    yUnit: "усл. ед.⁻¹",
    controls: [
      c("amplitude", "Начальное смещение A", "усл. ед.", 0, 4, 0.1, 2),
      c("omega", "Угловая частота ω", "усл. ед.⁻¹", 0.5, 3, 0.1, 1),
      c("time", "Время t / T", "", 0, 1, 0.001, 0),
    ],
    domain: () => [-10, 10],
    value: (x, p) => quantumDensity(x - coherentCenter(p), 0, p.omega),
    presets: [
      { title: "Основное состояние", values: { amplitude: 0, time: 0 } },
      { title: "Правый поворот", values: { amplitude: 2, time: 0 } },
      { title: "Через четверть периода", values: { amplitude: 2, time: 0.25 } },
      { title: "Через полпериода", values: { amplitude: 2, time: 0.5 } },
    ],
  },
  {
    id: "em-wave",
    title: "Электромагнитная волна",
    category: "Волны",
    description:
      "Исследуйте связь электрического и магнитного полей в плоской волне.",
    formula:
      "E_y=E_0\\cos(kx-\\omega t);\\quad B_z=\\frac{E_y}{c};\\quad S_x=\\frac{E_y^2}{\\mu_0c}",
    assumption:
      "Плоская линейно поляризованная волна в вакууме; c = 299 792 458 м/с. E и B взаимно перпендикулярны и синфазны. На графике Eᵧ; направление распространения +x.",
    xLabel: "Координата",
    yLabel: "Электрическое поле Eᵧ",
    xUnit: "м",
    yUnit: "В/м",
    controls: [
      c("amplitude", "Амплитуда E₀", "В/м", 1, 30, 1, 10),
      c("frequency", "Частота", "МГц", 50, 500, 10, 100),
      c("time", "Момент времени", "нс", 0, 20, 0.1, 0),
    ],
    domain: () => [0, 6],
    value: (x, p) =>
      p.amplitude *
      cosPi(2 * p.frequency * 1e6 * (x / 299792458 - p.time * 1e-9)),
    presets: [
      { title: "100 МГц", values: { frequency: 100 } },
      { title: "300 МГц", values: { frequency: 300 } },
    ],
  },
  {
    id: "standing",
    title: "Стоячая волна",
    category: "Волны",
    description: "Выберите моду струны и найдите неподвижные узлы и пучности.",
    formula:
      "y=A\\sin\\frac{n\\pi x}{L}\\cos\\frac{n\\pi vt}{L};\\quad f_n=\\frac{nv}{2L}",
    assumption:
      "Однородная струна закреплена на обоих концах. Линейные поперечные колебания без затухания. A — максимальное смещение в пучности. Для реальной струны линейное приближение требует малого наклона nπA/L ≪ 1.",
    xLabel: "Координата",
    yLabel: "Смещение",
    xUnit: "м",
    yUnit: "м",
    controls: [
      c("length", "Длина струны", "м", 1, 5, 0.1, 2),
      c("mode", "Номер моды", "", 1, 6, 1, 1),
      c("speed", "Скорость волны", "м/с", 1, 5, 0.1, 2),
      c("amplitude", "Амплитуда", "м", 0.01, 0.1, 0.01, 0.05),
      c("time", "Момент времени", "с", 0, 5, 0.01, 0),
    ],
    domain: (p) => [0, p.length],
    value: (x, p) =>
      p.amplitude *
      sinPi((p.mode * x) / p.length) *
      cosPi((p.mode * p.speed * p.time) / p.length),
    presets: [
      { title: "Основной тон", values: { mode: 1, time: 0 } },
      { title: "Третья мода", values: { mode: 3, time: 0 } },
    ],
  },
  {
    id: "rlc",
    title: "Колебательный контур",
    category: "Колебания",
    description:
      "Наблюдайте разряд конденсатора через катушку и влияние сопротивления.",
    formula:
      "L\\ddot q+R\\dot q+\\frac qC=0;\\quad\\beta=\\frac R{2L};\\quad\\omega_0=\\frac1{\\sqrt{LC}}",
    assumption:
      "Последовательный RLC-контур без источника. Начальное напряжение U₀, начальный ток нулевой. Показано напряжение конденсатора. При R = 0 контур идеальный.",
    xLabel: "Время",
    yLabel: "Напряжение конденсатора",
    xUnit: "мс",
    yUnit: "В",
    controls: [
      c("inductance", "Индуктивность", "мГн", 10, 100, 5, 50),
      c("capacitance", "Ёмкость", "мкФ", 10, 100, 5, 20),
      c("resistance", "Сопротивление", "Ом", 0, 200, 5, 10),
      c("voltage", "Начальное напряжение", "В", 1, 12, 1, 5),
    ],
    domain: () => [0, 20],
    value: (x, p) =>
      oscillator(x * 0.001, {
        mass: p.inductance * 0.001,
        stiffness: 1 / (p.capacitance * 1e-6),
        amplitude: p.voltage,
        damping: p.resistance / (2 * p.inductance * 0.001),
      }),
    presets: [
      { title: "Идеальный LC", values: { resistance: 0 } },
      { title: "Затухание", values: { resistance: 30 } },
      {
        title: "Критический режим",
        values: { inductance: 50, capacitance: 20, resistance: 100 },
      },
    ],
  },
  {
    id: "solenoid",
    title: "Поле на оси соленоида",
    category: "Магнетизм",
    description: "Сравните поле в середине катушки, у её торцов и снаружи.",
    formula:
      "B_z=\\frac{\\mu_0NI}{2\\ell}\\left[\\frac{z+\\ell/2}{\\sqrt{R^2+(z+\\ell/2)^2}}-\\frac{z-\\ell/2}{\\sqrt{R^2+(z-\\ell/2)^2}}\\right]",
    assumption:
      "Тонкая цилиндрическая обмотка с равномерно распределёнными витками, воздух внутри. Рассчитывается только поле на оси. Дискретность отдельных витков не учитывается.",
    xLabel: "Координата вдоль оси",
    yLabel: "Магнитная индукция",
    xUnit: "см",
    yUnit: "мТл",
    controls: [
      c("current", "Ток", "А", 0.1, 5, 0.1, 1),
      c("turns", "Число витков", "", 50, 500, 10, 200),
      c("length", "Длина катушки", "см", 5, 50, 1, 30),
      c("radius", "Радиус", "см", 1, 8, 0.5, 2),
    ],
    domain: () => [-50, 50],
    value: (x, p) => {
      const a = x * 0.01 + p.length * 0.005,
        b = x * 0.01 - p.length * 0.005,
        r = p.radius * 0.01;
      return (
        ((4 * Math.PI * 1e-7 * p.turns * p.current) / (2 * p.length * 0.01)) *
        (a / Math.hypot(r, a) - b / Math.hypot(r, b)) *
        1000
      );
    },
    presets: [
      { title: "Длинная катушка", values: { length: 40, radius: 2 } },
      { title: "Короткая катушка", values: { length: 5, radius: 5 } },
    ],
  },
  {
    id: "malus",
    title: "Закон Малюса",
    category: "Оптика",
    description:
      "Поверните анализатор и проследите, как меняется прошедшая интенсивность.",
    formula: "\\frac I{I_0}=P\\cos^2\\theta+\\frac{1-P}{2}",
    assumption:
      "Идеальный анализатор. Вход — смесь линейно поляризованного света с долей P и неполяризованного света. I₀ измеряется перед анализатором.",
    xLabel: "Угол анализатора",
    yLabel: "Относительная интенсивность I/I₀",
    xUnit: "°",
    yUnit: "",
    controls: [c("degree", "Доля линейной поляризации", "", 0, 1, 0.05, 1)],
    domain: () => [0, 180],
    value: (x, p) => p.degree * cosPi(x / 180) ** 2 + (1 - p.degree) / 2,
    presets: [
      { title: "Линейный свет", values: { degree: 1 } },
      { title: "Смесь 50/50", values: { degree: 0.5 } },
      { title: "Неполяризованный", values: { degree: 0 } },
    ],
  },
  {
    id: "oscillator",
    title: "Гармонический осциллятор · пружина",
    category: "Колебания",
    description:
      "Измените массу, жёсткость и сопротивление. Сравните колебательный и апериодический режимы.",
    formula: "m\\ddot x+2m\\beta\\dot x+kx=0",
    assumption:
      "Линейная пружина и вязкое сопротивление. Начальные условия x(0) = A, v(0) = 0. Решение учитывает все три режима затухания.",
    xLabel: "Время",
    yLabel: "Смещение",
    xUnit: "с",
    yUnit: "м",
    controls: [
      c("mass", "Масса", "кг", 0.2, 5, 0.1, 1),
      c("stiffness", "Жёсткость", "Н/м", 1, 20, 0.5, 4),
      c("amplitude", "Начальное смещение", "м", 0.1, 2, 0.1, 1),
      c("damping", "Затухание β", "с⁻¹", 0, 5, 0.05, 0),
    ],
    domain: () => [0, 15],
    value: oscillator,
    presets: [
      {
        title: "Без потерь",
        values: { mass: 1, stiffness: 4, amplitude: 1, damping: 0 },
      },
      {
        title: "Слабое затухание",
        values: { mass: 1, stiffness: 4, amplitude: 1, damping: 0.15 },
      },
      {
        title: "Критическое",
        values: { mass: 1, stiffness: 4, amplitude: 1, damping: 2 },
      },
      {
        title: "Сильное затухание",
        values: { mass: 1, stiffness: 4, amplitude: 1, damping: 3 },
      },
    ],
  },
  {
    id: "resonance",
    title: "Вынужденные колебания",
    category: "Колебания",
    description:
      "Постройте частотную характеристику и сравните ширину резонанса при разных потерях.",
    formula:
      "A(\\omega)=\\frac{F_0}{\\sqrt{(k-m\\omega^2)^2+(2m\\beta\\omega)^2}}",
    assumption:
      "Установившийся режим линейного осциллятора. β > 0. Переходный процесс здесь не показан; максимум амплитуды не всегда приходится на √(k/m).",
    xLabel: "Угловая частота воздействия",
    yLabel: "Амплитуда",
    xUnit: "рад/с",
    yUnit: "м",
    controls: [
      c("mass", "Масса", "кг", 0.5, 4, 0.1, 1),
      c("stiffness", "Жёсткость", "Н/м", 1, 16, 0.5, 4),
      c("damping", "Затухание β", "с⁻¹", 0.1, 2, 0.05, 0.2),
      c("force", "Амплитуда силы", "Н", 0.1, 2, 0.1, 1),
    ],
    domain: () => [0, 8],
    value: (x, p) =>
      p.force /
      Math.hypot(p.stiffness - p.mass * x * x, 2 * p.mass * p.damping * x),
    presets: [
      { title: "Узкий резонанс", values: { damping: 0.1 } },
      { title: "Широкий резонанс", values: { damping: 0.8 } },
    ],
  },
  {
    id: "wave",
    title: "Бегущая волна",
    category: "Волны",
    description: "Посмотрите, как частота и скорость определяют длину волны.",
    formula: "y(x,t)=A\\cos\\left[2\\pi f\\left(\\frac xv-t\\right)\\right]",
    assumption:
      "Идеальная одномерная волна без дисперсии. Форму задаём непосредственно, без модели упругости среды. Смещение — поперечное; частицы среды не движутся вместе с гребнем.",
    xLabel: "Координата",
    yLabel: "Смещение",
    xUnit: "м",
    yUnit: "м",
    controls: [
      c("amplitude", "Амплитуда", "м", 0.1, 2, 0.1, 1),
      c("frequency", "Частота", "Гц", 0.2, 3, 0.1, 1),
      c("speed", "Скорость", "м/с", 1, 6, 0.1, 3),
      c("time", "Момент времени", "с", 0, 5, 0.05, 0),
    ],
    domain: () => [0, 12],
    value: (x, p) =>
      p.amplitude * cosPi(2 * p.frequency * (x / p.speed - p.time)),
    presets: [
      { title: "Длинная волна", values: { frequency: 0.5, speed: 3 } },
      { title: "Короткая волна", values: { frequency: 2, speed: 3 } },
    ],
  },
  {
    id: "interference",
    title: "Опыт Юнга",
    category: "Оптика",
    description:
      "Меняйте расстояние между щелями и наблюдайте шаг интерференционных полос.",
    formula:
      "\\frac I{I_{\\max}}=\\cos^2\\left(\\frac{\\pi dy}{\\lambda L}+\\frac\\varphi2\\right)",
    assumption:
      "Две одинаковые когерентные узкие щели, дальнее поле и малые углы. Огибающая от конечной ширины щелей в этой модели не учитывается.",
    xLabel: "Координата на экране",
    yLabel: "Относительная интенсивность I/Imax",
    xUnit: "мм",
    yUnit: "",
    controls: [
      c("wavelength", "Длина волны", "нм", 380, 750, 5, 550),
      c("separation", "Расстояние между щелями", "мм", 0.05, 0.8, 0.01, 0.2),
      c("distance", "Расстояние до экрана", "м", 0.5, 4, 0.1, 2),
      c("phase", "Разность фаз", "°", 0, 360, 5, 0),
    ],
    domain: () => [-20, 20],
    value: (x, p) =>
      cosPi(
        (p.separation * x) / (p.wavelength * 0.001 * p.distance) +
          p.phase / 360,
      ) ** 2,
    presets: [
      { title: "В фазе", values: { phase: 0 } },
      { title: "В противофазе", values: { phase: 180 } },
    ],
  },
  {
    id: "diffraction",
    title: "Щель и дифракционная решётка",
    category: "Оптика",
    description:
      "От одной щели перейдите к решётке. Сравните ширину максимумов и огибающую.",
    formula:
      "\\frac I{I_{\\max}}=\\left(\\frac{\\sin\\beta}{\\beta}\\right)^2\\left(\\frac{\\sin N\\alpha}{N\\sin\\alpha}\\right)^2",
    assumption:
      "Дифракция Фраунгофера, одинаковые равномерно освещённые щели. β = πa sinθ/λ, α = πd sinθ/λ; d ≥ a. Пиковая интенсивность нормирована.",
    xLabel: "Угол наблюдения",
    yLabel: "Относительная интенсивность I/Imax",
    xUnit: "°",
    yUnit: "",
    controls: [
      c("wavelength", "Длина волны", "нм", 380, 750, 5, 550),
      c("width", "Ширина щели", "мкм", 2, 20, 1, 8),
      c("spacing", "Период решётки", "мкм", 20, 60, 1, 25),
      c("slits", "Число щелей", "", 1, 12, 1, 1),
    ],
    domain: () => [-12, 12],
    value: (x, p) => {
      const s = sinPi(x / 180),
        b = (Math.PI * p.width * 1000 * s) / p.wavelength,
        order = (p.spacing * 1000 * s) / p.wavelength,
        residual = Math.PI * (order - Math.round(order));
      // Reduce modulo π before taking the ratio. This includes every
      // principal maximum, where direct evaluation would divide by zero.
      const comb = sinc(p.slits * residual) / sinc(residual);
      return sinc(b) ** 2 * comb ** 2;
    },
    presets: [
      { title: "Одна щель", values: { slits: 1 } },
      { title: "Две щели", values: { slits: 2 } },
      { title: "Решётка", values: { slits: 8 } },
    ],
  },
  {
    id: "film",
    title: "Тонкая плёнка",
    category: "Оптика",
    description:
      "Изменяйте толщину плёнки и следите за чередованием светлых и тёмных состояний.",
    formula: "\\frac I{I_{\\max}}=\\sin^2\\frac{2\\pi nt}{\\lambda}",
    assumption:
      "Нормальное падение, две отражённые волны одинаковой амплитуды и один скачок фазы π. Длина волны задана в вакууме. Многократные отражения не учитываются.",
    xLabel: "Толщина плёнки",
    yLabel: "Относительная интенсивность I/Imax",
    xUnit: "нм",
    yUnit: "",
    controls: [
      c("index", "Показатель преломления", "", 1.1, 2, 0.05, 1.5),
      c("wavelength", "Длина волны", "нм", 380, 750, 5, 550),
    ],
    domain: () => [0, 1200],
    value: (x, p) => sinPi((2 * p.index * x) / p.wavelength) ** 2,
    presets: [
      { title: "Зелёный свет", values: { wavelength: 550 } },
      { title: "Красный свет", values: { wavelength: 650 } },
    ],
  },
  {
    id: "rings",
    title: "Кольца Ньютона",
    category: "Оптика",
    description:
      "Изменяйте кривизну линзы и сравнивайте радиусы колец в отражённом свете.",
    formula: "r_m^2=m\\lambda R",
    assumption:
      "Тонкий воздушный зазор между линзой и плоскостью, нормальное падение. Формула задаёт радиусы тёмных колец, m = 0, 1, 2 и далее. В центре — контакт и минимум отражения. Показана нормированная двухлучевая интенсивность.",
    xLabel: "Расстояние от центра",
    yLabel: "Относительная интенсивность I/Imax",
    xUnit: "мм",
    yUnit: "",
    controls: [
      c("radius", "Радиус кривизны линзы", "м", 0.3, 3, 0.1, 1),
      c("wavelength", "Длина волны", "нм", 380, 750, 5, 550),
    ],
    domain: () => [0, 3],
    value: (x, p) => sinPi((x * x) / (p.wavelength * 0.001 * p.radius)) ** 2,
    presets: [
      { title: "Крутая линза", values: { radius: 0.5 } },
      { title: "Пологая линза", values: { radius: 2 } },
    ],
  },
  {
    id: "magnetic",
    title: "Поле прямого проводника",
    category: "Магнетизм",
    description:
      "Сравните, как сила тока и расстояние влияют на магнитную индукцию.",
    formula: "B=\\frac{\\mu_0 I}{2\\pi r}",
    assumption:
      "Длинный тонкий прямой проводник в вакууме; точки вне проводника. График показывает модуль B. Направление задаётся правилом правой руки.",
    xLabel: "Расстояние до проводника",
    yLabel: "Магнитная индукция",
    xUnit: "см",
    yUnit: "мкТл",
    controls: [c("current", "Сила тока", "А", 0.5, 20, 0.5, 5)],
    domain: () => [0.5, 20],
    value: (x, p) => (20 * p.current) / x,
    presets: [
      { title: "5 А", values: { current: 5 } },
      { title: "10 А", values: { current: 10 } },
    ],
  },
  {
    id: "flux",
    title: "Магнитный поток",
    category: "Магнетизм",
    description: "Поверните плоскую рамку относительно однородного поля.",
    formula: "\\Phi=BS\\cos\\theta",
    assumption:
      "θ — угол между B и нормалью к плоской поверхности. Это поток через открытую рамку; через замкнутую поверхность полный поток B равен нулю.",
    xLabel: "Угол нормали к полю",
    yLabel: "Магнитный поток",
    xUnit: "°",
    yUnit: "мВб",
    controls: [
      c("field", "Индукция", "Тл", 0.1, 2, 0.1, 0.5),
      c("area", "Площадь", "см²", 10, 500, 10, 100),
    ],
    domain: () => [0, 180],
    value: (x, p) => p.field * p.area * 0.1 * cosPi(x / 180),
    presets: [
      { title: "Малая рамка", values: { area: 100 } },
      { title: "Большая рамка", values: { area: 300 } },
    ],
  },
  {
    id: "ampere",
    title: "Сила Ампера",
    category: "Магнетизм",
    description:
      "Меняйте ток и угол проводника к полю. Найдите положения нулевой и максимальной силы.",
    formula: "F=BI\\ell\\sin\\theta",
    assumption:
      "Прямой участок проводника длиной ℓ в однородном поле. На графике модуль силы, направление перпендикулярно проводнику и B.",
    xLabel: "Угол проводника к полю",
    yLabel: "Сила",
    xUnit: "°",
    yUnit: "Н",
    controls: [
      c("field", "Индукция", "Тл", 0.1, 2, 0.1, 0.5),
      c("current", "Сила тока", "А", 1, 20, 1, 5),
      c("length", "Длина участка", "м", 0.1, 2, 0.1, 0.4),
    ],
    domain: () => [0, 180],
    value: (x, p) => p.field * p.current * p.length * sinPi(x / 180),
    presets: [
      { title: "5 А", values: { current: 5 } },
      { title: "10 А", values: { current: 10 } },
    ],
  },
  {
    id: "induction",
    title: "Электромагнитная индукция",
    category: "Магнетизм",
    description: "Наблюдайте ЭДС в рамке при гармоническом изменении поля.",
    formula: "\\mathcal E(t)=NSB_0\\omega\\sin(\\omega t)",
    assumption:
      "B(t) = B₀ cos(ωt), поле перпендикулярно рамке. ε = −N dΦ/dt. Ток зависит ещё и от сопротивления цепи; здесь рассчитывается ЭДС.",
    xLabel: "Время",
    yLabel: "ЭДС",
    xUnit: "с",
    yUnit: "В",
    controls: [
      c("field", "Амплитуда индукции", "Тл", 0.1, 1, 0.1, 0.5),
      c("area", "Площадь витка", "см²", 10, 200, 10, 100),
      c("turns", "Число витков", "", 1, 100, 1, 30),
      c("frequency", "Частота", "Гц", 0.1, 2, 0.1, 0.5),
    ],
    domain: () => [0, 5],
    value: (x, p) =>
      p.turns *
      p.area *
      1e-4 *
      p.field *
      2 *
      Math.PI *
      p.frequency *
      sinPi(2 * p.frequency * x),
    presets: [
      { title: "Медленное изменение", values: { frequency: 0.2 } },
      { title: "Быстрое изменение", values: { frequency: 1 } },
    ],
  },
  {
    id: "magnetization",
    title: "Линейный магнетик",
    category: "Магнетизм",
    description:
      "Сравните слабый диамагнитный и парамагнитный отклик вещества.",
    formula: "M=\\chi H;\\quad B=\\mu_0(1+\\chi)H",
    assumption:
      "Однородная изотропная линейная среда с постоянной восприимчивостью. Ферромагнитный гистерезис этой моделью не описывается.",
    xLabel: "Напряжённость поля",
    yLabel: "Намагниченность",
    xUnit: "А/м",
    yUnit: "А/м",
    controls: [
      c("susceptibility", "Восприимчивость χ", "", -0.02, 0.02, 0.001, 0.01),
    ],
    domain: () => [-1000, 1000],
    value: (x, p) => p.susceptibility * x,
    presets: [
      { title: "Диамагнетик", values: { susceptibility: -0.01 } },
      { title: "Парамагнетик", values: { susceptibility: 0.01 } },
    ],
  },
  {
    id: "box",
    title: "Частица в яме",
    category: "Квантовая физика",
    description:
      "Выберите состояние электрона и ширину бесконечной ямы. Найдите узлы плотности.",
    formula:
      "|\\psi_n|^2=\\frac2L\\sin^2\\frac{n\\pi x}{L};\\quad E_n=\\frac{n^2\\pi^2\\hbar^2}{2mL^2}",
    assumption:
      "Одномерная бесконечная прямоугольная яма. Частица — электрон, стационарное состояние. Размеры в нм, плотность в нм⁻¹.",
    xLabel: "Координата",
    yLabel: "Плотность вероятности",
    xUnit: "нм",
    yUnit: "нм⁻¹",
    controls: [
      c("width", "Ширина ямы", "нм", 0.3, 3, 0.1, 1),
      c("state", "Квантовое число n", "", 1, 8, 1, 1),
    ],
    domain: (p) => [0, p.width],
    value: (x, p) => (2 / p.width) * sinPi((p.state * x) / p.width) ** 2,
    presets: [
      { title: "Основное состояние", values: { state: 1 } },
      { title: "Третье состояние", values: { state: 3 } },
    ],
  },
  {
    id: "tunnel",
    title: "Туннелирование через барьер",
    category: "Квантовая физика",
    description:
      "Сравните вероятность прохождения при разных высотах и ширинах барьера.",
    formula:
      "T=\\left[1+\\frac{V_0^2\\sinh^2(\\kappa a)}{4E(V_0-E)}\\right]^{-1},\\quad E<V_0",
    assumption:
      "Стационарное рассеяние на прямоугольном барьере; ℏ = m = 1, потенциал снаружи нулевой. κ = √(2(V₀ − E)). Для E ≥ V₀ используется соответствующее точное продолжение формулы.",
    xLabel: "Энергия частицы",
    yLabel: "Вероятность прохождения T",
    xUnit: "усл. ед.",
    yUnit: "",
    controls: [
      c("height", "Высота барьера", "усл. ед.", 0.5, 8, 0.1, 3),
      c("width", "Ширина барьера", "усл. ед.", 0.1, 3, 0.1, 1),
    ],
    domain: () => [0.02, 10],
    value: (x, p) => transmission(x, p.height, p.width),
    presets: [
      { title: "Тонкий барьер", values: { width: 0.3 } },
      { title: "Толстый барьер", values: { width: 1.5 } },
    ],
  },
  {
    id: "spectrum",
    title: "Уровни водородоподобного атома",
    category: "Квантовая физика",
    description:
      "Измените заряд ядра и сравните разрешённые энергии одноэлектронного иона.",
    formula: "E_n=-\\frac{13.6057 Z^2}{n^2}\\,\\mathrm{eV}",
    assumption:
      "Один электрон, неподвижное ядро, без тонкой структуры. Значения определены только при целых n; соединяющая линия служит ориентиром.",
    xLabel: "Главное квантовое число n",
    yLabel: "Энергия",
    xUnit: "",
    yUnit: "эВ",
    controls: [c("charge", "Зарядовое число Z", "", 1, 4, 1, 1)],
    domain: () => [1, 8],
    value: (x, p) => hydrogenEnergy(x, p.charge),
    presets: [
      { title: "Водород", values: { charge: 1 } },
      { title: "Ион гелия", values: { charge: 2 } },
    ],
  },
  {
    id: "gaussian",
    title: "Свободный волновой пакет",
    category: "Квантовая физика",
    description:
      "Проследите движение и расплывание гауссова пакета без внешнего потенциала.",
    formula:
      "\\sigma^2(t)=\\sigma_0^2+\\frac{t^2}{4\\sigma_0^2};\\quad\\langle x\\rangle=k_0t",
    assumption:
      "Точное свободное одномерное решение, ℏ = m = 1. График показывает конечное окно; вышедшая за его края вероятность не перенормируется.",
    xLabel: "Координата",
    yLabel: "Плотность вероятности",
    xUnit: "усл. ед.",
    yUnit: "усл. ед.⁻¹",
    controls: [
      c("sigma", "Начальная ширина σ₀", "", 0.3, 2, 0.1, 0.8),
      c("momentum", "Средний импульс k₀", "", -2, 2, 0.1, 1),
      c("time", "Момент времени", "", 0, 5, 0.1, 0),
    ],
    domain: () => [-15, 15],
    value: (x, p) => {
      const s = Math.sqrt(p.sigma ** 2 + p.time ** 2 / (4 * p.sigma ** 2));
      return (
        Math.exp(-((x - p.momentum * p.time) ** 2) / (2 * s * s)) /
        (Math.sqrt(2 * Math.PI) * s)
      );
    },
    presets: [
      { title: "Начальное состояние", values: { time: 0 } },
      { title: "После распространения", values: { time: 3 } },
    ],
  },
  ...atomicExperiments,
];
export const experimentById = (id: string) =>
  experiments.find((e) => e.id === id);
export const defaults = (e: Pick<Experiment, "controls">): Parameters =>
  Object.fromEntries(e.controls.map((c) => [c.key, c.initial]));
export function readings(
  e: Experiment,
  p: Parameters,
): [string, number, string][] {
  if (e.id === "box")
    return [["Энергия", (0.3760301626 * p.state ** 2) / p.width ** 2, "эВ"]];
  if (e.id === "coherent-oscillator") {
    const state = coherentState(p);
    return [
      ["Центр ⟨x⟩", state.x, ""],
      ["Импульс ⟨p⟩", state.momentum, ""],
      ["Ширина Δx", state.sigma, ""],
      ["Энергия ⟨E⟩", state.energy, ""],
      ["Период T", (2 * Math.PI) / p.omega, ""],
    ];
  }
  if (e.id === "quantum-oscillator")
    return [
      ["Энергия", p.omega * (p.state + 0.5), "усл. ед."],
      [
        "Классический поворот |x|",
        Math.sqrt((2 * p.state + 1) / p.omega),
        "усл. ед.",
      ],
    ];
  if (e.id === "gaussian") {
    const sx = Math.sqrt(p.sigma ** 2 + p.time ** 2 / (4 * p.sigma ** 2)),
      sp = 1 / (2 * p.sigma);
    return [
      ["Δx", sx, ""],
      ["Δp", sp, ""],
      ["ΔxΔp", sx * sp, "ℏ"],
    ];
  }
  if (e.id === "em-wave")
    return [
      ["Длина волны", 299792458 / (p.frequency * 1e6), "м"],
      ["Амплитуда B", (p.amplitude / 299792458) * 1e9, "нТл"],
      [
        "Средняя интенсивность",
        p.amplitude ** 2 / (2 * 4 * Math.PI * 1e-7 * 299792458),
        "Вт/м²",
      ],
    ];
  if (e.id === "wave") return [["Длина волны", p.speed / p.frequency, "м"]];
  if (e.id === "standing")
    return [["Частота моды", (p.mode * p.speed) / (2 * p.length), "Гц"]];
  if (e.id === "oscillator") {
    const w0 = Math.sqrt(p.stiffness / p.mass);
    const result: [string, number, string][] = [
      ["Собственная угловая частота ω₀", w0, "рад/с"],
      ["Критическое β", w0, "с⁻¹"],
    ];
    const d = p.stiffness / p.mass - p.damping ** 2;
    if (d > 1e-10) result.push(["Период T", (2 * Math.PI) / Math.sqrt(d), "с"]);
    return result;
  }
  if (e.id === "resonance") {
    const w2 = p.stiffness / p.mass;
    const peak = Math.sqrt(Math.max(0, w2 - 2 * p.damping ** 2));
    return [
      ["Собственная угловая частота ω₀", Math.sqrt(w2), "рад/с"],
      ["Максимум амплитуды при ω", peak, "рад/с"],
    ];
  }
  if (e.id === "rlc")
    return [
      [
        "Частота без потерь",
        1 / (2 * Math.PI * Math.sqrt(p.inductance * p.capacitance * 1e-9)),
        "Гц",
      ],
      [
        "Критическое R",
        2 * Math.sqrt((p.inductance * 1e-3) / (p.capacitance * 1e-6)),
        "Ом",
      ],
    ];
  if (e.id === "interference")
    return [
      ["Шаг полос", (p.wavelength * 0.001 * p.distance) / p.separation, "мм"],
    ];
  return atomicReadings(e.id, p);
}
export function sanitizeParameters(e: Pick<Experiment, "controls">, input: unknown): Parameters {
  const p = defaults(e);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("В файле нет параметров эксперимента.");
  for (const control of e.controls) {
    const v = (input as Parameters)[control.key];
    if (
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      v < control.min ||
      v > control.max
    )
      throw new Error(`Недопустимый параметр: ${control.label}.`);
    if (
      ["state", "mode", "slits", "charge", "turns"].includes(control.key) &&
      !Number.isInteger(v)
    )
      throw new Error(`Параметр должен быть целым: ${control.label}.`);
    p[control.key] = v;
  }
  return p;
}
export function sampleExperiment(e: Experiment, p: Parameters): Point[] {
  if (e.id === "spectrum")
    return Array.from({ length: 8 }, (_, i) => [i + 1, e.value(i + 1, p)]);
  const [a, b] = e.domain(p);
  // Dense sampling preserves narrow grating maxima; no random data are generated.
  const intervals =
    e.id === "diffraction"
      ? Math.max(
          2400,
          Math.ceil(
            ((((24 * Math.PI) / 180) * p.slits * p.spacing * 1000) /
              p.wavelength) *
              20,
          ),
        )
      : e.id === "interference"
        ? Math.max(
            480,
            Math.ceil(
              (40 / ((p.wavelength * 0.001 * p.distance) / p.separation)) * 20,
            ),
          )
        : e.id === "rings"
          ? Math.max(960, Math.ceil(360 / (p.wavelength * 0.001 * p.radius)))
          : 960;
  // Include the centre of a symmetric pattern even with adaptive spacing.
  const n = intervals + (intervals % 2);
  return Array.from({ length: n + 1 }, (_, i) => {
    const x = i === n ? b : a + ((b - a) * i) / n;
    return [x, e.value(x, p)];
  });
}
