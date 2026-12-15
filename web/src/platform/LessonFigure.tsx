import { PhysicsDrawing, type DrawingKind } from "./PhysicsDrawing";
import { useSceneClock } from "./useSceneClock";
export const sectionVisuals: Record<number, DrawingKind[]> = {
  1: ["selector", "magnetic", "cyclotron", "cyclotron", "cyclotron"],
  2: ["flux", "gauss", "solenoid", "flux", "gauss"],
  3: ["ampere", "flux", "induction", "ampere", "induction"],
  4: ["rl", "rl", "magnetization", "rl", "magnetization"],
  5: ["spring", "spring", "spring", "spring", "spring"],
  6: ["phasors", "damping", "resonance", "resonance", "resonance"],
  7: ["wave", "wave", "wave", "refraction", "wave", "refraction"],
  8: ["mechanical", "standing", "packet", "mechanical", "standing"],
  9: ["coherence", "coherence", "coherence", "coherence", "coherence"],
  10: ["coherence", "film", "rings", "coherence", "rings"],
  11: [
    "diffraction",
    "diffraction",
    "diffraction",
    "diffraction",
    "diffraction",
  ],
  12: ["grating", "polarizers", "polarizers", "grating", "polarizers"],
  13: ["scattering", "levels", "franck", "levels", "levels"],
  14: [
    "density",
    "uncertainty",
    "superposition",
    "density",
    "phase-shift",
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
  16: ["orbital", "shells", "zeeman", "orbital", "shells", "hybrid"],
};
for (const [id, kinds] of Object.entries({
  7: ["wave"],
  8: ["packet"],
  12: ["quarter-wave"],
  13: ["franck"],
  14: ["superposition", "density"],
  15: ["tunnel"],
  16: ["radial"],
}))
  sectionVisuals[Number(id)].push(...(kinds as DrawingKind[]));
export const visualFor = (lesson: number, section = 0): DrawingKind =>
  sectionVisuals[lesson]?.[section] ?? sectionVisuals[lesson]?.[0] ?? "wave";
export const figureCaptions: Record<DrawingKind, string> = {
  cyclotron:
    "Вид вдоль оси поля. Магнитная сила направлена к центру окружности. Вдоль поля скорость постоянна.",
  damping:
    "Свободное движение из одного положения без начальной скорости. При критическом затухании возврат без колебаний самый быстрый.",
  mechanical:
    "Отмеченная точка струны колеблется поперёк направления бега волны.",
  "quarter-wave":
    "Пластинка компенсирует сдвиг фаз на π/2. Линейно поляризованный свет теперь можно полностью погасить анализатором.",
  franck:
    "Схема для паров ртути. После возбуждения атома у электрона может не хватить энергии для преодоления задерживающего поля.",
  shells:
    "Полностью заполненная оболочка n = 2. В каждой ячейке два электрона с противоположными проекциями спина.",
  zeeman:
    "Орбитальное расщепление в магнитном поле без учёта спина. Сдвиги показаны в увеличенном масштабе.",
  radial:
    "Состояние 1s водорода. Для сравнения формы каждую кривую разделили на её собственный максимум.",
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
  packet:
    "Пунктир показывает огибающую. Сверху пакет переносится целиком. Снизу он расширяется, гребни смещаются относительно огибающей.",
  uncertainty:
    "Начальные гауссовы состояния без квадратичной фазы. Чем уже распределение координаты, тем шире распределение импульса.",
  "phase-shift":
    "При t = 0 плотности совпадают. Фазовый множитель exp(2ix) добавляет второму пакету импульс 2 при ℏ = m = 1.",
  grating:
    "Шесть щелей. Пунктир показывает огибающую одной щели. При d = 3a порядки ±3 попадают в её первые минимумы.",
  doppler:
    "При удалении со скоростью 0,6c наблюдатель регистрирует половину исходной частоты. Длина волны удваивается.",
  solenoid:
    "Поле на оси конечной катушки. Пунктир показывает приближение для очень длинного соленоида с тем же числом витков на метр.",
  toroid:
    "Между радиусами a и b линии поля замкнуты. Каждый круговой контур внутри обмотки охватывает один и тот же ток NI.",
  refraction:
    "Плоская волна идёт из воздуха в стекло. Расстояние между соседними фронтами измеряют вдоль луча.",
  film: "Показаны два первых отражения от плёнки в воздухе. При отражении от верхней границы электрическое поле меняет знак.",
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
  threshold:
    "При E = V₀ волновая функция внутри барьера линейна по координате. Стрелки показывают направления потоков.",
  tunnel:
    "Высота прямоугольника — потенциальная энергия. Стрелки обозначают потоки, их длины условны.",
  orbital:
    "Две области — сечение 2p-орбитали. Знак волновой функции не является знаком заряда.",
  hybrid:
    "Четыре направления показаны в проекции. Схема объясняет геометрию, а не процесс химической реакции.",
};
const staticKinds: DrawingKind[] = [
  "doppler",
  "solenoid",
  "toroid",
  "grating",
  "refraction",
  "film",
  "damping",
  "quarter-wave",
  "franck",
  "zeeman",
  "shells",
  "radial",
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
