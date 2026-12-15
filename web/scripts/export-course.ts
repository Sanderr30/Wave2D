import { atomicDeck } from "../src/platform/slides/atomicDeck";
import { classroomQuizzes } from "../src/platform/investigations";
import { quizzes } from "../src/platform/quizData";
import { sourceHref, syllabus } from "../src/platform/syllabus";
import { writeFile } from "node:fs/promises";
import { workshops } from "../src/platform/workshops";
import { course } from "../src/platform/course";
import { teachingSteps } from "../src/platform/teaching";
import { experiments } from "../src/platform/models";

const lectureSearch = [
  ...course.flatMap((lesson) =>
    lesson.sections.map((section, index) => ({
      href: `#lecture/${lesson.id}?section=${index}`,
      title: section.title,
      label: `Тема ${lesson.id} · ${lesson.title}`,
      text: section.text,
      formula: section.formula,
      terms: section.terms,
    })),
  ),
  ...syllabus.map((lecture) => ({
    href: sourceHref(lecture.id),
    title: lecture.title,
    label: `Лекция ${lecture.id} · План занятия`,
    text: lecture.outline.join(" · "),
  })),
];

await writeFile(
  new URL("../public/course-manifest.json", import.meta.url),
  JSON.stringify(
    {
      schemaVersion: 1,
      courseId: "wave2d-physics2",
      language: "ru",
      workshops,
      syllabus,
      atomicLectures: syllabus.map((s) => ({
        id: "atomic-" + s.id,
        ...atomicDeck(s.id),
      })),
      quizzes,
      lessons: course.map(({ legacy, ...lesson }) => ({
        ...lesson,
        steps: teachingSteps[lesson.id],
      })),
      experiments: experiments.map(
        ({ id, title, description, formula, assumption, controls }) => ({
          id,
          title,
          description,
          formula,
          assumption,
          controls,
        }),
      ),
    },
    null,
    2,
  ) + "\n",
);

await writeFile(
  new URL("../public/classroom-catalog.json", import.meta.url),
  JSON.stringify(
    {
      version: 1,
      lectures: [
        ...course.map(({ id }) => String(id)),
        ...syllabus.map(({ id }) => "atomic-" + id),
      ],
      visuals: Object.entries(teachingSteps).flatMap(([lesson, steps]) =>
        steps
          .filter(
            (step) => step.kind !== "experiment" && step.kind !== "question",
          )
          .map((step) => lesson + "/" + step.id),
      ),
      experiments: experiments.map(({ id, controls }) => ({ id, controls })),
      workshops,
      quizzes: classroomQuizzes,
      practice: quizzes,
      search: lectureSearch,
    },
    null,
    2,
  ) + "\n",
);
