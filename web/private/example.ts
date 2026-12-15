import { blankSlide, type Deck } from "../src/platform/slides/deck";
export function exampleDeck(): Deck {
  const title = "Гармонические колебания";
  return {
    title,
    slides: [
      {
        ...blankSlide("cover"),
        title,
        text: "Груз на пружине. От чего зависит период?",
      },
      {
        ...blankSlide("text"),
        title: "Период колебаний",
        text: "Для малых колебаний без трения период зависит от массы груза и жёсткости пружины. Амплитуда в формулу не входит.",
        formula: "T = 2\\pi\\sqrt{\\frac{m}{k}}",
      },
      {
        ...blankSlide("experiment"),
        title: "Масса и период",
        text: "Увеличьте массу с 1 до 4 кг. Сравните периоды при нулевом затухании.",
      },
      {
        ...blankSlide("question"),
        title: "Как изменится период, если увеличить массу в четыре раза?",
        text: "Жёсткость пружины постоянна. Трения нет.",
        options: [
          "Удвоится",
          "Увеличится в четыре раза",
          "Не изменится",
          "Уменьшится вдвое",
        ],
        correct: 0,
        explanation:
          "Период пропорционален квадратному корню из массы. Корень из четырёх равен двум.",
      },
    ],
  };
}
