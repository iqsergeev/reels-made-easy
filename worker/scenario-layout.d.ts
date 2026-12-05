export const FRAME_WIDTH: number;
export const FRAME_HEIGHT: number;
/** B: "left" (default), A: "right". */
export const SCENARIO_OVERLAY_ALIGN: "right" | "left";
export const SCENARIO_BOX_PADDING: number;
export const SCENARIO_LINE_HEIGHT_RATIO: number;
export const SCENARIO_BLOCK_GAP: number;
export const SCENARIO_STACK_Y_SHIFT_RATIO: number;
export const SCENARIO_COL_LEFT_RATIO: number;
export const SCENARIO_COL_RIGHT_RATIO: number;
export const SCENARIO_EDGE_MARGIN: number;
export function scenarioLineHeight(fontsize: number): number;
export function scenarioColumn(): { left: number; right: number };
export function scenarioWrapChars(fontsize: number, boxPadding?: number): number;
export function scenarioStackTop(total: number): number;
export function scenarioTextXExpr(align?: "right" | "left", boxPadding?: number): string;
export function estimateScenarioPlateWidth(lines: string[], fontsize: number, boxPadding?: number): number;
export function scenarioPlateX(width: number, align?: "right" | "left"): number;
export function estimateScenarioTextHeight(lineCount: number, fontsize: number): number;
export function estimateScenarioPlateHeight(lineCount: number, fontsize: number, boxPadding?: number): number;
export function wrapText(text: string, maxChars: number): string;
export type ScenarioPreviewBlock = {
  lines: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  center: number;
};
export type ScenarioPreviewLayout = {
  fontsize: number;
  align: "right" | "left";
  blocks: ScenarioPreviewBlock[];
  total: number;
};
export function layoutScenarioPreview(
  paragraphs: string[],
  options?: {
    align?: "right" | "left";
    fontSizes?: number[];
    maxLines?: number;
    maxHeight?: number;
  },
): ScenarioPreviewLayout | null;
