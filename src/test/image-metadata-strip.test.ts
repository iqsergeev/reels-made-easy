import { describe, expect, it } from "vitest";
import { stripImageMetadata } from "@/lib/image-metadata-strip";

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function cat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.byteLength, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}
function seg(marker: number, payload: Uint8Array) {
  const len = payload.byteLength + 2;
  return cat(new Uint8Array([0xff, marker, len >> 8, len & 0xff]), payload);
}
function u32be(n: number) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, false);
  return b;
}
function pngChunk(type: string, data: Uint8Array) {
  return cat(u32be(data.byteLength), latin1(type), data, new Uint8Array(4));
}
const text = (b: Uint8Array) => new TextDecoder("latin1").decode(b);

describe("stripImageMetadata", () => {
  it("JPEG: убирает APP11 C2PA, XMP и COM, оставляет JFIF, ICC, EXIF и данные скана", () => {
    const scan = cat(
      new Uint8Array([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0]),
      latin1("SCAN-DATA-c2pa-inside-entropy"),
      new Uint8Array([0xff, 0xd9]),
    );
    const file = cat(
      new Uint8Array([0xff, 0xd8]),
      seg(0xe0, latin1("JFIF\0")),
      seg(0xeb, latin1("JP\0\0jumbc2pa trainedAlgorithmicMedia")),
      seg(0xe1, latin1("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")),
      seg(0xe1, latin1("Exif\0\0orientation")),
      seg(0xe2, latin1("ICC_PROFILE\0profile")),
      seg(0xfe, latin1("Lavc61.19.101")),
      seg(0xdb, new Uint8Array(64)),
      scan,
    );
    const res = stripImageMetadata(file);
    expect(res.changed).toBe(true);
    const t = text(res.buf);
    expect(t.includes("trainedAlgorithmicMedia")).toBe(false);
    expect(t.includes("xmpmeta")).toBe(false);
    expect(t.includes("Lavc")).toBe(false);
    expect(t.includes("JFIF")).toBe(true);
    expect(t.includes("ICC_PROFILE")).toBe(true);
    expect(t.includes("Exif")).toBe(true);
    expect(t.includes("SCAN-DATA-c2pa-inside-entropy")).toBe(true);
    expect(stripImageMetadata(res.buf).changed).toBe(false);
  });

  it("PNG: убирает caBX (C2PA) и текстовые чанки, оставляет IHDR и IDAT", () => {
    const file = cat(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk("IHDR", new Uint8Array(13)),
      pngChunk("caBX", latin1("jumbc2pa trainedAlgorithmicMedia")),
      pngChunk("tEXt", latin1("Software\0generator")),
      pngChunk("IDAT", latin1("PIXELS")),
      pngChunk("IEND", new Uint8Array(0)),
    );
    const res = stripImageMetadata(file);
    expect(res.removed).toEqual(["caBX", "tEXt"]);
    const t = text(res.buf);
    expect(t.includes("c2pa")).toBe(false);
    expect(t.includes("IDAT")).toBe(true);
    expect(t.includes("IEND")).toBe(true);
  });

  it("не трогает неизвестные и битые данные", () => {
    const junk = latin1("not an image at all");
    expect(stripImageMetadata(junk).buf).toBe(junk);
    const cut = cat(
      new Uint8Array([0xff, 0xd8]),
      new Uint8Array([0xff, 0xeb, 0x7f, 0xff]),
      latin1("JP"),
    );
    expect(stripImageMetadata(cut).buf).toBe(cut);
  });
});
