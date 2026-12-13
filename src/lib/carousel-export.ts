/**
 * Карусели: архив ZIP (без сжатия) и PDF из JPEG-слайдов. Без зависимостей, проверяется тестами.
 */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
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

export function makeZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, f.data.length, true);
    h.setUint32(22, f.data.length, true);
    h.setUint16(26, name.length, true);
    const head = new Uint8Array(h.buffer);
    local.push(head, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += head.length + name.length + f.data.length;
  }
  const cd = concat(central);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, cd.length, true);
  e.setUint32(16, offset, true);
  return concat([...local, cd, new Uint8Array(e.buffer)]);
}

/** PDF: по странице на JPEG, страница в размер картинки. */
export function makePdf(images: { data: Uint8Array; width: number; height: number }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (p: Uint8Array | string) => {
    const b = typeof p === "string" ? enc.encode(p) : p;
    parts.push(b);
    pos += b.length;
  };
  push("%PDF-1.4\n");
  const n = images.length;
  // 1 - каталог, 2 - страницы, далее на страницу: page, image, contents.
  const pageId = (i: number) => 3 + i * 3;
  const obj = (id: number, body: () => void) => {
    offsets[id] = pos;
    push(id + " 0 obj\n");
    body();
    push("\nendobj\n");
  };
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push("<< /Type /Pages /Count " + n + " /Kids [" + images.map((_, i) => pageId(i) + " 0 R").join(" ") + "] >>"));
  images.forEach((img, i) => {
    const p = pageId(i);
    obj(p, () =>
      push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + img.width + " " + img.height + "] /Resources << /XObject << /Im0 " + (p + 1) + " 0 R >> >> /Contents " + (p + 2) + " 0 R >>"),
    );
    obj(p + 1, () => {
      push("<< /Type /XObject /Subtype /Image /Width " + img.width + " /Height " + img.height + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + img.data.length + " >>\nstream\n");
      push(img.data);
      push("\nendstream");
    });
    const content = "q " + img.width + " 0 0 " + img.height + " 0 0 cm /Im0 Do Q";
    obj(p + 2, () => push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream"));
  });
  const total = 3 + n * 3;
  const xref = pos;
  let x = "xref\n0 " + total + "\n0000000000 65535 f \n";
  for (let id = 1; id < total; id++) x += String(offsets[id] ?? 0).padStart(10, "0") + " 00000 n \n";
  push(x + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return concat(parts);
}
