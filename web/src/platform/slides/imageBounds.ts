// Read container metadata before asking the browser to allocate a preview.
// This also runs when importing an archive offline. The API independently
// decodes the files before accepting them into permanent storage.
const broken = "Повреждённое изображение. Выберите другой файл.";
const animation = "Для анимации используйте GIF.";
function dimensions(w: number, h: number) {
  if (!w || !h) throw new Error(broken);
  if (w > 8192 || h > 8192 || w * h > 9_000_000)
    throw new Error(
      "Изображение больше 9 мегапикселей или длиннее 8192 пикселей.",
    );
}
function gif(v: DataView) {
  const byte = (i: number) => v.getUint8(i);
  const u16 = (i: number) => v.getUint16(i, true);
  const table = (flags: number) => (flags & 128 ? 3 * (2 << (flags & 7)) : 0);
  const w = u16(6),
    h = u16(8);
  dimensions(w, h);
  let i = 13 + table(byte(10)),
    frames = 0,
    pixels = 0;
  while (i < v.byteLength) {
    const kind = byte(i++);
    if (kind === 0x3b && i === v.byteLength && frames > 0) return;
    if (kind === 0x21)
      i++; // extension label
    else if (kind === 0x2c) {
      const fw = u16(i + 4),
        fh = u16(i + 6);
      if (!fw || !fh || u16(i) + fw > w || u16(i + 2) + fh > h)
        throw new Error(broken);
      pixels += fw * fh;
      if (++frames > 256 || pixels > 40_000_000)
        throw new Error(
          "В GIF допустимо до 256 кадров и 40 млн пикселей суммарно.",
        );
      i += 10 + table(byte(i + 8)); // descriptor, palette, LZW code size
    } else throw new Error(broken);
    while (true) {
      const n = byte(i++);
      if (n === 0) break;
      i += n;
    }
  }
  throw new Error(broken);
}
function jpeg(v: DataView) {
  let i = 2;
  while (i < v.byteLength && v.getUint8(i) === 0xff) {
    while (v.getUint8(i) === 0xff) i++;
    const marker = v.getUint8(i++);
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd8)) continue;
    const length = v.getUint16(i);
    if (length < 2 || i + length > v.byteLength) break;
    if (marker >= 0xc0 && marker <= 0xc3 && length >= 8) {
      return dimensions(v.getUint16(i + 5), v.getUint16(i + 3));
    }
    i += length;
  }
  throw new Error(broken);
}
function webp(v: DataView) {
  const chunk = v.getUint32(12);
  if (chunk === 0x56503858) {
    // VP8X
    if (v.getUint8(20) & 2) throw new Error(animation);
    return dimensions(
      (v.getUint32(23, true) >>> 8) + 1,
      (v.getUint32(26, true) >>> 8) + 1,
    );
  }
  if (chunk === 0x5650384c) {
    // VP8L
    const bits = v.getUint32(21, true);
    return dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (chunk === 0x56503820)
    // VP8
    return dimensions(
      v.getUint16(26, true) & 0x3fff,
      v.getUint16(28, true) & 0x3fff,
    );
  throw new Error(broken);
}

export function checkImageBounds(bytes: Uint8Array, mime: string) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (mime === "image/gif") return gif(v);
    if (mime === "image/jpeg") return jpeg(v);
    if (mime === "image/webp") return webp(v);
    dimensions(v.getUint32(16), v.getUint32(20));
    for (let i = 8; i + 12 <= bytes.length; i += 12 + v.getUint32(i)) {
      const chunk = v.getUint32(i + 4);
      if (chunk === 0x6163544c) throw new Error(animation); // acTL
      if (chunk === 0x49454e44 && i + 12 === bytes.length) return; // IEND
    }
    throw new Error(broken);
  } catch (e) {
    if (e instanceof RangeError) throw new Error(broken);
    throw e;
  }
}
