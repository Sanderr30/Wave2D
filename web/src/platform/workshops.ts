import { cosPi, sinPi } from "../physics/angles";
export type WorkshopId =
  | "induction"
  | "rl"
  | "resonance"
  | "coherence"
  | "polarizers"
  | "superposition"
  | "selector";
export type Knobs = Record<string, number>;
export type Workshop = {
  id: WorkshopId;
  title: string;
  category: string;
  description: string;
  lesson: number;
  formula: string;
  limits: string;
  question: string;
  choices: [string, string];
  correct: number;
  explanation: string;
  controls: {
    key: string;
    label: string;
    min: number;
    max: number;
    step: number;
    value: number;
    unit: string;
  }[];
};
const knob = (
  key: string,
  label: string,
  min: number,
  max: number,
  step: number,
  value: number,
  unit = "",
) => ({ key, label, min, max, step, value, unit });
export const workshops: Workshop[] = [
  {
    id: "induction",
    title: "Рамка пересекает границу поля",
    category: "Магнетизм",
    lesson: 3,
    description:
      "Проведите рамку через область B. Сопоставьте площадь перекрытия, потокосцепление и знак ЭДС.",
    formula: String.raw`\Psi=N\Phi=NB\ell w(x),\qquad\mathcal E=-\frac{\mathrm d\Psi}{\mathrm dt}`,
    limits:
      "Прямоугольная рамка: ширина 1 м, высота 0,5 м, 10 витков. Поле резко ограничено областью 0…2 м и направлено к наблюдателю. Самоиндукцией пренебрегаем. Положительный обход — против часовой стрелки. В точках излома потока производная не определена, на индикаторе условно стоит ноль.",
    question: "Жёсткая рамка движется поступательно внутри однородного постоянного магнитного поля. Возникает ли ЭДС индукции?",
    choices: ["Да, ведь рамка движется", "Нет, поток не меняется"],
    correct: 1,
    explanation:
      "При постоянной площади перекрытия поток постоянен. На входе и выходе ЭДС ненулевая и имеет противоположные знаки.",
    controls: [
      knob("b", "Магнитная индукция", 0.1, 1, 0.05, 0.5, "Тл"),
      knob("speed", "Скорость рамки", 0.2, 1, 0.05, 0.5, "м/с"),
      knob("direction", "Направление", -1, 1, 2, 1),
    ],
  },
  {
    id: "rl",
    title: "Катушка после переключения",
    category: "Магнетизм",
    lesson: 4,
    description:
      "Подключайте источник и замыкайте цепь через резистор. Ток в катушке не меняется скачком.",
    formula: String.raw`L\frac{\mathrm dI}{\mathrm dt}+RI=U,\qquad W_L=\frac{LI^2}{2}`,
    limits:
      "Идеальный источник 5 В, линейная индуктивность и резистор. При отключении источника контур остаётся замкнутым через R. Модель не описывает искру при разрыве цепи.",
    question:
      "Через катушку течёт ток. Источник отключили, оставив катушку и резистор в замкнутом контуре. Как изменится ток?",
    choices: ["Ток сразу равен нулю", "Ток постепенно затухает"],
    correct: 1,
    explanation:
      "Начальный ток сохраняется в момент переключения, затем энергия магнитного поля превращается в тепло в резисторе.",
    controls: [
      knob("r", "Сопротивление", 10, 100, 5, 20, "Ом"),
      knob("l", "Индуктивность", 0.1, 2, 0.1, 1, "Гн"),
    ],
  },
  {
    id: "resonance",
    title: "Раскачайте пружину",
    category: "Колебания",
    lesson: 6,
    description:
      "Меняйте частоту внешней силы и потери. Наблюдайте переходный процесс и отставание движения от силы.",
    formula: String.raw`m\ddot x+c\dot x+kx=F_0\cos\Omega t`,
    limits:
      "m = 1 кг, k = 4 Н/м, F₀ = 0,4 Н, начальные x = v = 0. Линейное вязкое трение, ζ = c/(2√(mk)) < 1. Использовано точное решение с переходным процессом.",
    question:
      "При частоте внешней силы Ω = ω₀ и ненулевом вязком трении амплитуда растёт без ограничения?",
    choices: [
      "Нет, потери ограничивают отклик",
      "Да, при резонансе всегда бесконечность",
    ],
    correct: 0,
    explanation:
      "В установившемся режиме средняя мощность внешней силы компенсирует потери. Максимум амплитуды смещения при ζ < 1/√2 лежит ниже собственной частоты.",
    controls: [
      knob("ratio", "Ω / ω₀", 0.3, 2, 0.01, 1),
      knob("damping", "Затухание ζ", 0.05, 0.8, 0.01, 0.12),
    ],
  },
  {
    id: "coherence",
    title: "Почему исчезают полосы",
    category: "Оптика",
    lesson: 9,
    description:
      "Две щели остаются открытыми. Уменьшайте взаимную когерентность и сравнивайте контраст картины.",
    formula: String.raw`\frac I{4I_s}=\frac{1+\gamma\cos\Delta\varphi}{2},\quad\Delta\varphi\approx\frac{2\pi dy}{\lambda L}`,
    limits:
      "Одинаковые интенсивности Iₛ и поляризации двух источников. γ — модуль степени взаимной когерентности, постоянная разность начальных фаз равна нулю. Дальнее поле, малые углы, L = 2 м. Дифракционная огибающая щелей не учитывается; волновые фронты нарисованы схематически.",
    question: "При γ = 0 и двух открытых щелях свет на экране исчезнет?",
    choices: [
      "Да, интерференция погасит свет",
      "Нет, останется сумма интенсивностей",
    ],
    correct: 1,
    explanation:
      "Исчезает средний интерференционный член. У одинаково поляризованных пучков равной интенсивности видность равна γ. Средняя по периоду полос интенсивность равна сумме интенсивностей пучков.",
    controls: [
      knob("wavelength", "Длина волны", 400, 700, 10, 550, "нм"),
      knob("separation", "Расстояние между щелями", 0.1, 1, 0.05, 0.3, "мм"),
      knob("coherence", "Когерентность γ", 0, 1, 0.05, 1),
    ],
  },
  {
    id: "polarizers",
    title: "Третий поляризатор",
    category: "Оптика",
    lesson: 12,
    description:
      "Вставьте повёрнутый фильтр между скрещёнными поляризаторами. Посмотрите, откуда появляется свет.",
    formula: String.raw`\frac I{I_0}=\frac12\cos^2\alpha\cos^2(\beta-\alpha)`,
    limits:
      "Идеальные линейные поляризаторы. На входе неполяризованный свет; первый пропускает половину интенсивности. Формула относится к трём фильтрам. Нет поглощения сверх идеальной проекции.",
    question:
      "На идеальные скрещённые поляризаторы падает неполяризованный свет. Между ними добавили третий под 45°. Свет пройдёт?",
    choices: [
      "Да, I / I₀ = 1/8",
      "Нет, дополнительный фильтр только затемняет",
    ],
    correct: 0,
    explanation:
      "После первого фильтра остаётся I₀/2. Две следующие проекции под 45° дают ещё по множителю 1/2: на выходе I₀/8.",
    controls: [
      knob("middle", "Средний угол α", 0, 180, 1, 45, "°"),
      knob("analyzer", "Последний угол β", 0, 180, 1, 90, "°"),
    ],
  },
  {
    id: "superposition",
    title: "Два состояния в одной яме",
    category: "Квантовая физика",
    lesson: 14,
    description:
      "Составьте суперпозицию состояний n = 1 и n = 2. Меняйте относительную фазу и наблюдайте, как меняется плотность вероятности.",
    formula: String.raw`\psi=a\phi_1e^{-iE_1t/\hbar}+be^{i\delta}\phi_2e^{-iE_2t/\hbar}`,
    limits:
      "Бесконечная одномерная яма 0 < x < 1, ℏ = m = 1. a = √(1−p), b = √p. Высота — плотность вероятности; график не является траекторией частицы.",
    question:
      "В чистом состоянии n = 1 плотность вероятности меняется со временем?",
    choices: ["Да, вместе с фазой ψ", "Нет, меняется только общая фаза"],
    correct: 1,
    explanation:
      "Для одного собственного состояния фазовый множитель исчезает в |ψ|². В когерентной суперпозиции состояний с разными энергиями интерференционный член зависит от времени.",
    controls: [
      knob("weight", "Вероятность состояния n = 2", 0, 1, 0.05, 0.5),
      knob("phase", "Начальная относительная фаза", 0, 360, 5, 0, "°"),
    ],
  },
  {
    id: "selector",
    title: "Селектор скоростей",
    category: "Магнетизм",
    lesson: 1,
    description:
      "Уравновесьте электрическую и магнитную силы. Проверьте, какие частицы проходят прямо.",
    formula: String.raw`\mathbf F=q(\mathbf E+\mathbf v\times\mathbf B),\qquad v_{\rm straight}=E/B\quad(B>0)`,
    limits:
      "Безразмерные единицы, m = 1. E направлено вверх, B — к наблюдателю; начальная скорость горизонтальна вправо. Однородные постоянные поля, нерелятивистская частица. При B = 0 прямолинейный полёт возможен только при E = 0. Смена q сохраняет начальную скорость.",
    question: "Частица летит вправо, поле E направлено вверх, B — к наблюдателю. При E = vB зависит ли отклонение от знака заряда?",
    choices: [
      "Нет, обе силы всё равно компенсируются",
      "Да, отрицательная частица отклонится",
    ],
    correct: 0,
    explanation:
      "Обе силы содержат один и тот же множитель q. При E = vB их сумма равна нулю для обоих знаков заряда.",
    controls: [
      knob("electric", "Электрическое поле E", 0, 2, 0.05, 1),
      knob("magnetic", "Магнитное поле B", 0, 2, 0.05, 1),
      knob("velocity", "Начальная скорость", 0.3, 2, 0.05, 1),
      knob("charge", "Знак заряда", -1, 1, 2, 1),
    ],
  },
];
export const workshopById = (id: string) => workshops.find((w) => w.id === id);
export const workshopDefaults = (w: Workshop) =>
  Object.fromEntries(w.controls.map((c) => [c.key, c.value]));
export function workshopParameters(w: Workshop, input: unknown): Knobs {
  const data = input && typeof input === "object" ? (input as Knobs) : {};
  return Object.fromEntries(
    w.controls.map((c) => {
      const v = data[c.key];
      return [
        c.key,
        typeof v === "number" && Number.isFinite(v)
          ? Math.min(
              c.max,
              Math.max(
                c.min,
                c.min + Math.round((v - c.min) / c.step) * c.step,
              ),
            )
          : c.value,
      ];
    }),
  );
}
export function loopPosition(t: number, v: number) {
  const progress = (t * Math.abs(v)) % 3.5;
  const x = v > 0 ? -1.2 + progress : 2.2 - progress;
  // Avoid changing the sign indicator just at a prescribed break point.
  return Math.abs(x - Math.round(x)) < 1e-12 ? Math.round(x) : x;
}
export function inductionAt(x: number, v: number, b: number) {
  const overlap = Math.max(0, Math.min(x + 1, 2) - Math.max(x, 0));
  const slope = x > -1 && x < 0 ? 1 : x > 1 && x < 2 ? -1 : 0;
  return { overlap, flux: 5 * b * overlap, emf: -5 * b * v * slope };
}
export function rlAt(
  initial: number,
  source: boolean,
  r: number,
  l: number,
  t: number,
) {
  const target = source ? 5 / r : 0;
  const elapsed = Math.max(0, t);
  const charge =
    target * elapsed +
    (initial - target) * (l / r) * -Math.expm1((-r * elapsed) / l);
  const current = target + (initial - target) * Math.exp((-r * elapsed) / l);
  return {
    current,
    charge,
    energy: 0.5 * l * current ** 2,
    power: r * current ** 2,
    tau: l / r,
  };
}
export function oscillatorAt(ratio: number, zeta: number, t: number) {
  const w0 = 2,
    w = 2 * ratio,
    alpha = zeta * w0,
    wd = w0 * Math.sqrt(1 - zeta * zeta),
    amplitude = 0.1 / Math.hypot(1 - ratio * ratio, 2 * zeta * ratio),
    phase = Math.atan2(2 * zeta * ratio, 1 - ratio * ratio),
    C = -amplitude * Math.cos(phase),
    D = (-amplitude * w * Math.sin(phase) + alpha * C) / wd;
  const h = C * Math.cos(wd * t) + D * Math.sin(wd * t),
    dh = wd * (-C * Math.sin(wd * t) + D * Math.cos(wd * t));
  const x = amplitude * Math.cos(w * t - phase) + Math.exp(-alpha * t) * h,
    v =
      -amplitude * w * Math.sin(w * t - phase) +
      Math.exp(-alpha * t) * (dh - alpha * h);
  return {
    x,
    v,
    amplitude,
    phase,
    force: 0.4 * Math.cos(w * t),
    energy: 0.5 * v * v + 2 * x * x,
  };
}
export function coherenceAt(
  y: number,
  wavelength: number,
  separation: number,
  gamma: number,
) {
  const period = (wavelength * 1e-9 * 2) / (separation * 1e-3);
  return {
    intensity: 0.5 * (1 + gamma * Math.cos((2 * Math.PI * y) / period)),
    period,
  };
}
export function polarizerAt(
  middle: number,
  analyzer: number,
  inserted: boolean,
) {
  // Keep the sign of each field projection for the animated vector.
  // Amplitudes are relative to the field after the first polarizer.
  const middleField = inserted ? cosPi(middle / 180) : 1;
  const exitField =
    middleField * cosPi((analyzer - (inserted ? middle : 0)) / 180);
  return {
    middleField,
    exitField,
    afterMiddle: 0.5 * middleField ** 2,
    intensity: 0.5 * exitField ** 2,
  };
}
export function superpositionAt(
  x: number,
  p: number,
  phase: number,
  t: number,
) {
  const a = Math.sqrt(1 - p),
    b = Math.sqrt(p),
    delta = (phase * Math.PI) / 180 - 1.5 * Math.PI * Math.PI * t;
  const u = Math.SQRT2 * sinPi(x),
    v = Math.SQRT2 * sinPi(2 * x);
  return {
    density:
      (a * u + b * v * Math.cos(delta)) ** 2 + (b * v * Math.sin(delta)) ** 2,
    mean: 0.5 - (32 * a * b * Math.cos(delta)) / (9 * Math.PI ** 2),
    energy: ((1 + 3 * p) * Math.PI ** 2) / 2,
    delta,
  };
}
export function selectorAt(
  t: number,
  e: number,
  b: number,
  v0: number,
  q: number,
) {
  if (Math.abs(b) < 1e-9)
    return { x: v0 * t, y: 0.5 * q * e * t * t, vx: v0, vy: q * e * t };
  const w = q * b,
    drift = e / b;
  return {
    x: drift * t + ((v0 - drift) * Math.sin(w * t)) / w,
    y: (-2 * (v0 - drift) * Math.sin((w * t) / 2) ** 2) / w,
    vx: drift + (v0 - drift) * Math.cos(w * t),
    vy: -(v0 - drift) * Math.sin(w * t),
  };
}
