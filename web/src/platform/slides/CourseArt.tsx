import { memo, useId } from "react";
import { atomicId, generalId } from "./courses";
import { CoverArt } from "./Visuals";

// Decorative covers; scientific diagrams are confined to the lessons.
export const CourseArt = memo(function CourseArt({ id }: { id: string }) {
  const key = useId().replaceAll(":", "");
  const phase = Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0);
  if (id === generalId)
    return (
      <div className="syllabus-art course-wave" aria-hidden="true">
        <CoverArt />
      </div>
    );
  const atom = id === atomicId;
  const hue = atom ? 251 : [160, 194, 225, 279, 320, 26][phase % 6];
  const count = atom ? 28 : 20;
  return (
    <svg
      viewBox="0 0 480 178"
      preserveAspectRatio="xMidYMid slice"
      className="syllabus-art"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={key + "ink"} x2="95%" y2="35%">
          <stop stopColor={"hsl(" + hue + " 90% 80%)"} />
          <stop offset="1" stopColor={"hsl(" + (hue - 56) + " 76% 75%)"} />
        </linearGradient>
        <linearGradient id={key + "base"} x2=".95" y2=".6">
          <stop stopColor={"hsl(" + hue + " 28% 22%)"} />
          <stop offset="1" stopColor={"hsl(" + (hue - 32) + " 30% 13%)"} />
        </linearGradient>
      </defs>
      <rect width="480" height="178" fill={"url(#" + key + "base)"} />
      <g fill="none" stroke={"url(#" + key + "ink)"} strokeWidth="1.15">
        {Array.from({ length: count }, (_, i) => (
          <ellipse
            key={i}
            cx="240"
            cy="89"
            rx={atom ? 176 : 160 + i * 2}
            ry={atom ? 48 + i * 0.4 : 20 + i * 2}
            opacity={0.29 + (i / count) * 0.49}
            transform={
              "rotate(" +
              ((atom ? -21 : (phase % 28) - 14) + i * (atom ? 1.55 : 0.72)) +
              " 240 89)"
            }
          />
        ))}
      </g>
      {atom && (
        <g>
          <circle cx="240" cy="89" r="13" fill="#9482ff" opacity=".18" />
          <circle cx="240" cy="89" r="6.4" fill="#d2c8ff" />
          <circle cx="76" cy="152" r="4" fill="#d9cbff" />
          <circle cx="405" cy="28" r="4" fill="#96ebdf" />
        </g>
      )}
    </svg>
  );
});
export function quantity(n: number, forms: [string, string, string]) {
  const i = n % 100;
  return (
    n +
    " " +
    forms[
      i >= 11 && i <= 14
        ? 2
        : n % 10 === 1
          ? 0
          : n % 10 >= 2 && n % 10 <= 4
            ? 1
            : 2
    ]
  );
}
export const lectureCount = (n: number) =>
  quantity(n, ["лекция", "лекции", "лекций"]);
export const testCount = (n: number) =>
  quantity(n, ["тест", "теста", "тестов"]);
export const experimentCount = (n: number) =>
  quantity(n, ["опыт", "опыта", "опытов"]);
export const questionCount = (n: number) =>
  quantity(n, ["вопрос", "вопроса", "вопросов"]);
export const slideCount = (n: number) =>
  quantity(n, ["слайд", "слайда", "слайдов"]);
