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
export const HOOK_LINE_HEIGHT: number;
export const HOOK_BOX_PADDING: number;
export const MAX_HOOK_LINES: number;
export type FontMetrics = import("./font-metrics.mjs").FontMetrics;
export function hookLines(text: string, maxChars?: number): string[];
export type HookPosition = "center" | "top";
export const HOOK_POSITIONS: HookPosition[];
export const HOOK_TOP_CENTER_RATIO: number;
export const WATERMARK_BOX_PADDING: number;
export function hookCenterRatio(position?: HookPosition | number): number;
export function hookLineHeight(fontsize?: number): number;
export type Region = { x: number; y: number; w: number; h: number };
export function overlayRegions(opts: {
  lines?: string[];
  metrics?: FontMetrics | null;
  position?: HookPosition | number;
  watermark?: boolean;
  fontsize?: number;
}): { hook: Region; watermark?: Region };
export function hookLayout(
  lines: string[],
  metrics?: FontMetrics | null,
  fontsize?: number,
  lineHeight?: number,
  position?: HookPosition | number,
): { lineSpacing: number; pitch: number; blockHeight: number; lineY: string[]; boxY: string };
export function buildVideoFilter(opts: {
  fontFile: string;
  /** Весь хук с переносами: из него рисуется подложка. */
  hookTextFile: string;
  /** По файлу на строку хука: каждая строка центрируется отдельно (ffmpeg 5.1 без text_align). */
  hookLineFiles?: string[];
  lines?: string[];
  metrics?: FontMetrics | null;
  watermarkTextFile?: string;
  /** center (по умолчанию), top — верхняя треть, или центр блока в пикселях (раскладка вокруг лица). */
  position?: HookPosition | number;
  /** Кегль хука; по умолчанию HOOK_FONT_SIZE. */
  fontsize?: number;
  /** Стили из contrast.mjs; без них — нынешний вид. */
  styles?: { hook?: import("./contrast.mjs").TextStyle; watermark?: import("./contrast.mjs").TextStyle };
}): string;
export function resolveFontFile(candidates?: string[]): Promise<string>;
export declare const PHOTO_SECONDS: number;
export declare const PHOTO_FPS: number;
export declare function imageExtension(head: Uint8Array): ".jpg" | ".png" | ".webp" | null;
export declare function isImageSource(asset: { kind?: string; content_type?: string } | null | undefined, head: Uint8Array): boolean;
export declare function buildRenderArgs(options: { input: string; output: string; filter: string; image?: boolean; seconds?: number }): string[];
