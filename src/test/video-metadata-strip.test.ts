import { describe, expect, it } from "vitest";
import { findMetadataMarkers, stripMp4Metadata } from "@/lib/video-metadata-strip";
import { stripVideoMetadataBytes } from "@/lib/video-metadata-strip.server";

const C2PA_UUID = "d8fec3d61b0e483c92975828877ec481";

function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}
function latin1(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
function hex(s: string): Uint8Array {
  return Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16)));
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.byteLength, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}
function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(...payload);
  return concat(u32(8 + body.byteLength), latin1(type), body);
}
function full(type: string, ...payload: Uint8Array[]): Uint8Array {
  return box(type, new Uint8Array(4), ...payload);
}

type Top = { type: string; start: number; size: number };
function topBoxes(buf: Uint8Array): Top[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: Top[] = [];
  let off = 0;
  while (off + 8 <= buf.byteLength) {
    const size = view.getUint32(off, false);
    out.push({ type: String.fromCharCode(buf[off + 4]!, buf[off + 5]!, buf[off + 6]!, buf[off + 7]!), start: off, size });
    if (size < 8) break;
    off += size;
  }
  return out;
}
function findAll(buf: Uint8Array, type: string): number[] {
  const t = latin1(type);
  const res: number[] = [];
  for (let i = 4; i + 4 <= buf.byteLength; i++) {
    if (buf[i] === t[0] && buf[i + 1] === t[1] && buf[i + 2] === t[2] && buf[i + 3] === t[3]) res.push(i - 4);
  }
  return res;
}
function chunkOffsets(buf: Uint8Array): number[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out: number[] = [];
  for (const p of findAll(buf, "stco")) {
    const count = view.getUint32(p + 12, false);
    for (let i = 0; i < count; i++) out.push(view.getUint32(p + 16 + i * 4, false));
  }
  return out;
}
function mdatPayload(buf: Uint8Array): Uint8Array {
  const m = topBoxes(buf).find((b) => b.type === "mdat")!;
  return buf.subarray(m.start + 8, m.start + m.size);
}
function text(buf: Uint8Array): string {
  return new TextDecoder("latin1").decode(buf);
}

/** Синтетический MP4: C2PA uuid до moov, AIGC в moov/udta/meta, ©too, compressorname Lavc, uuid после mdat. */
function syntheticMp4(opts: { moovFirst: boolean; co64?: boolean }) {
  const media = latin1("MEDIA-DATA-0123456789-abcdefghijklmnopqrstuvwxyz");
  const compressor = new Uint8Array(32);
  compressor[0] = 21;
  compressor.set(latin1("Lavc60.31.102 libx264"), 1);
  // VisualSampleEntry: 6 reserved + 2 dref + 70 байт до конца compressorname.
  const visual = box("avc1", new Uint8Array(6), new Uint8Array([0, 1]), new Uint8Array(34), compressor, new Uint8Array(4));
  const stsd = full("stsd", u32(1), visual);
  const chunkTable = opts.co64
    ? full("co64", u32(1), u32(0), u32(0))
    : full("stco", u32(1), u32(0));
  const stbl = box("stbl", stsd, chunkTable);
  const hdlr = full("hdlr", u32(0), latin1("vide"), new Uint8Array(12), latin1("VideoHandler\x00"));
  const trak = box("trak", box("mdia", hdlr, box("minf", stbl)), box("udta", latin1("trak-user-data")));
  const keys = full("keys", u32(1), concat(u32(12), latin1("AIGC")));
  const ilst = box("ilst", box("\x00\x00\x00\x01", box("data", u32(1), u32(0), latin1('{"Label":"1","ContentProducer":"x"}'))));
  const udta = box("udta", full("meta", full("hdlr", u32(0), latin1("mdta"), new Uint8Array(12), latin1("\x00")), keys, ilst));
  const moov = box("moov", box("mvhd", new Uint8Array(96)), trak, udta);
  const ftyp = box("ftyp", latin1("isom"), u32(512), latin1("isomiso2avc1mp41"));
  const c2pa = box("uuid", hex(C2PA_UUID), latin1("jumbc2pa claim c2pa.assertions digitalSourceType trainedAlgorithmicMedia xmp adobe"));
  const tail = box("uuid", hex("be7acfcb97a942e89c71999491e3afac"), latin1("c2pa signature"));
  const mdat = box("mdat", media);
  const parts = opts.moovFirst ? [ftyp, c2pa, moov, mdat, tail] : [ftyp, c2pa, mdat, moov, tail];
  const file = concat(...parts);
  // Проставляем смещение чанка на начало данных mdat.
  const mdatStart = topBoxes(file).find((b) => b.type === "mdat")!.start + 8;
  const view = new DataView(file.buffer);
  if (opts.co64) {
    const p = findAll(file, "co64")[0]!;
    view.setUint32(p + 20, mdatStart, false);
  } else {
    const p = findAll(file, "stco")[0]!;
    view.setUint32(p + 16, mdatStart, false);
  }
  return { file, media };
}

describe("stripMp4Metadata", () => {
  for (const moovFirst of [true, false]) {
    for (const co64 of [false, true]) {
      it(`removes uuid/c2pa/udta/meta and keeps media playable layout (moovFirst=${moovFirst}, co64=${co64})`, () => {
        const { file, media } = syntheticMp4({ moovFirst, co64 });
        expect(findMetadataMarkers(file).length).toBeGreaterThan(0);
        const res = stripMp4Metadata(file);
        expect(res.error).toBeUndefined();
        expect(res.changed).toBe(true);
        const types = topBoxes(res.buf).map((b) => b.type);
        expect(types).not.toContain("uuid");
        expect(types.includes("moov")).toBe(true);
        expect(types.indexOf("moov") < types.indexOf("mdat")).toBe(moovFirst);
        const t = text(res.buf);
        for (const marker of ["c2pa", "jumb", "AIGC", "trainedAlgorithmicMedia", "Lavc", "trak-user-data", "adobe"]) {
          expect(t.includes(marker)).toBe(false);
        }
        expect(findMetadataMarkers(res.buf)).toEqual([]);
        expect(text(mdatPayload(res.buf))).toBe(text(media));
        // Смещение чанка указывает на начало данных mdat.
        const mdatStart = topBoxes(res.buf).find((b) => b.type === "mdat")!.start + 8;
        expect(chunkOffsets(res.buf).length + (co64 ? 1 : 0)).toBeGreaterThan(0);
        if (!co64) expect(chunkOffsets(res.buf)).toEqual([mdatStart]);
        else {
          const p = findAll(res.buf, "co64")[0]!;
          expect(new DataView(res.buf.buffer).getUint32(p + 20, false)).toBe(mdatStart);
        }
        // Повторная очистка ничего не меняет.
        const again = stripMp4Metadata(res.buf);
        expect(again.changed).toBe(false);
        expect(again.buf).toBe(res.buf);
      });
    }
  }

  it("returns non-MP4 input unchanged", () => {
    const junk = latin1("not a video file at all");
    const res = stripMp4Metadata(junk);
    expect(res.changed).toBe(false);
    expect(res.buf).toBe(junk);
    expect(stripVideoMetadataBytes(junk, "test")).toBe(junk);
  });

  it("returns truncated MP4 unchanged", () => {
    const { file } = syntheticMp4({ moovFirst: true });
    const cut = file.subarray(0, file.byteLength - 5);
    const res = stripMp4Metadata(cut);
    expect(res.changed).toBe(false);
    expect(res.buf).toBe(cut);
  });
});

describe("XR-META-019: имя обработчика дорожки", () => {
  it("заменяет имя обработчика с названием инструмента на VideoHandler без смены размера", () => {
    const { file } = syntheticMp4({ moovFirst: true });
    const clean = stripMp4Metadata(file).buf;
    const patched = new Uint8Array(clean);
    const from = latin1("VideoHandler");
    let at = -1;
    for (let i = 0; i + from.length <= patched.length; i++) {
      if (from.every((b, j) => patched[i + j] === b)) {
        at = i;
        break;
      }
    }
    expect(at).toBeGreaterThan(0);
    patched.set(latin1("GoogleVideoX"), at);
    const res = stripMp4Metadata(patched);
    expect(res.changed).toBe(true);
    expect(text(res.buf).includes("GoogleVideoX")).toBe(false);
    expect(text(res.buf).includes("VideoHandler")).toBe(true);
    expect(res.buf.byteLength).toBe(patched.byteLength);
    expect(findMetadataMarkers(res.buf)).toEqual([]);
    expect(stripMp4Metadata(res.buf).changed).toBe(false);
  });
});
