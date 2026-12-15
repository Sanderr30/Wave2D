import { classroomQuizzes, investigations } from "../private/investigations";
import { quizzes } from "../private/quizData";
import { sourceHref, syllabus } from "../src/platform/syllabus";
import { writeFile } from "node:fs/promises";
import { workshops } from "../src/platform/workshops";
import { course } from "../src/platform/course";

import { experiments } from "../src/platform/models";

// Emit an index with stable navigation IDs only. Neither data bank may enter
// Vite's runtime import graph or public directory.
const tests = quizzes.map(({ questions, ...info }) => ({
  ...info,
  count: questions.length,
}));
const audience = Object.fromEntries(
  Object.entries(investigations).map(([id, tasks]) => [
    id,
    tasks.map((t) => t.id),
  ]),
);
await writeFile(
  new URL("../src/platform/quizIndex.json", import.meta.url),
  JSON.stringify({ tests, audience }, null, 2) + "\n",
);
const { teachingSteps } = await import("../src/platform/teaching");
const { atomicDeck } = await import("../src/platform/slides/atomicDeck");

const { allCourses } = await import("../src/platform/slides/courses");
const { exampleDeck } = await import("../private/example");
const example = exampleDeck();
example.slides.forEach((s, i) => (s.id = "sample-" + (i + 1)));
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
      schemaVersion: 2,
      courseId: "wave2d-physics2",
      language: "ru",
      workshops,
      syllabus,
      atomicLectures: syllabus.map((s) => ({
        id: "atomic-" + s.id,
        title: atomicDeck(s.id).title,
        slides: atomicDeck(s.id).slides.filter(
          (p) => !p.visual?.includes("/audience/"),
        ),
      })),
      quizzes: tests,
      lessons: course.map(({ legacy, ...lesson }) => ({
        ...lesson,
        steps: teachingSteps[lesson.id].filter(
          (step) => step.kind !== "audience",
        ),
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
  new URL("../private/classroom-catalog.json", import.meta.url),
  JSON.stringify(
    {
      version: 1,
      example,
      programs: allCourses().map(({ id, items }) => ({ id, items })),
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
