import type { CarouselSlide } from "./carousel";
import { sanitizeDashes } from "./hook-text";

export type TemplateSlideKind = "cover" | "content" | "cta";

/** Определяет роль слайда: обложка (0), финал (последний или layout=cta), иначе внутренний контент. */
export function resolveSlideKind(
  slide: CarouselSlide,
  index: number,
  total: number,
  explicit?: TemplateSlideKind,
): TemplateSlideKind {
  if (explicit) return explicit;
  if (index === 0) return "cover";
  if (slide.layout === "cta") return "cta";
  if (total > 1 && index === total - 1) return "cta";
  return "content";
}

/** Чередует композицию внутренних слайдов (0 или 1), учитывая явный layout слайда. */
export function resolveContentVariant(slide: CarouselSlide, index: number): 0 | 1 {
  if (slide.layout === "compare" || slide.layout === "checklist") return 1;
  if (slide.layout === "number" || slide.layout === "stats") return 0;
  return ((Math.max(1, index) - 1) % 2) as 0 | 1;
}

/** Разделяет заголовок на 3 части, чтобы выделить ключевое слово акцентом (курсив, цвет, плашка). */
export function splitAccentHeadline(raw: string): { before: string; accent: string; after: string } {
  const clean = sanitizeDashes(raw).trim();
  if (!clean) return { before: "", accent: "", after: "" };
  const words = clean.split(/\s+/);
  if (words.length <= 1) return { before: "", accent: clean, after: "" };

  // Если есть слово с цифрой или в кавычках - выделяем его.
  const numIdx = words.findIndex((w) => /\d/.test(w));
  if (numIdx === 0 && words.length >= 2) {
    return { before: "", accent: words[0]!, after: " " + words.slice(1).join(" ") };
  }
  // Иначе выделяем наиболее выразительное слово в середине или конце (длиной >= 3, не предлог).
  const stop = new Set(["и", "в", "на", "не", "но", "а", "с", "к", "по", "за", "из", "от", "до", "для", "что", "как", "это", "или"]);
  let pick = words.length - 1;
  for (let i = Math.min(words.length - 1, Math.max(1, Math.floor(words.length * 0.5))); i < words.length; i++) {
    const bare = words[i]!.toLowerCase().replace(/[^а-яёa-z0-9]/gi, "");
    if (bare.length >= 3 && !stop.has(bare)) {
      pick = i;
      break;
    }
  }
  const before = words.slice(0, pick).join(" ");
  const accent = words[pick]!;
  const after = words.slice(pick + 1).join(" ");
  return {
    before: before ? before + " " : "",
    accent,
    after: after ? " " + after : "",
  };
}

/** Извлекает крупное кодовое слово для финального CTA-слайда и поясняющую подпись. */
export function extractCtaKeyword(slide: CarouselSlide): { keyword: string; instruction: string } {
  const cta = sanitizeDashes(slide.cta || "").trim();
  const sub = sanitizeDashes(slide.subtitle || "").trim();

  if (cta) {
    const quoted = cta.match(/[«"“']([^»"”']{2,16})[»"”']/);
    if (quoted?.[1]) {
      return {
        keyword: quoted[1].trim().toUpperCase(),
        instruction: sub || cta,
      };
    }
    const upperToken = cta.match(/\b([A-ZА-ЯЁ]{2,12})\b/);
    if (cta.length <= 12) {
      return {
        keyword: cta.toUpperCase(),
        instruction: sub || "Напиши это слово в комментариях",
      };
    }
    if (upperToken?.[1]) {
      return {
        keyword: upperToken[1],
        instruction: sub || cta,
      };
    }
    const words = cta.split(/\s+/).filter(Boolean);
    const shortWord = words.find((w) => w.length >= 3 && w.length <= 12) ?? "OKI";
    return {
      keyword: shortWord.replace(/[^а-яёa-z0-9]/gi, "").toUpperCase() || "OKI",
      instruction: sub || cta,
    };
  }

  const subQuoted = sub.match(/[«"“']([^»"”']{2,16})[»"”']/);
  if (subQuoted?.[1]) {
    return { keyword: subQuoted[1].trim().toUpperCase(), instruction: sub };
  }
  return {
    keyword: "OKI",
    instruction: sub || "Напиши это слово в комментариях - пришлю разбор",
  };
}

/** Собирает пункты списка из slide.items или строк подзаголовка (- / • / 1.). */
export function extractSlideBullets(slide: CarouselSlide, max = 5): string[] {
  if (slide.items && slide.items.length > 0) {
    return slide.items
      .map((s) => sanitizeDashes(s).trim())
      .filter(Boolean)
      .slice(0, max);
  }
  const raw = sanitizeDashes(slide.subtitle || "").trim();
  if (!raw) return [];
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const bulletLines = lines
    .map((l) => l.replace(/^(?:[-•*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
  if (bulletLines.length >= 2) return bulletLines.slice(0, max);

  const sentences = raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.slice(0, max);
}

/** Разбивает текст на две примерно равные колонки для журнального и газетного разворота. */
export function splitTwoColumns(raw: string): [string, string] {
  const clean = sanitizeDashes(raw).replace(/\s+/g, " ").trim();
  if (!clean) return ["", ""];
  const words = clean.split(" ");
  if (words.length < 8) return [clean, ""];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
}

/** Извлекает данные «До / После» (или «Миф / Факт») для сравнительных блоков. */
export function extractCompareBlock(
  slide: CarouselSlide,
  defaultLeftLabel = "До",
  defaultRightLabel = "После",
): { leftLabel: string; leftItems: string[]; rightLabel: string; rightItems: string[] } {
  if (slide.compare) {
    return {
      leftLabel: sanitizeDashes(slide.compare.leftLabel || defaultLeftLabel),
      leftItems: [sanitizeDashes(slide.compare.left || "")].filter(Boolean),
      rightLabel: sanitizeDashes(slide.compare.rightLabel || defaultRightLabel),
      rightItems: [sanitizeDashes(slide.compare.right || "")].filter(Boolean),
    };
  }
  const bullets = extractSlideBullets(slide, 6);
  if (bullets.length >= 2) {
    const mid = Math.ceil(bullets.length / 2);
    return {
      leftLabel: defaultLeftLabel,
      leftItems: bullets.slice(0, mid),
      rightLabel: defaultRightLabel,
      rightItems: bullets.slice(mid),
    };
  }
  const [c1, c2] = splitTwoColumns(slide.subtitle || slide.title);
  return {
    leftLabel: defaultLeftLabel,
    leftItems: [c1 || "Одинаковые слайды без акцентов и ритма"].filter(Boolean),
    rightLabel: defaultRightLabel,
    rightItems: [c2 || "Свой макет у обложки, чередование и сильный финал"].filter(Boolean),
  };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export type ContrastFormulaParts = {
  lead: string;
  connector: string;
  contrast: string;
};

/**
 * Разбирает формулу противопоставления «X, А НЕ Y» (или «X, NOT Y»)
 * для выделения позитивной части и контраста в шаблоне «Сквозная нить».
 */
export function splitContrastFormula(raw: string): ContrastFormulaParts | null {
  const clean = sanitizeDashes(raw).replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const m = clean.match(/^(.+?)((?:,\s*|\s+-\s+|\s+)(?:а\s+не|not)\s+)(.+)$/i);
  if (!m) return null;
  const lead = m[1]!.trim();
  const connector = m[2]!.replace(/^\s*-\s*/, ", ").replace(/^\s+/, " ");
  const contrast = m[3]!.trim();
  if (!lead || !contrast) return null;
  return { lead, connector, contrast };
}
