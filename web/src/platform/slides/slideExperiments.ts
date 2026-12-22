import { experiments, type Control } from "../models";

export const quantumExperiment = {
  id: "quantum",
  title: "Волновой пакет в потенциале",
  description:
    "Нарисуйте барьер, две щели или своё препятствие. Сравните движение пакета в 2D и 3D.",
  category: "Квантовая физика",
  controls: [] as Control[],
};

export const slideExperiments = [...experiments, quantumExperiment];
export const slideExperimentById = (id: string) =>
  slideExperiments.find((e) => e.id === id);
