export interface FontMetrics {
  unitsPerEm: number;
  bounds(codePoint: number): { yMin: number; yMax: number } | null;
}
export function parseFontMetrics(buffer: Uint8Array): FontMetrics;
export function readFontMetrics(fontFile: string): Promise<FontMetrics>;
export function textExtent(
  metrics: FontMetrics,
  text: string,
  fontsize: number,
): { ascent: number; descent: number; height: number } | null;
