export function SourceFigure({
  lecture,
  page,
  caption,
  note,
}: {
  lecture: number;
  page: number;
  caption: string;
  note?: string;
}) {
  return (
    <details className="source-figure">
      <summary>{caption}</summary>
      <figure>
        <img
          loading="lazy"
          src={`sources/figures/lecture-${String(lecture).padStart(2, "0")}-page-${page}.webp`}
          alt={caption}
        />
        <figcaption>
          Материалы по атомной физике, лекция {lecture}, с. {page}.
          {note && " " + note}
        </figcaption>
      </figure>
    </details>
  );
}
