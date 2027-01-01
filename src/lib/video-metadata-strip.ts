/**
 * Очистка скрытых метаданных MP4 без перекодирования.
 *
 * Генераторы видео кладут в файл метки происхождения: C2PA / Content Credentials
 * (top-level uuid-боксы с JUMBF, digitalSourceType=trainedAlgorithmicMedia, XMP),
 * метку AIGC и прочие теги в moov/udta и moov/meta, имя кодировщика в udta (©too)
 * и в поле compressorname описания дорожки. Соцсети читают эти метки.
 *
 * Здесь на уровне боксов MP4 удаляются:
 * - top-level uuid, meta, udta (и свободные боксы free/skip между ними не трогаем);
 * - moov/udta, moov/meta, trak/udta, trak/meta и uuid внутри moov;
 * - compressorname в визуальных описаниях stsd обнуляется.
 * Видео и аудио данные (mdat) копируются байт в байт. Если удалённые байты стояли
 * перед медиаданными, таблицы смещений чанков (stco/co64), saio и базовые смещения
 * tfhd пересчитываются. Порядок moov/mdat сохраняется (faststart не ломается).
 *
 * Любая ошибка разбора - возвращаем исходный файл без изменений.
 */

type Box = {
  type: string;
  start: number;
  size: number;
  headerSize: number;
  end: number;
};

const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf", "mvex", "moof", "traf", "udta"]);
const DROP_TOP_LEVEL = new Set(["uuid", "meta", "udta"]);
const DROP_IN_MOOV = new Set(["udta", "meta", "uuid"]);
const VISUAL_SAMPLE_ENTRIES = new Set(["avc1", "avc3", "hvc1", "hev1", "mp4v", "av01", "vp09", "encv", "dvh1", "dvhe"]);

function readType(buf: Uint8Array, off: number): string {
  return String.fromCharCode(buf[off]!, buf[off + 1]!, buf[off + 2]!, buf[off + 3]!);
}

function parseBoxes(buf: Uint8Array, start: number, end: number): Box[] | null {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: Box[] = [];
  let off = start;
  while (off + 8 <= end) {
    let size = view.getUint32(off, false);
    const type = readType(buf, off + 4);
    let headerSize = 8;
    if (size === 1) {
      if (off + 16 > end) return null;
      const hi = view.getUint32(off + 8, false);
      const lo = view.getUint32(off + 12, false);
      size = hi * 0x100000000 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < headerSize || off + size > end) return null;
    out.push({ type, start: off, size, headerSize, end: off + size });
    off += size;
    if (out.length > 100000) return null;
  }
  // Хвост короче заголовка бокса считаем мусором - не трогаем такой файл.
  if (off !== end) return null;
  return out;
}

export function isMp4Like(buf: Uint8Array): boolean {
  if (buf.byteLength < 16) return false;
  const t = readType(buf, 4);
  return t === "ftyp" || t === "moov" || t === "mdat" || t === "free" || t === "skip" || t === "wide" || t === "uuid" || t === "styp";
}

type Range = { start: number; end: number };

class StripError extends Error {}

/** Считает, сколько удалённых байт лежит до позиции pos (удалённые диапазоны не пересекаются). */
function removedBefore(ranges: Range[], pos: number): number {
  let n = 0;
  for (const r of ranges) {
    if (r.end <= pos) n += r.end - r.start;
    else if (r.start < pos) throw new StripError("offset points into removed metadata");
  }
  return n;
}

function patchOffsets(buf: Uint8Array, ranges: Range[]): void {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const walk = (start: number, end: number, parent: string) => {
    const boxes = parseBoxes(buf, start, end);
    if (!boxes) throw new StripError("bad box");
    for (const b of boxes) {
      const body = b.start + b.headerSize;
      if (b.type === "stco" || b.type === "co64") {
        const count = view.getUint32(body + 4, false);
        const width = b.type === "stco" ? 4 : 8;
        if (body + 8 + count * width > b.end) throw new StripError("bad chunk table");
        for (let i = 0; i < count; i++) {
          const p = body + 8 + i * width;
          if (width === 4) {
            const v = view.getUint32(p, false);
            view.setUint32(p, v - removedBefore(ranges, v), false);
          } else {
            const v = view.getUint32(p, false) * 0x100000000 + view.getUint32(p + 4, false);
            const nv = v - removedBefore(ranges, v);
            view.setUint32(p, Math.floor(nv / 0x100000000), false);
            view.setUint32(p + 4, nv >>> 0, false);
          }
        }
      } else if (b.type === "saio") {
        const flags = view.getUint32(body, false) & 0xffffff;
        const version = buf[body]!;
        let p = body + 4;
        if (flags & 1) p += 8; // aux_info_type + parameter
        const count = view.getUint32(p, false);
        p += 4;
        const width = version === 0 ? 4 : 8;
        if (p + count * width > b.end) throw new StripError("bad saio");
        for (let i = 0; i < count; i++) {
          const q = p + i * width;
          if (width === 4) {
            const v = view.getUint32(q, false);
            view.setUint32(q, v - removedBefore(ranges, v), false);
          } else {
            const v = view.getUint32(q, false) * 0x100000000 + view.getUint32(q + 4, false);
            const nv = v - removedBefore(ranges, v);
            view.setUint32(q, Math.floor(nv / 0x100000000), false);
            view.setUint32(q + 4, nv >>> 0, false);
          }
        }
      } else if (b.type === "tfhd") {
        const flags = view.getUint32(body, false) & 0xffffff;
        if (flags & 1) {
          const p = body + 8;
          const v = view.getUint32(p, false) * 0x100000000 + view.getUint32(p + 4, false);
          const nv = v - removedBefore(ranges, v);
          view.setUint32(p, Math.floor(nv / 0x100000000), false);
          view.setUint32(p + 4, nv >>> 0, false);
        }
      } else if (b.type === "iloc") {
        throw new StripError("iloc offsets are not supported");
      } else if (b.type === "meta") {
        // meta - full box: после заголовка идут 4 байта version/flags.
        walk(body + 4, b.end, b.type);
      } else if (CONTAINERS.has(b.type)) {
        walk(body, b.end, b.type);
      } else if (b.type === "stsd") {
        // Внутри stsd смещений файла нет.
        void parent;
      }
    }
  };
  walk(0, buf.byteLength, "");
}

/** Обнуляет 32-байтовое поле compressorname у визуальных sample entries. Возвращает число правок. */
function clearCompressorNames(buf: Uint8Array): number {
  let changed = 0;
  const walk = (start: number, end: number) => {
    const boxes = parseBoxes(buf, start, end);
    if (!boxes) return;
    for (const b of boxes) {
      const body = b.start + b.headerSize;
      if (b.type === "stsd") {
        const entries = parseBoxes(buf, body + 8, b.end);
        for (const e of entries ?? []) {
          if (!VISUAL_SAMPLE_ENTRIES.has(e.type)) continue;
          // VisualSampleEntry: 8 заголовок + 78 байт до конца compressorname (32 байта, первый - длина).
          const cn = e.start + 8 + 42;
          if (cn + 32 > e.end) continue;
          for (let i = 0; i < 32; i++) {
            if (buf[cn + i] !== 0) changed++;
            buf[cn + i] = 0;
          }
        }
      } else if (CONTAINERS.has(b.type)) {
        walk(body, b.end);
      }
    }
  };
  walk(0, buf.byteLength);
  return changed;
}

/**
 * XR-META-019: имя обработчика дорожки (mdia/hdlr) тоже бывает меткой инструмента.
 * Генераторы пишут туда, например, "ISO Media file produced by Google Inc.", и очистка боксов
 * его не трогала. Приводим имя к нейтральному стандартному для типа дорожки, сохраняя размер
 * бокса (остаток заполняется нулями), поэтому смещения не меняются.
 */
const NEUTRAL_HANDLER_NAMES: Record<string, string> = {
  vide: "VideoHandler",
  soun: "SoundHandler",
};

function neutralizeHandlerNames(buf: Uint8Array): number {
  let changed = 0;
  const walk = (start: number, end: number) => {
    const boxes = parseBoxes(buf, start, end);
    if (!boxes) return;
    for (const b of boxes) {
      const body = b.start + b.headerSize;
      if (b.type === "hdlr") {
        // hdlr: 4 version/flags + 4 pre_defined + 4 handler_type + 12 reserved, затем имя.
        const nameStart = body + 24;
        if (nameStart > b.end) continue;
        const handlerType = readType(buf, body + 8);
        const neutral = NEUTRAL_HANDLER_NAMES[handlerType] ?? "";
        const want = new Uint8Array(b.end - nameStart);
        for (let i = 0; i < neutral.length && i < want.byteLength; i++) want[i] = neutral.charCodeAt(i);
        let diff = false;
        for (let i = 0; i < want.byteLength; i++) {
          if (buf[nameStart + i] !== want[i]) diff = true;
          buf[nameStart + i] = want[i]!;
        }
        if (diff) changed++;
      } else if (b.type === "meta") {
        walk(body + 4, b.end);
      } else if (CONTAINERS.has(b.type)) {
        walk(body, b.end);
      }
    }
  };
  walk(0, buf.byteLength);
  return changed;
}

function writeHeader(size: number, type: string, headerSize: number): Uint8Array {
  const h = new Uint8Array(headerSize);
  const view = new DataView(h.buffer);
  if (headerSize === 16) {
    view.setUint32(0, 1, false);
    view.setUint32(8, Math.floor(size / 0x100000000), false);
    view.setUint32(12, size >>> 0, false);
  } else {
    view.setUint32(0, size, false);
  }
  for (let i = 0; i < 4; i++) h[4 + i] = type.charCodeAt(i);
  return h;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((a, p) => a + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

/** Пересобирает контейнер без удаляемых детей. removed получает абсолютные диапазоны удалённых байт. */
function rebuildContainer(buf: Uint8Array, box: Box, removed: Range[], depth: number): Uint8Array {
  const body = box.start + box.headerSize;
  const children = parseBoxes(buf, body, box.end);
  if (!children) throw new StripError("bad container " + box.type);
  const parts: Uint8Array[] = [];
  for (const c of children) {
    if (DROP_IN_MOOV.has(c.type)) {
      removed.push({ start: c.start, end: c.end });
      continue;
    }
    if (depth < 6 && (c.type === "trak" || c.type === "mdia" || c.type === "minf")) {
      parts.push(rebuildContainer(buf, c, removed, depth + 1));
    } else {
      parts.push(buf.subarray(c.start, c.end));
    }
  }
  const payload = concat(parts);
  const size = box.headerSize + payload.byteLength;
  // Если исходный бокс был до конца файла (size 0), сохраняем форму только при неизменном размере.
  const headerSize = box.headerSize === 16 || size > 0xffffffff ? 16 : 8;
  return concat([writeHeader(size + (headerSize - box.headerSize), box.type, headerSize), payload]);
}

export type StripResult = {
  buf: Uint8Array;
  changed: boolean;
  removedBoxes: string[];
  error?: string;
};

/** Удаляет метаданные из MP4. При любой проблеме возвращает исходный буфер (changed=false). */
export function stripMp4Metadata(input: Uint8Array): StripResult {
  try {
    if (!isMp4Like(input)) return { buf: input, changed: false, removedBoxes: [], error: "not mp4" };
    const top = parseBoxes(input, 0, input.byteLength);
    if (!top || !top.some((b) => b.type === "moov") || !top.some((b) => b.type === "mdat" || b.type === "moof")) {
      return { buf: input, changed: false, removedBoxes: [], error: "not a complete mp4" };
    }
    const removed: Range[] = [];
    const removedBoxes: string[] = [];
    const parts: Uint8Array[] = [];
    for (const b of top) {
      if (DROP_TOP_LEVEL.has(b.type)) {
        removed.push({ start: b.start, end: b.end });
        removedBoxes.push(b.type);
        continue;
      }
      if (b.type === "moov") {
        const before = removed.length;
        const rebuilt = rebuildContainer(input, b, removed, 0);
        for (const r of removed.slice(before)) removedBoxes.push("moov@" + r.start);
        parts.push(rebuilt);
        continue;
      }
      parts.push(input.subarray(b.start, b.end));
    }
    const out = concat(parts);
    const compressor = clearCompressorNames(out);
    const handlers = neutralizeHandlerNames(out);
    if (!removed.length && !compressor && !handlers) return { buf: input, changed: false, removedBoxes: [] };
    if (removed.length) patchOffsets(out, removed);
    return { buf: out, changed: true, removedBoxes };
  } catch (e) {
    return { buf: input, changed: false, removedBoxes: [], error: e instanceof Error ? e.message : "strip failed" };
  }
}

/** Проверка: остались ли в файле известные метки происхождения вне медиаданных. */
export function findMetadataMarkers(buf: Uint8Array): string[] {
  const top = parseBoxes(buf, 0, buf.byteLength) ?? [];
  const found = new Set<string>();
  const scan = (start: number, end: number) => {
    const slice = buf.subarray(start, end);
    const text = new TextDecoder("latin1").decode(slice);
    for (const m of ["c2pa", "jumb", "AIGC", "trainedAlgorithmicMedia", "digitalSourceType", "Content Credentials"]) {
      if (text.includes(m)) found.add(m);
    }
  };
  for (const b of top) {
    if (b.type === "mdat") continue;
    if (DROP_TOP_LEVEL.has(b.type)) found.add(b.type);
    scan(b.start, b.end);
    if (b.type === "moov") {
      const kids = parseBoxes(buf, b.start + b.headerSize, b.end) ?? [];
      for (const k of kids) if (k.type === "udta" || k.type === "meta") found.add("moov/" + k.type);
    }
  }
  return [...found];
}
