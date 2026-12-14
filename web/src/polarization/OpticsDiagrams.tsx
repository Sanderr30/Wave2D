import { usePolarization, useUi } from '../content/i18n'
import { fresnel, radians, transmission } from './physics'

export function IntensityGraph({ angle, degree }: { angle: number; degree: number }) {
  const c = usePolarization()
  const y = (a: number) => 260 - transmission(a, degree) * 200
  return <svg className="optics-diagram" viewBox="0 0 1000 360" role="img" aria-label={c.scenes[3].accessible}>
    {[0, .25, .5, .75, 1].map(t => <g key={t}><path d={`M120 ${260 - t * 200}H900`} className="plot-grid" /><text x="90" y={265 - t * 200} textAnchor="end">{t.toFixed(2)}</text></g>)}
    {[0, 45, 90, 135, 180].map(a => <text key={a} x={120 + a / 180 * 780} y="292" textAnchor="middle">{a}°</text>)}
    <text x="120" y="32">I / I₀</text><text x="900" y="330" textAnchor="end">{c.analyzer} · φ</text>
    <polyline points={Array.from({ length: 181 }, (_, a) => `${120 + a / 180 * 780},${y(a)}`).join(' ')} fill="none" stroke="#90bdb2" strokeWidth="3" />
    <path d={`M${120 + angle / 180 * 780} 260V${y(angle)}`} stroke="#93b5d0" strokeDasharray="5 5" /><circle cx={120 + angle / 180 * 780} cy={y(angle)} r="6" fill="#c3d8cf" />
    <text x="890" y="48" textAnchor="end">Imax = {((1 + degree) / 2).toFixed(2)} I₀ · Imin = {((1 - degree) / 2).toFixed(2)} I₀</text>
  </svg>
}
export function NicolDiagram() {
  const c = usePolarization(), ui = useUi()
  return <svg className="optics-diagram nicol-diagram" viewBox="0 0 1000 360" role="img" aria-label={c.scenes[5].accessible}>
    <defs><linearGradient id="calcite"><stop stopColor="#93b5d0" stopOpacity=".12" /><stop offset="1" stopColor="#90bdb2" stopOpacity=".04" /></linearGradient><marker id="ray-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="m0 0 10 5-10 5" fill="#90bdb2" /></marker></defs>
    <path d="M245 260 335 65H770L680 260Z" fill="url(#calcite)" stroke="#899399" strokeOpacity=".5" />
    <path d="M335 65 680 260" stroke="#c4b18b" strokeWidth="3" /><text x="575" y="100">{ui.calcite}</text><text x="520" y="295">{ui.cement}</text>
    <path d="M55 175H530" stroke="#93b5d0" strokeWidth="3" /><path d="M530 175H930" stroke="#90bdb2" strokeWidth="3" markerEnd="url(#ray-arrow)" />
    <path d="M530 175 581 260" stroke="#c4b18b" strokeWidth="3" strokeDasharray="8 5" /><path d="M556 261H606" stroke="#a8a8a8" strokeWidth="7" />
    <text x="55" y="145">{ui.unpolarizedInput}</text><text x="720" y="120">{c.extraordinary}</text><text x="340" y="330">{c.ordinary}</text>
    {[90, 140, 190].map(x => <g key={x} stroke="#93b5d0"><path d={`M${x} 160v30M${x - 9} 175h18`} /><circle cx={x} cy="175" r="4" fill="#93b5d0" /></g>)}
    {[790, 835, 880].map(x => <path key={x} d={`M${x} 160v30`} stroke="#90bdb2" strokeWidth="2" />)}
  </svg>
}
export function BrewsterDiagram({ angle, index }: { angle: number; index: number }) {
  const c = usePolarization(), ui = useUi()
  const f = fresnel(angle, index), a = radians(angle), distance = 180
  const ix = 400 - Math.sin(a) * distance, iy = 170 - Math.cos(a) * distance
  const rx = 400 + Math.sin(a) * distance, ry = iy
  const tx = 400 + Math.sin(f.refraction) * distance, ty = 170 + Math.cos(f.refraction) * distance
  return <svg className="optics-diagram" viewBox="0 0 1000 360" role="img" aria-label={c.scenes[6].accessible}>
    <path d="M100 170H690V355H100Z" fill="#93b5d0" fillOpacity=".055" /><path d="M100 170H690" stroke="#899399" strokeOpacity=".5" /><path d="M400 5V345" stroke="#899399" strokeOpacity=".3" strokeDasharray="5 6" />
    <path d={`M${ix} ${iy} 400 170`} stroke="#93b5d0" strokeWidth="3" /><path d={`M400 170 ${rx} ${ry}`} stroke="#90bdb2" strokeWidth="3" /><path d={`M400 170 ${tx} ${ty}`} stroke="#93b5d0" strokeWidth="3" opacity=".65" />
    <text x={ix - 12} y={Math.max(22, iy - 16)} textAnchor="end">{c.incident}</text><text x={rx + 12} y={Math.max(22, ry - 16)}>{c.reflected}</text><text x={tx + 15} y={Math.min(347, ty)}>{c.refracted}</text><text x="110" y="145">{c.air} · n = 1</text><text x="110" y="205">{c.glass} · n = {index.toFixed(2)}</text>
    <path d={`M400 120A50 50 0 0 0 ${400 - Math.sin(a) * 50} ${170 - Math.cos(a) * 50}`} fill="none" stroke="#93b5d0" /><text x="358" y="99">{angle.toFixed(1)}°</text>
    <text x="750" y="75">{ui.reflectance}</text>
    {[['s', f.s, '#90bdb2'], ['p', f.p, '#93b5d0']].map(([label, value, color], i) => <g key={label}><text x="750" y={120 + i * 75}>{label} · {(Number(value) * 100).toFixed(2)}%</text><rect x="750" y={132 + i * 75} width="190" height="5" rx="2" fill="#393939" /><rect x="750" y={132 + i * 75} width={Number(value) * 190} height="5" rx="2" fill={String(color)} /></g>)}
    <text x="750" y="300">θB = {f.brewster.toFixed(2)}°</text>
  </svg>
}
