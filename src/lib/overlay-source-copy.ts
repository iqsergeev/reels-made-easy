/**
 * Тексты подложки по фактическому содержанию каждого исходника:
 * длина под длительность, безопасные зоны кадра, запрет выдумок и чужих призывов.
 * Чистый модуль без сети.
 */
import { FRAME_H, plateCenterY, plateHeightPx, wrapPlateLines } from "./hook-position";
import { layoutScenarioPreview } from "./scenario-overlay-layout";
import { scenarioScreenParagraphs, SCENARIO_TEXT_MAX } from "./scenario-samples";
import { OVERLAY_HEADLINE_MAX, sanitizeOverlayHeadline } from "./oki-overlay-hooks";
import type { HookMode } from "./podlozhka-project";

export type OverlayTextLength = "short" | "long";

export type OverlaySourceCopy = {
  scene: string;
  duration: number | null;
  hooks: string[];
  longText: string;
  caption: string;
};

export type OverlaySourceState = {
  scene: string;
  duration: number | null;
  hooks: string[];
  short: string;
  long: string;
  extra: string;
  caption: string;
  length: OverlayTextLength;
  saved?: boolean;
};

export function overlaySourceText(st: OverlaySourceState): string {
  return st.length === "long" ? st.long : st.short;
}

/** Безопасная зона вертикального ролика: сверху шапка, снизу подпись и кнопки. */
export const OVERLAY_SAFE_ZONE = { top: 0.12, bottom: 0.8, side: 0.06 } as const;

export function defaultTextLength(mode: HookMode): OverlayTextLength {
  return mode === "scenario" ? "long" : "short";
}

/** Короткий заголовок ложится одной плашкой, длинный текст - блоками. */
export function renderStyleForLength(length: OverlayTextLength): HookMode {
  return length === "long" ? "scenario" : "simple";
}

function safeDuration(duration: number | null | undefined): number {
  return typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : 7;
}

/** Сколько знаков успевает прочитать зритель за время ролика. */
export function readableCharLimit(duration: number | null | undefined, length: OverlayTextLength): number {
  const d = safeDuration(duration);
  if (length === "short") return Math.max(28, Math.min(OVERLAY_HEADLINE_MAX, Math.round(d * 11)));
  return Math.max(70, Math.min(220, Math.round(d * 12)));
}

export function cleanOverlayCopy(raw: string): string {
  return (raw ?? "")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/\r\n?/g, "\n")
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Обрезает по границе предложения или слова. */
export function fitOverlayText(raw: string, max: number): string {
  const text = cleanOverlayCopy(raw);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf("\n"));
  if (sentence >= max * 0.55) return cut.slice(0, sentence + 1).trim();
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[,;:\-\s]+$/u, "").trim();
}

export function normalizeLongText(raw: string, max = SCENARIO_TEXT_MAX): string {
  const fitted = fitOverlayText(raw, Math.min(max, SCENARIO_TEXT_MAX));
  return scenarioScreenParagraphs(fitted, 3).join("\n\n");
}

/** Вертикальные границы текста в долях кадра. */
export function overlayTextBounds(text: string, length: OverlayTextLength): { top: number; bottom: number } | null {
  const clean = text.trim();
  if (!clean) return null;
  if (length === "long") {
    const placed = layoutScenarioPreview(scenarioScreenParagraphs(clean, 3), { align: "left" });
    if (!placed || !placed.blocks.length) return null;
    const top = Math.min(...placed.blocks.map((b) => b.y));
    const bottom = Math.max(...placed.blocks.map((b) => b.y + b.h));
    return { top: top / FRAME_H, bottom: bottom / FRAME_H };
  }
  const lines = wrapPlateLines(clean.replace(/\s+/g, " "));
  const h = plateHeightPx(lines.length);
  const c = plateCenterY("center", h);
  return { top: (c - h / 2) / FRAME_H, bottom: (c + h / 2) / FRAME_H };
}

export type OverlayReadability = {
  ok: boolean;
  chars: number;
  limit: number;
  tooLong: boolean;
  outsideSafeZone: boolean;
};

export function checkOverlayReadability(
  text: string,
  duration: number | null | undefined,
  length: OverlayTextLength,
): OverlayReadability {
  const chars = text.replace(/\s+/g, " ").trim().length;
  const limit = readableCharLimit(duration, length);
  const tooLong = chars > limit;
  const b = overlayTextBounds(text, length);
  const outsideSafeZone = Boolean(b && (b.top < OVERLAY_SAFE_ZONE.top - 0.005 || b.bottom > OVERLAY_SAFE_ZONE.bottom + 0.005));
  return { ok: !tooLong && !outsideSafeZone, chars, limit, tooLong, outsideSafeZone };
}

/** Подгоняет текст под длительность и безопасную зону. */
export function fitReadableOverlayText(text: string, duration: number | null | undefined, length: OverlayTextLength): string {
  let max = readableCharLimit(duration, length);
  const make = (m: number) =>
    length === "long" ? normalizeLongText(text, m) : fitOverlayText(text.replace(/\s+/g, " "), m);
  let out = make(max);
  for (let i = 0; i < 12 && checkOverlayReadability(out, duration, length).outsideSafeZone && max > 30; i++) {
    max = Math.floor(max * 0.9);
    out = make(max);
  }
  return out;
}

const FOREIGN_CTA = /(telegram|телеграм|телеграмм|t\.me|whatsapp|ватсап|вотсап|https?:\/\/|www\.|@[\w.]{3,}|ссылк\S* в (шапке|профиле|био)|link in bio|пиши в (директ|личк)|кодов\S* слов)/iu;

/** Убирает призывы, которых не было в запросе пользователя. */
export function stripForeignCta(text: string, request: string): string {
  const req = request.toLowerCase();
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/(?<=[.!?…])\s+/u)
        .filter((s) => {
          const m = FOREIGN_CTA.exec(s);
          if (!m) return true;
          return req.includes(m[0].toLowerCase());
        })
        .join(" "),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function captionLimit(mode: HookMode): number {
  return mode === "scenario" ? 1100 : 450;
}

export function normalizeSourceCopy(
  raw: { scene?: unknown; hooks?: unknown; longText?: unknown; caption?: unknown },
  opts: { duration: number | null; mode: HookMode; request: string; exclude?: readonly string[] },
): OverlaySourceCopy | null {
  const str = (v: unknown) => (typeof v === "string" ? stripForeignCta(cleanOverlayCopy(v), opts.request) : "");
  const seen = new Set((opts.exclude ?? []).map((x) => x.toLowerCase()));
  const hooks: string[] = [];
  for (const h of Array.isArray(raw.hooks) ? raw.hooks : []) {
    const clean = fitReadableOverlayText(sanitizeOverlayHeadline(str(h)), opts.duration, "short");
    const key = clean.toLowerCase();
    if (clean.length < 6 || seen.has(key)) continue;
    seen.add(key);
    hooks.push(clean);
    if (hooks.length === 3) break;
  }
  if (!hooks.length) return null;
  const longRaw = str(raw.longText);
  const longText = longRaw ? fitReadableOverlayText(longRaw, opts.duration, "long") : normalizeLongText(hooks.join(" "));
  const caption = fitOverlayText(str(raw.caption), captionLimit(opts.mode));
  return {
    scene: str(raw.scene).slice(0, 240),
    duration: opts.duration,
    hooks,
    longText,
    caption: caption || hooks[0]!,
  };
}

export function buildSourceCopyPrompt(opts: {
  request: string;
  mode: HookMode;
  lang: "ru" | "en";
  duration: number | null;
  delivery?: string | undefined;
  author?: string | undefined;
  exclude?: readonly string[] | undefined;
  frames: number;
}): { instructions: string; input: string } {
  const shortMax = readableCharLimit(opts.duration, "short");
  const longMax = readableCharLimit(opts.duration, "long");
  const capMax = captionLimit(opts.mode);
  const en = opts.lang === "en";
  const instructions = en
    ? [
        "You write on-screen text and a caption for one short vertical video.",
        "Look at the attached frames of THIS source first. Every text must be tied to what is actually visible.",
        "scene: one short sentence describing what is visible.",
        `hooks: 3 different short headlines, each up to ${shortMax} characters.`,
        `longText: one on-screen text of 2-3 short paragraphs separated by a blank line, up to ${longMax} characters total.`,
        opts.mode === "scenario"
          ? `caption: a short story-like caption up to ${capMax} characters that develops the visible scene and the user's topic.`
          : `caption: a concise caption up to ${capMax} characters.`,
        "Never invent events, deals, numbers, biography or facts that are neither visible nor given by the user.",
        "No calls to action to other channels, messengers, links or accounts. Only use a call to action the user asked for; otherwise end with a simple question to the viewers.",
        "The caption is the finished publication text for viewers. Never address the author, never describe it as a frame or a reel, and never ask the author what to write.",
        "Use only the short hyphen '-'. No hashtags. Write in English.",
      ].join("\n")
    : [
        "Ты пишешь текст на экране и описание для одного короткого вертикального ролика.",
        "Сначала внимательно посмотри на приложенные кадры ИМЕННО ЭТОГО исходника. Каждый текст должен опираться на то, что реально видно в кадре.",
        "scene: одно короткое предложение о том, что видно в кадре.",
        `hooks: 3 разных коротких заголовка, каждый до ${shortMax} знаков и не длиннее 8-10 слов.`,
        `longText: один экранный текст из 2-3 коротких абзацев через пустую строку, всего до ${longMax} знаков.`,
        opts.mode === "scenario"
          ? `caption: связное описание-рассказ до ${capMax} знаков, которое развивает видимую сцену и тему пользователя.`
          : `caption: лаконичное описание до ${capMax} знаков.`,
        "Если пользователь задал ограничение длины, соблюдай его.",
        "Запрещено выдумывать события, сделки, цифры, биографию и факты, которых нет ни в кадре, ни в запросе пользователя.",
        "Не добавляй призывы перейти в другие каналы, мессенджеры, по ссылкам или в чужие аккаунты. Используй только тот призыв, который попросил пользователь, иначе закончи простым вопросом к зрителям.",
        "Описание - готовый текст публикации для зрителей. Не обращайся к автору, не называй происходящее «кадром» или «роликом» и не спрашивай автора, что написать.",
        "Обращайся на «ты». Только короткий дефис «-». Без хештегов. Пиши по-русски.",
      ].join("\n");
  const input = [
    (en ? "User request: " : "Запрос пользователя: ") + (opts.request || "-"),
    (en ? "Duration, s: " : "Длительность ролика, с: ") + safeDuration(opts.duration).toFixed(1),
    opts.delivery ?? "",
    opts.author ? (en ? "Author context (use only if it fits the frame and request): " : "Контекст автора (используй только если он подходит к кадру и запросу): ") + opts.author : "",
    opts.exclude?.length ? (en ? "Do not repeat: " : "Не повторяй: ") + opts.exclude.join(" | ") : "",
    opts.frames ? "" : en ? "Frames are unavailable: stay strictly within the request." : "Кадры недоступны: держись строго запроса.",
  ]
    .filter(Boolean)
    .join("\n");
  return { instructions, input };
}
