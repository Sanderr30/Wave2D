import { quizzes, type QuizQuestion } from "./quizData";
import type { WorkshopId } from "./workshops";

export type Investigation = QuizQuestion & {
  knob: string;
  targets: [number, number];
  fixed: Record<string, number>;
  time: number;
  reading: string;
};

export const investigations: Record<WorkshopId, Investigation[]> = {
  polarizers: [
    {
      id: "measure-filter",
      knob: "middle",
      targets: [0, 45],
      fixed: { analyzer: 90 },
      time: 0,
      reading: "Выход",
      prompt:
        "Поверните средний фильтр с 0° на 45°. Сколько света проходит в каждом случае?",
      options: ["0 и 0,125 I₀", "0,125 I₀ и 0", "0,25 I₀ в обоих случаях"],
      correct: 0,
      explanation:
        "При 0° средний фильтр совпадает с первым, а последний гасит свет. При 45° каждая из двух следующих проекций пропускает половину света, вышедшего из предыдущего фильтра.",
    },
    {
      id: "measure-symmetry",
      knob: "middle",
      targets: [30, 60],
      fixed: { analyzer: 90 },
      time: 0,
      reading: "Выход",
      prompt:
        "Сравните прошедший свет при 30° и 60° среднего фильтра. В каком опыте на выходе светлее?",
      options: ["При 30°", "При 60°", "Интенсивности равны"],
      correct: 2,
      explanation:
        "Углы между соседними фильтрами равны 30° и 60° в обоих опытах. При смене среднего угла множители закона Малюса меняются местами.",
    },
  ],
  coherence: [
    {
      id: "measure-spacing",
      knob: "separation",
      targets: [0.2, 0.4],
      fixed: { wavelength: 550, coherence: 1 },
      time: 0,
      reading: "Период полос",
      prompt:
        "Увеличьте расстояние между щелями с 0,2 до 0,4 мм. Что станет с расстоянием между соседними светлыми полосами?",
      options: ["Уменьшится вдвое", "Увеличится вдвое", "Останется прежним"],
      correct: 0,
      explanation:
        "В дальнем поле период полос равен λL/d. Удвоение расстояния d вдвое уменьшает период.",
    },
    {
      id: "measure-contrast",
      knob: "coherence",
      targets: [1, 0.5],
      fixed: { wavelength: 550, separation: 0.3 },
      time: 0,
      reading: "Видность",
      prompt:
        "Уменьшите когерентность с 1 до 0,5. Сравните видность и шаг полос. Что меняется?",
      options: ["Только шаг", "Только видность", "И шаг, и видность"],
      correct: 1,
      explanation:
        "Видность падает вдвое. Геометрия, длина волны и разность фаз в каждой точке экрана остались прежними, поэтому шаг не изменился.",
    },
  ],
  induction: [
    {
      id: "measure-emf",
      knob: "b",
      targets: [0.3, 0.6],
      fixed: { speed: 0.5, direction: 1 },
      time: 1.4,
      reading: "ЭДС",
      prompt:
        "Рамка входит в поле. Увеличьте магнитную индукцию с 0,3 до 0,6 Тл при той же скорости. Что происходит с ЭДС?",
      options: [
        "Модуль удваивается, знак прежний",
        "Модуль прежний, знак меняется",
        "Модуль уменьшается вдвое",
      ],
      correct: 0,
      explanation:
        "На входе меняется площадь внутри поля. Модуль ЭДС пропорционален B при фиксированной скорости и той же геометрии.",
    },
  ],
  rl: [
    {
      id: "measure-current",
      knob: "l",
      targets: [0.5, 1],
      fixed: { r: 20 },
      time: 1,
      reading: "Ток",
      prompt:
        "Сравните ток через 0,05 с после замыкания цепи для 0,5 и 1 Гн. В какой цепи ток успел вырасти сильнее?",
      options: ["В цепи с 1 Гн", "В цепи с 0,5 Гн", "Ток одинаков"],
      correct: 1,
      explanation:
        "При большем L растёт время установления L/R. Через одинаковое время ток ближе к своему пределу у катушки с меньшей L.",
    },
  ],
  resonance: [
    {
      id: "measure-resonance",
      knob: "damping",
      targets: [0.1, 0.2],
      fixed: { ratio: 1 },
      time: 3,
      reading: "Установившаяся амплитуда",
      prompt:
        "Удвойте затухание при частоте силы Ω = ω₀. Как изменится установившаяся амплитуда?",
      options: ["Удвоится", "Не изменится", "Уменьшится вдвое"],
      correct: 2,
      explanation:
        "При Ω = ω₀ упругий и инерционный вклады в знаменатель амплитуды компенсируются. Амплитуда обратно пропорциональна коэффициенту вязкого трения.",
    },
  ],
  superposition: [
    {
      id: "measure-phase",
      knob: "phase",
      targets: [0, 180],
      fixed: { weight: 0.5 },
      time: 0,
      reading: "Среднее положение",
      prompt:
        "В суперпозиции состояний n = 1 и n = 2 с равными весами измените относительную фазу с 0° на 180°. Куда смещается среднее положение при t = 0?",
      options: [
        "От левой половины к правой",
        "От правой половины к левой",
        "Остаётся в центре",
      ],
      correct: 0,
      explanation:
        "Смена относительной фазы на π меняет знак интерференционного члена. Профиль отражается относительно середины ямы.",
    },
  ],
  selector: [
    {
      id: "measure-selector",
      knob: "velocity",
      targets: [1, 2],
      fixed: { electric: 1, magnetic: 0.5, charge: 1 },
      time: 2,
      reading: "y",
      prompt:
        "При E = 1 и B = 0,5 сравните высоту положительного заряда спустя две единицы времени. С какой скоростью он летит прямо?",
      options: ["v = 1", "v = 2", "При обеих скоростях"],
      correct: 1,
      explanation:
        "Прямой полёт получается при E = vB. Тогда электрическая и магнитная силы компенсируются.",
    },
  ],
};

// Keep the public API compatible with rooms created by older clients.
export const classroomQuizzes = quizzes.map((quiz) => ({
  ...quiz,
  questions: [
    ...(investigations[quiz.id as WorkshopId] ?? []),
    ...quiz.questions,
  ],
}));
