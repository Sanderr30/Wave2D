import { PhysicsDrawing, type DrawingKind } from "./PhysicsDrawing";
import { useSceneClock } from "./useSceneClock";
export const sectionVisuals: Record<number, DrawingKind[]> = {
  1: ["selector", "magnetic", "selector", "magnetic", "selector"],
  2: ["flux", "gauss", "magnetic", "flux", "gauss"],
  3: ["ampere", "flux", "induction", "ampere", "induction"],
  4: ["rl", "rl", "magnetization", "rl", "magnetization"],
  5: ["spring", "spring", "spring", "spring", "spring"],
  6: ["phasors", "resonance", "resonance", "resonance", "resonance"],
  7: ["wave", "wave", "wave", "wave", "wave", "wave"],
  8: ["wave", "standing", "packet", "wave", "standing"],
  9: ["coherence", "coherence", "coherence", "coherence", "coherence"],
  10: ["coherence", "coherence", "rings", "coherence", "rings"],
  11: [
    "diffraction",
    "diffraction",
    "diffraction",
    "diffraction",
    "diffraction",
  ],
  12: ["diffraction", "polarizers", "polarizers", "diffraction", "polarizers"],
  13: ["scattering", "levels", "levels", "levels", "levels"],
  14: [
    "density",
    "packet",
    "superposition",
    "density",
    "superposition",
    "superposition",
  ],
  15: [
    "tunnel",
    "tunnel",
    "tunnel",
    "quantum-oscillator",
    "tunnel",
    "diffraction",
    "quantum-oscillator",
  ],
  16: ["orbital", "orbital", "levels", "orbital", "levels", "hybrid"],
};
for (const [id, kinds] of Object.entries({
  7: ["wave"],
  8: ["packet"],
  12: ["polarizers"],
  13: ["levels"],
  14: ["superposition", "density"],
  15: ["tunnel"],
  16: ["orbital"],
}))
  sectionVisuals[Number(id)].push(...(kinds as DrawingKind[]));
export const visualFor = (lesson: number, section = 0): DrawingKind =>
  sectionVisuals[lesson]?.[section] ?? sectionVisuals[lesson]?.[0] ?? "wave";
export const figureCaptions: Record<DrawingKind, string> = {
  gauss:
    "Входящий и выходящий потоки компенсируются. Нулевой поток через замкнутую поверхность не означает отсутствие поля.",
  phasors:
    "Два колебания одной частоты складываются как проекции векторов. Разность фаз определяет результирующую амплитуду.",
  "quantum-oscillator":
    "Основное состояние имеет ненулевую энергию. Плотность простирается за классические точки поворота и не меняется со временем.",
  magnetic:
    "Стрелки показывают направление магнитного поля вокруг прямого провода.",
  flux: "Поток определяется проекцией площади на плоскость, перпендикулярную B.",
  ampere:
    "Поле действует на противоположные стороны рамки и создаёт вращающий момент.",
  magnetization:
    "Схема магнитных моментов. Их суммарный вклад описывает намагниченность M.",
  induction:
    "Смотрите на площадь внутри поля: ЭДС появляется только при изменении потока.",
  rl: "Ток нарастает постепенно. Катушка запасает энергию магнитного поля.",
  spring:
    "Груз движется около равновесия; сила пружины направлена против смещения.",
  resonance:
    "Внешняя сила и смещение могут не совпадать по фазе. Первые колебания отличаются от установившихся.",
  wave: "Поля поперечны распространению. Амплитуды E и B показаны в разных масштабах.",
  standing: "В узлах встречные волны взаимно компенсируются в каждый момент.",
  packet: "Локализованный импульс содержит набор пространственных частот.",
  coherence:
    "Полосы — распределение средней интенсивности. Дуги показывают распространение волн схематически.",
  rings: "В отражённом свете при контакте линзы и пластинки центр тёмный.",
  diffraction:
    "Изменение фазы вклада разных точек щели создаёт максимумы и минимумы.",
  polarizers:
    "Последовательные проекции поля меняют интенсивность света после каждого фильтра.",
  levels:
    "Линии — разрешённые энергии. Стрелка перехода не изображает движение электрона.",
  scattering:
    "Схема кулоновского рассеяния. Это качественный рисунок; точные траектории доступны в интерактивной сцене.",
  density:
    "Плотность определяет вероятности интервалов. Пунктир — плотность основного состояния.",
  superposition:
    "Плотности собственных состояний стационарны; интерференция разных энергий зависит от времени.",
  selector:
    "При E = vB электрическая и магнитная силы компенсируются для обоих знаков заряда.",
  threshold:"При E = V₀ волновая функция внутри барьера линейна по координате. Стрелки показывают направления потоков.",
  tunnel:
    "Высота прямоугольника — потенциальная энергия. Стрелки обозначают потоки, их длины условны.",
  orbital:
    "Две области — сечение 2p-орбитали. Знак волновой функции не является знаком заряда.",
  hybrid:
    "Четыре направления показаны в проекции. Схема объясняет геометрию, а не процесс химической реакции.",
};
const staticKinds: DrawingKind[] = [
  "gauss",
  "quantum-oscillator",
  "rings",
  "diffraction",
  "scattering",
  "tunnel",
  "threshold",
  "orbital",
  "hybrid",
  "polarizers",
];
export function LessonFigure({
  kind,
  compact = false,
}: {
  kind: DrawingKind;
  compact?: boolean;
}) {
  const clock = useSceneClock(!staticKinds.includes(kind));
  return (
    <div
      ref={clock.root}
      className={`lesson-figure ${compact ? "figure-compact" : ""}`}
    >
      <PhysicsDrawing kind={kind} t={clock.time} label={figureCaptions[kind]} />
      <div className="figure-caption">
        <p>{figureCaptions[kind]}</p>
        {!staticKinds.includes(kind) && (
          <button
            className="button"
            aria-label={
              clock.running ? "Остановить иллюстрацию" : "Оживить иллюстрацию"
            }
            onClick={() => clock.setRunning((v) => !v)}
          >
            {clock.running ? "Пауза" : "Оживить"}
          </button>
        )}
      </div>
    </div>
  );
}
