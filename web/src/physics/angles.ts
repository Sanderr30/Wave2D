// Work in half-turns. Only snap roots within floating-point roundoff of
// an exact node. Rounding small *outputs* would erase real weak signals.
const atInteger = (turns: number) =>
  Math.abs(turns - Math.round(turns)) <=
  8 * Number.EPSILON * Math.max(1, Math.abs(turns));

export function sinPi(turns: number) {
  return atInteger(turns) ? 0 : Math.sin(Math.PI * turns);
}
export function cosPi(turns: number) {
  return atInteger(turns - 0.5) ? 0 : Math.cos(Math.PI * turns);
}
