/**
 * Вид текста на ролике в «Цехе»: фон под текстом и выравнивание. Цвет и обводку клиент не выбирает.
 * Хранится в workshop_drafts.text_style и reel_batch_assets.text_style (0083, jsonb).
 * Пусто (null) - прежний вид, поэтому уже собранные и старые заготовки не меняются.
 * Чистые помощники без сети и React: превью и сервер берут правила отсюда.
 */
import { z } from "zod";
import {
  FRAME_WIDTH,
  SCENARIO_COL_LEFT_RATIO,
  SCENARIO_COL_RIGHT_RATIO,
  SCENARIO_OVERLAY_ALIGN,
} from "./scenario-overlay-layout";

export const TEXT_BACKGROUNDS = ["none", "semi", "solid"] as const;
export type TextBackground = (typeof TEXT_BACKGROUNDS)[number];
export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export type TextStyle = { background: TextBackground; align: TextAlign };
export type TextStyleMode = "simple" | "scenario";

/** Нынешний вид: плотная белая плашка; простой хук по центру, сценарные плашки у левого края колонки. */
export const DEFAULT_TEXT_BACKGROUND: TextBackground = "solid";
export const DEFAULT_TEXT_ALIGN: Record<TextStyleMode, TextAlign> = {
  simple: "center",
  scenario: SCENARIO_OVERLAY_ALIGN,
};

/**
 * Попадает ли выбор в готовый ролик. Пока воркер сборки не читает text_style, это false:
 * превью честно предупреждает, что в готовом видео вид текста ещё прежний. Когда воркер обновят - true.
 */
export const TEXT_STYLE_IN_FINAL_VIDEO = false;

/** Непрозрачность белой плашки под текстом: то же число воркер должен отдать в boxAlpha. */
export const PLATE_ALPHA: Record<TextBackground, number> = { none: 0, semi: 0.6, solid: 1 };

/** Проверка ввода от клиента: только два поля, значения из списка. Нет поля - заготовка остаётся «как раньше». */
export const textStyleSchema = z
  .object({ background: z.enum(TEXT_BACKGROUNDS), align: z.enum(TEXT_ALIGNS) })
  .strict();

export function defaultTextStyle(mode: TextStyleMode): TextStyle {
  return { background: DEFAULT_TEXT_BACKGROUND, align: DEFAULT_TEXT_ALIGN[mode] };
}

export function isTextBackground(v: unknown): v is TextBackground {
  return typeof v === "string" && (TEXT_BACKGROUNDS as readonly string[]).includes(v);
}

export function isTextAlign(v: unknown): v is TextAlign {
  return typeof v === "string" && (TEXT_ALIGNS as readonly string[]).includes(v);
}

/** Разбор значения из базы (jsonb) или от клиента: неверное и лишнее отбрасываем. null - своего выбора нет. */
export function parseTextStyle(raw: unknown): Partial<TextStyle> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: Partial<TextStyle> = {};
  if (isTextBackground(r["background"])) out.background = r["background"];
  if (isTextAlign(r["align"])) out.align = r["align"];
  return out.background || out.align ? out : null;
}

/** Полный вид с учётом вида ролика: чего нет в выборе - берём из нынешнего вида. */
export function resolveTextStyle(raw: unknown, mode: TextStyleMode): TextStyle {
  const own = parseTextStyle(raw);
  const base = defaultTextStyle(mode);
  return { background: own?.background ?? base.background, align: own?.align ?? base.align };
}

export function isDefaultTextStyle(raw: unknown, mode: TextStyleMode): boolean {
  const s = resolveTextStyle(raw, mode);
  const d = defaultTextStyle(mode);
  return s.background === d.background && s.align === d.align;
}

/** То, что пишем в базу: null, если выбор совпал с нынешним видом, иначе оба поля. */
export function serializeTextStyle(raw: unknown, mode: TextStyleMode): TextStyle | null {
  return isDefaultTextStyle(raw, mode) ? null : resolveTextStyle(raw, mode);
}

/** Поле для insert в workshop_drafts: пусто, пока выбор совпадает с нынешним видом (колонка остаётся null). */
export function textStyleColumn(raw: unknown, mode: TextStyleMode): { text_style?: TextStyle } {
  const style = serializeTextStyle(raw, mode);
  return style ? { text_style: style } : {};
}

/** Цвет плашки: белая с нужной непрозрачностью. */
export function plateColor(background: TextBackground): string {
  return `rgba(255, 255, 255, ${PLATE_ALPHA[background]})`;
}

/**
 * Белая обводка букв: у сценарных она есть всегда (как borderw в рендере), у простого - когда плашка не плотная,
 * иначе чёрный текст без плашки терялся бы на видео.
 */
export function textGlow(background: TextBackground, mode: TextStyleMode): string | undefined {
  if (mode === "scenario" || background !== "solid") return "0 0 0.12em #fff, 0 0 0.06em #fff";
  return undefined;
}

/** Левый край плашки шириной width в кадре 1080: левый и правый - края колонки воркера, по центру - середина кадра. */
export function plateX(width: number, align: TextAlign): number {
  const left = Math.round(FRAME_WIDTH * SCENARIO_COL_LEFT_RATIO);
  const right = Math.round(FRAME_WIDTH * SCENARIO_COL_RIGHT_RATIO);
  if (align === "left") return left;
  if (align === "right") return right - width;
  return Math.round((FRAME_WIDTH - width) / 2);
}

/** Что нужно воркеру, чтобы собрать ролик как превью (для отчёта и будущей доработки сборки). */
export function renderSpec(
  raw: unknown,
  mode: TextStyleMode,
): { boxAlpha: number; align: TextAlign } {
  const s = resolveTextStyle(raw, mode);
  return { boxAlpha: PLATE_ALPHA[s.background], align: s.align };
}
