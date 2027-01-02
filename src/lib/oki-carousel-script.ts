/**
 * Разбор сценария карусели из ответа OKI и сборка CarouselDoc для создания прямо в чате.
 */
import {
  SLIDES_MAX,
  SLIDES_MIN,
  applyCarouselStructure,
  blankSlide,
  getCarouselPreset,
  type CarouselAspect,
  type CarouselDoc,
  type CarouselFormat,
  type CarouselPresetId,
} from "./carousel";
import { readLayoutFields, type SlideLayout, type SlideLayoutFields } from "./carousel-structure";
import { sanitizeDashes } from "./hook-text";

export type ParsedCarouselSlide = {
  title: string;
  subtitle: string;
} & SlideLayoutFields;

export type ParsedCarouselScript = {
  topic: string;
  label: string;
  slides: ParsedCarouselSlide[];
  cta: string;
  caption: string;
  rawText: string;
};

export type CarouselChatToolOption = {
  id: CarouselFormat;
  label: { ru: string; en: string };
  hint: { ru: string; en: string };
};

export type CarouselChatFormatOption = {
  id: CarouselAspect;
  label: { ru: string; en: string };
  hint: { ru: string; en: string };
};

export const CAROUSEL_CHAT_TOOLS: readonly CarouselChatToolOption[] = [
  {
    id: "designer",
    label: { ru: "Дизайнерская карусель", en: "Designer carousel" },
    hint: { ru: "Текст на стильном фоне сразу", en: "Styled slides ready right away" },
  },
  {
    id: "ai",
    label: { ru: "Нейрофоны на слайды", en: "AI slide backgrounds" },
    hint: { ru: "Уникальный фон под каждый слайд", en: "Custom AI background per slide" },
  },
];

export const CAROUSEL_CHAT_FORMATS: readonly CarouselChatFormatOption[] = [
  {
    id: "3:4",
    label: { ru: "Пост (3:4)", en: "Post (3:4)" },
    hint: { ru: "Вертикальный пост 1080×1440 для ленты и сетки профиля", en: "Vertical 1080×1440 post for the feed and profile grid" },
  },
  {
    id: "4:5",
    label: { ru: "Пост (4:5)", en: "Post (4:5)" },
    hint: { ru: "Вертикальный пост для ленты", en: "Vertical feed post" },
  },
  {
    id: "1:1",
    label: { ru: "Квадрат (1:1)", en: "Square (1:1)" },
    hint: { ru: "Классический квадратный формат", en: "Classic square format" },
  },
];

const CAROUSEL_HINT_RE = /карусел|carousel|слайд/i;

/** Заголовок слайда: «Слайд 1», «**Слайд 1 (Обложка):**», «### Slide 2 - ...», «1. Слайд 1: ...». */
const EXPLICIT_SLIDE_RE =
  /^(?:\s*(?:#{1,4}\s*)?(?:[-*•]\s*)?(?:\d{1,2}[.)]\s*)?(?:\*{1,2}|_{1,2})?)(?:Слайд|Slide)\s*(\d{1,2})(?:\s*(?:из|\/|of)\s*\d{1,2})?(?:\s*\([^)\n]{1,40}\))?(?:\*{1,2}|_{1,2})?\s*[:.\-–—]?\s*(.*)$/i;

/** Заголовок подписи к посту в конце сценария. */
const CAPTION_HEADING_RE =
  /^(?:\s*(?:#{1,4}\s*)?(?:\*{1,2}|_{1,2})?)(?:Подпись(?:\s+к\s+(?:посту|карусели))?|Текст\s+(?:поста|к\s+посту)|Описание\s+(?:поста|публикации)|Post\s+caption|Caption(?:\s+for\s+(?:post|carousel))?)(?:\*{1,2}|_{1,2})?\s*[:.\-–—]?\s*(.*)$/i;

/** Нумерованный пункт «1. ...» / «1) ...» (запасной разбор, если пользователь просил карусель). */
const NUMBERED_ITEM_RE = /^\s*(\d{1,2})[.)]\s+(.*)$/;

function stripMd(raw: string): string {
  return sanitizeDashes(raw)
    .replace(/^\s*#{1,4}\s+/, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/^[*_]+\s*|\s*[*_]+$/g, "")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*•]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripSlideFieldLabel(line: string): string {
  return line
    .replace(/^(?:Заголовок|Хук|Обложка|Текст|Подзаголовок|Суть|Призыв|CTA|Финал|Title|Heading|Hook|Cover|Body|Subtitle|Text)\s*[:.\-]\s*/i, "")
    .trim();
}

function cleanRoleTag(text: string): string {
  return text
    .replace(/^\((?:Обложка|Финал|Призыв|CTA|Итог|Cover|Final|Outro)[^)]*\)\s*[:.\-]?\s*/i, "")
    .replace(/^(?:Обложка|Финал|Призыв|CTA|Cover|Final)\s*[:.\-]\s*/i, "")
    .trim();
}

const ROLE_WORDS: [RegExp, SlideLayout][] = [
  [/хук|обложк|hook|cover/i, "hook"],
  [/акцент|accent/i, "accent"],
  [/цифр|статист|number|stat/i, "number"],
  [/чек-?лист|список|checklist|list/i, "checklist"],
  [/сравнен|до\/после|compare|before/i, "compare"],
  [/призыв|финал|cta|final/i, "cta"],
  [/текст|text/i, "text"],
];

/** Роль слайда из скобок в заголовке: «Слайд 4 (цифра)». */
function roleFromHeader(line: string): SlideLayout | undefined {
  const m = /(?:Слайд|Slide)\s*\d{1,2}(?:\s*(?:из|\/|of)\s*\d{1,2})?\s*\(([^)\n]{1,40})\)/i.exec(line);
  if (!m) return undefined;
  const tag = m[1] ?? "";
  for (const [re, role] of ROLE_WORDS) if (re.test(tag)) return role;
  return undefined;
}

const APPROVAL_LINE_RE = /^\s*(?:\*{1,2})?\s*(?:Согласуем текст|Shall we approve)/i;

function splitSlideBody(headerRest: string, bodyLines: string[], role?: SlideLayout | undefined): ParsedCarouselSlide | null {
  const parts: string[] = [];
  const cleanHead = cleanRoleTag(stripSlideFieldLabel(stripMd(headerRest)));
  if (cleanHead) parts.push(cleanHead);

  for (const rawLine of bodyLines) {
    if (APPROVAL_LINE_RE.test(rawLine)) break;
    const trimmed = stripMd(rawLine);
    if (!trimmed) continue;
    if (/^[-_*]{3,}$/.test(trimmed)) continue;
    const isBullet = /^\s*(?:[-•*✓✔]|\d{1,2}[.)])\s+/.test(rawLine.replace(/^\s*[*_]{1,2}/, ""));
    const stripped = stripSlideFieldLabel(trimmed);
    if (stripped) parts.push(isBullet ? "- " + stripped : stripped);
  }

  if (parts.length === 0) return null;

  let title = parts[0]!;
  let subtitle = parts.slice(1).join("\n").trim();

  if (!subtitle && title.length > 95) {
    const cut = title.search(/[.!?]\s+/);
    if (cut > 12 && cut < 110) {
      subtitle = title.slice(cut + 1).trim();
      title = title.slice(0, cut + 1).trim();
    }
  }

  const base = {
    title: sanitizeDashes(title).slice(0, 140),
    subtitle: sanitizeDashes(subtitle).slice(0, 400),
  };
  return { ...base, ...readLayoutFields({ layout: role }) };
}

function extractExplicitSlides(lines: string[]): { slides: ParsedCarouselSlide[]; caption: string } {
  type Bucket = { headerRest: string; body: string[]; role?: SlideLayout | undefined };
  const buckets: Bucket[] = [];
  const captionLines: string[] = [];
  let inCaption = false;

  for (const line of lines) {
    const capMatch = CAPTION_HEADING_RE.exec(line);
    if (capMatch && buckets.length >= SLIDES_MIN) {
      inCaption = true;
      const tail = stripMd(capMatch[1] ?? "");
      if (tail) captionLines.push(tail);
      continue;
    }
    if (inCaption) {
      const cleaned = stripMd(line);
      if (APPROVAL_LINE_RE.test(line)) continue;
      if (cleaned && !/^[-_*]{3,}$/.test(cleaned)) captionLines.push(cleaned);
      continue;
    }
    const m = EXPLICIT_SLIDE_RE.exec(line);
    if (m) {
      buckets.push({ headerRest: m[2] ?? "", body: [], role: roleFromHeader(line) });
      continue;
    }
    if (buckets.length > 0) {
      buckets[buckets.length - 1]!.body.push(line);
    }
  }

  const slides = buckets
    .map((b) => splitSlideBody(b.headerRest, b.body, b.role))
    .filter((s): s is ParsedCarouselSlide => Boolean(s && s.title));

  return {
    slides: slides.slice(0, SLIDES_MAX),
    caption: sanitizeDashes(captionLines.join("\n\n")).trim().slice(0, 2200),
  };
}

function extractNumberedSlides(lines: string[]): { slides: ParsedCarouselSlide[]; caption: string } {
  type Bucket = { num: number; headerRest: string; body: string[]; role?: SlideLayout | undefined };
  const buckets: Bucket[] = [];
  const captionLines: string[] = [];
  let inCaption = false;

  for (const line of lines) {
    const capMatch = CAPTION_HEADING_RE.exec(line);
    if (capMatch && buckets.length >= SLIDES_MIN) {
      inCaption = true;
      const tail = stripMd(capMatch[1] ?? "");
      if (tail) captionLines.push(tail);
      continue;
    }
    if (inCaption) {
      const cleaned = stripMd(line);
      if (APPROVAL_LINE_RE.test(line)) continue;
      if (cleaned && !/^[-_*]{3,}$/.test(cleaned)) captionLines.push(cleaned);
      continue;
    }
    const m = NUMBERED_ITEM_RE.exec(line);
    if (m) {
      const num = Number(m[1]);
      const expected = buckets.length + 1;
      if (num === expected || (buckets.length === 0 && num === 1)) {
        buckets.push({ num, headerRest: m[2] ?? "", body: [], role: roleFromHeader(line) });
        continue;
      }
    }
    if (buckets.length > 0) {
      buckets[buckets.length - 1]!.body.push(line);
    }
  }

  const slides = buckets
    .map((b) => splitSlideBody(b.headerRest, b.body, b.role))
    .filter((s): s is ParsedCarouselSlide => Boolean(s && s.title));

  return {
    slides: slides.slice(0, SLIDES_MAX),
    caption: sanitizeDashes(captionLines.join("\n\n")).trim().slice(0, 2200),
  };
}

/**
 * Определяет, содержит ли ответ OKI готовый сценарий карусели (минимум 3 слайда).
 * Возвращает структурированные слайды или null.
 */
export function parseOkiCarouselScript(userPrompt: string, replyText: string): ParsedCarouselScript | null {
  const cleanReply = sanitizeDashes(replyText).trim();
  if (!cleanReply || cleanReply.length < 40) return null;

  const lines = cleanReply.split(/\r?\n/);

  let extracted = extractExplicitSlides(lines);

  if (extracted.slides.length < SLIDES_MIN && CAROUSEL_HINT_RE.test(userPrompt + "\n" + cleanReply.slice(0, 260))) {
    extracted = extractNumberedSlides(lines);
  }

  if (extracted.slides.length < SLIDES_MIN) return null;

  const firstTitle = extracted.slides[0]?.title || "";
  const topic = sanitizeDashes(firstTitle || userPrompt.trim()).slice(0, 300);
  const lastSlide = extracted.slides[extracted.slides.length - 1];
  const isEn = !/[а-яё]/i.test(cleanReply) && /[a-z]/i.test(cleanReply);
  const defaultCta = isEn ? "Save" : "Сохранить";
  const cta =
    lastSlide && lastSlide.title.length <= 36 && /сохран|подпиш|пиш|напиш|забер|save|follow|comment|dm/i.test(lastSlide.title)
      ? lastSlide.title
      : defaultCta;

  const caption =
    extracted.caption ||
    (isEn
      ? firstTitle + "\n\nSwipe through all slides and save this post so you don't lose it."
      : firstTitle + "\n\nЛистай карусель до конца и сохрани, чтобы вернуться к разбору.");

  return {
    topic,
    label: isEn ? "CAROUSEL" : "КАРУСЕЛЬ",
    slides: extracted.slides,
    cta: cta.slice(0, 40),
    caption: caption.slice(0, 2200),
    rawText: cleanReply,
  };
}

/**
 * Собирает CarouselDoc из разобранного сценария и параметров формы в чате OKI.
 */
export function buildCarouselDocFromScript(input: {
  script: ParsedCarouselScript;
  preset: CarouselPresetId;
  tool: CarouselFormat;
  username?: string | undefined;
}): CarouselDoc {
  const meta = getCarouselPreset(input.preset);
  const username = sanitizeDashes((input.username ?? "").trim()).slice(0, 40);
  const total = input.script.slides.length;
  const slides = input.script.slides.slice(0, SLIDES_MAX).map((s, idx) =>
    blankSlide({
      title: sanitizeDashes(s.title).slice(0, 140),
      subtitle: sanitizeDashes(s.subtitle).slice(0, 400),
      cta: idx === total - 1 ? sanitizeDashes(input.script.cta).slice(0, 40) : "",
      username,
      alignV: idx === 0 ? "bottom" : "center",
      showNumber: true,
      ...(s.layout ? { layout: s.layout } : {}),
      ...(s.bigNum ? { bigNum: s.bigNum } : {}),
    }),
  );
  const structured = applyCarouselStructure(slides);
  return {
    v: 1,
    topic: sanitizeDashes(input.script.topic).slice(0, 300),
    angle: meta.recommendedAngle,
    label: sanitizeDashes(input.script.label).slice(0, 40),
    slides: structured,
    caption: sanitizeDashes(input.script.caption).slice(0, 2200),
    palette: meta.palette,
    font: meta.font,
    preset: meta.id,
    format: input.tool,
    bgIds: [],
  };
}
