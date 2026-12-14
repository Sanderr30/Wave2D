import { useState } from "react";
import { PhysicsDrawing } from "./PhysicsDrawing";
import type { Investigation } from "./investigations";
import { workshopReading } from "./workshopData";
import type { Workshop } from "./workshops";

export function RoomInvestigation({
  task,
  workshop,
  parameters,
  recorded,
  onMeasure,
}: {
  task: Investigation;
  workshop: Workshop;
  parameters: Record<string, number>;
  recorded: [boolean, boolean];
  onMeasure: (index: number) => void;
}) {
  const knob = workshop.controls.find((c) => c.key === task.knob)!;
  const [value, setValue] = useState(parameters[knob.key]);
  const p = { ...parameters, ...task.fixed, [knob.key]: value };
  const readings = workshopReading(workshop.id, p, task.time);
  const recordedValue = (target: number, label: string) => {
    const [, value, unit] = workshopReading(
      workshop.id,
      { ...p, [knob.key]: target },
      task.time,
    ).find(([name]) => name === label)!;
    return `${format(value)} ${unit}`;
  };
  const point = task.targets.findIndex(
    (target) => Math.abs(target - value) < 1e-8,
  );
  const format = (n: number) =>
    (Math.abs(n) < 0.0005 ? 0 : n).toLocaleString("ru-RU", {
      maximumFractionDigits: 3,
    });

  return (
    <section
      className="room-simulation room-investigation"
      aria-label="Установка для измерений"
    >
      <div className="room-procedure">
        <strong>Снимите два показания</strong>
        <p>
          Установите по очереди {format(task.targets[0])} и{" "}
          {format(task.targets[1])}
          {knob.unit && " " + knob.unit}. Запишите показание в каждом режиме.
        </p>
      </div>
      <PhysicsDrawing
        kind={workshop.id}
        p={p}
        t={task.time}
        label={workshop.title}
      />
      <label className="parameter">
        <span>
          {knob.label}{" "}
          <output>
            {format(value)} {knob.unit}
          </output>
        </span>
        <input
          aria-label={knob.label}
          type="range"
          min={knob.min}
          max={knob.max}
          step={knob.step}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
        />
      </label>
      <div className="button-row">
        {task.targets.map((target) => (
          <button
            key={target}
            className="button"
            type="button"
            aria-pressed={Math.abs(target - value) < 1e-8}
            onClick={() => setValue(target)}
          >
            Выставить {format(target)} {knob.unit}
          </button>
        ))}
      </div>
      <dl className="room-parameters">
        {readings.map(([label, value, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {format(value)} {unit}
            </dd>
          </div>
        ))}
      </dl>
      <button
        className="button"
        disabled={point < 0}
        onClick={() => onMeasure(point)}
      >
        Записать показание
      </button>
      <table className="room-measurements">
        <thead>
          <tr>
            <th scope="col">{knob.label}</th>
            <th scope="col">{task.reading}</th>
            {task.id === "measure-contrast" && (
              <th scope="col">Период полос</th>
            )}
          </tr>
        </thead>
        <tbody>
          {task.targets.map((target, i) => (
            <tr key={target}>
              <td>
                {format(target)} {knob.unit}
              </td>
              <td>{recorded[i] ? recordedValue(target, task.reading) : "—"}</td>
              {task.id === "measure-contrast" && (
                <td>
                  {recorded[i] ? recordedValue(target, "Период полос") : "—"}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
