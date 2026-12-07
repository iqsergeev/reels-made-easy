import { readFile } from "node:fs/promises";

/**
 * Минимальный разбор TrueType: только вертикальные границы глифов (yMin/yMax из glyf).
 * Нужен, чтобы подложка многострочного хука совпала с построчно отрисованным текстом
 * в ffmpeg 5.1: там шаг строк = (макс. верх − мин. низ глифов текста) + line_spacing.
 */
export function parseFontMetrics(buffer) {
  const data = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const tables = new Map();
  const numTables = data.getUint16(4);
  for (let i = 0; i < numTables; i += 1) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(data.getUint8(at), data.getUint8(at + 1), data.getUint8(at + 2), data.getUint8(at + 3));
    tables.set(tag, data.getUint32(at + 8));
  }
  for (const tag of ["head", "cmap", "loca", "glyf", "maxp"]) {
    if (!tables.has(tag)) throw new Error(`Font has no ${tag} table`);
  }
  const head = tables.get("head");
  const unitsPerEm = data.getUint16(head + 18);
  const longLoca = data.getInt16(head + 50) === 1;
  const numGlyphs = data.getUint16(tables.get("maxp") + 4);
  const loca = tables.get("loca");
  const glyf = tables.get("glyf");
  const glyphOffset = (id) => (longLoca ? data.getUint32(loca + id * 4) : data.getUint16(loca + id * 2) * 2);

  const cmap = tables.get("cmap");
  let format4 = -1;
  let format12 = -1;
  for (let i = 0; i < data.getUint16(cmap + 2); i += 1) {
    const at = cmap + 4 + i * 8;
    const platform = data.getUint16(at);
    const encoding = data.getUint16(at + 2);
    const sub = cmap + data.getUint32(at + 4);
    const format = data.getUint16(sub);
    if (platform === 3 && encoding === 10 && format === 12) format12 = sub;
    if ((platform === 3 && encoding === 1) || platform === 0) {
      if (format === 4 && format4 < 0) format4 = sub;
      if (format === 12 && format12 < 0) format12 = sub;
    }
  }
  function glyphId(cp) {
    if (format12 >= 0) {
      const groups = data.getUint32(format12 + 12);
      for (let g = 0; g < groups; g += 1) {
        const at = format12 + 16 + g * 12;
        const start = data.getUint32(at);
        const end = data.getUint32(at + 4);
        if (cp >= start && cp <= end) return data.getUint32(at + 8) + (cp - start);
      }
      return 0;
    }
    if (format4 < 0 || cp > 0xffff) return 0;
    const segX2 = data.getUint16(format4 + 6);
    const ends = format4 + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let s = 0; s < segX2; s += 2) {
      if (cp > data.getUint16(ends + s)) continue;
      const start = data.getUint16(starts + s);
      if (cp < start) return 0;
      const delta = data.getInt16(deltas + s);
      const range = data.getUint16(ranges + s);
      if (range === 0) return (cp + delta) & 0xffff;
      const id = data.getUint16(ranges + s + range + (cp - start) * 2);
      return id === 0 ? 0 : (id + delta) & 0xffff;
    }
    return 0;
  }
  function bounds(cp) {
    const id = glyphId(cp);
    if (id >= numGlyphs) return null;
    const offset = glyphOffset(id);
    if (glyphOffset(id + 1) === offset) return null; // пустой глиф (пробел)
    const at = glyf + offset;
    return { yMin: data.getInt16(at + 4), yMax: data.getInt16(at + 8) };
  }
  // Ширина глифов (hhea + hmtx): по ней сценарный текст переносится по словам и подбирается кегль,
  // чтобы строка не выходила за плашку и край кадра. Нет таблиц - ширины нет, работает оценка по знакам.
  const hhea = tables.get("hhea");
  const hmtx = tables.get("hmtx");
  const numberOfHMetrics = hhea !== undefined && hmtx !== undefined ? data.getUint16(hhea + 34) : 0;
  function advance(cp) {
    if (!numberOfHMetrics) return null;
    const id = glyphId(cp);
    const index = Math.min(id, numberOfHMetrics - 1);
    return data.getUint16(hmtx + index * 4);
  }
  return { unitsPerEm, bounds, advance: numberOfHMetrics ? advance : null };
}

export async function readFontMetrics(fontFile) {
  return parseFontMetrics(await readFile(fontFile));
}

/** Вертикальные границы текста в пикселях при кегле fontsize (как bbox глифов во FreeType). */
export function textExtent(metrics, text, fontsize) {
  const scale = fontsize / metrics.unitsPerEm;
  let top = -Infinity;
  let bottom = Infinity;
  for (const char of String(text)) {
    if (char === "\n") continue;
    const b = metrics.bounds(char.codePointAt(0));
    if (!b) continue;
    top = Math.max(top, Math.ceil(b.yMax * scale));
    bottom = Math.min(bottom, Math.floor(b.yMin * scale));
  }
  if (top === -Infinity) return null;
  return { ascent: top, descent: bottom, height: top - bottom };
}

/** Ширина строки в пикселях при кегле fontsize (сумма advance глифов); null - в шрифте нет hmtx. */
export function textWidth(metrics, text, fontsize) {
  if (!metrics?.advance) return null;
  const scale = fontsize / metrics.unitsPerEm;
  let units = 0;
  for (const char of String(text)) {
    if (char === "\n") continue;
    units += metrics.advance(char.codePointAt(0)) ?? metrics.unitsPerEm * 0.6;
  }
  return Math.ceil(units * scale);
}
