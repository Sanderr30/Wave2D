import { setLanguage, useLanguage, useLibrary, useUi } from '../content/i18n'

function Cover({ kind }: { kind: string }) {
  if (kind === 'atomic') return <svg className="lecture-cover" viewBox="0 0 600 300" aria-hidden="true">
    <path d="M70 155H530" stroke="#899399" strokeOpacity=".15" />
    {[-1, 1].map(side => <g key={side}>{Array.from({ length: 18 }, (_, i) => {
      const u = (i + 1) / 19, x = 300 + side * u * 150, r = Math.sin(u * Math.PI) * 65
      return <ellipse key={i} cx={x} cy="155" rx={r * .34} ry={r} fill="none" stroke={side === 1 ? '#ff729c' : '#a8bdb4'} strokeWidth=".8" strokeOpacity=".5" />
    })}</g>)}
    <circle cx="300" cy="155" r="4" fill="#ffa443" />
  </svg>
  return <svg className="lecture-cover" viewBox="0 0 600 300" aria-hidden="true">
    <defs><linearGradient id={`gradient-${kind}`}><stop stopColor={kind === 'optics' ? '#a8bdb4' : '#a8bfd4'} /><stop offset="1" stopColor={kind === 'optics' ? '#718c85' : '#718ca3'} /></linearGradient></defs>
    <path d="M30 210 560 110" stroke="#82918c" strokeOpacity=".15" />
    {Array.from({ length: kind === 'optics' ? 14 : 26 }, (_, j) => {
      const points = Array.from({ length: 220 }, (_, i) => {
        const x = 35 + i * 2.4, u = i / 219
        const envelope = kind === 'optics' ? Math.sin(u * Math.PI) * 64 : Math.exp(-(((u - .5) * 3.6) ** 2)) * 100
        const y = 180 - u * 55 + j * (kind === 'optics' ? 2 : 2.1) - envelope * Math.sin(u * Math.PI * (kind === 'optics' ? 7 : 2) + j * .17)
        return `${x},${y}`
      }).join(' ')
      return <polyline key={j} points={points} fill="none" stroke={`url(#gradient-${kind})`} strokeOpacity={.16 + j / 50} strokeWidth={j % 5 === 0 ? 1.5 : .8} />
    })}
    {kind === 'optics' && <ellipse cx="305" cy="151" rx="27" ry="104" transform="rotate(15 305 151)" fill="#a8bdb405" stroke="#a8bdb4" strokeOpacity=".4" />}
  </svg>
}
export function LectureLibrary() {
  const language = useLanguage(), copy = useLibrary(), ui = useUi()
  return <main className="lecture-library">
    <header className="library-header"><a className="library-brand" href="#"><span>∿</span> wave2d</a><span>{copy.collection}</span><span className="library-edition">{copy.edition}</span><div className="language-switcher" role="group" aria-label={ui.language}>{(['en', 'ru'] as const).map(value => <button key={value} lang={value} aria-pressed={language === value} onClick={() => setLanguage(value)}>{value === 'en' ? 'English' : 'Русский'}</button>)}</div></header>
    <section className="library-intro"><p className="library-eyebrow"><span /> {copy.eyebrow}</p><h1>{copy.heading}<br /><em>{copy.headingEnd}</em></h1><p>{copy.description}<br />{copy.descriptionEnd}</p></section>
    <div className="collection-heading"><span>{copy.lecturesLabel}</span><span>{copy.count}</span></div>
    <nav className="lecture-collection" aria-label={ui.chooseLecture}>{copy.lectures.map(lecture => <a key={lecture.id} className={`lecture-card ${lecture.className}`} href={`#${lecture.id}`} aria-label={lecture.label}>
      <div className="card-top"><span>{lecture.category}</span><span>{lecture.number} /</span></div><Cover kind={lecture.className} />
      <div className="card-copy"><div><span className="card-meta">{copy.meta.replace('{count}', String(lecture.sceneCount))}</span><h2>{lecture.title}</h2><p>{lecture.description}</p></div><span className="card-arrow" aria-hidden="true">↗</span></div>
      <div className="card-bottom"><span>{lecture.topics}</span><span>{copy.open}</span></div>
    </a>)}</nav>
    <footer className="library-footer"><span>{copy.footer}</span><span>WAVE2D / 2026</span></footer>
  </main>
}
