/**
 * Обрезка подложки до первых N секунд прямо в браузере, без перекодирования.
 *
 * MP4/MOV (с телефона и камеры) разбираем по коробкам ISO BMFF: читаем только
 * заголовки верхнего уровня и moov, укорачиваем таблицы сэмплов каждой дорожки до
 * целого чанка, в котором кончается N-я секунда, и собираем новый файл
 * ftyp + moov + mdat из одного куска исходника (File.slice - без чтения всего файла
 * в память). Кодек не важен: H.264, HEVC, AAC остаются байт в байт.
 *
 * Всё, что не понимаем (фрагментированный MP4, stz2, шифрование, сложные списки
 * правок), - возвращаем null, и загружается исходный файл.
 */

export const BACKING_MAX_SEC = 15;
export const BACKING_MIN_SEC = 6;

type BoxRef = { type: string; start: number; size: number; header: number };

const te = new TextEncoder();
const MAX_MOOV = 64 * 1024 * 1024;

function typeAt(b: Uint8Array, o: number): string {
  return String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);
}

async function readBytes(blob: Blob, start: number, end: number): Promise<Uint8Array> {
  const part = blob.slice(start, end);
  if (typeof part.arrayBuffer === "function") return new Uint8Array(await part.arrayBuffer());
  // Старые Safari (до 14) и jsdom: через FileReader.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(part);
  });
}

/** Коробки верхнего уровня: только заголовки, по 16 байт. */
async function topLevelBoxes(blob: Blob): Promise<BoxRef[] | null> {
  const out: BoxRef[] = [];
  let pos = 0;
  while (pos + 8 <= blob.size) {
    const h = await readBytes(blob, pos, Math.min(pos + 16, blob.size));
    const dv = new DataView(h.buffer, h.byteOffset, h.byteLength);
    let size = dv.getUint32(0);
    const type = typeAt(h, 4);
    let header = 8;
    if (size === 1) {
      if (h.length < 16) return null;
      size = Number(dv.getBigUint64(8));
      header = 16;
    } else if (size === 0) {
      size = blob.size - pos;
    }
    if (size < header || pos + size > blob.size || !/^[\x20-\x7e]{4}$/.test(type)) return null;
    out.push({ type, start: pos, size, header });
    pos += size;
    if (out.length > 1000) return null;
  }
  return out;
}

/** Дерево коробок moov: контейнеры разбираем, остальное храним как есть. */
type Node = { type: string; payload: Uint8Array; children?: Node[] };
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts"]);

function parseChildren(b: Uint8Array): Node[] | null {
  const out: Node[] = [];
  let pos = 0;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (pos + 8 <= b.length) {
    let size = dv.getUint32(pos);
    const type = typeAt(b, pos + 4);
    let header = 8;
    if (size === 1) {
      if (pos + 16 > b.length) return null;
      size = Number(dv.getBigUint64(pos + 8));
      header = 16;
    } else if (size === 0) size = b.length - pos;
    if (size < header || pos + size > b.length) return null;
    const payload = b.subarray(pos + header, pos + size);
    if (CONTAINERS.has(type)) {
      const children = parseChildren(payload);
      if (!children) return null;
      out.push({ type, payload, children });
    } else out.push({ type, payload });
    pos += size;
  }
  // В конце бывает 4 нулевых байта (старый QuickTime) - их просто пропускаем.
  return out;
}

function serialize(n: Node): Uint8Array {
  const body = n.children ? concat(n.children.map(serialize)) : n.payload;
  const size = body.length + 8;
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, size);
  out.set(te.encode(n.type), 4);
  out.set(body, 8);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const child = (n: Node | undefined, type: string) => n?.children?.find((c) => c.type === type);
const view = (p: Uint8Array) => new DataView(p.buffer, p.byteOffset, p.byteLength);

/** Полная коробка: версия + флаги + тело. */
function fullBox(version: number, flags: number, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + body.length);
  out[0] = version;
  out[1] = (flags >> 16) & 255;
  out[2] = (flags >> 8) & 255;
  out[3] = flags & 255;
  out.set(body, 4);
  return out;
}

function u32List(values: number[], perEntry = 1): Uint8Array {
  const out = new Uint8Array(4 + values.length * 4);
  const dv = view(out);
  dv.setUint32(0, values.length / perEntry);
  values.forEach((v, i) => dv.setUint32(4 + i * 4, v >>> 0));
  return out;
}

function readEntries(p: Uint8Array, width: number): number[] {
  const dv = view(p);
  const count = dv.getUint32(4);
  const out: number[] = [];
  if (8 + count * width * 4 > p.length) throw new Error("table");
  for (let i = 0; i < count * width; i++) out.push(dv.getUint32(8 + i * 4));
  return out;
}

/** Длительность (mvhd/mdhd/tkhd) с учётом версии. */
function durationField(
  type: "mvhd" | "mdhd" | "tkhd",
  p: Uint8Array,
): { offset: number; wide: boolean } {
  const v1 = p[0] === 1;
  if (type === "tkhd") return { offset: v1 ? 4 + 8 + 8 + 4 + 4 : 4 + 4 + 4 + 4 + 4, wide: v1 };
  return { offset: v1 ? 4 + 8 + 8 + 4 : 4 + 4 + 4 + 4, wide: v1 };
}
function timescaleOf(type: "mvhd" | "mdhd", p: Uint8Array): number {
  return view(p).getUint32(p[0] === 1 ? 4 + 8 + 8 : 4 + 4 + 4);
}
function getDuration(type: "mvhd" | "mdhd" | "tkhd", p: Uint8Array): number {
  const { offset, wide } = durationField(type, p);
  return wide ? Number(view(p).getBigUint64(offset)) : view(p).getUint32(offset);
}
function setDuration(type: "mvhd" | "mdhd" | "tkhd", p: Uint8Array, value: number): Uint8Array {
  const out = p.slice();
  const { offset, wide } = durationField(type, out);
  if (wide) view(out).setBigUint64(offset, BigInt(Math.round(value)));
  else view(out).setUint32(offset, Math.min(0xffffffff, Math.round(value)));
  return out;
}

type TrackCut = {
  trak: Node;
  stbl: Node;
  skipSamples: number;
  skipChunks: number;
  keepSamples: number;
  keepChunks: number;
  totalChunks: number;
  chunkOffsets: number[];
  chunkEnds: number[];
  mediaDuration: number;
  mediaTimescale: number;
  wideOffsets: boolean;
};

function cloneNode(n: Node): Node {
  return n.children
    ? { type: n.type, payload: n.payload, children: n.children.map(cloneNode) }
    : { type: n.type, payload: n.payload.slice() };
}

/** Сколько сэмплов в каждом чанке по stsc. */
function samplesPerChunk(stsc: number[], chunkCount: number): number[] {
  const out: number[] = [];
  for (let e = 0; e < stsc.length; e += 3) {
    const first = stsc[e]!;
    const next = e + 3 < stsc.length ? stsc[e + 3]! : chunkCount + 1;
    for (let c = first; c < next && c <= chunkCount; c++) out.push(stsc[e + 1]!);
  }
  return out;
}

function cutTrack(trak: Node, maxSec: number): TrackCut | null {
  const mdia = child(trak, "mdia");
  const mdhd = child(mdia, "mdhd");
  const stbl = child(child(mdia, "minf"), "stbl");
  if (!mdhd || !stbl) return null;
  for (const bad of ["stz2", "saiz", "saio", "senc", "subs"]) if (child(stbl, bad)) return null;
  const stts = child(stbl, "stts");
  const stsz = child(stbl, "stsz");
  const stsc = child(stbl, "stsc");
  const stco = child(stbl, "stco") ?? child(stbl, "co64");
  if (!stts || !stsz || !stsc || !stco) return null;
  const ts = timescaleOf("mdhd", mdhd.payload);
  if (!ts) return null;
  const limit = maxSec * ts;

  const sttsE = readEntries(stts.payload, 2);
  const deltas: number[] = [];
  for (let i = 0; i < sttsE.length; i += 2) {
    if (deltas.length + sttsE[i]! > 5_000_000) return null;
    for (let k = 0; k < sttsE[i]!; k++) deltas.push(sttsE[i + 1]!);
  }
  const szv = view(stsz.payload);
  const fixed = szv.getUint32(4);
  const total = szv.getUint32(8);
  if (total !== deltas.length) return null;
  const sizes: number[] = [];
  if (!fixed && 12 + total * 4 > stsz.payload.length) return null;
  for (let i = 0; i < total; i++) sizes.push(fixed || szv.getUint32(12 + i * 4));

  const wide = stco.type === "co64";
  const cv = view(stco.payload);
  const chunkCount = cv.getUint32(4);
  const offsets: number[] = [];
  for (let i = 0; i < chunkCount; i++)
    offsets.push(wide ? Number(cv.getBigUint64(8 + i * 8)) : cv.getUint32(8 + i * 4));
  const per = samplesPerChunk(readEntries(stsc.payload, 3), chunkCount);
  if (per.length !== chunkCount || per.reduce((a, b) => a + b, 0) !== total) return null;

  // Сэмплы, которые начинаются раньше N-й секунды.
  let t = 0;
  let need = 0;
  while (need < total && t < limit) t += deltas[need++]!;
  if (need === 0)
    return {
      trak,
      stbl,
      skipSamples: 0,
      skipChunks: 0,
      keepSamples: 0,
      keepChunks: 0,
      totalChunks: chunkCount,
      chunkOffsets: [],
      chunkEnds: [],
      mediaDuration: 0,
      mediaTimescale: ts,
      wideOffsets: wide,
    };

  // Режем по целому чанку: так байты чанков идут как в исходнике.
  let samples = 0;
  let chunks = 0;
  const ends: number[] = [];
  let s = 0;
  while (chunks < chunkCount && samples < need) {
    let bytes = 0;
    for (let k = 0; k < per[chunks]!; k++) bytes += sizes[s++]!;
    ends.push(offsets[chunks]! + bytes);
    samples += per[chunks]!;
    chunks++;
  }
  let dur = 0;
  for (let i = 0; i < samples; i++) dur += deltas[i]!;
  return {
    trak,
    stbl,
    skipSamples: 0,
    skipChunks: 0,
    keepSamples: samples,
    keepChunks: chunks,
    totalChunks: chunkCount,
    chunkOffsets: offsets.slice(0, chunks),
    chunkEnds: ends,
    mediaDuration: dur,
    mediaTimescale: ts,
    wideOffsets: wide,
  };
}

function sliceRuns(entries: number[], width: number, skip: number, keep: number): number[] {
  const out: number[] = [];
  let skipped = 0;
  let kept = 0;
  for (let i = 0; i < entries.length && kept < keep; i += width) {
    let n = entries[i]!;
    const rest = entries.slice(i + 1, i + width);
    if (skipped < skip) {
      const drop = Math.min(n, skip - skipped);
      n -= drop;
      skipped += drop;
    }
    if (n <= 0) continue;
    const take = Math.min(n, keep - kept);
    out.push(take, ...rest);
    kept += take;
  }
  return out;
}

function cutTrackRange(trak: Node, startSec: number, endSec: number): TrackCut | null {
  const mdia = child(trak, "mdia");
  const mdhd = child(mdia, "mdhd");
  const stbl = child(child(mdia, "minf"), "stbl");
  if (!mdhd || !stbl) return null;
  for (const bad of ["stz2", "saiz", "saio", "senc", "subs"]) if (child(stbl, bad)) return null;
  const stts = child(stbl, "stts");
  const stsz = child(stbl, "stsz");
  const stsc = child(stbl, "stsc");
  const stco = child(stbl, "stco") ?? child(stbl, "co64");
  if (!stts || !stsz || !stsc || !stco) return null;
  const ts = timescaleOf("mdhd", mdhd.payload);
  if (!ts) return null;
  const startLimit = Math.max(0, startSec) * ts;
  const endLimit = Math.max(startSec, endSec) * ts;

  const sttsE = readEntries(stts.payload, 2);
  const deltas: number[] = [];
  for (let i = 0; i < sttsE.length; i += 2) {
    if (deltas.length + sttsE[i]! > 5_000_000) return null;
    for (let k = 0; k < sttsE[i]!; k++) deltas.push(sttsE[i + 1]!);
  }
  const szv = view(stsz.payload);
  const fixed = szv.getUint32(4);
  const total = szv.getUint32(8);
  if (total !== deltas.length) return null;
  const sizes: number[] = [];
  if (!fixed && 12 + total * 4 > stsz.payload.length) return null;
  for (let i = 0; i < total; i++) sizes.push(fixed || szv.getUint32(12 + i * 4));

  const wide = stco.type === "co64";
  const cv = view(stco.payload);
  const chunkCount = cv.getUint32(4);
  const offsets: number[] = [];
  for (let i = 0; i < chunkCount; i++)
    offsets.push(wide ? Number(cv.getBigUint64(8 + i * 8)) : cv.getUint32(8 + i * 4));
  const per = samplesPerChunk(readEntries(stsc.payload, 3), chunkCount);
  if (per.length !== chunkCount || per.reduce((a, b) => a + b, 0) !== total) return null;

  let t = 0;
  let skip = 0;
  while (skip < total && t < startLimit) t += deltas[skip++]!;
  const stss = child(stbl, "stss");
  if (stss && skip > 0 && skip < total) {
    const keys = readEntries(stss.payload, 1);
    const sync = keys.filter((n) => n <= skip).pop();
    if (sync && sync >= 1) {
      skip = sync - 1;
      t = 0;
      for (let i = 0; i < skip; i++) t += deltas[i]!;
    }
  }
  let need = skip;
  while (need < total && t < endLimit) t += deltas[need++]!;
  if (need <= skip) {
    return {
      trak,
      stbl,
      skipSamples: skip,
      skipChunks: 0,
      keepSamples: 0,
      keepChunks: 0,
      totalChunks: chunkCount,
      chunkOffsets: [],
      chunkEnds: [],
      mediaDuration: 0,
      mediaTimescale: ts,
      wideOffsets: wide,
    };
  }

  let samples = 0;
  let chunks = 0;
  let skipChunks = 0;
  while (chunks < chunkCount && samples < skip) {
    samples += per[chunks]!;
    chunks++;
  }
  skipChunks = chunks;
  skip = samples;
  const chunkOffsets: number[] = [];
  const ends: number[] = [];
  let s = skip;
  let keptSamples = 0;
  let keptChunks = 0;
  while (chunks < chunkCount && skip + keptSamples < need) {
    let bytes = 0;
    for (let k = 0; k < per[chunks]!; k++) bytes += sizes[s++]!;
    chunkOffsets.push(offsets[chunks]!);
    ends.push(offsets[chunks]! + bytes);
    keptSamples += per[chunks]!;
    keptChunks++;
    chunks++;
  }
  let dur = 0;
  for (let i = 0; i < keptSamples; i++) dur += deltas[skip + i]!;
  return {
    trak,
    stbl,
    skipSamples: skip,
    skipChunks,
    keepSamples: keptSamples,
    keepChunks: keptChunks,
    totalChunks: chunkCount,
    chunkOffsets,
    chunkEnds: ends,
    mediaDuration: dur,
    mediaTimescale: ts,
    wideOffsets: wide,
  };
}

function rewriteTables(cut: TrackCut, delta: number): void {
  const stbl = cut.stbl;
  const skip = cut.skipSamples;
  const keep = cut.keepSamples;
  stbl.children = stbl.children!.map((c) => {
    const p = c.payload;
    const head = (body: Uint8Array) => ({
      type: c.type,
      payload: fullBox(p[0]!, (p[1]! << 16) | (p[2]! << 8) | p[3]!, body),
    });
    switch (c.type) {
      case "stts":
      case "ctts":
        return head(u32List(sliceRuns(readEntries(p, 2), 2, skip, keep), 2));
      case "stsz": {
        const dv = view(p);
        const fixed = dv.getUint32(4);
        const body = new Uint8Array(8 + (fixed ? 0 : keep * 4));
        const bv = view(body);
        bv.setUint32(0, fixed);
        bv.setUint32(4, keep);
        if (!fixed) body.set(p.subarray(12 + skip * 4, 12 + (skip + keep) * 4), 8);
        return head(body);
      }
      case "stss":
      case "stps":
        return head(
          u32List(readEntries(p, 1).filter((n) => n > skip && n <= skip + keep).map((n) => n - skip)),
        );
      case "sdtp":
        return { type: c.type, payload: Uint8Array.from([p[0]!, p[1]!, p[2]!, p[3]!, ...p.slice(4 + skip, 4 + skip + keep)]) };
      case "stsc": {
        const per = samplesPerChunk(readEntries(p, 3), cut.totalChunks);
        const kept = per.slice(cut.skipChunks, cut.skipChunks + cut.keepChunks);
        const entries: number[] = [];
        kept.forEach((n, i) => entries.push(i + 1, n, 1));
        return head(u32List(entries, 3));
      }
      case "stco":
        return head(u32List(cut.chunkOffsets.map((o) => o + delta)));
      case "co64": {
        const body = new Uint8Array(4 + cut.keepChunks * 8);
        const bv = view(body);
        bv.setUint32(0, cut.keepChunks);
        cut.chunkOffsets.forEach((o, i) => bv.setBigUint64(4 + i * 8, BigInt(o + delta)));
        return head(body);
      }
      case "sbgp": {
        // grouping_type (+ parameter в версии 1), затем пары (count, index).
        const v1 = p[0] === 1;
        const pre = v1 ? 8 : 4;
        const dv = view(p);
        const n = dv.getUint32(4 + pre);
        const pairs: number[] = [];
        for (let i = 0; i < n * 2; i++) pairs.push(dv.getUint32(8 + pre + i * 4));
        const kept = sliceRuns(pairs, 2, skip, keep);
        const body = new Uint8Array(pre + 4 + kept.length * 4);
        body.set(p.subarray(4, 4 + pre), 0);
        view(body).setUint32(pre, kept.length / 2);
        kept.forEach((v, i) => view(body).setUint32(pre + 4 + i * 4, v));
        return head(body);
      }
      default:
        return c;
    }
  });
}

/** Список правок: одна обычная правка (и, может быть, пустая перед ней) - укорачиваем; иначе сдаёмся. */
function rewriteEdits(trak: Node, trackDur: number): boolean {
  const edts = child(trak, "edts");
  const elst = child(edts, "elst");
  if (!edts) return true;
  if (!elst) return true;
  const p = elst.payload;
  const v1 = p[0] === 1;
  const dv = view(p);
  const count = dv.getUint32(4);
  const entry = v1 ? 20 : 12;
  if (count < 1 || count > 2 || 8 + count * entry > p.length) return false;
  const out = p.slice();
  const ov = view(out);
  let used = 0;
  for (let i = 0; i < count; i++) {
    const o = 8 + i * entry;
    const segDur = v1 ? Number(dv.getBigUint64(o)) : dv.getUint32(o);
    const mediaTime = v1 ? Number(dv.getBigInt64(o + 8)) : dv.getInt32(o + 4);
    if (mediaTime === -1 && i === 0 && count === 2) {
      used += segDur;
      continue;
    }
    if (mediaTime < 0 || i !== count - 1) return false;
    const next = Math.max(0, Math.min(segDur, trackDur - used));
    if (v1) ov.setBigUint64(o, BigInt(Math.round(next)));
    else ov.setUint32(o, Math.round(next));
  }
  elst.payload = out;
  return true;
}

export type TrimResult = { blob: Blob; durationSec: number; originalSec: number };

/** Длительность ролика по mvhd (без обрезки) - чтобы предупредить про короткие видео. */
export async function mp4DurationSec(blob: Blob): Promise<number | null> {
  try {
    const boxes = await topLevelBoxes(blob);
    const moov = boxes?.find((b) => b.type === "moov");
    if (!moov || moov.size > MAX_MOOV) return null;
    const body = await readBytes(blob, moov.start + moov.header, moov.start + moov.size);
    const mvhd = parseChildren(body)?.find((c) => c.type === "mvhd");
    if (!mvhd) return null;
    const ts = timescaleOf("mvhd", mvhd.payload);
    return ts ? getDuration("mvhd", mvhd.payload) / ts : null;
  } catch {
    return null;
  }
}

/**
 * Первые maxSec секунд MP4/MOV. null - обрезать не нужно (короче) или не умеем:
 * тогда грузим исходник. Обрезка идёт по чанкам, поэтому итог может быть чуть
 * длиннее maxSec (обычно на доли секунды).
 */
export async function trimMp4(blob: Blob, maxSec = BACKING_MAX_SEC): Promise<TrimResult | null> {
  const duration = await mp4DurationSec(blob);
  if (duration == null || !(duration > maxSec + 0.5)) return null;
  return sliceMp4(blob, 0, maxSec);
}

/**
 * Кусок MP4/MOV с startSec до endSec, без перекодирования.
 * null - не умеем разобрать файл. Нарезка идёт по целым чанкам, поэтому края
 * могут чуть съехать.
 */
export async function sliceMp4(blob: Blob, startSec: number, endSec: number): Promise<TrimResult | null> {
  try {
    const boxes = await topLevelBoxes(blob);
    if (!boxes) return null;
    if (boxes.some((b) => b.type === "moof" || b.type === "mfra")) return null;
    const moovs = boxes.filter((b) => b.type === "moov");
    if (moovs.length !== 1 || !boxes.some((b) => b.type === "mdat")) return null;
    const moovRef = moovs[0]!;
    if (moovRef.size > MAX_MOOV) return null;
    const ftypRef = boxes.find((b) => b.type === "ftyp");

    const moovBody = await readBytes(
      blob,
      moovRef.start + moovRef.header,
      moovRef.start + moovRef.size,
    );
    const children = parseChildren(moovBody);
    if (!children) return null;
    const moov: Node = { type: "moov", payload: moovBody, children: children.map(cloneNode) };
    const mvhd = child(moov, "mvhd");
    if (!mvhd || moov.children!.some((c) => c.type === "mvex")) return null;
    const movieTs = timescaleOf("mvhd", mvhd.payload);
    if (!movieTs) return null;
    const originalSec = getDuration("mvhd", mvhd.payload) / movieTs;
    if (!(endSec > startSec) || startSec >= originalSec) return null;

    const cuts: TrackCut[] = [];
    for (const trak of moov.children!.filter((c) => c.type === "trak")) {
      const cut = startSec <= 0.05 ? cutTrack(trak, endSec) : cutTrackRange(trak, startSec, endSec);
      if (!cut) return null;
      cuts.push(cut);
    }
    const kept = cuts.filter((c) => c.keepSamples > 0);
    if (!kept.length) return null;
    // Пустые дорожки (например, метаданные, которые начинаются позже) убираем.
    moov.children = moov.children!.filter((c) => c.type !== "trak" || kept.some((k) => k.trak === c));

    const rangeStart = Math.min(...kept.flatMap((k) => k.chunkOffsets));
    const rangeEnd = Math.max(...kept.flatMap((k) => k.chunkEnds));
    if (!(rangeEnd > rangeStart) || rangeEnd > blob.size) return null;

    let movieDur = 0;
    for (const k of kept) {
      const mdia = child(k.trak, "mdia")!;
      const mdhd = child(mdia, "mdhd")!;
      mdhd.payload = setDuration("mdhd", mdhd.payload, k.mediaDuration);
      const trackDur = (k.mediaDuration * movieTs) / k.mediaTimescale;
      const tkhd = child(k.trak, "tkhd");
      if (!tkhd) return null;
      let edited = trackDur;
      const empty = child(child(k.trak, "edts"), "elst");
      if (empty) {
        const p = empty.payload;
        const dv = view(p);
        if (dv.getUint32(4) === 2) {
          const v1 = p[0] === 1;
          const firstMedia = v1 ? Number(dv.getBigInt64(8 + 8)) : dv.getInt32(8 + 4);
          if (firstMedia === -1) edited += v1 ? Number(dv.getBigUint64(8)) : dv.getUint32(8);
        }
      }
      if (!rewriteEdits(k.trak, edited)) return null;
      tkhd.payload = setDuration("tkhd", tkhd.payload, edited);
      movieDur = Math.max(movieDur, edited);
    }
    mvhd.payload = setDuration("mvhd", mvhd.payload, movieDur);

    const ftyp = ftypRef
      ? await readBytes(blob, ftypRef.start, ftypRef.start + ftypRef.size)
      : new Uint8Array(0);
    const dataLen = rangeEnd - rangeStart;
    const mdatHeader = new Uint8Array(8);
    if (dataLen + 8 > 0xffffffff) return null;
    // Размер moov не зависит от значений смещений: сначала с нулевым сдвигом, потом настоящий.
    for (const k of kept) rewriteTables(k, 0);
    const moovLen = serialize(moov).length;
    const delta = ftyp.length + moovLen + 8 - rangeStart;
    for (const k of kept) {
      const stbl = k.stbl;
      const idx = stbl.children!.findIndex((c) => c.type === "stco" || c.type === "co64");
      const fresh = (k.wideOffsets ? "co64" : "stco") as string;
      const body = k.wideOffsets
        ? (() => {
            const b = new Uint8Array(4 + k.keepChunks * 8);
            view(b).setUint32(0, k.keepChunks);
            k.chunkOffsets.forEach((o, i) => view(b).setBigUint64(4 + i * 8, BigInt(o + delta)));
            return b;
          })()
        : u32List(k.chunkOffsets.map((o) => o + delta));
      stbl.children![idx] = { type: fresh, payload: fullBox(0, 0, body) };
    }
    const moovBytes = serialize(moov);
    if (moovBytes.length !== moovLen) return null;
    view(mdatHeader).setUint32(0, dataLen + 8);
    mdatHeader.set(te.encode("mdat"), 4);
    const out = new Blob(
      [
        ftyp as BlobPart,
        moovBytes as BlobPart,
        mdatHeader as BlobPart,
        blob.slice(rangeStart, rangeEnd),
      ],
      { type: blob.type || "video/mp4" },
    );
    return { blob: out, durationSec: movieDur / movieTs, originalSec };
  } catch {
    return null;
  }
}
