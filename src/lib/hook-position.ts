/**
 * Позиция и раскладка плашки простого хука для превью: те же числа и перенос строк, что у воркера
 * (worker/hook-position.mjs), поэтому превью совпадает с готовым роликом.
 */
// Модуль воркера - обычный JS; типы повторяем здесь, чтобы tsc не требовал allowJs.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: no typings for the worker JS module in this project.
import * as hp from "../../worker/hook-position.mjs";
import type { TextPosition } from "./text-style";

export const FRAME_W: number = hp.FRAME_W;
export const FRAME_H: number = hp.FRAME_H;
export const PLATE_FONT_SIZE: number = hp.PLATE_FONT_SIZE;
export const PLATE_PADDING: number = hp.PLATE_PADDING;
export const PLATE_LINE_HEIGHT: number = hp.PLATE_LINE_HEIGHT;
export const PLATE_SIDE_RATIO: number = hp.PLATE_SIDE_RATIO;
export const POSITION_TOP_CENTER: number = hp.POSITION_TOP_CENTER;
export const POSITION_BOTTOM_EDGE: number = hp.POSITION_BOTTOM_EDGE;

export const wrapPlateLines: (text: string, maxChars?: number) => string[] = hp.wrapPlateLines;
export const plateCenterY: (position: TextPosition, plateHeight: number) => number = hp.plateCenterY;

/** Высота плашки в пикселях кадра 1080x1920 для числа строк (без метрик шрифта - как в превью). */
export function plateHeightPx(lineCount: number): number {
  const n = Math.max(1, lineCount);
  return Math.round(PLATE_FONT_SIZE * PLATE_LINE_HEIGHT * n + PLATE_PADDING * 2);
}

/** CSS-позиция плашки в превью: те же доли кадра, что у воркера. */
export function platePlacementCss(position: TextPosition): { top?: string; bottom?: string; transform?: string } {
  if (position === "top") return { top: `${POSITION_TOP_CENTER * 100}%`, transform: "translateY(-50%)" };
  if (position === "bottom") return { bottom: `${(1 - POSITION_BOTTOM_EDGE) * 100}%` };
  return { top: "50%", transform: "translateY(-50%)" };
}

/** Размеры в долях ширины кадра (cqw), как кегль 64 и отступ 24 в кадре 1080. */
export const PLATE_FONT_CQW = (PLATE_FONT_SIZE / FRAME_W) * 100;
export const PLATE_PAD_CQW = (PLATE_PADDING / FRAME_W) * 100;
export const PLATE_SIDE_PCT = PLATE_SIDE_RATIO * 100;
