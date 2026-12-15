export const trace = "#ff729c",
  comparison = "#a8cd77",
  gold = "#ffa443",
  ink = "#e7eaf3";
export const linePath = (points: number[][]) =>
  points
    .map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`)
    .join(" ");
export const curve = (
  f: (x: number) => number,
  x0 = 70,
  x1 = 650,
  y0 = 270,
  scale = 80,
  intervals = 180,
) =>
  linePath(
    Array.from({ length: intervals + 1 }, (_, i) => {
      const u = i / intervals;
      return [x0 + (x1 - x0) * u, y0 - scale * f(u)];
    }),
  );
