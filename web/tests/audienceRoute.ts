import { teachingSteps } from "../src/platform/teaching";

export function audienceRoute(lesson: number, question?: string) {
  const index = teachingSteps[lesson].findIndex(
    (s) => s.kind === "audience" && (!question || s.question === question),
  );
  if (index < 0) throw Error("No audience slide in lesson " + lesson);
  return "#show/" + lesson + "/" + index;
}
