const paths = {
  previous: 'm14 6-6 6 6 6', next: 'm10 6 6 6-6 6',
  play: 'M8 5l10 7-10 7V5Z', pause: 'M8 5v14M16 5v14',
  reset: 'M4 10a8 8 0 1 1 1.5 7M4 4v6h6',
  expand: 'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',
  draw: 'm4 20 4-1 12-12-5-5L3 14l1 6Zm9-16 5 5', eraser: 'm3 14 10-10 8 8-8 8H9l-6-6Zm4-4 8 8M9 20h12',
  rotate: 'M4 9a8 8 0 0 1 14-3l2 3M20 3v6h-6M20 15A8 8 0 0 1 6 18l-2-3M4 21v-6h6',
  scenes: 'M5 6h14M5 12h14M5 18h14', check: 'm6 12 4 4 8-8',
} as const

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
