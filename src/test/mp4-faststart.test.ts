import { describe, expect, it } from "vitest";
import { needsMp4Faststart } from "@/lib/mp4-faststart.server";

function makeBox(type: string, payloadBytes = 8): Uint8Array {
  const size = 8 + payloadBytes;
  const buf = new Uint8Array(size);
  const view = new DataView(buf.buffer);
  view.setUint32(0, size, false);
  for (let i = 0; i < 4; i++) buf[4 + i] = type.charCodeAt(i);
  return buf;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}

describe("needsMp4Faststart", () => {
  it("returns false when moov precedes mdat (already faststart)", () => {
    const mp4 = concat(makeBox("ftyp", 16), makeBox("moov", 32), makeBox("mdat", 64));
    expect(needsMp4Faststart(mp4)).toBe(false);
  });

  it("returns true when mdat precedes moov (slow start)", () => {
    const mp4 = concat(makeBox("ftyp", 16), makeBox("free", 8), makeBox("mdat", 64), makeBox("moov", 32));
    expect(needsMp4Faststart(mp4)).toBe(true);
  });

  it("returns false for non-MP4 buffers", () => {
    expect(needsMp4Faststart(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1]))).toBe(false);
  });
});
