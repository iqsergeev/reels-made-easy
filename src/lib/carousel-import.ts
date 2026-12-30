/**
 * Импорт готовой карусели (XR-CAR-014): чистые функции - проверка слайдов JPG/PNG, размеры,
 * пропорции, отпечаток набора слайдов и чтение сохранённых путей импортированных слайдов.
 * Без генерации и без списания кредитов.
 */
import { createHash } from "node:crypto";

export type SlideImageInfo = {
  mime: "image/jpeg" | "image/png";
  ext: "jpg" | "png";
  width: number;
  height: number;
};

/** Размеры и формат JPG или PNG по заголовку файла. null - не JPG/PNG или битый файл. */
export function readSlideImageInfo(b: Uint8Array): SlideImageInfo | null {
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const width = dv.getUint32(16);
    const height = dv.getUint32(20);
    return width > 0 && height > 0 ? { mime: "image/png", ext: "png", width, height } : null;
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1]!;
      if (marker === 0xff) {
        i++;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const len = (b[i + 2]! << 8) | b[i + 3]!;
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        const height = (b[i + 5]! << 8) | b[i + 6]!;
        const width = (b[i + 7]! << 8) | b[i + 8]!;
        return width > 0 && height > 0 ? { mime: "image/jpeg", ext: "jpg", width, height } : null;
      }
      if (marker === 0xda) break;
      if (len < 2) return null;
      i += 2 + len;
    }
  }
  return null;
}

const KNOWN_RATIOS: Array<[string, number]> = [
  ["4:5", 4 / 5],
  ["3:4", 3 / 4],
  ["1:1", 1],
  ["9:16", 9 / 16],
  ["16:9", 16 / 9],
  ["1.91:1", 1.91],
];

/** Подпись пропорций: ближайшая известная или «Ш:В» из размеров. */
export function aspectLabel(width: number, height: number): string {
  const r = width / height;
  for (const [label, v] of KNOWN_RATIOS) if (Math.abs(r - v) / v <= 0.02) return label;
  return `${width}:${height}`;
}

/** Пропорции, которые принимает карусель Instagram: от 1.91:1 до 3:4 (с небольшим допуском). */
export function aspectSupported(width: number, height: number): boolean {
  const r = width / height;
  return r >= 0.75 * 0.98 && r <= 1.91 * 1.02;
}

export function slideHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Отпечаток упорядоченного набора слайдов пользователя. */
export function importFingerprint(userId: string, hashes: string[]): string {
  return createHash("sha256")
    .update("carousel-import|" + userId + "|" + hashes.join("|"))
    .digest("hex");
}

export function idempotencyFingerprint(userId: string, key: string): string {
  return createHash("sha256")
    .update("carousel-import-key|" + userId + "|" + key.trim())
    .digest("hex");
}

/** Детерминированный UUID (версия 4 по форме) из отпечатка - защита от гонки дублей. */
export function deterministicUuid(hex: string): string {
  const h = hex.padEnd(32, "0");
  return [
    h.slice(0, 8),
    h.slice(8, 12),
    "4" + h.slice(13, 16),
    "a" + h.slice(17, 20),
    h.slice(20, 32),
  ].join("-");
}

export * from "./carousel-import-view";
