/**
 * XR-META-019: очистка служебных метаданных изображений (JPEG, PNG, WebP) без перекодирования.
 *
 * Генераторы картинок кладут в файл C2PA / Content Credentials (JPEG APP11 JUMBF, PNG caBX, WebP C2PA)
 * с digitalSourceType=trainedAlgorithmicMedia, XMP, EXIF и IPTC. ffmpeg при сохранении кадра пишет
 * комментарий COM "Lavc...". Удаляются только сегменты метаданных, сжатые данные изображения
 * копируются байт в байт. Профиль цвета ICC (APP2 / iCCP) и данные ориентации не трогаем,
 * кроме EXIF целиком: у сгенерированных картинок ориентации нет, а EXIF может нести метки.
 * При любой ошибке разбора возвращается исходный файл.
 */

export type ImageStripResult = { buf: Uint8Array; changed: boolean; removed: string[] };

function startsWith(buf: Uint8Array, off: number, text: string): boolean {
  if (off + text.length > buf.byteLength) return false;
  for (let i = 0; i < text.length; i++) if (buf[off + i] !== text.charCodeAt(i)) return false;
  return true;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.byteLength, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

function stripJpeg(buf: Uint8Array): ImageStripResult {
  const parts: Uint8Array[] = [buf.subarray(0, 2)];
  const removed: string[] = [];
  let p = 2;
  while (p + 4 <= buf.byteLength) {
    if (buf[p] !== 0xff) return { buf, changed: false, removed: [] };
    const marker = buf[p + 1]!;
    if (marker === 0xff) {
      parts.push(buf.subarray(p, p + 1));
      p += 1;
      continue;
    }
    // SOS или EOI: дальше идут сжатые данные, копируем остаток как есть.
    if (marker === 0xda || marker === 0xd9) {
      parts.push(buf.subarray(p));
      return { buf: removed.length ? concat(parts) : buf, changed: removed.length > 0, removed };
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(buf.subarray(p, p + 2));
      p += 2;
      continue;
    }
    const len = (buf[p + 2]! << 8) | buf[p + 3]!;
    if (len < 2 || p + 2 + len > buf.byteLength) return { buf, changed: false, removed: [] };
    const segEnd = p + 2 + len;
    const payload = p + 4;
    let drop = false;
    if (marker === 0xfe)
      drop = true; // COM
    else if (marker === 0xe1 && !startsWith(buf, payload, "Exif\0\0"))
      drop = true; // APP1 XMP; EXIF оставляем ради ориентации
    else if (marker === 0xed)
      drop = true; // APP13: IPTC / Photoshop
    else if (marker === 0xeb && startsWith(buf, payload, "JP"))
      drop = true; // APP11: JUMBF / C2PA
    else if (
      marker === 0xe2 &&
      (startsWith(buf, payload, "JP") || startsWith(buf, payload, "c2pa"))
    )
      drop = true; // APP2 JUMBF (ICC начинается с ICC_PROFILE)
    if (drop) removed.push(marker === 0xfe ? "COM" : "APP" + (marker - 0xe0));
    else parts.push(buf.subarray(p, segEnd));
    p = segEnd;
  }
  return { buf, changed: false, removed: [] };
}

const PNG_DROP = new Set(["caBX", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPng(buf: Uint8Array): ImageStripResult {
  const parts: Uint8Array[] = [buf.subarray(0, 8)];
  const removed: string[] = [];
  let p = 8;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  while (p + 12 <= buf.byteLength) {
    const len = view.getUint32(p, false);
    const type = String.fromCharCode(buf[p + 4]!, buf[p + 5]!, buf[p + 6]!, buf[p + 7]!);
    const end = p + 12 + len;
    if (end > buf.byteLength) return { buf, changed: false, removed: [] };
    if (PNG_DROP.has(type)) removed.push(type);
    else parts.push(buf.subarray(p, end));
    p = end;
    if (type === "IEND") break;
  }
  if (!removed.length) return { buf, changed: false, removed };
  if (p < buf.byteLength) parts.push(buf.subarray(p));
  return { buf: concat(parts), changed: true, removed };
}

const WEBP_DROP = new Set(["XMP ", "C2PA"]);

function stripWebp(buf: Uint8Array): ImageStripResult {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const chunks: { type: string; start: number; end: number }[] = [];
  let p = 12;
  while (p + 8 <= buf.byteLength) {
    const type = String.fromCharCode(buf[p]!, buf[p + 1]!, buf[p + 2]!, buf[p + 3]!);
    const len = view.getUint32(p + 4, true);
    const end = p + 8 + len + (len & 1);
    if (end > buf.byteLength) return { buf, changed: false, removed: [] };
    chunks.push({ type, start: p, end });
    p = end;
  }
  const removed = chunks.filter((c) => WEBP_DROP.has(c.type)).map((c) => c.type.trim());
  if (!removed.length) return { buf, changed: false, removed };
  const kept = chunks.filter((c) => !WEBP_DROP.has(c.type));
  const body = concat(kept.map((c) => buf.subarray(c.start, c.end)));
  const head = new Uint8Array(buf.subarray(0, 12));
  const out = concat([head, body]);
  new DataView(out.buffer).setUint32(4, out.byteLength - 8, true);
  // VP8X хранит флаги наличия EXIF/XMP: снимаем их, чтобы файл оставался согласованным.
  let q = 12;
  while (q + 8 <= out.byteLength) {
    const type = String.fromCharCode(out[q]!, out[q + 1]!, out[q + 2]!, out[q + 3]!);
    const len = new DataView(out.buffer).getUint32(q + 4, true);
    if (type === "VP8X" && len >= 1) out[q + 8] = out[q + 8]! & ~0x04; // флаг XMP
    q += 8 + len + (len & 1);
  }
  return { buf: out, changed: true, removed };
}

export function stripImageMetadata(input: Uint8Array): ImageStripResult {
  try {
    if (input.byteLength > 3 && input[0] === 0xff && input[1] === 0xd8) return stripJpeg(input);
    if (input.byteLength > 8 && input[0] === 0x89 && startsWith(input, 1, "PNG"))
      return stripPng(input);
    if (input.byteLength > 12 && startsWith(input, 0, "RIFF") && startsWith(input, 8, "WEBP"))
      return stripWebp(input);
    return { buf: input, changed: false, removed: [] };
  } catch {
    return { buf: input, changed: false, removed: [] };
  }
}

/** Серверная обёртка: никогда не бросает, при ошибке возвращает исходные байты. */
export function stripImageMetadataBytes(input: Uint8Array, context: string): Uint8Array {
  try {
    return stripImageMetadata(input).buf;
  } catch (e) {
    console.error(
      "image metadata strip failed",
      context,
      e instanceof Error ? e.message : "unknown",
    );
    return input;
  }
}
