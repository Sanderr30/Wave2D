import { curve, gold, trace, comparison } from "./figureGeometry";
import { experimentById } from "./models";

export function SolenoidFigure() {
  const coil = experimentById("solenoid")!;
  const settings = { current: 1, turns: 200, radius: 2, length: 30 };
  // Horizontal scale in centimetres, magnetic field in millitesla.
  const ideal =
    ((4e-7 * Math.PI * settings.turns * settings.current) /
      (settings.length * 0.01)) *
    1000;
  const px = (z: number) => 360 + 6 * z;
  const y = 275 - 225 * ideal;
  return (
    <>
      <path d="M60 52V275H660" className="science-axis" />
      <text x="60" y="34">
        B, мТл
      </text>
      <text x="660" y="34" textAnchor="end">
        200 витков · I = 1 А · R = 2 см
      </text>
      <rect
        x={px(-15)}
        y={y}
        width={30 * 6}
        height={275 - y}
        opacity=".08"
        fill={trace}
      />
      <path
        d={"M" + px(-15) + " " + y + "h180"}
        stroke={comparison}
        strokeWidth="2"
        strokeDasharray="5 5"
      />
      <text x="360" y={y - 10} textAnchor="middle" fill={comparison}>
        μ₀nI
      </text>
      <text x="49" y={y + 6} textAnchor="end">
        0,84
      </text>
      <path
        d={curve(
          (u) => coil.value(u * 100 - 50, settings),
          60,
          660,
          275,
          225,
          400,
        )}
        strokeWidth="3"
        stroke={trace}
        fill="none"
      />
      {[-50, -15, 0, 15, 50].map((z) => (
        <g key={z}>
          <path d={"M" + px(z) + " 271v8"} className="science-axis" />
          <text x={px(z)} y="302" textAnchor="middle">
            {z}
          </text>
        </g>
      ))}
      <text x="360" y="333" textAnchor="middle">
        z, см
      </text>
    </>
  );
}

export function ToroidFigure({ id }: { id: string }) {
  // Equatorial section of an ideal torus. An outward current at the inner
  // intersections gives a counterclockwise B, at the outer ones it returns.
  const a = 63,
    b = 122;
  return (
    <>
      <g transform="translate(181 171)">
        <circle
          r={(a + b) / 2}
          fill="none"
          stroke={trace}
          opacity=".1"
          strokeWidth={b - a}
        />
        {[a, b].map((r, i) => (
          <g key={r}>
            <circle r={r} fill="none" stroke={trace} strokeWidth="1.5" />
            {Array.from({ length: 16 }, (_, j) => (
              <g
                key={j}
                transform={"rotate(" + j * 22.5 + ") translate(" + r + " 0)"}
              >
                <circle r="7" stroke={trace} fill="#161821" />
                {i ? (
                  <path
                    d="M-3 -3L3 3M-3 3L3 -3"
                    stroke={trace}
                    strokeWidth="1.8"
                  />
                ) : (
                  <circle r="2.6" fill={trace} />
                )}
              </g>
            ))}
          </g>
        ))}
        {[81, 104].map((r) => (
          <path
            key={r}
            d={"M" + r + " 0A" + r + " " + r + " 0 1 0 0 " + r}
            fill="none"
            stroke={comparison}
            strokeWidth="2.2"
            markerEnd={"url(#" + id + "-arrow)"}
          />
        ))}
        <text textAnchor="middle" y="6">
          B = 0
        </text>
        <text x="72" y="51" fill={comparison}>
          B
        </text>
      </g>
      <text x="356" y="48">
        Модуль поля
      </text>
      <path d="M360 65V266H670" className="science-axis" />
      <path d="M360 266H480M592 266H670" stroke={gold} strokeWidth="4" />
      <path d="M480 266V86M592 266V173" stroke={comparison} strokeDasharray="5 6" />
      <path
        d={curve((u) => 120 / (120 + 112 * u), 480, 592, 266, 180)}
        stroke={gold}
        strokeWidth="3"
        fill="none"
      />
      <text x="480" y="292" textAnchor="middle">
        a
      </text>
      <text x="592" y="292" textAnchor="middle">
        b
      </text>
      <text x="680" y="272">
        r
      </text>
      <text x="570" y="97" fill={gold}>
        B ∝ 1/r
      </text>
      <text x="182" y="331" textAnchor="middle">
        Сечение обмотки
      </text>
    </>
  );
}

export function DopplerFigure() {
  return (
    <>
      {[0, 0.6].map((beta, i) => {
        const ratio = Math.sqrt((1 - beta) / (1 + beta)),
          y = 92 + 155 * i;
        return (
          <g key={i}>
            <text x="62" y={y - 55}>
              {i ? "Источник удаляется · v = 0,6c" : "Источник покоится"}
            </text>
            <text x="659" y={y - 55} textAnchor="end" fill={i ? comparison : trace}>
              {i ? "f = f₀ / 2" : "f = f₀"}
            </text>
            <path d={"M62 " + y + "H660"} className="science-axis" />
            <path
              d={curve(
                (u) => Math.cos(16 * Math.PI * u * ratio),
                62,
                660,
                y,
                35,
                480,
              )}
              strokeWidth="3"
              stroke={i ? comparison : trace}
              fill="none"
            />
          </g>
        );
      })}
      <text x="360" y="327" textAnchor="middle">
        E / Eₘₐₓ у наблюдателя за одно и то же время
      </text>
    </>
  );
}
