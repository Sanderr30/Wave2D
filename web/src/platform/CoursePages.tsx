import type { ReactNode } from "react";
import { sourceFigures } from "./sourceRefinements";
import { SourceFigure } from "./SourceFigure";
import { course } from "./course";
import { syllabus, sourceHref } from "./syllabus";
import { Mark } from "./Mark";
import { builtInDeck } from "./slides/templates";
import { type Version, type Meta, validId } from "./slides/deck";
import {
  atomicId,
  generalId,
  catalog,
  courseHref,
  fromCourse,
  itemKey,
  lectureTests,
} from "./slides/courses";
import { CourseArt, slideCount } from "./slides/CourseArt";
import { MaterialList } from "./slides/MaterialList";
import { useProgram, usePublic } from "./slides/publicData";
import { slideLabel } from "./slides/SlidePicker";

function PlanTests({
  courseId,
  lecture,
  version,
}: {
  courseId?: string;
  lecture: string;
  version?: Version;
}) {
  const { program, error } = useProgram(courseId);
  const needsDecks = program?.items
    .find((i) => itemKey(i) === lecture)
    ?.tests?.some((k) => k.startsWith("deck/"));
  const { data: decks, error: deckError } = usePublic<Meta[]>(
    needsDecks ? "public" : undefined,
  );
  const library = new Map(catalog(decks ?? []).map((r) => [itemKey(r), r]));
  const tests = lectureTests(program, lecture, library);
  if (version?.questions && version.deck.kind !== "test") {
    tests.push({
      kind: "deck",
      id: version.id,
      title: "Вопросы из лекции",
      count: version.questions,
      description: "",
      available: true,
    });
  }
  const failed = (needsDecks && deckError) || (error && !program);
  if (!tests.length && !failed) return null;
  return (
    <section className="plan-tests">
      <h2>{tests.length === 1 ? "Тест к лекции" : "Тесты к лекции"}</h2>
      {tests.length > 0 && (
        <MaterialList items={tests} tests from={courseId} lecture={lecture} />
      )}
      {failed && (
        <p className="catalog-warning" role="status">
          Не удалось загрузить тесты курса.
        </p>
      )}
    </section>
  );
}

function Plan({
  title,
  description,
  outline,
  total,
  start,
  actions,
  courseId,
  lecture,
  version,
  number,
}: {
  title: string;
  description?: string;
  outline: string[];
  total: number;
  start: string;
  actions?: ReactNode;
  courseId?: string;
  lecture: string;
  version?: Version;
  number?: number;
}) {
  return (
    <article className="lecture-plan">
      <div className="course-trail">
        <a href={courseId ? courseHref(courseId) : "#course"}>
          <Mark name="chevron" />
          {courseId ? "К программе" : "К курсам"}
        </a>
      </div>
      <div className="lecture-intro">
        <div>
          <p>
            {number ? "Лекция " + number + " · " : ""}
            {slideCount(total)}
          </p>
          <h1>{title}</h1>
          {description && <p className="lecture-description">{description}</p>}
          <a className="button primary launch-lecture" href={start}>
            <Mark name="play" />
            Запустить
          </a>
        </div>
        <CourseArt id={courseId ?? title} />
      </div>
      <div className="plan-content">
        <section className="outline">
          <h2>План лекции</h2>
          <ol>
            {outline.map((line, i) => (
              <li key={i}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {line}
              </li>
            ))}
          </ol>
        </section>
        <PlanTests courseId={courseId} lecture={lecture} version={version} />
      </div>
      {actions && <div className="plan-actions">{actions}</div>}
    </article>
  );
}

export function LecturePlan({
  id,
  atomic = false,
  actions,
}: {
  id: number;
  atomic?: boolean;
  actions?: ReactNode;
}) {
  const source = syllabus.find((s) => s.id === id);
  const lesson = course.find((s) => s.id === id);
  const key = atomic ? "atomic-" + id : String(id);
  const deck = builtInDeck(key);
  if (!source || !lesson || !deck) return <Missing />;
  const from = fromCourse();
  const context = from ? "?course=" + from : "";
  return (
    <Plan
      title={deck.title}
      number={!from || from === atomicId || from === generalId ? id : undefined}
      total={deck.slides.length}
      start={"#show/" + key + "/0" + context}
      courseId={from ?? (atomic ? atomicId : generalId)}
      lecture={"lecture/" + key}
      description={atomic ? undefined : lesson.summary}
      outline={atomic ? source.outline : lesson.sections.map((s) => s.title)}
      actions={
        atomic ? undefined : (
          <>
            <a
              href={
                "#lecture/" + id + "?read=1" + (from ? "&course=" + from : "")
              }
            >
              <Mark name="book" />
              Конспект
            </a>
            {actions}
          </>
        )
      }
    />
  );
}
function Missing() {
  return (
    <div className="empty-state">
      <h1>Лекция не найдена</h1>
      <a href="#course">К курсам</a>
    </div>
  );
}
export function PublishedPlan({ id }: { id: string }) {
  const { data: v, error } = usePublic<Version>(
    validId.test(id) ? "public/" + id : undefined,
  );
  if (error || !validId.test(id)) return <Missing />;
  if (!v) return <p role="status">Загрузка лекции…</p>;
  const from = fromCourse();
  const outline = v.deck.slides
    .filter((s) => s.kind !== "cover")
    .map(slideLabel);
  return (
    <Plan
      title={v.deck.title}
      outline={outline.length ? outline : [v.deck.title]}
      total={v.count}
      start={"#deck/" + id + (from ? "?course=" + from : "")}
      courseId={from}
      lecture={"deck/" + id}
      version={v}
    />
  );
}
const references = [
  [
    "Кванты и тепловое излучение",
    "https://openstax.org/books/university-physics-volume-3/pages/6-1-blackbody-radiation",
  ],
  [
    "Фотоэффект",
    "https://openstax.org/books/university-physics-volume-3/pages/6-2-photoelectric-effect",
  ],
  [
    "Комптоновское рассеяние",
    "https://openstax.org/books/university-physics-volume-3/pages/6-3-the-compton-effect",
  ],
  [
    "Волны де Бройля",
    "https://openstax.org/books/university-physics-volume-3/pages/6-5-de-broglies-matter-waves",
  ],
  [
    "Спин электрона",
    "https://openstax.org/books/university-physics-volume-3/pages/8-3-electron-spin",
  ],
  [
    "Измерения кубита",
    "https://quantum.cloud.ibm.com/learning/en/modules/quantum-mechanics/superposition-with-qiskit",
  ],
  [
    "Корреляции пары кубитов",
    "https://quantum.cloud.ibm.com/learning/en/courses/basics-of-quantum-information/entanglement-in-action/chsh-game",
  ],
  [
    "Квантовая телепортация",
    "https://quantum.cloud.ibm.com/learning/en/courses/basics-of-quantum-information/entanglement-in-action/quantum-teleportation",
  ],
  [
    "Потенциал Морзе",
    "https://chem.libretexts.org/Bookshelves/Physical_and_Theoretical_Chemistry_Textbook_Maps/Quantum_Mechanics__in_Chemistry_%28Simons_and_Nichols%29/03%3A_Nuclear_Motion/3.07%3A_The_Morse_Oscillator",
  ],
  [
    "Молекулярные спектры",
    "https://openstax.org/books/university-physics-volume-3/pages/9-2-molecular-spectra",
  ],
  [
    "Квантовая статистика",
    "https://phys.libretexts.org/Bookshelves/Thermodynamics_and_Statistical_Mechanics/Essential_Graduate_Physics_-_Statistical_Mechanics_%28Likharev%29/02%3A_Principles_of_Physical_Statistics/2.08%3A_Systems_of_independent_particles",
  ],
  [
    "Зонная теория",
    "https://openstax.org/books/university-physics-volume-3/pages/9-5-band-theory-of-solids",
  ],
  [
    "Легирование",
    "https://openstax.org/books/university-physics-volume-3/pages/9-6-semiconductors-and-doping",
  ],
  [
    "Полупроводниковые приборы",
    "https://openstax.org/books/university-physics-volume-3/pages/9-7-semiconductor-devices",
  ],
];
export function Credits() {
  const figures = [
    ...Object.values(sourceFigures).flat(),
    { lecture: 12, page: 16, caption: "Подготовка состояний Белла" },
    {
      lecture: 16,
      page: 6,
      caption: "Диффузия, пространственный заряд и поле p–n-перехода",
      note: "На нижнем графике положительное направление оси φ — вниз. Потенциал растёт от p к n, а поле Eₓ = −dφ/dx направлено от n к p.",
    },
  ];
  return (
    <>
      <h1>Источники и авторство</h1>
      <section className="credits-block">
        <h2>Атомная физика</h2>
        <p>
          Порядок тем взят из 16 лекций, предоставленных командой проекта.
          Веб-версии сокращены и дополнены опытами. Сведения об авторстве
          исходных материалов указаны в комплекте не полностью.
        </p>
        <div className="source-register">
          {syllabus.map((s) => (
            <a key={s.id} href={sourceHref(s.id)}>
              <span>{String(s.id).padStart(2, "0")}</span>
              {s.title}
              <small>{s.pages} стр. · PDF</small>
            </a>
          ))}
        </div>
      </section>
      <section className="credits-block">
        <h2>Иллюстрации из лекций</h2>
        {figures.map((f) => (
          <SourceFigure key={f.lecture + "-" + f.page} {...f} />
        ))}
      </section>
      <section className="credits-block">
        <h2>Литература</h2>
        <p>
          Конспект курса физики ИТМО, OpenStax University Physics, IBM Quantum
          Learning и LibreTexts.
        </p>
        <div className="reference-sources">
          {references.map(([label, href]) => (
            <a key={href} href={href} target="_blank" rel="noreferrer">
              {label} ↗
            </a>
          ))}
        </div>
      </section>
      <section className="credits-block">
        <h2>Wave2D</h2>
        <p>
          Команда проекта разработала редактор, сценарии показа, симуляции,
          задания и проверки расчётов.
        </p>
      </section>
    </>
  );
}
