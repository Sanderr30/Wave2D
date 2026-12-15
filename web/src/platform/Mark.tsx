const glyphs: Record<string, string> = {
  warning: "M12 3 2 21h20L12 3z M12 9v5m0 3v.1",
  magnify: "M16.5 16.5 21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M7 10.5h7m-3.5-3.5v7",
  minus: "M5 12h14",
  plus: "M12 5v14 M5 12h14",
  settings:
    "M3 7h3m4 0h11M3 17h10m4 0h4M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  ai: "M10 3c0 6-2 8-8 9 6 1 8 3 8 9 1-6 3-8 9-9-6-1-8-3-9-9ZM19 2v6m-3-3h6",
  edit: "M15 6l3 3M5 15 16 4a2.8 2.8 0 0 1 4 4L9 19l-5 1zM14 20h6",
  book: "M12 7q-3-3-9-2v14q5-1 9 2 4-3 9-2V5q-6-1-9 2v14",
  lab: "M8 3h8 M10 3v7L4 19q-.7 2 1.8 2h12.4q2.5 0 1.8-2l-6-9V3 M7 15q2-1 5 0t5 0",
  search: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0",
  save: "M6 6q0-3 3-3h6q3 0 3 3v15l-6-4-6 4z",
  menu: "M4 6h16M4 12h16M4 18h16",
  close: "M5 5l14 14M19 5L5 19",
  clock: "M12 3a9 9 0 1 1-9 9 9 9 0 0 1 9-9 M12 7v5l3 2",
  arrow: "M4 12h16 M14 6l6 6-6 6",
  chevron: "M9 5l7 7-7 7",
  pause: "M8 5v14m8-14v14",
  step: "M6 5l10 7-10 7zM19 5v14",
  reset: "M4 5v6h6M4 11a8 8 0 1 1 2.3 6.7",
  rotate: "M4 10V5l4 4m-4 1a9 9 0 0 1 16 0M20 14v5l-4-4m4-1a9 9 0 0 1-16 0",
  play: "M8 4l13 8-13 8z",
  copy: "M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2",
  quiz: "M10 5h11M10 12h11M10 19h11M6 5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m0 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0m0 7a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0",
  check: "M4 12l5 5L20 6",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
};
export function Mark({ name = "book" }: { name?: string }) {
  return (
    <svg
      className="mark"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyphs[name] ?? glyphs.book} />
    </svg>
  );
}
