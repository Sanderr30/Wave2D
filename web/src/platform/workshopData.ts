import {
  inductionAt,
  loopPosition,
  rlAt,
  oscillatorAt,
  coherenceAt,
  polarizerAt,
  superpositionAt,
  selectorAt,
  type WorkshopId,
  type Knobs,
} from "./workshops";
export function workshopReading(
  id: WorkshopId,
  p: Knobs,
  t: number,
  source = true,
  inserted = true,
  initial = 0,
): [string, number, string][] {
  if (id === "induction") {
    const v = p.speed * p.direction,
      x = loopPosition(t, v),
      s = inductionAt(x, v, p.b);
    return [
      ["Положение", x, "м"],
      ["Потокосцепление NΦ", s.flux, "Вб"],
      ["ЭДС", s.emf, "В"],
    ];
  }
  if (id === "rl") {
    const s = rlAt(initial, source, p.r, p.l, t * 0.05);
    return [
      ["Время", t * 0.05, "с"],
      ["Ток", s.current, "А"],
      ["Энергия", s.energy, "Дж"],
    ];
  }
  if (id === "resonance") {
    const s = oscillatorAt(p.ratio, p.damping, t);
    return [
      ["Смещение", s.x, "м"],
      ["Скорость", s.v, "м/с"],
      ["Установившаяся амплитуда", s.amplitude, "м"],
    ];
  }
  if (id === "coherence") {
    if (p.coherence === 0)
      return [
        ["Видность", 0, ""],
        ["I / (4Iₛ)", 0.5, ""],
      ];
    return [
      ["Видность", p.coherence, ""],
      [
        "Период полос",
        coherenceAt(0, p.wavelength, p.separation, p.coherence).period * 1000,
        "мм",
      ],
    ];
  }
  if (id === "polarizers") {
    if (!inserted)
      return [
        ["После первого", 0.5, "I₀"],
        ["Выход", polarizerAt(p.middle, p.analyzer, false).intensity, "I₀"],
      ];
    return [
      ["После первого", 0.5, "I₀"],
      [
        "После среднего",
        polarizerAt(p.middle, p.analyzer, inserted).afterMiddle,
        "I₀",
      ],
      ["Выход", polarizerAt(p.middle, p.analyzer, inserted).intensity, "I₀"],
    ];
  }
  if (id === "superposition") {
    const s = superpositionAt(0.5, p.weight, p.phase, t * 0.12);
    return [
      ["Среднее положение", s.mean, "L"],
      ["Средняя энергия", s.energy, ""],
      ["Норма", 1, ""],
    ];
  }
  const s = selectorAt(t % 4, p.electric, p.magnetic, p.velocity, p.charge);
  return [
    ["x", s.x, ""],
    ["y", s.y, ""],
    ["Скорость", Math.hypot(s.vx, s.vy), ""],
  ];
}

export function workshopCsv(
  id: WorkshopId,
  p: Knobs,
  state: {
    source: boolean;
    inserted: boolean;
    initial: number;
    time: number;
  },
) {
  const { source, inserted, initial, time } = state;
  const metadata = [
    `# model=${id}`,
    `# settings=${JSON.stringify(p)}`,
    `# source=${source};middle_inserted=${inserted};initial_current_A=${initial}`,
  ];
  const rows: number[][] = [];
  let header: string;
  let description: string;
  if (id === "coherence") {
    header = "screen_y_m,intensity_over_4Is";
    for (let i = 0; i <= 1000; i++) {
      const y = -0.01 + i * 0.00002;
      rows.push([
        y,
        coherenceAt(y, p.wavelength, p.separation, p.coherence).intensity,
      ]);
    }
    metadata.push("# screen_distance_m=2;screen_range_m=-0.01..0.01");
    description =
      "CSV: профиль интенсивности по экрану от −10 до +10 мм, 1001 точка. Координата — в метрах, интенсивность — I/(4Is).";
  } else if (id === "polarizers") {
    // When the middle filter is absent, sweep the remaining analyzer.
    header = inserted
      ? "middle_angle_deg,intensity_over_I0"
      : "analyzer_angle_deg,intensity_over_I0";
    for (let i = 0; i <= 360; i++) {
      const angle = i * 0.5;
      rows.push([
        angle,
        polarizerAt(
          inserted ? angle : p.middle,
          inserted ? p.analyzer : angle,
          inserted,
        ).intensity,
      ]);
    }
    description = inserted
      ? "CSV: поворот среднего фильтра от 0 до 180°, анализатор закреплён под текущим углом. 361 точка, интенсивность — доля входного света I₀."
      : "CSV: поворот анализатора от 0 до 180° без среднего фильтра. 361 точка, интенсивность — доля входного света I₀.";
  } else if (id === "superposition") {
    header = "x_over_L,density_times_L";
    metadata.push(`# model_time=${time * 0.12};hbar=1;mass=1;well_width=1`);
    for (let i = 0; i <= 1000; i++) {
      const x = i / 1000;
      rows.push([
        x,
        superpositionAt(x, p.weight, p.phase, time * 0.12).density,
      ]);
    }
    description =
      "CSV: снимок плотности вероятности в текущий момент, 1001 точка по всей яме. Время и параметры записаны в начале файла.";
  } else {
    const first = workshopReading(id, p, 0, source, inserted, initial);
    header = `animation_time_s,${first.map(([label, , unit]) => `"${label}${unit ? " (" + unit + ")" : ""}"`).join(",")}`;
    if (id === "rl")
      metadata.push("# model_time_s=animation_time_s*0.05;source_voltage_V=5");
    if (id === "induction")
      metadata.push(
        "# loop_width_m=1;loop_height_m=0.5;turns=10;field_region_m=0..2;loop_repeats=true",
      );
    if (id === "selector")
      metadata.push(
        "# dimensionless=true;mass=1;new_particle_every_animation_s=4",
      );
    if (id === "resonance")
      metadata.push(
        "# mass_kg=1;spring_N_per_m=4;drive_amplitude_N=0.4;initial_x_m=0;initial_v_m_per_s=0",
      );
    for (let i = 0; i <= 200; i++)
      rows.push([
        i * 0.05,
        ...workshopReading(id, p, i * 0.05, source, inserted, initial).map(
          ([, v]) => v,
        ),
      ]);
    description =
      id === "rl"
        ? "CSV: 201 точка от последнего переключения источника. Отдельно указано физическое время; анимация замедлена в 20 раз."
        : "CSV: 201 точка за первые 10 секунд опыта с текущими параметрами. Повторные проходы рамки и запуски частицы отмечены в условиях файла.";
  }
  return {
    csv:
      "\ufeff" +
      [...metadata, header, ...rows.map((row) => row.join(","))].join("\n"),
    description,
  };
}
