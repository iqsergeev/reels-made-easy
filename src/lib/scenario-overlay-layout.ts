/**
 * Общая раскладка сценарного текста: те же константы, что у воркера.
 * Чтобы переключить вариант A/B, меняй SCENARIO_OVERLAY_ALIGN в worker/scenario-layout.mjs.
 */
// Модуль воркера - обычный JS; типы повторяем здесь, чтобы tsc не требовал allowJs.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: no typings for the worker JS module in this project.
import * as layout from "../../worker/scenario-layout.mjs";

export const FRAME_WIDTH: number = layout.FRAME_WIDTH;
export const FRAME_HEIGHT: number = layout.FRAME_HEIGHT;
export const SCENARIO_OVERLAY_ALIGN: "right" | "left" = layout.SCENARIO_OVERLAY_ALIGN;
export const SCENARIO_BOX_PADDING: number = layout.SCENARIO_BOX_PADDING;
export const SCENARIO_LINE_HEIGHT_RATIO: number = layout.SCENARIO_LINE_HEIGHT_RATIO;
export const SCENARIO_BLOCK_GAP: number = layout.SCENARIO_BLOCK_GAP;
export const SCENARIO_STACK_Y_SHIFT_RATIO: number = layout.SCENARIO_STACK_Y_SHIFT_RATIO;
export const SCENARIO_COL_LEFT_RATIO: number = layout.SCENARIO_COL_LEFT_RATIO;
export const SCENARIO_COL_RIGHT_RATIO: number = layout.SCENARIO_COL_RIGHT_RATIO;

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
): ScenarioPreviewLayout | null {
  return layout.layoutScenarioPreview(paragraphs, options) as ScenarioPreviewLayout | null;
}
