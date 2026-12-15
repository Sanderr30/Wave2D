import { useState } from "react";
import { matchTerms } from "./course";
import { experiments } from "./models";
import { workshops, workshopDefaults } from "./workshops";
import { PhysicsDrawing } from "./PhysicsDrawing";
import { Curve } from "./slides/Visuals";
import { experimentCount } from "./slides/CourseArt";
import { Mark } from "./Mark";

const scenes = [
  ...workshops,
  {
    id: "quantum" as const,
    title: "Волновой пакет в потенциале",
    description:
      "Нарисуйте барьер, две щели или своё препятствие. Сравните движение пакета в 2D и 3D.",
    category: "Квантовая физика",
  },
];
const categories = [
  ...new Set([...scenes, ...experiments].map((e) => e.category)),
].sort((a, b) => a.localeCompare(b, "ru"));
const views = [
  ["all", "Все", "#sandbox"],
  ["interactive", "Интерактивные опыты", "#sandbox?view=interactive"],
  ["graphs", "Графики", "#lab"],
] as const;

export function ExperimentLibrary({
  graphs,
  query,
}: {
  graphs: boolean;
  query: string;
}) {
  const params = new URLSearchParams(query);
  const view = graphs
    ? "graphs"
    : params.get("view") === "interactive"
      ? "interactive"
      : "all";
  const [search, setSearch] = useState(params.get("q") || "");
  const [category, setCategory] = useState(
    categories.find((c) => c === params.get("topic")) || "",
  );
  const terms = matchTerms(search);
  const match = (e: { title: string; category: string; description: string }) =>
    (!category || category === e.category) &&
    terms([e.title, e.description, e.category].join(" "));
  const interactive = view === "graphs" ? [] : scenes.filter(match);
  const plots = view === "interactive" ? [] : experiments.filter(match);
  const count = interactive.length + plots.length;
  function link(path: string, q = search, topic = category) {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (topic) p.set("topic", topic);
    return p.size ? path + (path.includes("?") ? "&" : "?") + p : path;
  }
  function change(q: string, topic: string) {
    setSearch(q);
    setCategory(topic);
    // Browser Back restores the filtered catalogue without an entry per keystroke.
    const path = views.find(([id]) => id === view)![2];
    history.replaceState(history.state, "", link(path, q, topic));
  }
  return (
    <div className="experiment-library">
      <header className="catalog-heading">
        <h1>Опыты</h1>
        <span role="status">{experimentCount(count)}</span>
      </header>
      <div className="experiment-search">
        <label>
          <Mark name="search" />
          <input
            type="search"
            aria-label="Найти эксперимент"
            placeholder="Поиск по опытам"
            maxLength={160}
            value={search}
            onChange={(event) => change(event.target.value, category)}
          />
        </label>
        <select
          aria-label="Раздел физики"
          value={category}
          onChange={(event) => change(search, event.target.value)}
        >
          <option value="">Все разделы</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <nav className="catalog-switch" aria-label="Вид опытов">
        {views.map(([key, title, path]) => (
          <a
            href={link(path)}
            key={key}
            aria-current={key === view ? "page" : undefined}
          >
            {title}
          </a>
        ))}
      </nav>
      {!count && (
        <div className="empty-state">
          <h2>Опыты не найдены</h2>
          <button className="button" onClick={() => change("", "")}>
            Сбросить фильтры
          </button>
        </div>
      )}
      {!!interactive.length && (
        <div className="sandbox-grid">
          {interactive.map((w) => (
            <a href={"#sandbox/" + w.id} className="sandbox-card" key={w.id}>
              <div className="sandbox-preview" aria-hidden="true">
                {w.id === "quantum" ? (
                  <PhysicsDrawing kind="tunnel" label={w.title} />
                ) : (
                  <PhysicsDrawing
                    kind={w.id}
                    p={workshopDefaults(w)}
                    t={w.id === "rl" || w.id === "induction" ? 1 : 2}
                    label={w.title}
                  />
                )}
              </div>
              <span className="topic-label">{w.category}</span>
              <h2>{w.title}</h2>
              <p>{w.description}</p>
              <span className="sandbox-open">
                Открыть опыт <Mark name="arrow" />
              </span>
            </a>
          ))}
        </div>
      )}
      {!!plots.length && (
        <>
          {!!interactive.length && <h2 className="graphs-heading">Графики</h2>}
          <div className="lab-grid">
            {plots.map((e) => (
              <a className="lab-card" key={e.id} href={"#lab/" + e.id}>
                <Curve model={e} />
                <span className="topic-label">{e.category}</span>
                <h2>{e.title}</h2>
                <p>{e.description}</p>
                <span className="lab-card-meta">
                  Открыть график <Mark name="arrow" />
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
