import type { LumaStats, TextStyle } from "./contrast.mjs";
import type { Region } from "./overlay.mjs";
export const SAMPLE_COUNT: number;
export const SAMPLE_SCALE: number;
export const SAMPLE_WIDTH: number;
export const SAMPLE_HEIGHT: number;
export const ANALYSIS_TIMEOUT_MS: number;
export function sampleTimes(duration: number | null, count?: number): number[];
export function analysisArgs(input: string, times: number[], opts?: { image?: boolean }): string[];
export function regionPixels(raw: ArrayLike<number>, frames: number, region: Region): number[];
export function probeDuration(input: string, opts?: { ffprobe?: string; timeout?: number }): Promise<number | null>;
export function analyzeRegions(
  input: string,
  regions: Record<string, Region>,
  opts?: { ffmpeg?: string; ffprobe?: string; timeout?: number; count?: number; duration?: number | null; image?: boolean },
): Promise<Record<string, LumaStats | null> | null>;
export function stylesFromAnalysis(analysis: Record<string, LumaStats | null> | null): { hook?: TextStyle; watermark?: TextStyle };
