import { PresentationLaunch } from "./LecturePoll";
import { sourceFigures } from "./sourceRefinements";
import { SourceFigure } from "./SourceFigure";
import { course } from "./course";
import { modules, syllabus, sourceHref } from "./syllabus";
import { CourseIndex } from "./slides/CourseIndex";

export function Home() {
  return (
    <>
      <header className="course-home-header">
        <h1>Интерактивная физика</h1>
        <p className="page-description">
          Лекции, симуляции и задания по оптике и атомной физике.
        </p>
      </header>
      <div className="course-home-grid">
        <section className="course-home-program">
          <h2>
            <a href="#program">
              Программа курса <span aria-hidden="true">↗</span>
            </a>
          </h2>
          <ol>
            {modules.map((module, index) => (
              <li key={module.title}>
                <a href={`#program?module=${index + 1}`}>
                  <span>{module.title}</span>
                  <span className="course-module-arrow" aria-hidden="true">
                    →
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>
        <nav className="course-home-tools" aria-label="Работа с курсом">
          <a href="#reference">
            <strong>ИИ-справочник</strong>
            <span>Поиск по лекциям и вопросы ИИ-помощнику</span>
          </a>
          <a href="#sandbox">
            <strong>Песочницы</strong>
            <span>Запустите опыт и измените его параметры</span>
          </a>
          <a href="#presentations">
            <strong>Режим показа</strong>
            <span>Выберите лекцию для показа в аудитории</span>
          </a>
          <a href="#practice">
            <strong>Самопроверка</strong>
            <span>Вопросы по опытам с разбором ответов</span>
          </a>
        </nav>
      </div>
    </>
  );
}
export function Program({
  completed,
  selectedModule,
}: {
  completed: number[];
  selectedModule: number;
}) {
  const showAll = !modules[selectedModule - 1];
  return (
    <CourseIndex skip={!showAll}>
      <h1>{showAll ? "Атомная физика" : modules[selectedModule - 1].title}</h1>
      <p className="page-description">
        Порядок тем из лекций вашего курса. Откройте материал занятия или
        перейдите к связанному интерактивному разбору.
      </p>
      <nav className="roadmap-legend" aria-label="Обозначения программы">
        {!showAll && <a href="#program">Показать всю программу</a>}
        <span>
          <i className="ready-dot" /> Есть интерактивный разбор
        </span>
        <span>
          <i /> Пока только план занятия
        </span>
        <a href="#topics">Все интерактивные темы</a>
      </nav>
      <div className="course-roadmap">
        {modules.map(
          (m, i) =>
            (showAll || selectedModule === i + 1) && (
              <section className="roadmap-module" key={m.title}>
                <div className="module-station" aria-hidden="true">
                  {i + 1}
                </div>
                <header>
                  <p className="eyebrow">РАЗДЕЛ {i + 1}</p>
                  <h2>{m.title}</h2>
                  <p>{m.description}</p>
                </header>
                <div className="roadmap-lessons">
                  {syllabus
                    .filter((s) => s.module === i)
                    .map((s) => {
                      const done =
                        s.topics.length > 0 &&
                        s.topics.every((t) => completed.includes(t));
                      return (
                        <a
                          key={s.id}
                          className={`roadmap-lesson ${s.topics.length ? "has-interactive" : "source-only"}`}
                          href={`#materials/${s.id}`}
                        >
                          <span className="roadmap-number">
                            {String(s.id).padStart(2, "0")}
                          </span>
                          <div>
                            <span className="roadmap-kicker">
                              Лекция {s.id}
                            </span>
                            <h3>{s.title}</h3>
                            <p>{s.outline.join(" · ")}</p>
                            <span className="roadmap-status">
                              {done
                                ? "Связанные темы отмечены изученными"
                                : s.topics.length
                                  ? "План занятия и интерактив"
                                  : "План занятия"}
                            </span>
                          </div>
                        </a>
                      );
                    })}
                </div>
              </section>
            ),
        )}
      </div>
      <p className="quiet-note">
        Отметки относятся к просмотру интерактивных тем и не являются оценкой
        знаний. Магнетизм и общие колебания доступны в дополнительных темах.
      </p>
    </CourseIndex>
  );
}
export function SourceLesson({ id }: { id: number }) {
  const source = syllabus.find((s) => s.id === id);
  if (!source)
    return (
      <>
        <h1>Материал не найден</h1>
        <a href="#program">Программа курса</a>
      </>
    );
  return (
    <>
      <div className="page-eyebrow">
        <a href="#program">Программа курса</a>
        <span>/</span>
        <span>Лекция {id}</span>
      </div>
      <h1>{source.title}</h1>
      <p className="page-description">
        Темы занятия по программе атомной физики.
      </p>
      <div className="source-lesson-layout">
        <section className="source-outline">
          <h2>На этом занятии</h2>
          <ol>
            {source.outline.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </section>
        <section className="source-related">
          <h2>Разобрать на модели</h2>
          {source.topics.length ? (
            source.topics.map((id) => {
              const topic = course.find((l) => l.id === id)!;
              return (
                <div key={id}>
                  <h3>{topic.title}</h3>
                  <p>{topic.summary}</p>
                  <div className="button-row">
                    <a className="button" href={`#lecture/${id}`}>
                      Открыть тему
                    </a>
                    <PresentationLaunch id={id} />
                  </div>
                </div>
              );
            })
          ) : (
            <p>Интерактивный разбор для этого занятия пока не добавлен.</p>
          )}
        </section>
      </div>
      {Object.values(sourceFigures)
        .flat()
        .filter((f) => f.lecture === id)
        .map((f) => (
          <SourceFigure key={f.page} {...f} />
        ))}
      {id === 12 && (
        <SourceFigure
          lecture={12}
          page={16}
          caption="Схемы подготовки двух состояний Белла из исходной лекции."
        />
      )}
      {id === 16 && (
        <SourceFigure
          lecture={16}
          page={6}
          caption="Диффузия, пространственный заряд и электрическое поле p–n-перехода."
        />
      )}
      <div className="lesson-end">
        {id > 1 && (
          <a className="button" href={`#materials/${id - 1}`}>
            Предыдущая лекция
          </a>
        )}
        {id < 16 && (
          <a className="button" href={`#materials/${id + 1}`}>
            Следующая лекция
          </a>
        )}
      </div>
    </>
  );
}
export function Credits() {
  return (
    <>
      <p className="eyebrow">ИСТОЧНИКИ И АВТОРСТВО</p>
      <h1>На чём основан курс</h1>
      <section className="credits-block">
        <h2>Лекции по атомной физике</h2>
        <p>
          Основной комплект — 16 PDF-лекций, предоставленных командой проекта.
          Дорожная карта следует их порядку. Авторы исходных текстов, рисунков и
          фотографий сохраняют авторство; Wave2D — отдельная интерактивная
          адаптация.
        </p>
        <p>
          Полные сведения об авторах и условиях распространения в переданном
          комплекте не указаны. Имя в метаданных PDF не считается подтверждённой
          подписью автора.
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
        <h2>Дополнительные источники</h2>
        <p>
          При подготовке интерактивных тем использовали OpenStax University
          Physics и конспект курса физики ИТМО.
        </p>
      </section>
      <section className="credits-block">
        <h2>Работа команды Wave2D</h2>
        <p>
          Структура сайта, сценарии показа, интерактивные модели, оформление,
          задания и проверки расчётов. Заимствованные фрагменты слайдов
          подписаны с указанием номера лекции и страницы.
        </p>
      </section>
    </>
  );
}
