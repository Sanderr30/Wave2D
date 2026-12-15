import { useAtomic } from "../content/i18n";
import {
  collisionLoss,
  energy,
  franckCurrent,
  MERCURY_EXCITATION_EV,
  photon,
  rutherfordPath,
  scatteringAngle,
  RYDBERG_EV,
  spectralCoordinate,
  spectralSeries,
  sternGerlach,
  projections,
  transitions,
  transitionPairs,
} from "./physics";
import type { AtomicState } from "./useAtomicLecture";
const trace = "#ff729c",
  comparison = "#a8cd77",
  marker = "#ffa443";
const lineY = (n: number) => 45 + (-energy(n) / RYDBERG_EV) * 245;
const spectrumX = (nm: number) => 80 + spectralCoordinate(nm) * 385;
const xy = (p: [number, number]) => [450 + p[0] * 65, 175 - p[1] * 65];
export function AtomicDiagrams({ state: s }: { state: AtomicState }) {
  const c = useAtomic();
  const transition = transitions[s.transition];
  const pairs = s.scene === 8 ? transitionPairs(s.transition, s.flip) : [];
  const t = Math.max(0, Math.min(1, s.time / 5));
  return (
    <svg
      className="atomic-diagram"
      viewBox="0 0 1000 360"
      role="img"
      aria-label={c.scenes[s.scene].accessible}
    >
      {s.scene === 0 && (
        <>
          <path d="M70 175H900" className="atomic-axis" />
          {s.model === "thomson" ? (
            <circle
              cx="450"
              cy="175"
              r="110"
              fill={marker}
              fillOpacity=".06"
              stroke={marker}
              strokeOpacity=".35"
            />
          ) : (
            <circle cx="450" cy="175" r="10" fill={marker} />
          )}
          {[-1.6, -0.8, 0.8, 1.6, s.impact].map((b, i) => {
            const points =
              s.model === "rutherford"
                ? rutherfordPath(b).map((p) => xy(p))
                : Array.from({ length: 201 }, (_, j) => [
                    70 + (j / 200) * 830,
                    175 -
                      b * 65 -
                      Math.exp(-((j / 200 - 0.5) ** 2) / 0.05) * b * 5,
                  ]);
            const chosen = i === 4,
              dot = points[Math.floor(t * 200)];
            return (
              <g key={i}>
                <polyline
                  points={points.map((p) => p.join(",")).join(" ")}
                  fill="none"
                  stroke={chosen ? comparison : trace}
                  strokeWidth={chosen ? 2.5 : 1}
                  opacity={chosen ? 1 : 0.25}
                />
                {chosen && <circle cx={dot[0]} cy={dot[1]} r="5" fill={comparison} />}
              </g>
            );
          })}
          <text x="70" y="40">
            {c.alpha} →
          </text>
          <text x="450" y="330" textAnchor="middle">
            {s.model === "thomson" ? c.diffuse : c.nucleus}
          </text>
          <text x="760" y="40">
            {c.deflection}:{" "}
            {s.model === "rutherford"
              ? scatteringAngle(s.impact).toFixed(1)
              : "≈ 0"}
            °
          </text>
        </>
      )}
      {s.scene === 1 && (
        <>
          {[55, 100, 140].map((r) => (
            <circle key={r} cx="500" cy="175" r={r} className="atomic-orbit" />
          ))}
          <circle cx="500" cy="175" r="9" fill={marker} />
          <polyline
            points={Array.from({ length: 240 }, (_, i) => {
              const u = (i / 239) * t,
                r = 140 * (1 - 0.96 * u),
                a = u * Math.PI * 12;
              return `${500 + Math.cos(a) * r},${175 + Math.sin(a) * r}`;
            }).join(" ")}
            fill="none"
            stroke={trace}
            strokeOpacity=".55"
            strokeWidth="1.5"
          />
          <circle
            cx={500 + Math.cos(t * Math.PI * 12) * 140 * (1 - 0.96 * t)}
            cy={175 + Math.sin(t * Math.PI * 12) * 140 * (1 - 0.96 * t)}
            r="5"
            fill={trace}
          />
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx="500"
              cy="175"
              r={50 + ((s.time * 35 + i * 70) % 200)}
              fill="none"
              stroke={marker}
              opacity={0.12 * (1 - ((s.time * 35 + i * 70) % 200) / 200)}
            />
          ))}
        </>
      )}
      {(s.scene === 2 || s.scene === 3) && (
        <>
          <path d="M610 45H882" stroke="#a8a8a8" strokeDasharray="4 5" />
          <text x="925" y="28" textAnchor="end">
            {c.continuum}
          </text>
          {Array.from({ length: 6 }, (_, i) => i + 1).map((n) => (
            <g key={n}>
              <path
                d={`M610 ${lineY(n)}H882`}
                stroke={
                  n === (s.scene === 2 ? s.n : s.lower) ? comparison : "#54566a"
                }
                strokeWidth="1.5"
              />
              {n <= 2 && (
                <text x="584" y={lineY(n) + 4} textAnchor="end">
                  n = {n}
                </text>
              )}
              {n <= 2 && (
                <text x="990" textAnchor="end" y={lineY(n) + 4}>
                  {energy(n, s.scene === 2 ? s.z : 1).toFixed(2)}
                </text>
              )}
            </g>
          ))}
          {s.scene === 2 ? (
            <>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <circle
                  key={n}
                  cx="265"
                  cy="175"
                  r={(((n * n) / 36) * 140) / s.z}
                  className="atomic-orbit"
                  style={{ stroke: n === s.n ? comparison : undefined }}
                />
              ))}
              <circle cx="265" cy="175" r="2" fill={marker} />
              <circle
                cx={
                  265 +
                  ((((s.n * s.n) / 36) * 140) / s.z) * Math.cos(s.time * 1.4)
                }
                cy={
                  175 +
                  ((((s.n * s.n) / 36) * 140) / s.z) * Math.sin(s.time * 1.4)
                }
                r="5"
                fill={comparison}
              />
              <text x="265" y="350" textAnchor="middle">
                r ∝ n² / Z
              </text>
            </>
          ) : (
            <>
              <path
                d={`M750 ${lineY(s.upper)}V${lineY(s.lower)}`}
                stroke={comparison}
                strokeWidth="2"
              />
              <path
                d={`m744 ${lineY(s.lower) - 8} 6 8 6-8`}
                fill="none"
                stroke={comparison}
                strokeWidth="2"
              />
              <circle
                cx="750"
                cy={
                  lineY(s.upper) +
                  (lineY(s.lower) - lineY(s.upper)) * Math.min(1, s.time / 1.5)
                }
                r="5"
                fill={comparison}
              />
              <rect
                x={spectrumX(380)}
                y="140"
                width={spectrumX(750) - spectrumX(380)}
                height="85"
                fill={comparison}
                fillOpacity=".08"
              />
              <path d="M80 225H465" className="atomic-axis" />
              {[100, 380, 750, 2000, 8000].map((nm) => (
                <g key={nm}>
                  <path d={"M" + spectrumX(nm) + " 225v5"} stroke={trace} />
                  <text x={spectrumX(nm)} y="252" textAnchor="middle">
                    {nm}
                  </text>
                </g>
              ))}
              <text x="275" y="55" textAnchor="middle">
                {c.wavelength}
              </text>
              <text x="275" y="80" textAnchor="middle">
                log (λ / {c.nm})
              </text>
              {spectralSeries(s.lower).map((nm) => {
                const x = spectrumX(nm);
                return (
                  <path
                    key={nm}
                    data-wavelength={nm}
                    d={`M${x} 190V225`}
                    stroke={trace}
                    opacity=".3"
                  />
                );
              })}
              <path
                d={"M" + spectrumX(photon(s.upper, s.lower).nm) + " 140v85"}
                stroke={comparison}
                strokeWidth="3"
              />
              {s.time > 1.5 && (
                <polyline
                  points={Array.from(
                    { length: 70 },
                    (_, i) =>
                      `${90 + i * 4 + Math.min(80, (s.time - 1.5) * 20)},${310 + Math.sin(i * 0.45 - s.time * 4) * 9}`,
                  ).join(" ")}
                  fill="none"
                  stroke={marker}
                  strokeWidth="1.5"
                />
              )}
            </>
          )}
        </>
      )}
      {s.scene === 4 && (
        <>
          <path d="M70 115H470" className="atomic-axis" />
          {[0, 1, 2, 3].map((i) => (
            <g key={i}>
              <circle
                cx={130 + i * 95}
                cy="115"
                r="18"
                className="atomic-orbit"
              />
              <text x={130 + i * 95} y="120" textAnchor="middle">
                Hg
              </text>
            </g>
          ))}
          <circle
            cx={70 + ((s.time % 2) / 2) * 400}
            cy="115"
            r="4"
            fill={comparison}
          />
          <text x="70" y="45">
            e⁻ →
          </text>
          <text x="70" y="210">
            {c.excitation}: {collisionLoss(s.voltage).collisions}
          </text>
          <text x="70" y="245">
            {c.remaining}: {collisionLoss(s.voltage).remaining.toFixed(2)}{" "}
            {c.ev}
          </text>
          {[1, 2, 3, 4, 5].map((k) => (
            <path
              key={k}
              d={`M${550 + ((k * MERCURY_EXCITATION_EV) / 25) * 380} 60V290`}
              className="atomic-axis"
              strokeDasharray="3 5"
            />
          ))}
          <path d="M550 60V290H940" className="atomic-axis" />
          {[0, 5, 10, 15, 20, 25].map((v) => (
            <text key={v} x={550 + (v * 380) / 25} y="316" textAnchor="middle">
              {v}
            </text>
          ))}
          <polyline
            points={Array.from(
              { length: 501 },
              (_, i) =>
                `${550 + (i / 500) * 380},${290 - franckCurrent((i / 500) * 25) * 210}`,
            ).join(" ")}
            fill="none"
            stroke={trace}
            strokeWidth="2"
          />
          <circle
            cx={550 + (s.voltage / 25) * 380}
            cy={290 - franckCurrent(s.voltage) * 210}
            r="5"
            fill={comparison}
          />
          <text x="550" y="35">
            {c.current}
          </text>
          <text x="940" y="348" textAnchor="end">
            U / V
          </text>
        </>
      )}
      {s.scene === 6 && (
        <>
          <path d="M80 175H360" stroke={trace} strokeWidth="2" />
          <text x="140" y="71">
            ↑ z
          </text>
          <path d="M360 60H620V290H360Z" fill="#ffffff03" stroke="#54566a" />
          <text x="490" y="40" textAnchor="middle">
            ∂B / ∂z
          </text>
          <path d="M900 45V315" stroke="#a8a8a8" />
          {[-1, 1].map((sign) => {
            const beamY = (u: number) =>
              175 - 95 * sternGerlach(u, 260 / 540, s.gradient, sign / 2);
            const y = beamY(1);
            const points = Array.from({ length: 121 }, (_, i) => {
              const x = 360 + (i / 120) * 540,
                u = (x - 360) / 540;
              return [x, beamY(u)];
            });
            const point = points[Math.floor(t * 120)];
            return (
              <g key={sign}>
                <polyline
                  points={points.map((p) => p.join(",")).join(" ")}
                  fill="none"
                  stroke={sign > 0 ? comparison : trace}
                  strokeWidth="2"
                />
                <circle
                  cx={point[0]}
                  cy={point[1]}
                  r="4"
                  fill={sign > 0 ? comparison : trace}
                />
                <ellipse
                  cx="900"
                  cy={y}
                  rx="5"
                  ry="10"
                  fill={sign > 0 ? comparison : trace}
                  fillOpacity=".6"
                />
                {(Math.abs(s.gradient) > 0.15 || sign > 0) && (
                  <text x="993" textAnchor="end" y={y + 5}>
                    mₛ ={" "}
                    {Math.abs(s.gradient) <= 0.15
                      ? "±½"
                      : sign > 0
                        ? "+½"
                        : "−½"}
                  </text>
                )}
              </g>
            );
          })}
          <text x="80" y="150">
            Ag →
          </text>
          <text x="900" y="345" textAnchor="middle">
            {c.detector}
          </text>
        </>
      )}
      {s.scene === 8 && (
        <>
          <text x="90" y="35">
            {c.magnified}
          </text>
          <path d="M110 110H280M110 280H280" stroke="#a8a8a8" />
          <text x="95" y="115" textAnchor="end">
            {transition.upper}
          </text>
          <text x="95" y="285" textAnchor="end">
            {transition.lower}
          </text>
          {[transition.initialL, transition.finalL].map((l, i) => {
            const base = i ? 280 : 110;
            // Keep the text readable even when sublevels are almost degenerate.
            const separate = s.field >= 7;
            return projections(l).map((m) => {
              const y = base - m * s.field * 3;
              return (
                <g key={i + "-" + m}>
                  <path
                    d={"M280 " + base + "L650 " + y + "H880"}
                    fill="none"
                    stroke={m === 0 ? marker : m > 0 ? comparison : trace}
                  />
                  {(separate || m === 0) && (
                    <text x="990" textAnchor="end" y={y + 5}>
                      {separate || !l
                        ? "m=" + m
                        : l === 1
                          ? "m=−1…1"
                          : "m=−2…2"}
                    </text>
                  )}
                </g>
              );
            });
          })}
          {pairs.map(({ from, to }, i) => {
            const x =
              s.field === 0
                ? 765
                : 665 + i * (200 / Math.max(1, pairs.length - 1));
            const y = 110 - from * s.field * 3,
              end = 280 - to * s.field * 3;
            return (
              <path
                key={from + "/" + to}
                d={"M" + x + " " + y + "V" + end}
                data-transition={from + "/" + to}
                stroke={
                  from === to || s.field === 0 ? marker : from > to ? comparison : trace
                }
                strokeWidth="2"
                strokeDasharray="5 5"
              />
            );
          })}
          <text x="190" y="340" textAnchor="middle">
            B = 0
          </text>
          <text x="780" y="340" textAnchor="middle">
            B = {s.field.toFixed(1)} T
          </text>
        </>
      )}
    </svg>
  );
}
