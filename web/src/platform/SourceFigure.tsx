export function SourceFigure({
  lecture,
  page,
  caption,
}: {
  lecture: number;
  page: number;
  caption: string;
}) {
  return (
    <details className="source-figure">
      <summary>
        Схема из лекции {lecture}. {caption}
      </summary>
      <figure>
        <img
          loading="lazy"
          src={`sources/figures/lecture-${String(lecture).padStart(2, "0")}-page-${page}.webp`}
          alt={caption}
        />
        <figcaption>
          Материалы по атомной физике, лекция {lecture}, с. {page}.
        </figcaption>
      </figure>
    </details>
  );
}
