export interface FontMetrics {
  unitsPerEm: number;
  bounds(codePoint: number): { yMin: number; yMax: number } | null;
  advance: ((codePoint: number) => number | null) | null;
}
export function parseFontMetrics(buffer: Uint8Array): FontMetrics;
export function readFontMetrics(fontFile: string): Promise<FontMetrics>;
export function textExtent(
  metrics: FontMetrics,
  text: string,
  fontsize: number,
): { ascent: number; descent: number; height: number } | null;
export function textWidth(metrics: FontMetrics | null | undefined, text: string, fontsize: number): number | null;
