import type { Layers, VisualState } from "../types";
import { colors, mapX } from "./primitives";

export function drawClassical(
  layers: Layers,
  w: number,
  h: number,
  state: VisualState,
) {
  const { details, glow, lines, label } = layers;
  const base = h * 0.56;
  const x = 3.7 * Math.sin(state.time * 0.55),
    px = mapX(x, w);
  details
    .moveTo(px, base + 15)
    .lineTo(px, base + 60)
    .stroke({ color: colors.blue, alpha: 0.3, width: 1 });
  // Equal-time samples make the acceleration visible, without suggesting a probability cloud.
  const velocity = 3.7 * 0.55 * Math.cos(state.time * 0.55);
  for (let i = 1; i <= 12; i++) {
    const old = 3.7 * Math.sin((state.time - i * 0.12) * 0.55);
    details
      .circle(mapX(old, w), base, 3)
      .fill({ color: 0xb5a5fa, alpha: (1 - i / 13) * 0.65 });
  }
  const tip = px + velocity * Math.min(35, w / 25);
  details
    .moveTo(px, base - 35)
    .lineTo(tip, base - 35)
    .stroke({ color: 0x7fd7c4, width: 3 });
  const direction = Math.sign(velocity);
  details
    .moveTo(tip - direction * 7, base - 40)
    .lineTo(tip, base - 35)
    .lineTo(tip - direction * 7, base - 30)
    .stroke({ color: 0x7fd7c4, width: 2 });
  glow.circle(px, base, 13).fill({ color: 0xb5a5fa, alpha: 0.18 });
  lines.circle(px, base, 7).fill(0xc6d5ff);
  lines.circle(px, base, 3).fill(0xffffff);
  label.text = `x = ${x.toFixed(2)}   v = ${velocity.toFixed(2)}`;
  label.position.set(px - label.width / 2, base + 73);
  label.visible = true;
  details
    .moveTo(mapX(0, w), base + 32)
    .lineTo(px, base + 32)
    .stroke({ color: colors.blue, width: 1, alpha: 0.35 });
}
