export const FRAME_WIDTH: number;
export const FRAME_HEIGHT: number;
export const HOOK_WRAP_CHARS: number;
export const WATERMARK_BOTTOM_RATIO: number;
export const HOOK_FONT_SIZE: number;
export const WATERMARK_FONT_SIZE: number;
export const DEMO_WATERMARK: { ru: string; en: string };
export const FONT_CANDIDATES: string[];
export function hookFor(sequence: number): string;
export function demoWatermark(lang: string | null | undefined): string;
export function escapeFilterPath(value: string): string;
export function wrapHook(text: string, maxChars?: number): string;
export function buildVideoFilter(opts: {
  fontFile: string;
  hookTextFile: string;
  watermarkTextFile?: string;
}): string;
export function resolveFontFile(candidates?: string[]): Promise<string>;
