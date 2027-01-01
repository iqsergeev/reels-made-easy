// XR-META-019: очистка служебных метаданных MP4 в рендер-воркере перед загрузкой готового ролика.
// Та же логика, что в src/lib/video-metadata-strip.ts на сайте: удаляются top-level uuid/meta/udta,
// moov/udta, moov/meta, trak/udta, trak/meta и uuid внутри moov, обнуляется compressorname,
// имя обработчика дорожки приводится к VideoHandler/SoundHandler. Видео и звук копируются байт в байт.
// При любой ошибке разбора возвращается исходный файл. Файл собран из src/lib/video-metadata-strip.ts.

const CONTAINERS = /* @__PURE__ */ new Set(["moov", "trak", "mdia", "minf", "stbl", "edts", "dinf", "mvex", "moof", "traf", "udta"]);
const DROP_TOP_LEVEL = /* @__PURE__ */ new Set(["uuid", "meta", "udta"]);
const DROP_IN_MOOV = /* @__PURE__ */ new Set(["udta", "meta", "uuid"]);
const VISUAL_SAMPLE_ENTRIES = /* @__PURE__ */ new Set(["avc1", "avc3", "hvc1", "hev1", "mp4v", "av01", "vp09", "encv", "dvh1", "dvhe"]);
function readType(buf, off) {
  return String.fromCharCode(buf[off], buf[off + 1], buf[off + 2], buf[off + 3]);
}
function parseBoxes(buf, start, end) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  let off = start;
  while (off + 8 <= end) {
    let size = view.getUint32(off, false);
    const type = readType(buf, off + 4);
    let headerSize = 8;
    if (size === 1) {
      if (off + 16 > end) return null;
      const hi = view.getUint32(off + 8, false);
      const lo = view.getUint32(off + 12, false);
      size = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < headerSize || off + size > end) return null;
    out.push({ type, start: off, size, headerSize, end: off + size });
    off += size;
    if (out.length > 1e5) return null;
  }
  if (off !== end) return null;
  return out;
}
function isMp4Like(buf) {
  if (buf.byteLength < 16) return false;
  const t = readType(buf, 4);
  return t === "ftyp" || t === "moov" || t === "mdat" || t === "free" || t === "skip" || t === "wide" || t === "uuid" || t === "styp";
}
class StripError extends Error {
}
function removedBefore(ranges, pos) {
  let n = 0;
  for (const r of ranges) {
    if (r.end <= pos) n += r.end - r.start;
    else if (r.start < pos) throw new StripError("offset points into removed metadata");
  }
  return n;
}
function patchOffsets(buf, ranges) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const walk = (start, end, parent) => {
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
            const v = view.getUint32(p, false) * 4294967296 + view.getUint32(p + 4, false);
            const nv = v - removedBefore(ranges, v);
            view.setUint32(p, Math.floor(nv / 4294967296), false);
            view.setUint32(p + 4, nv >>> 0, false);
          }
        }
      } else if (b.type === "saio") {
        const flags = view.getUint32(body, false) & 16777215;
        const version = buf[body];
        let p = body + 4;
        if (flags & 1) p += 8;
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
            const v = view.getUint32(q, false) * 4294967296 + view.getUint32(q + 4, false);
            const nv = v - removedBefore(ranges, v);
            view.setUint32(q, Math.floor(nv / 4294967296), false);
            view.setUint32(q + 4, nv >>> 0, false);
          }
        }
      } else if (b.type === "tfhd") {
        const flags = view.getUint32(body, false) & 16777215;
        if (flags & 1) {
          const p = body + 8;
          const v = view.getUint32(p, false) * 4294967296 + view.getUint32(p + 4, false);
          const nv = v - removedBefore(ranges, v);
          view.setUint32(p, Math.floor(nv / 4294967296), false);
          view.setUint32(p + 4, nv >>> 0, false);
        }
      } else if (b.type === "iloc") {
        throw new StripError("iloc offsets are not supported");
      } else if (b.type === "meta") {
        walk(body + 4, b.end, b.type);
      } else if (CONTAINERS.has(b.type)) {
        walk(body, b.end, b.type);
      } else if (b.type === "stsd") {
        void parent;
      }
    }
  };
  walk(0, buf.byteLength, "");
}
function clearCompressorNames(buf) {
  let changed = 0;
  const walk = (start, end) => {
    const boxes = parseBoxes(buf, start, end);
    if (!boxes) return;
    for (const b of boxes) {
      const body = b.start + b.headerSize;
      if (b.type === "stsd") {
        const entries = parseBoxes(buf, body + 8, b.end);
        for (const e of entries ?? []) {
          if (!VISUAL_SAMPLE_ENTRIES.has(e.type)) continue;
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
const NEUTRAL_HANDLER_NAMES = {
  vide: "VideoHandler",
  soun: "SoundHandler"
};
function neutralizeHandlerNames(buf) {
  let changed = 0;
  const walk = (start, end) => {
    const boxes = parseBoxes(buf, start, end);
    if (!boxes) return;
    for (const b of boxes) {
      const body = b.start + b.headerSize;
      if (b.type === "hdlr") {
        const nameStart = body + 24;
        if (nameStart > b.end) continue;
        const handlerType = readType(buf, body + 8);
        const neutral = NEUTRAL_HANDLER_NAMES[handlerType] ?? "";
        const want = new Uint8Array(b.end - nameStart);
        for (let i = 0; i < neutral.length && i < want.byteLength; i++) want[i] = neutral.charCodeAt(i);
        let diff = false;
        for (let i = 0; i < want.byteLength; i++) {
          if (buf[nameStart + i] !== want[i]) diff = true;
          buf[nameStart + i] = want[i];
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
function writeHeader(size, type, headerSize) {
  const h = new Uint8Array(headerSize);
  const view = new DataView(h.buffer);
  if (headerSize === 16) {
    view.setUint32(0, 1, false);
    view.setUint32(8, Math.floor(size / 4294967296), false);
    view.setUint32(12, size >>> 0, false);
  } else {
    view.setUint32(0, size, false);
  }
  for (let i = 0; i < 4; i++) h[4 + i] = type.charCodeAt(i);
  return h;
}
function concat(parts) {
  const total = parts.reduce((a, p) => a + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}
function rebuildContainer(buf, box, removed, depth) {
  const body = box.start + box.headerSize;
  const children = parseBoxes(buf, body, box.end);
  if (!children) throw new StripError("bad container " + box.type);
  const parts = [];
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
  const headerSize = box.headerSize === 16 || size > 4294967295 ? 16 : 8;
  return concat([writeHeader(size + (headerSize - box.headerSize), box.type, headerSize), payload]);
}
function stripMp4Metadata(input) {
  try {
    if (!isMp4Like(input)) return { buf: input, changed: false, removedBoxes: [], error: "not mp4" };
    const top = parseBoxes(input, 0, input.byteLength);
    if (!top || !top.some((b) => b.type === "moov") || !top.some((b) => b.type === "mdat" || b.type === "moof")) {
      return { buf: input, changed: false, removedBoxes: [], error: "not a complete mp4" };
    }
    const removed = [];
    const removedBoxes = [];
    const parts = [];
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
function findMetadataMarkers(buf) {
  const top = parseBoxes(buf, 0, buf.byteLength) ?? [];
  const found = /* @__PURE__ */ new Set();
  const scan = (start, end) => {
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
export {
  findMetadataMarkers,
  isMp4Like,
  stripMp4Metadata
};

import { readFile, writeFile } from "node:fs/promises";

/** Чистит MP4 на диске перед загрузкой. Никогда не бросает: при ошибке файл остаётся как есть. */
export async function cleanMp4FileInPlace(filePath, context = "worker") {
  try {
    if (!/\.(mp4|m4v|mov)$/i.test(filePath)) return false;
    const bytes = new Uint8Array(await readFile(filePath));
    const res = stripMp4Metadata(bytes);
    if (res.error && res.error !== "not mp4") {
      console.warn("video metadata strip skipped", context, res.error);
    }
    if (!res.changed) return false;
    await writeFile(filePath, res.buf);
    return true;
  } catch (e) {
    console.error("video metadata strip failed", context, e instanceof Error ? e.message : "unknown");
    return false;
  }
}
