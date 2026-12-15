import { gaussian, quadraticPacket } from "../physics/gaussian";
import { experimentById } from "./models";
import { curve, gold, trace, comparison } from "./figureGeometry";

const decimal = (n: number) => n.toFixed(2).replace(".", ",");

// Both packets have the same carrier, k₀=80 and ω₀=10.4. The second has a
// smaller dω/dk and a nonzero d²ω/dk². Rewind only with both packets off screen.
export function DispersionFigure({ time }: { time: number }) {
  const t = ((time * 1.4 + 6.5) % 20) - 6.5;
  return (
    <>
      {[false, true].map((dispersive, i) => {
        const y = 104 + 160 * i;
        const wave = (x: number) =>
          quadraticPacket(
            x - 0.3,
            t,
            0,
            0.05,
            80,
            10.4,
            dispersive ? 0.11 : 0.13,
            dispersive ? 0.00055 : 0,
          );
        return (
          <g key={i}>
            <text x="50" y={y - 65}>
              {dispersive
                ? "С дисперсией · групповая скорость меньше фазовой"
                : "Без дисперсии · скорости совпадают"}
            </text>
            <path d={"M50 " + y + "h610"} className="science-axis" />
            <text x="674" y={y + 6}>
              x
            </text>
            {[-1, 1].map((sign) => (
              <path
                key={sign}
                d={curve(
                  (u) => Math.sqrt(wave(u).density),
                  50,
                  660,
                  y,
                  16 * sign,
                  250,
                )}
                fill="none"
                stroke={comparison}
                strokeWidth="2"
                strokeDasharray="5 5"
              />
            ))}
            <path
              d={curve((u) => wave(u).re, 50, 660, y, 16, 450)}
              stroke={trace}
              strokeWidth="2.7"
              fill="none"
            />
          </g>
        );
      })}
    </>
  );
}

// Initial states, not successive times. Fourier conjugation of the real
// Gaussian of variance σ² gives momentum variance ℏ²/(4σ²).
export function UncertaintyFigure({ time }: { time: number }) {
  const sigma = 1.25 - 0.75 * Math.cos(time);
  return (
    <>
      {[sigma, 1 / (2 * sigma)].map((s, i) => {
        const x = 35 + 348 * i;
        return (
          <g key={i}>
            <text
              x={x + 145}
              y="44"
              textAnchor="middle"
              fill={i ? comparison : trace}
            >
              {i ? "Импульс · Δp = " : "Координата · Δx = "}
              {decimal(s)}
            </text>
            <path d={"M" + x + " 250h290m-145 0V64"} className="science-axis" />
            <path
              d={curve(
                (u) => gaussian(12 * u - 6, 0, 0, s, 0).density,
                x,
                x + 290,
                250,
                104,
                300,
              )}
              stroke={i ? comparison : trace}
              strokeWidth="3"
              fill="none"
            />
            <path
              d={
                "M" +
                (x + 145 - (145 * s) / 6) +
                " 219v31h" +
                (290 * s) / 6 +
                "v-31"
              }
              fill="none"
              stroke={gold}
              strokeDasharray="4 4"
            />
            {[-6, 0, 6].map((v) => (
              <text
                key={v}
                x={x + 145 + (145 * v) / 6}
                y="273"
                textAnchor="middle"
              >
                {v}
              </text>
            ))}
          </g>
        );
      })}
      <text x="360" y="324" textAnchor="middle">
        ℏ = 1 · Δx Δp = 1/2
      </text>
    </>
  );
}

export function MomentumShiftFigure({ time }: { time: number }) {
  const t = (time * 0.3) % 2;
  return (
    <>
      <path d="M56 263H660M315 263V60" className="science-axis" />
      <text x="56" y="38">
        |ψ(x,t)|²
      </text>
      <text x="655" y="38" textAnchor="end">
        t = {t.toFixed(3).replace(".", ",")}
      </text>
      <text x="674" y="269">
        x
      </text>
      {[0, 2].map((k, i) => (
        <g key={k}>
          <path
            d={curve(
              (u) => gaussian(14 * u - 6, t, 0, 0.9, k).density,
              56,
              660,
              263,
              418,
              280,
            )}
            fill="none"
            stroke={i ? comparison : trace}
            strokeWidth={i ? 2.5 : 4}
            strokeDasharray={i ? "7 5" : undefined}
          />
          <text
            x={i ? 460 : 260}
            y="323"
            textAnchor="middle"
            fill={i ? comparison : trace}
          >
            ⟨p⟩ = {k}
          </text>
        </g>
      ))}
      {[-4, 0, 4].map((v) => (
        <text key={v} x={56 + (604 * (v + 6)) / 14} y="287" textAnchor="middle">
          {v}
        </text>
      ))}
    </>
  );
}

export function GratingFigure() {
  const e = experimentById("diffraction")!;
  const intensity = (slits: number) => (u: number) => {
    const order = (u - 0.5) * 8;
    const angle = (Math.asin((order * 0.6) / 24) * 180) / Math.PI;
    return e.value(angle, { wavelength: 600, width: 8, spacing: 24, slits });
  };
  return (
    <>
      <text x="60" y="32">
        I / Iₘₐₓ
      </text>
      <text x="660" y="32" textAnchor="end">
        λ = 600 нм · a = 8 мкм · d = 24 мкм · N = 6
      </text>
      <path d="M60 55V258H660" className="science-axis" />
      {[-3, -2, -1, 0, 1, 2, 3].map((m) => (
        <g key={m}>
          <path
            d={"M" + (360 + 75 * m) + " 58V258"}
            className="science-axis"
            strokeDasharray="3 6"
          />
          <text x={360 + 75 * m} y="284" textAnchor="middle">
            {m}
          </text>
        </g>
      ))}
      <path
        d={curve(intensity(1), 60, 660, 258, 198, 480)}
        fill="none"
        stroke={comparison}
        strokeDasharray="7 5"
        strokeWidth="2"
      />
      <path
        d={curve(intensity(6), 60, 660, 258, 198, 960)}
        fill="none"
        stroke={trace}
        strokeWidth="2.5"
      />
      {[-3, 3].map((m) => (
        <circle key={m} cx={360 + 75 * m} cy="258" r="5" fill={gold} />
      ))}
      <text x="360" y="324" textAnchor="middle">
        d sin θ / λ
      </text>
    </>
  );
}

// Draw crests of the same plane wave k·r=2πm on either side. Their traces
// along the interface coincide by Snell's law, even at oblique incidence.
export function RefractionFigure({ id }: { id: string }) {
  return (
    <>
      <rect x="44" y="170" width="632" height="153" fill={comparison} opacity=".06" />
      <path d="M44 170H676M360 16V326" className="science-axis" />
      {[1, 1.5].map((n, i) => {
        const sin = Math.SQRT1_2 / n,
          cos = Math.sqrt(1 - sin * sin);
        const y = i ? 150 : -150;
        const color = i ? comparison : trace;
        const dx = (y * sin) / cos;
        const end = 360 + dx + " " + (170 + y);
        return (
          <g key={n}>
            <clipPath id={id + "-medium-" + i}>
              <rect x="44" y={i ? 170 : 20} width="632" height="150" />
            </clipPath>
            <g clipPath={"url(#" + id + "-medium-" + i + ")"}>
              {Array.from({ length: 15 }, (_, j) => {
                const x = 360 + ((j - 7) * 48) / Math.SQRT1_2;
                return (
                  <path
                    key={j}
                    d={"M" + x + " 170l" + (-y * cos) / sin + " " + y}
                    stroke={color}
                    opacity=".32"
                    strokeWidth="2"
                  />
                );
              })}
            </g>
            <path
              d={i ? "M360 170L" + end : "M" + end + "L360 170"}
              stroke={color}
              strokeWidth="3"
              markerEnd={"url(#" + id + "-arrow)"}
            />
            <rect
              x={i ? 56 : 445}
              y={i ? 277 : 25}
              width="215"
              height="36"
              rx="5"
              fill="#141720"
              opacity=".92"
            />
            <text
              x={i ? 70 : 643}
              y={i ? 300 : 50}
              textAnchor={i ? "start" : "end"}
            >
              {i ? "n₂ = 1,50 · θ₂ ≈ 28,1°" : "n₁ = 1 · θ₁ = 45°"}
            </text>
          </g>
        );
      })}
    </>
  );
}

export function FilmFigure({ id }: { id: string }) {
  // s-polarized or near-normal incidence. The two emerging rays are parallel.
  const inside = Math.asin(0.5 / 1.5);
  const x = 274,
    dx = 120 * Math.tan(inside),
    outer = 106 * Math.tan(Math.PI / 6);
  const ray = (a: number, b: number, c: number, d: number, color: string) => (
    <path
      d={"M" + a + " " + b + "L" + c + " " + d}
      stroke={color}
      strokeWidth="3"
      markerEnd={"url(#" + id + "-arrow)"}
    />
  );
  return (
    <>
      <rect x="43" y="143" width="634" height="120" fill={comparison} opacity=".08" />
      <path d="M43 143H677M43 263H677" className="science-axis" />
      {ray(x - outer, 37, x, 143, trace)}
      {ray(x, 143, x + outer, 37, trace)}
      {ray(x, 143, x + dx, 263, comparison)}
      {ray(x + dx, 263, x + 2 * dx, 143, comparison)}
      {ray(x + 2 * dx, 143, x + 2 * dx + outer, 37, comparison)}
      <text x="67" y="93">
        Воздух
      </text>
      <text x="67" y="211">
        Плёнка · n = 1,5
      </text>
      <text x="67" y="313">
        Воздух
      </text>
      <text x="655" y="110" textAnchor="end" fill={trace}>
        Скачок фазы π
      </text>
      <text x="655" y="237" textAnchor="end" fill={comparison}>
        Без скачка фазы
      </text>
      <text x="656" y="313" textAnchor="end">
        s-поляризация
      </text>
    </>
  );
}
