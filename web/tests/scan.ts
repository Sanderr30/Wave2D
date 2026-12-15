import { expect, type Page } from "@playwright/test";
import jsQR from "jsqr";

export async function scan(page: Page) {
  const img = page.getByRole("img", { name: /^QR-код/ });
  await expect(img).toBeVisible();
  // Decode the pixels that a camera sees, independently of the adjacent link.
  const pixels = await img.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const canvas = document.createElement("canvas");
    const size =
      (canvas.width =
      canvas.height =
        Math.round(el.getBoundingClientRect().width));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(el, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    return { size, bytes: Array.from(data) };
  });
  const code = jsQR(
    new Uint8ClampedArray(pixels.bytes),
    pixels.size,
    pixels.size,
  );
  expect(code).toBeTruthy();
  return code!.data;
}
