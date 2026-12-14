import { useAtomic } from "../content/i18n";
import {
  collisionLoss,
  energy,
  franckCurrent,
  MERCURY_EXCITATION_EV,
  photon,
  rutherfordPath,
  scatteringAngle,
} from "./physics";
import type { AtomicState } from "./useAtomicLecture";
const blue = "#93b5d0",
  teal = "#90bdb2",
  ochre = "#c4b18b";
const lineY = (n: number) => 45 + (-energy(n) / 13.605693) * 245;
const xy = (p: [number, number]) => [450 + p[0] * 65, 175 - p[1] * 65];
export function AtomicDiagrams({ state: s }: { state: AtomicState }) {
  const c = useAtomic();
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
              fill={ochre}
              fillOpacity=".06"
              stroke={ochre}
              strokeOpacity=".35"
            />
          ) : (
            <circle cx="450" cy="175" r="10" fill={ochre} />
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
                  stroke={chosen ? teal : blue}
                  strokeWidth={chosen ? 2.5 : 1}
                  opacity={chosen ? 1 : 0.25}
                />
                {chosen && <circle cx={dot[0]} cy={dot[1]} r="5" fill={teal} />}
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
          <circle cx="500" cy="175" r="9" fill={ochre} />
          <polyline
            points={Array.from({ length: 240 }, (_, i) => {
              const u = (i / 239) * t,
                r = 140 * (1 - 0.96 * u),
                a = u * Math.PI * 12;
              return `${500 + Math.cos(a) * r},${175 + Math.sin(a) * r}`;
            }).join(" ")}
            fill="none"
            stroke={blue}
            strokeOpacity=".55"
            strokeWidth="1.5"
          />
          <circle
            cx={500 + Math.cos(t * Math.PI * 12) * 140 * (1 - 0.96 * t)}
            cy={175 + Math.sin(t * Math.PI * 12) * 140 * (1 - 0.96 * t)}
            r="5"
            fill={blue}
          />
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              cx="500"
              cy="175"
              r={50 + ((s.time * 35 + i * 70) % 200)}
              fill="none"
              stroke={ochre}
              opacity={0.12 * (1 - ((s.time * 35 + i * 70) % 200) / 200)}
            />
          ))}
        </>
      )}
      {(s.scene === 2 || s.scene === 3) && (
        <>
          <path d="M610 45H925" stroke="#a8a8a8" strokeDasharray="4 5" />
          <text x="925" y="28" textAnchor="end">
            {c.continuum}
          </text>
          {Array.from({ length: 6 }, (_, i) => i + 1).map((n) => (
            <g key={n}>
              <path
                d={`M610 ${lineY(n)}H925`}
                stroke={
                  n === (s.scene === 2 ? s.n : s.lower) ? teal : "#525252"
                }
                strokeWidth="1.5"
              />
              {n <= 2 && (
                <text x="584" y={lineY(n) + 4} textAnchor="end">
                  n = {n}
                </text>
              )}
              {n <= 2 && (
                <text x="935" y={lineY(n) + 4}>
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
                  style={{ stroke: n === s.n ? teal : undefined }}
                />
              ))}
              <circle cx="265" cy="175" r="2" fill={ochre} />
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
                fill={teal}
              />
              <text x="265" y="350" textAnchor="middle">
                r ∝ n² / Z
              </text>
            </>
          ) : (
            <>
              <path
                d={`M750 ${lineY(s.upper)}V${lineY(s.lower)}`}
                stroke={teal}
                strokeWidth="2"
              />
              <path
                d={`m744 ${lineY(s.lower) - 8} 6 8 6-8`}
                fill="none"
                stroke={teal}
                strokeWidth="2"
              />
              <circle
                cx="750"
                cy={
                  lineY(s.upper) +
                  (lineY(s.lower) - lineY(s.upper)) * Math.min(1, s.time / 1.5)
                }
                r="5"
                fill={teal}
              />
              <path d="M80 225H465" className="atomic-axis" />
              <text x="80" y="252">
                100
              </text>
              <text x="465" y="252" textAnchor="end">
                2000 {c.nm}
              </text>
              <text x="275" y="55" textAnchor="middle">
                {c.wavelength}
              </text>
              <text x="275" y="80" textAnchor="middle">
                log λ
              </text>
              {[3, 4, 5, 6].map((n) => {
                const nm = photon(n, Math.min(s.lower, n - 1)).nm;
                const x =
                  80 +
                  Math.max(0, Math.min(1, Math.log(nm / 100) / Math.log(20))) *
                    385;
                return (
                  <path
                    key={n}
                    d={`M${x} 190V225`}
                    stroke={blue}
                    opacity=".3"
                  />
                );
              })}
              <path
                d={`M${80 + Math.max(0, Math.min(1, Math.log(photon(s.upper, s.lower).nm / 100) / Math.log(20))) * 385} 140v85`}
                stroke={teal}
                strokeWidth="3"
              />
              {photon(s.upper, s.lower).nm > 2000 && (
                <text x="465" y="115" textAnchor="end">
                  λ &gt; 2000 {c.nm}
                </text>
              )}
              {s.time > 1.5 && (
                <polyline
                  points={Array.from(
                    { length: 70 },
                    (_, i) =>
                      `${90 + i * 4 + Math.min(80, (s.time - 1.5) * 20)},${310 + Math.sin(i * 0.45 - s.time * 4) * 9}`,
                  ).join(" ")}
                  fill="none"
                  stroke={ochre}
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
            fill={teal}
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
          {[1, 2, 3, 4].map((k) => (
            <path
              key={k}
              d={`M${550 + ((k * MERCURY_EXCITATION_EV) / 25) * 380} 60V290`}
              className="atomic-axis"
              strokeDasharray="3 5"
            />
          ))}
          <path d="M550 60V290H940" className="atomic-axis" />
          <polyline
            points={Array.from(
              { length: 501 },
              (_, i) =>
                `${550 + (i / 500) * 380},${290 - franckCurrent((i / 500) * 25) * 210}`,
            ).join(" ")}
            fill="none"
            stroke={blue}
            strokeWidth="2"
          />
          <circle
            cx={550 + (s.voltage / 25) * 380}
            cy={290 - franckCurrent(s.voltage) * 210}
            r="5"
            fill={teal}
          />
          <text x="550" y="35">
            {c.current}
          </text>
          <text x="940" y="325" textAnchor="end">
            U / V
          </text>
        </>
      )}
      {s.scene === 6 && (
        <>
          <path d="M80 175H360" stroke={blue} strokeWidth="2" />
          <path d="M360 60H620V290H360Z" fill="#ffffff03" stroke="#525252" />
          <text x="490" y="40" textAnchor="middle">
            ∂B / ∂z
          </text>
          <path d="M900 45V315" stroke="#a8a8a8" />
          {[-1, 1].map((sign) => {
            const y = 175 + sign * s.gradient * 95;
            const points = Array.from({ length: 121 }, (_, i) => {
              const x = 360 + (i / 120) * 540,
                u = (x - 360) / 540;
              return [
                x,
                175 +
                  (sign * s.gradient * 95 * (u < 0.5 ? 2 * u * u : u - 0.25)) /
                    0.75,
              ];
            });
            const point = points[Math.floor(t * 120)];
            return (
              <g key={sign}>
                <polyline
                  points={points.map((p) => p.join(",")).join(" ")}
                  fill="none"
                  stroke={sign > 0 ? teal : blue}
                  strokeWidth="2"
                />
                <circle
                  cx={point[0]}
                  cy={point[1]}
                  r="4"
                  fill={sign > 0 ? teal : blue}
                />
                <ellipse
                  cx="900"
                  cy={y}
                  rx="5"
                  ry="10"
                  fill={sign > 0 ? teal : blue}
                  fillOpacity=".6"
                />
                <text x="920" y={y + 5}>
                  mₛ = {sign > 0 ? "+½" : "−½"}
                </text>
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
            {["2p", "2s", "3d", "3d"][s.transition]}
          </text>
          <text x="95" y="285" textAnchor="end">
            {["1s", "1s", "2p", "1s"][s.transition]}
          </text>
          {Array.from(
            { length: [3, 1, 5, 5][s.transition] },
            (_, i) => i - [1, 0, 2, 2][s.transition],
          ).map((m) => (
            <g key={`upper-${m}`}>
              <path
                d={`M280 110 650 ${110 - m * s.field * 3}H900`}
                stroke={m === 0 ? ochre : m > 0 ? teal : blue}
                fill="none"
              />
              {(s.field >= 5 || m === 0) && (
                <text x="915" y={114 - m * s.field * 3}>
                  {s.field < 5 && [1, 0, 2, 2][s.transition] > 0
                    ? `m=±${[1, 0, 2, 2][s.transition]}…0`
                    : `m=${m}`}
                </text>
              )}
            </g>
          ))}
          {Array.from(
            { length: s.transition === 2 ? 3 : 1 },
            (_, i) => i - (s.transition === 2 ? 1 : 0),
          ).map((m) => (
            <g key={`lower-${m}`}>
              <path
                d={`M280 280 650 ${280 - m * s.field * 3}H900`}
                stroke={m === 0 ? ochre : m > 0 ? teal : blue}
                fill="none"
              />
              {(s.field >= 5 || m === 0) && (
                <text x="915" y={284 - m * s.field * 3}>
                  {s.field < 5 && s.transition === 2 ? "m=±1,0" : `m=${m}`}
                </text>
              )}
            </g>
          ))}
          {(s.transition === 0 || s.transition === 2) &&
            !s.flip &&
            [-1, 0, 1].map((m) => (
              <path
                key={m}
                d={`M${730 + m * 60} ${120 - m * s.field * 3}V270`}
                stroke={m === 0 ? ochre : m > 0 ? teal : blue}
                strokeDasharray="5 5"
              />
            ))}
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
