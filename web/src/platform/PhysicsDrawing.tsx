import { useId } from "react";
import { DopplerFigure, SolenoidFigure, ToroidFigure } from "./FieldFigures";
import { curve, gold, ink, linePath, trace, comparison } from "./figureGeometry";
import {
  DispersionFigure,
  FilmFigure,
  GratingFigure,
  MomentumShiftFigure,
  RefractionFigure,
  UncertaintyFigure,
} from "./WaveFigures";
import { springState } from "./models";
import {
  rutherfordPath,
  franckCurrent,
  MERCURY_EXCITATION_EV,
  orbitalDensity,
} from "../atomic/physics";
import {
  inductionAt,
  loopPosition,
  rlAt,
  oscillatorAt,
  coherenceAt,
  polarizerAt,
  superpositionAt,
  selectorAt,
  type Knobs,
  type WorkshopId,
} from "./workshops";
export type DrawingKind =
  | WorkshopId
  | "cyclotron"
  | "doppler"
  | "solenoid"
  | "toroid"
  | "damping"
  | "mechanical"
  | "quarter-wave"
  | "franck"
  | "zeeman"
  | "shells"
  | "radial"
  | "magnetic"
  | "gauss"
  | "phasors"
  | "quantum-oscillator"
  | "flux"
  | "ampere"
  | "magnetization"
  | "spring"
  | "wave"
  | "standing"
  | "packet"
  | "phase-shift"
  | "uncertainty"
  | "refraction"
  | "film"
  | "grating"
  | "rings"
  | "diffraction"
  | "levels"
  | "scattering"
  | "density"
  | "tunnel"
  | "threshold"
  | "orbital"
  | "hybrid";
export function PhysicsDrawing({
  kind,
  t = 0,
  p = {},
  source = true,
  inserted = true,
  initial = 0,
  label,
}: {
  kind: DrawingKind;
  t?: number;
  p?: Knobs;
  source?: boolean;
  inserted?: boolean;
  initial?: number;
  label: string;
}) {
  const id = useId().replaceAll(":", "");
  const arrow = (
    x: number,
    y: number,
    dx: number,
    dy: number,
    color = comparison,
    text?: string,
  ) =>
    Math.hypot(dx, dy) < 1e-6 ? null : (
      <g>
        <path
          d={`M${x} ${y}l${dx} ${dy}`}
          stroke={color}
          strokeWidth="3"
          markerEnd={`url(#${id}-arrow)`}
        />
        {text && (
          <text x={x + dx + 8} y={y + dy - 7} fill={color}>
            {text}
          </text>
        )}
      </g>
    );
  const axis = <path d="M60 270H660M70 280V45" className="science-axis" />;
  let art;
  if (kind === "induction") {
    const b = p.b ?? 0.5,
      v = (p.speed ?? 0.5) * (p.direction ?? 1),
      x = loopPosition(t, v),
      s = inductionAt(x, v, b),
      px = 260 + x * 120;
    art = (
      <>
        <rect
          x="260"
          y="70"
          width="240"
          height="170"
          rx="4"
          fill={comparison}
          opacity=".08"
        />
        {Array.from({ length: 24 }, (_, i) => (
          <g key={i}>
            <circle
              cx={280 + (i % 6) * 40}
              cy={90 + Math.floor(i / 6) * 44}
              r="7"
              stroke={comparison}
              fill="none"
              opacity=".5"
            />
            <circle
              cx={280 + (i % 6) * 40}
              cy={90 + Math.floor(i / 6) * 44}
              r="2"
              fill={comparison}
            />
          </g>
        ))}
        <text x="270" y="50" fill={comparison}>
          B к наблюдателю
        </text>
        <path
          d={`M${px} 125h120v60h-120Z`}
          fill={gold}
          fillOpacity=".07"
          stroke={gold}
          strokeWidth="5"
        />
        {arrow(px + 60, 85, v * 60, 0, gold, "v")}
        {s.emf !== 0 && arrow(px + 60, 125, s.emf > 0 ? -35 : 35, 0, trace)}
        <text x="55" y="290">
          NΦ: {s.flux.toFixed(2)} Вб
        </text>
        <text x="395" y="290" fill={s.emf === 0 ? ink : gold}>
          ЭДС: {s.emf.toFixed(2)} В
        </text>
        <text x="55" y="320" className="science-muted">
          {s.overlap === 0
            ? "Вне поля"
            : s.overlap === 1
              ? "Внутри: поток постоянен"
              : s.emf < 0
                ? "Вход: поток растёт"
                : "Выход: поток убывает"}
        </text>
      </>
    );
  } else if (kind === "rl") {
    const s = rlAt(initial, source, p.r ?? 20, p.l ?? 1, t * 0.05),
      bright = Math.min(1, s.current / 0.25),
      // Distance along the schematic circuit must increase with ∫ I dt,
      // not t I(t), which can run backwards during discharge.
      dot = (s.charge * 10000) % 1200;
    art = (
      <>
        <path
          d="M140 175V90H240M450 90H580V250H140V190"
          className="science-wire"
        />
        <path
          d={linePath(
            Array.from({ length: 121 }, (_, i) => [
              240 + i * 1.75,
              90 + Math.sin((i / 120) * Math.PI * 12) * 18,
            ]),
          )}
          stroke={trace}
          strokeWidth="3"
          fill="none"
        />
        <rect
          x="557"
          y="155"
          width="46"
          height="66"
          rx="6"
          fill={gold}
          fillOpacity={0.05 + bright * 0.55}
          stroke={gold}
        />
        <text x="614" y="196">
          R
        </text>
        <text x="330" y="50" fill={trace}>
          L
        </text>
        <path
          d={source ? "M114 175H166M125 190H155" : "M140 175V190"}
          stroke={source ? comparison : "#9099b0"}
          strokeWidth="4"
        />
        <text x="40" y="160">
          {source ? "U = 5 В" : "U = 0"}
        </text>
        <circle
          cx={
            dot < 440
              ? 140 + dot
              : dot < 600
                ? 580
                : dot < 1040
                  ? 580 - (dot - 600)
                  : 140
          }
          cy={
            dot < 440
              ? 90
              : dot < 600
                ? 90 + dot - 440
                : dot < 1040
                  ? 250
                  : 250 - (dot - 1040)
          }
          r="4"
          fill={comparison}
          opacity={bright}
        />
        {s.current > 1e-6 && arrow(250, 250, -60, 0, comparison, "I")}
        <text x="70" y="310">
          I = {s.current.toFixed(3)} А
        </text>
        <text x="310" y="310">
          W = {s.energy.toFixed(4)} Дж
        </text>
        <text x="540" y="310">
          τ = {s.tau.toFixed(3)} с
        </text>
      </>
    );
  } else if (kind === "resonance" || kind === "spring") {
    const s =
      kind === "spring"
        ? springState(t, { mass: 1, stiffness: 4, amplitude: 0.7, damping: 0 })
        : oscillatorAt(p.ratio ?? 1, p.damping ?? 0.12, t);
    const x = 390 + s.x * 95;
    art = (
      <>
        <path d="M100 60V245M100 245H650" className="science-axis" />
        <path
          d={linePath(
            Array.from({ length: 61 }, (_, i) => [
              100 + ((x - 140) * i) / 60,
              170 +
                (i === 0 || i === 60 ? 0 : Math.sin((i * Math.PI) / 2) * 15),
            ]),
          )}
          fill="none"
          stroke={trace}
          strokeWidth="3"
        />
        <rect
          x={x - 40}
          y="130"
          width="80"
          height="80"
          rx="10"
          fill={trace}
          fillOpacity=".15"
          stroke={trace}
          strokeWidth="2"
        />
        <text x={x} y="177" textAnchor="middle">
          m
        </text>
        {arrow(
          x,
          110,
          ("force" in s ? s.force : -4 * s.x) * 90,
          0,
          gold,
          kind === "spring" ? "−kx" : "F(t)",
        )}
        <path d="M390 230V255" stroke={ink} />
        <text x="390" y="280" textAnchor="middle">
          x = 0
        </text>
        <text x="60" y="320">
          x = {s.x.toFixed(3)} м
        </text>
        <text x="310" y="320">
          v = {s.v.toFixed(3)} м/с
        </text>
        <text x="555" y="320">
          t = {t.toFixed(1)} с
        </text>
      </>
    );
  } else if (kind === "coherence") {
    const wave = p.wavelength ?? 550,
      d = p.separation ?? 0.3,
      gamma = p.coherence ?? 1;
    art = (
      <>
        <path
          d="M170 55V125M170 145V195M170 215V290"
          stroke={ink}
          strokeWidth="7"
        />
        <text x="120" y="32">
          Две щели
        </text>
        <defs>
          <clipPath id={`${id}-field`}>
            <rect x="177" y="60" width="310" height="230" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}-field)`}>
          {[135, 205].flatMap((cy, j) =>
            Array.from({ length: 9 }, (_, i) => (
              <circle
                key={`${j}-${i}`}
                cx="170"
                cy={cy}
                r={i * 43 + ((t * 35) % 43)}
                fill="none"
                stroke={j ? comparison : trace}
                opacity=".4"
                strokeWidth="2"
              />
            )),
          )}
        </g>
        {Array.from({ length: 160 }, (_, i) => {
          const intensity = coherenceAt(
            (i / 159 - 0.5) * 0.02,
            wave,
            d,
            gamma,
          ).intensity;
          return (
            <rect
              key={i}
              x="500"
              y={60 + i * 1.4}
              width="38"
              height="1.5"
              fill={trace}
              opacity={intensity}
            />
          );
        })}
        <path
          d={linePath(
            Array.from({ length: 160 }, (_, i) => [
              558 +
                coherenceAt((i / 159 - 0.5) * 0.02, wave, d, gamma).intensity *
                  100,
              60 + i * 1.4,
            ]),
          )}
          fill="none"
          stroke={comparison}
          strokeWidth="2"
        />
        <text x="495" y="32">
          Экран
        </text>
        <text x="575" y="32">
          I / 4Iₛ
        </text>
        <text x="60" y="320">
          Видность: {gamma.toFixed(2)}
        </text>
        <text x="380" y="320">
          {gamma === 0
            ? "Полос нет"
            : "Период: " +
              (coherenceAt(0, wave, d, gamma).period * 1000).toFixed(2) +
              " мм"}
        </text>
      </>
    );
  } else if (kind === "polarizers") {
    const a = p.middle ?? 45,
      b = p.analyzer ?? 90,
      s = polarizerAt(a, b, inserted),
      angles = [0, a, b],
      field = [1, s.middleField, s.exitField],
      levels = [0.5, s.afterMiddle, s.intensity];
    art = (
      <>
        <text x="45" y="60">
          Неполяризованный вход
        </text>
        <path d="M35 160H180" stroke={gold} strokeWidth="10" opacity=".85" />
        {angles.map((angle, i) => {
          const x = 180 + i * 190,
            r = (angle * Math.PI) / 180;
          return (
            <g key={i}>
              <path
                d={`M${x} 160h${i === 2 ? 80 : 190}`}
                stroke={gold}
                strokeWidth={3 + levels[i] * 14}
                opacity={levels[i]}
              />
              <ellipse
                cx={x}
                cy="160"
                rx="32"
                ry="72"
                opacity={i === 1 && !inserted ? 0.25 : 1}
                fill="#171b27"
                stroke={i === 1 ? comparison : trace}
                strokeWidth="2"
              />
              <path
                d={`M${x - Math.sin(r) * 26} ${160 + Math.cos(r) * 62}L${x + Math.sin(r) * 26} ${160 - Math.cos(r) * 62}`}
                stroke={i === 1 ? comparison : trace}
                opacity={i === 1 && !inserted ? 0.25 : 1}
                strokeWidth="4"
              />
              {(i !== 1 || inserted) &&
                arrow(
                  x,
                  160,
                  Math.sin(r) * 22 * Math.cos(t * 4) * field[i],
                  -Math.cos(r) * 52 * Math.cos(t * 4) * field[i],
                  ink,
                )}
              <text x={x} y="265" textAnchor="middle">
                {i === 1 && !inserted ? "Убран" : `${angle}°`}
              </text>
              <text x={x} y="295" textAnchor="middle">
                {(levels[i] * 100).toFixed(1)}%
              </text>
            </g>
          );
        })}
      </>
    );
  } else if (kind === "superposition" || kind === "density") {
    const w = p.weight ?? 0.5,
      phase = p.phase ?? 0,
      clock = t * 0.12,
      s = superpositionAt(0.5, w, phase, clock);
    art = (
      <>
        {axis}
        <path d="M70 50V270H650V50" stroke={gold} strokeWidth="4" fill="none" />
        <path
          d={curve(
            (x) => superpositionAt(x, w, phase, clock).density,
            70,
            650,
            270,
            62,
          )}
          fill="none"
          stroke={trace}
          strokeWidth="3"
        />
        <path
          d={curve((x) => 2 * Math.sin(Math.PI * x) ** 2, 70, 650, 270, 62)}
          fill="none"
          stroke={comparison}
          strokeDasharray="5 5"
          opacity=".5"
        />
        <path
          d={`M${70 + 580 * s.mean} 50V270`}
          stroke={gold}
          strokeDasharray="4 6"
        />
        <text x="70" y="30">
          Плотность |ψ|²
        </text>
        <text x="70" y="303">
          0
        </text>
        <text x="645" y="303">
          1
        </text>
        <text x="200" y="320">
          ⟨x⟩ = {s.mean.toFixed(3)}
        </text>
        <text x="440" y="320" fill={comparison}>
          Пунктир: n = 1
        </text>
      </>
    );
  } else if (kind === "selector") {
    const e = p.electric ?? 1,
      b = p.magnetic ?? 1,
      v = p.velocity ?? 1,
      q = p.charge ?? 1,
      clock = t % 4,
      point = selectorAt(clock, e, b, v, q),
      // Use one length scale for both axes so pure magnetic motion stays
      // circular. Fit the full four-unit flight rather than clipping the path.
      flight = Array.from({ length: 161 }, (_, i) =>
        selectorAt(i / 40, e, b, v, q),
      ),
      fromX = Math.min(...flight.map((f) => f.x)),
      toX = Math.max(...flight.map((f) => f.x)),
      fromY = Math.min(...flight.map((f) => f.y)),
      toY = Math.max(...flight.map((f) => f.y)),
      scale = Math.min(120, 500 / (toX - fromX || 1), 156 / (toY - fromY || 1)),
      screenX = (u: number) => 360 + scale * (u - (toX + fromX) / 2),
      screenY = (u: number) => 170 - scale * (u - (toY + fromY) / 2),
      x = screenX(point.x),
      y = screenY(point.y),
      vectorScale = 30 / Math.max(1, Math.hypot(point.vx, point.vy));
    art = (
      <>
        <defs>
          <clipPath id={`${id}-beam`}>
            <rect x="40" y="55" width="640" height="230" />
          </clipPath>
        </defs>
        <path d="M70 55H650M70 285H650" stroke={gold} strokeWidth="5" />
        <text x="70" y="35">
          {`E ${e === 0 ? "= 0" : "вверх"} · B ${b === 0 ? "= 0" : "к наблюдателю"}`}
        </text>
        {b > 0 &&
          Array.from({ length: 12 }, (_, i) => (
            <circle
              key={i}
              cx={130 + (i % 6) * 90}
              cy={110 + Math.floor(i / 6) * 110}
              r="3"
              fill={comparison}
              opacity=".4"
            />
          ))}
        <g clipPath={`url(#${id}-beam)`}>
          <path
            d={linePath(
              Array.from({ length: 160 }, (_, i) => {
                const s = selectorAt((clock * i) / 159, e, b, v, q);
                return [screenX(s.x), screenY(s.y)];
              }),
            )}
            fill="none"
            stroke={trace}
            strokeWidth="3"
          />
          <circle cx={x} cy={y} r="7" fill={ink} />
          {arrow(
            x,
            y,
            point.vx * vectorScale,
            -point.vy * vectorScale,
            trace,
            "v",
          )}
        </g>
        <text x="70" y="320">
          q = {q > 0 ? "+1" : "−1"}
        </text>
        <text x="300" y="320">
          {b === 0 && e === 0
            ? "Оба поля выключены"
            : Math.abs(e - v * b) < 1e-8
              ? "Силы компенсируются"
              : `Начальная Fᵧ = ${(q * (e - v * b)).toFixed(2)}`}
        </text>
      </>
    );
  } else if (kind === "cyclotron") {
    // B points out of the screen. A positive charge then turns clockwise.
    const c = Math.cos(t),
      s = Math.sin(t),
      x = 225 + 95 * c,
      y = 175 + 95 * s;
    art = (
      <>
        <circle cx="225" cy="175" r="95" className="science-axis" />
        {arrow(x, y, -65 * s, 65 * c, comparison)}
        {arrow(x, y, -76 * c, -76 * s, gold)}
        <circle cx={x} cy={y} r="7" fill={trace} />
        <text x="430" y="95">
          B ⊙ · к наблюдателю
        </text>
        <text x="430" y="140" fill={trace}>
          q &gt; 0 · E = 0
        </text>
        <text x="430" y="205" fill={comparison}>
          v⊥ · по касательной
        </text>
        <text x="430" y="250" fill={gold}>
          F · по радиусу внутрь
        </text>
      </>
    );
  } else if (kind === "magnetic") {
    art = (
      <>
        {[45, 80, 115].map((r, i) => (
          <g key={r}>
            <circle cx="360" cy="165" r={r} className="science-axis" />
            {arrow(
              360 + Math.cos(t * 0.4 + i) * r,
              165 + Math.sin(t * 0.4 + i) * r,
              Math.sin(t * 0.4 + i) * 24,
              -Math.cos(t * 0.4 + i) * 24,
              trace,
            )}
          </g>
        ))}
        <circle cx="360" cy="165" r="15" fill={gold} />
        <circle cx="360" cy="165" r="4" fill="#171b27" />
        <text x="500" y="172">
          I к наблюдателю
        </text>
        <text x="90" y="320">
          Поле окружает ток: B ∝ 1/r
        </text>
      </>
    );
  } else if (kind === "gauss") {
    art = (
      <>
        <rect
          x="245"
          y="85"
          width="230"
          height="175"
          rx="4"
          fill={trace}
          fillOpacity=".08"
          stroke={trace}
          strokeWidth="2"
        />
        {[115, 160, 205, 245].map((y) => (
          <g key={y}>{arrow(80, y, 545, 0, comparison)}</g>
        ))}
        {arrow(245, 170, -70, 0, gold, "n")}
        {arrow(475, 170, 70, 0, gold, "n")}
        <text x="110" y="65">
          Вход: −BS
        </text>
        <text x="475" y="65">
          Выход: +BS
        </text>
        <text x="235" y="305">
          Замкнутая поверхность: Φ = 0
        </text>
        <text x="240" y="335" className="science-muted">
          Поле внутри при этом ненулевое
        </text>
      </>
    );
  } else if (kind === "phasors") {
    const a = t * 0.8,
      b = a + Math.PI / 3,
      x1 = 80 * Math.cos(a),
      y1 = -80 * Math.sin(a),
      x2 = 80 * Math.cos(b),
      y2 = -80 * Math.sin(b);
    art = (
      <>
        <path d="M60 180H665M250 50V310" className="science-axis" />
        <circle cx="250" cy="180" r="80" className="science-axis" />
        <circle
          cx="250"
          cy="180"
          r={80 * Math.sqrt(3)}
          className="science-axis"
        />
        {arrow(250, 180, x1, y1, trace, "A₁")}
        {arrow(250 + x1, 180 + y1, x2, y2, comparison, "A₂")}
        {arrow(250, 180, x1 + x2, y1 + y2, gold, "A₁ + A₂")}
        <path
          d={`M${250 + x1 + x2} ${180 + y1 + y2}V180`}
          stroke={gold}
          strokeDasharray="4 5"
        />
        <circle cx={250 + x1 + x2} cy="180" r="5" fill={gold} />
        <text x="475" y="105">
          Одна частота
        </text>
        <text x="475" y="140">
          Разность фаз: 60°
        </text>
        <text x="465" y="225">
          x = x₁ + x₂
        </text>
        <text x="95" y="335">
          Проекция суммы векторов даёт суммарное колебание
        </text>
      </>
    );
  } else if (kind === "quantum-oscillator") {
    const xscreen = (x: number) => 360 + 84 * x;
    art = (
      <>
        <path d="M90 190H655M90 320H655" className="science-axis" />
        <path
          d={curve((u) => 0.5 * (6 * u - 3) ** 2, 108, 612, 190, 28)}
          fill="none"
          stroke={trace}
          strokeWidth="3"
        />
        {[0.5, 1.5, 2.5].map((energy, n) => (
          <g key={n}>
            <path
              d={`M${xscreen(-Math.sqrt(2 * energy))} ${190 - 28 * energy}H${xscreen(Math.sqrt(2 * energy))}`}
              stroke={n === 0 ? gold : comparison}
              strokeWidth="2"
            />
            <text x="560" y={195 - 28 * energy}>
              E{["₀", "₁", "₂"][n]} = {energy.toLocaleString("ru-RU")}
            </text>
          </g>
        ))}
        {[-1, 1].map((x) => (
          <path
            key={x}
            d={`M${xscreen(x)} 176V320`}
            stroke={gold}
            strokeDasharray="4 5"
          />
        ))}
        <path
          d={curve(
            (u) => Math.exp(-((6 * u - 3) ** 2)) / Math.sqrt(Math.PI),
            108,
            612,
            320,
            120,
          )}
          fill="none"
          stroke={comparison}
          strokeWidth="3"
        />
        <text x="95" y="35">
          V = x²/2 · ℏ = m = ω = 1
        </text>
        <text x="95" y="237">
          |ψ₀|²: стационарная плотность
        </text>
        <text x="95" y="345">
          Пунктир: точки V = E₀; плотность есть и за ними
        </text>
      </>
    );
  } else if (kind === "flux" || kind === "ampere") {
    const a = kind === "ampere" ? (Math.PI / 2) * (1 - Math.exp(-t)) : t * 0.5,
      c = Math.cos(a),
      s = Math.sin(a);
    art = (
      <>
        {[90, 150, 210].map((y) => (
          <g key={y}>
            {arrow(80, y, 560, 0, comparison, y === 90 ? "B" : undefined)}
          </g>
        ))}
        <path
          d={`M${360 - c * 100} ${165 + s * 28 - 75}L${360 + c * 100} ${165 - s * 28 - 75}L${360 + c * 100} ${165 - s * 28 + 75}L${360 - c * 100} ${165 + s * 28 + 75}Z`}
          fill={trace}
          fillOpacity=".16"
          stroke={trace}
          strokeWidth="3"
        />
        {arrow(360, 165, s * 100, c * 28, gold, "n")}
        <text x="90" y="315">
          {kind === "flux"
            ? `Φ / BS = ${s.toFixed(2)}`
            : "Момент сил стремится совместить μ с B"}
        </text>
        {kind === "ampere" && (
          <text x="90" y="40">
            Рамка с током · μ направлен по n
          </text>
        )}
      </>
    );
  } else if (kind === "magnetization") {
    art = (
      <>
        {Array.from({ length: 24 }, (_, i) => {
          const x = 100 + (i % 8) * 72,
            y = 100 + Math.floor(i / 8) * 65,
            a = Math.sin(i * 7) * 1.2 * (0.5 + 0.5 * Math.cos(t * 0.5));
          return (
            <g key={i}>
              {arrow(
                x,
                y,
                Math.cos(a) * 34,
                Math.sin(a) * 34,
                i % 3 ? trace : comparison,
              )}
            </g>
          );
        })}
        <text x="80" y="40">
          Магнитные моменты в веществе
        </text>
        <text x="80" y="315">
          Схема ориентации моментов, не модель гистерезиса
        </text>
      </>
    );
  } else if (kind === "wave") {
    const field = (x: number) => Math.sin(4 * Math.PI * x - 2 * t);
    art = (
      <>
        <text x="65" y="34">
          Плоская волна в вакууме · распространение вдоль +x
        </text>
        {[110, 244].map((y, i) => (
          <g key={y}>
            <path d={"M90 " + y + "H650"} className="science-axis" />
            <path
              d={curve(field, 90, 650, y, 45)}
              stroke={i ? comparison : trace}
              strokeWidth="3"
              fill="none"
            />
            <path
              d={"M370 " + y + "v" + -45 * field(0.5)}
              stroke={gold}
              strokeWidth="2"
            />
            <circle cx="370" cy={y - 45 * field(0.5)} r="5" fill={gold} />
            <text x="24" y={y + 6} fill={i ? comparison : trace}>
              {i ? "Bz/B₀" : "Eᵧ/E₀"}
            </text>
            <text x="662" y={y + 6}>
              x
            </text>
          </g>
        ))}
        <text x="90" y="330">
          Поля синфазны и взаимно перпендикулярны · B₀ = E₀/c
        </text>
      </>
    );
  } else if (kind === "damping") {
    art = (
      <>
        <path d="M70 45V305M60 186H655" className="science-axis" />
        <text x="38" y="60">
          x
        </text>
        <text x="662" y="195">
          t
        </text>
        {[0.25, 1, 2].map((damping, i) => {
          const color = [trace, comparison, gold][i];
          return (
            <g key={damping}>
              <path
                d={curve(
                  (u) =>
                    springState(12 * u, {
                      mass: 1,
                      stiffness: 1,
                      amplitude: 1,
                      damping,
                    }).x,
                  70,
                  650,
                  186,
                  118,
                )}
                stroke={color}
                fill="none"
                strokeWidth="3"
              />
              <text x={75 + 196 * i} y="329" fill={color}>
                {["β = 0,25 ω₀", "β = ω₀", "β = 2 ω₀"][i]}
              </text>
            </g>
          );
        })}
      </>
    );
  } else if (kind === "doppler") {
    art = <DopplerFigure />;
  } else if (kind === "solenoid") {
    art = <SolenoidFigure />;
  } else if (kind === "toroid") {
    art = <ToroidFigure id={id} />;
  } else if (kind === "packet") {
    art = <DispersionFigure time={t} />;
  } else if (kind === "uncertainty") {
    art = <UncertaintyFigure time={t} />;
  } else if (kind === "phase-shift") {
    art = <MomentumShiftFigure time={t} />;
  } else if (kind === "refraction") {
    art = <RefractionFigure id={id} />;
  } else if (kind === "film") {
    art = <FilmFigure id={id} />;
  } else if (kind === "grating") {
    art = <GratingFigure />;
  } else if (kind === "standing" || kind === "mechanical") {
    const wave = (x: number) =>
      kind === "standing"
        ? Math.sin(4 * Math.PI * x) * Math.cos(t * 2)
        : Math.cos(4 * Math.PI * x - 2 * t);
    art = (
      <>
        <path d="M60 175H670" className="science-axis" />
        <path
          d={curve(wave, 70, 650, 175, 75)}
          stroke={trace}
          strokeWidth="3"
          fill="none"
        />
        {Array.from({ length: 21 }, (_, i) => {
          const x = i / 20;
          return (
            <circle
              key={i}
              cx={70 + 580 * x}
              cy={175 - 75 * wave(x)}
              r={i === 10 ? 6 : 2.5}
              fill={i === 10 ? gold : comparison}
            />
          );
        })}
        <text x="70" y="35">
          {kind === "standing"
            ? "Узлы неподвижны"
            : "Направление распространения →"}
        </text>
        <text x="70" y="315">
          {kind === "mechanical"
            ? "Поперечная бегущая волна"
            : "Сумма двух встречных волн одной частоты"}
        </text>
      </>
    );
  } else if (kind === "rings") {
    art = (
      <>
        <circle cx="330" cy="165" r="125" fill="#161824" />
        {Array.from({ length: 70 }, (_, i) => (
          <circle
            key={i}
            cx="330"
            cy="165"
            r={(i + 1) * 1.7}
            fill="none"
            stroke={trace}
            strokeWidth="2"
            opacity={Math.sin(((i + 1) / 70) ** 2 * 7 * Math.PI) ** 2}
          />
        ))}
        <circle cx="330" cy="165" r="4" fill="#10121a" />
        <text x="70" y="35">
          Равная толщина зазора — равная фаза
        </text>
        <text x="70" y="315">
          Отражённый свет · в центре оптический контакт
        </text>
      </>
    );
  } else if (kind === "diffraction") {
    const sinc = (x: number) => (Math.abs(x) < 1e-6 ? 1 : Math.sin(x) / x);
    art = (
      <>
        <path d="M170 55V143M170 197V280" stroke={ink} strokeWidth="6" />
        <defs>
          <clipPath id={id + "-diffraction"}>
            <rect x="176" y="55" width="305" height="230" />
          </clipPath>
        </defs>
        <g clipPath={"url(#" + id + "-diffraction)"}>
          {[150, 160, 170, 180, 190].flatMap((y) =>
            Array.from({ length: 8 }, (_, i) => (
              <circle
                key={y + "-" + i}
                cx="170"
                cy={y}
                r={20 + i * 43}
                fill="none"
                stroke={trace}
                opacity=".22"
                strokeWidth="1.5"
              />
            )),
          )}
        </g>
        <text x="110" y="32">
          Щель
        </text>
        {Array.from({ length: 150 }, (_, i) => (
          <rect
            key={i}
            x="505"
            y={60 + i * 1.45}
            width="35"
            height="1.6"
            fill={trace}
            opacity={sinc((i / 149 - 0.5) * 16) ** 2}
          />
        ))}
        <path
          d={linePath(
            Array.from({ length: 150 }, (_, i) => [
              560 + sinc((i / 149 - 0.5) * 16) ** 2 * 100,
              60 + i * 1.45,
            ]),
          )}
          stroke={comparison}
          fill="none"
          strokeWidth="2"
        />
        <text x="490" y="32">
          Дальнее поле
        </text>
        <text x="70" y="315">
          Первый минимум: a sin θ = λ
        </text>
      </>
    );
  } else if (kind === "quarter-wave") {
    art = (
      <g textAnchor="middle">
        <circle
          cx="111"
          cy="163"
          r="54"
          stroke={trace}
          strokeWidth="4"
          fill="none"
        />
        <text x="111" y="278">
          Круговая
        </text>
        {arrow(189, 163, 58, 0)}
        <rect
          x="258"
          y="78"
          width="60"
          height="170"
          rx="8"
          stroke={gold}
          fill={gold}
          fillOpacity=".08"
        />
        <text x="288" y="169">
          λ/4
        </text>
        <text x="288" y="278">
          Пластинка
        </text>
        {arrow(332, 163, 46, 0)}
        <path d="M414 201l76 -76" stroke={trace} strokeWidth="4" />
        <text x="452" y="278">
          Линейная
        </text>
        {arrow(513, 163, 42, 0)}
        <circle cx="620" cy="163" r="51" fill="none" stroke={gold} />
        <path d="M584 127l72 72" stroke={gold} strokeWidth="3" />
        <text x="620" y="85">
          I = 0
        </text>
        <text x="620" y="278">
          Анализатор
        </text>
      </g>
    );
  } else if (kind === "franck") {
    art = (
      <>
        {axis}
        <text x="70" y="32">
          Ток коллектора · усл. ед.
        </text>
        <path
          d={curve((u) => franckCurrent(u * 25), 70, 650, 270, 190)}
          stroke={trace}
          strokeWidth="3"
          fill="none"
        />
        {[1, 2, 3, 4, 5].map((k) => {
          const v = k * MERCURY_EXCITATION_EV,
            x = 70 + (v / 25) * 580;
          return (
            <g key={k}>
              <path
                d={`M` + x + " 60V270"}
                stroke={gold}
                strokeDasharray="4 5"
              />
              <text x={x} y="296" textAnchor="middle">
                {v.toFixed(1).replace(".", ",")}
              </text>
            </g>
          );
        })}
        <text x="360" y="332" textAnchor="middle">
          Ускоряющее напряжение, В
        </text>
      </>
    );
  } else if (kind === "shells") {
    art = (
      <g textAnchor="middle">
        <text x="360" y="60">
          n = 2 · четыре пространственные орбитали
        </text>
        {["2s", "2p", "2p", "2p"].map((name, i) => {
          const x = 117 + i * 137 + (i ? 70 : 0);
          return (
            <g key={i}>
              <text x={x} y="115">
                {name}
              </text>
              <rect
                x={x - 50}
                y="140"
                width="100"
                height="85"
                rx="8"
                fill="none"
                stroke={trace}
                strokeWidth="2"
              />
              {arrow(x - 16, 206, 0, -47, comparison)}
              {arrow(x + 16, 159, 0, 47, gold)}
              <text x={x} y="266">
                m = {["0", "−1", "0", "+1"][i]}
              </text>
            </g>
          );
        })}
      </g>
    );
  } else if (kind === "zeeman") {
    art = (
      <>
        {arrow(61, 273, 0, -220)}
        <text x="54" y="40">
          E
        </text>
        <text x="102" y="133">
          2p
        </text>
        <text x="102" y="270">
          1s
        </text>
        <path
          d="M140 127H305M140 264H570"
          fill="none"
          stroke={trace}
          strokeWidth="3"
        />
        {[-1, 0, 1].map((m) => {
          const y = 127 - 50 * m;
          return (
            <g key={m}>
              <path
                d={"M305 127L445 " + y + "H570"}
                fill="none"
                stroke={comparison}
                strokeWidth="2.5"
              />
              <text x="590" y={y + 6}>
                m = {m > 0 ? "+1" : m}
              </text>
            </g>
          );
        })}
        <text x="590" y="270">
          m = 0
        </text>
        <text x="189" y="317">
          B = 0
        </text>
        <text x="477" y="317">
          B &gt; 0
        </text>
      </>
    );
  } else if (kind === "radial") {
    const rho = (r: number) => orbitalDensity(1, 0, 0, r, 1);
    art = (
      <>
        {axis}
        <text x="70" y="30" fill={trace}>
          |ψ|²
        </text>
        <text x="260" y="30" fill={comparison}>
          4πr²|ψ|²
        </text>
        <path
          d={curve((u) => rho(5 * u) / rho(0), 70, 650, 270, 185)}
          stroke={trace}
          strokeWidth="3"
          fill="none"
        />
        <path
          d={curve(
            (u) => ((5 * u) ** 2 * rho(5 * u)) / rho(1),
            70,
            650,
            270,
            185,
          )}
          stroke={comparison}
          strokeWidth="3"
          fill="none"
        />
        <path d="M186 85V270" stroke={gold} strokeDasharray="4 5" />
        <text x="70" y="300">
          0
        </text>
        <text x="186" y="300" textAnchor="middle">
          a₀
        </text>
        <text x="650" y="300" textAnchor="end">
          5a₀
        </text>
        <text x="682" y="276">
          r
        </text>
      </>
    );
  } else if (kind === "levels") {
    // The vertical gaps follow Eₙ ∝ −1/n² for hydrogen.
    const levelY = (n: number) => 50 + 250 / (n * n);
    const upper = levelY(3);
    const lower = levelY(2);
    const emissionY = (upper + lower) / 2;
    art = (
      <g className="energy-diagram">
        <path
          d="M51 305V63"
          stroke="#858fa6"
          strokeWidth="2"
          markerEnd={`url(#${id}-arrow)`}
        />
        <text x="51" y="48" textAnchor="middle">
          E
        </text>
        <text x="141" y="43">
          Уровни водорода
        </text>
        {[3, 2, 1].map((n) => {
          const y = levelY(n);
          return (
            <g key={n}>
              <path
                d={`M141 ${y}H380`}
                stroke={n === 1 ? "#858fa6" : trace}
                strokeWidth="3"
                strokeLinecap="round"
              />
              <text x="123" y={y} textAnchor="end" dominantBaseline="middle">
                n = {n}
              </text>
            </g>
          );
        })}
        {arrow(305, upper, 0, lower - upper, gold)}
        <path
          d={`M313 ${emissionY}H429`}
          stroke={gold}
          strokeWidth="2"
          strokeDasharray="4 6"
          opacity=".55"
        />
        <path
          d={curve(
            (u) => Math.sin(u * 8 * Math.PI - t * 3) * Math.sin(u * Math.PI),
            429,
            658,
            emissionY,
            18,
          )}
          stroke={gold}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <text x="429" y="155">
          Испускание фотона
        </text>
        <text x="429" y="195" fill={gold}>
          hν = E₃ − E₂
        </text>
      </g>
    );
  } else if (kind === "scattering") {
    art = (
      <>
        <circle cx="360" cy="160" r="8" fill={gold} />
        {[-1.6, -0.7, 0.7, 1.6].map((b, i) => (
          <path
            key={b}
            d={linePath(
              rutherfordPath(b, 0.4).map(([x, y]) => [
                360 + x * 24,
                160 - y * 24,
              ]),
            )}
            fill="none"
            stroke={i % 2 ? comparison : trace}
            strokeWidth="2"
          />
        ))}
        {arrow(90, 80, 75, 0, gold, "α")}
        <text x="70" y="315">
          Ближе к ядру — сильнее отклонение · схема
        </text>
      </>
    );
  } else if (kind === "tunnel" || kind === "threshold") {
    const width = 90;
    const level = kind === "threshold" ? 90 : 170;
    art = (
      <>
        <path
          d={`M70 260H290V90H${290 + width}V260H660`}
          fill={gold}
          fillOpacity=".08"
          stroke={gold}
          strokeWidth="3"
        />
        <path d={"M70 " + level + "H660"} stroke={comparison} strokeDasharray="6 6" />
        <text x="610" y={level - 10} fill={comparison}>
          E
        </text>
        <text x="315" y="75" fill={gold}>
          V₀
        </text>
        {arrow(70, 300, 80, 0, trace)}
        <text x="70" y="327">
          Падающий
        </text>
        {arrow(330, 300, -80, 0, comparison)}
        <text x="230" y="327">
          Отражённый
        </text>
        {arrow(490, 300, 80, 0, trace)}
        <text x="485" y="327">
          Прошедший
        </text>
        <text x="70" y="35">
          {kind === "threshold"
            ? "Энергия на уровне вершины барьера · E = V₀"
            : "Энергия ниже вершины барьера · E < V₀"}
        </text>
      </>
    );
  } else if (kind === "orbital") {
    art = (
      <>
        <ellipse
          cx="355"
          cy="115"
          rx="75"
          ry="65"
          fill={trace}
          fillOpacity=".2"
          stroke={trace}
        />
        <ellipse
          cx="355"
          cy="245"
          rx="75"
          ry="65"
          fill={comparison}
          fillOpacity=".2"
          stroke={comparison}
        />
        <circle cx="355" cy="180" r="6" fill={gold} />
        <path d="M205 180H505" stroke={ink} strokeDasharray="4 5" />
        <text x="75" y="35">
          2p: угловой узел проходит через ядро
        </text>
        <text x="75" y="330">
          Сечение орбитали; цвет обозначает знак ψ
        </text>
      </>
    );
  } else if (kind === "hybrid") {
    art = (
      <>
        <circle cx="360" cy="170" r="17" fill={trace} />
        {[
          [260, 65],
          [485, 120],
          [360, 295],
          [230, 210],
        ].map(([x, y], i) => (
          <g key={i}>
            <path
              d={`M360 170L${x} ${y}`}
              stroke={comparison}
              strokeWidth="5"
              strokeDasharray={i === 3 ? "5 5" : undefined}
            />
            <circle cx={x} cy={y} r="21" fill="#263020" stroke={comparison} />
            <text x={x} y={y + 6} textAnchor="middle">
              H
            </text>
          </g>
        ))}
        <text x="70" y="35">
          Четыре направления sp³
        </text>
        <text x="70" y="330">
          Тетраэдр в проекции · угол 109,47°
        </text>
      </>
    );
  }
  return (
    <svg
      className="physics-drawing"
      fill="#e7eaf3"
      viewBox="0 0 720 350"
      role="img"
      aria-label={label}
    >
      <defs>
        <marker
          id={`${id}-arrow`}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="4"
          markerHeight="4"
          orient="auto-start-reverse"
        >
          <path d="M0 0L10 5L0 10Z" fill="context-stroke" />
        </marker>
      </defs>
      {art}
    </svg>
  );
}
