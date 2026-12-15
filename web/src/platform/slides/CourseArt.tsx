import { memo } from "react";
import { atomicId, generalId } from "./courses";
import { CoverArt } from "./Visuals";

// Decorative covers; scientific diagrams are confined to the lessons.
export const CourseArt = memo(function CourseArt({ id }: { id: string }) {
  const phase = Array.from(id).reduce((sum, c) => sum + c.charCodeAt(0), 0);
  if (id === generalId)
    return (
      <div className="syllabus-art course-wave" aria-hidden="true">
        <CoverArt />
      </div>
    );
  const atom = id === atomicId;
  const rotation = atom ? 0 : (phase % 42) - 21;
  const colors = atom
    ? ["#ff689a", "#ff9c40", "#abc776"]
    : ["#e580ef", "#a8cd77", "#ffa443"];
  const rx = atom ? 154 : 124 + (phase % 34);
  return (
    <svg
      viewBox="0 0 480 178"
      preserveAspectRatio="xMidYMid slice"
      className="syllabus-art"
      aria-hidden="true"
    >
      <g transform={"translate(240 89) rotate(" + rotation + ")"}>
        <path
          d="M-270 0H270M0 -98V98"
          stroke="#69616a"
          strokeOpacity=".7"
          strokeDasharray="3 5"
        />
        {colors.map((color, i) => {
          const a = Math.PI * [0.82, 1.81, 1.14][i];
          const ry = atom ? 39 : 28 + (phase % 28);
          const x = rx * Math.cos(a),
            y = ry * Math.sin(a);
          return (
            <g key={color} transform={"rotate(" + [-24, 22, 0][i] + ")"}>
              <ellipse
                rx={rx}
                ry={ry}
                fill={color}
                fillOpacity=".022"
                stroke={color}
                strokeOpacity=".83"
                strokeWidth="1.4"
              />
              <circle cx={x} cy={y} r="6.8" fill="#111219" stroke={color} />
              <circle cx={x} cy={y} r="3.5" fill={color} />
            </g>
          );
        })}
        <circle r="13" fill="#ff591a" fillOpacity=".1" stroke="#ff591a" />
        <circle r="6" fill="#ff591a" />
      </g>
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
