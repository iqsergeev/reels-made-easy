/**
 * Парсинг ответа «Экспресс-распаковки» в чате OKI и аккуратное слияние
 * отредактированных пунктов в три слоя «Базы знаний о тебе» (author_profiles).
 * Без React и сети. Короткое тире «-», на «ты».
 */
import { sanitizeDashes } from "./hook-text";
import { MEMORY_LAYER_MAX, type MemoryLayers } from "./memory-portrait";
import { parseScenarioBriefCard } from "./oki-scenario-cards";

export type ExpressUnpackFieldKey =
  | "occupation"
  | "audience"
  | "strength"
  | "voice"
  | "pains"
  | "stories";

export type ExpressUnpackKbFields = Record<ExpressUnpackFieldKey, string> & {
  extra: string;
};

export type ExpressUnpackFieldMeta = {
  key: ExpressUnpackFieldKey;
  labelRu: string;
  labelEn: string;
  placeholderRu: string;
  placeholderEn: string;
  layer: keyof MemoryLayers;
};

export const EXPRESS_UNPACK_FIELDS: readonly ExpressUnpackFieldMeta[] = [
  {
    key: "occupation",
    labelRu: "Чем занимаешься",
    labelEn: "What you do",
    placeholderRu: "Например: консультации по маркетингу, онлайн-школа, дизайн интерьеров...",
    placeholderEn: "E.g. consulting, online school, interior design...",
    layer: "facts",
  },
  {
    key: "audience",
    labelRu: "Аудитория",
    labelEn: "Audience",
    placeholderRu: "Кто твой зритель или клиент, возраст, контекст...",
    placeholderEn: "Who your viewer or client is, age, context...",
    layer: "facts",
  },
  {
    key: "strength",
    labelRu: "Сильная сторона",
    labelEn: "Strength",
    placeholderRu: "В чём твоя фишка, сильный опыт или подход...",
    placeholderEn: "Your main edge, experience, or approach...",
    layer: "facts",
  },
  {
    key: "voice",
    labelRu: "Голос",
    labelEn: "Voice",
    placeholderRu: "Как ты обычно говоришь в кадре...",
    placeholderEn: "How you usually speak on camera...",
    layer: "voice",
  },
  {
    key: "pains",
    labelRu: "Боли аудитории",
    labelEn: "Audience pains",
    placeholderRu: "С какими проблемами и вопросами к тебе приходят...",
    placeholderEn: "What problems and questions people bring to you...",
    layer: "facts",
  },
  {
    key: "stories",
    labelRu: "Истории",
    labelEn: "Stories",
    placeholderRu: "Реальные случаи, кейсы и наблюдения из твоего опыта...",
    placeholderEn: "Real stories, cases, and observations from your experience...",
    layer: "stories",
  },
] as const;

const FIELD_MATCHERS: Record<ExpressUnpackFieldKey, RegExp> = {
  occupation:
    /^(чем занимаешься|ниша|кто ты|о себе|продукт|что прода[её]шь|услуги|направление|what you do|niche|about you|offer)(?:\s|$)/i,
  audience:
    /^(аудитория|целевая аудитория|ца|клиент|твой клиент|идеальный клиент|для кого|audience|target audience|client)(?:\s|$)/i,
  strength:
    /^(сильная сторона|сильные стороны|фишка|главная фишка|опыт|отличие|преимущество|экспертность|позиционирование|strength|edge|unique)(?:\s|$)/i,
  voice:
    /^(голос|голос и тон|тон|подача|стиль|как говоришь|стиль общения|voice|tone|style)(?:\s|$)/i,
  pains:
    /^(боли аудитории|боли|проблемы аудитории|проблемы|запросы|сомнения|страхи|pains|audience pains|problems)(?:\s|$)/i,
  stories:
    /^(истории|кейсы|реальные случаи|примеры|сюжеты|истории удачных роликов|stories|cases|examples)(?:\s|$)/i,
};

const KB_HEADING_RE =
  /^(?:#{1,4}\s*)?(?:\*\*|__)?\s*(база знаний о тебе|база знаний о себе|база знаний|твой профиль автора|профиль автора|knowledge base about you|your knowledge base)\s*(?:\*\*|__)?\s*:?$/i;

const STOP_SECTION_RE =
  /^(?:#{1,4}\s*)?(?:\*\*|__)?\s*(первые\s*\d*\s*иде|идеи\s*(для\s*)?(reels|рилс|роликов|видео)|first\s*\d*\s*(reels|ideas)|что дальше|следующий шаг|next step)/i;

function cleanText(raw: string): string {
  return sanitizeDashes(
    raw
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function stripBulletPrefix(line: string): { isBullet: boolean; rest: string } {
  const m = line.match(/^\s*(?:[•*\-–—]|\d+[.)])\s+(.*)$/);
  if (m) return { isBullet: true, rest: m[1]!.trim() };
  return { isBullet: false, rest: line.trim() };
}

function matchFieldKey(label: string): ExpressUnpackFieldKey | null {
  const cleanLabel = cleanText(label).replace(/:+$/, "").trim();
  for (const key of Object.keys(FIELD_MATCHERS) as ExpressUnpackFieldKey[]) {
    if (FIELD_MATCHERS[key].test(cleanLabel)) return key;
  }
  return null;
}

export function emptyExpressUnpackFields(): ExpressUnpackKbFields {
  return {
    occupation: "",
    audience: "",
    strength: "",
    voice: "",
    pains: "",
    stories: "",
    extra: "",
  };
}

/**
 * Разбирает ответ OKI после «Экспресс-распаковки» на редактируемые пункты.
 * Если заголовки нестандартные, аккуратно складывает текст блока в поле extra.
 */
export function parseExpressUnpackReply(replyText: string): {
  fields: ExpressUnpackKbFields;
  matchedCount: number;
} {
  const fields = emptyExpressUnpackFields();
  const lines = replyText.replace(/\r\n?/g, "\n").split("\n");

  const kbHeadingIdx = lines.findIndex((line) => KB_HEADING_RE.test(line.trim()));
  const startIdx = kbHeadingIdx >= 0 ? kbHeadingIdx + 1 : 0;

  let matchedCount = 0;
  let activeKey: ExpressUnpackFieldKey | "extra" | null = null;
  const extraLines: string[] = [];
  const rawBlockLines: string[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed) {
      activeKey = null;
      continue;
    }
    if (STOP_SECTION_RE.test(trimmed)) break;
    if (kbHeadingIdx >= 0 && /^#{1,4}\s+/.test(trimmed) && !KB_HEADING_RE.test(trimmed)) break;

    rawBlockLines.push(trimmed);
    const { isBullet, rest } = stripBulletPrefix(trimmed);
    const normalized = rest.replace(/^\*\*([^*]+)\*\*/, "$1").replace(/^__([^_]+)__/, "$1");
    const colonIdx = normalized.indexOf(":");

    if (colonIdx > 0 && colonIdx <= 48) {
      const label = normalized.slice(0, colonIdx).trim();
      const val = cleanText(normalized.slice(colonIdx + 1));
      const key = matchFieldKey(label);
      if (key) {
        fields[key] = fields[key] ? `${fields[key]} ${val}`.trim() : val;
        activeKey = key;
        matchedCount++;
        continue;
      }
      if (isBullet && val) {
        extraLines.push(`${cleanText(label)}: ${val}`);
        activeKey = "extra";
        continue;
      }
    }

    if (activeKey && !isBullet) {
      const cont = cleanText(trimmed);
      if (cont) {
        if (activeKey === "extra" && extraLines.length > 0) {
          extraLines[extraLines.length - 1] = `${extraLines[extraLines.length - 1]} ${cont}`.trim();
        } else if (activeKey !== "extra") {
          fields[activeKey] = fields[activeKey] ? `${fields[activeKey]} ${cont}`.trim() : cont;
        }
      }
    }
  }

  if (extraLines.length > 0) {
    fields.extra = extraLines.join("\n");
  } else if (matchedCount === 0) {
    const fallback = rawBlockLines
      .map((l) => cleanText(stripBulletPrefix(l).rest))
      .filter(Boolean)
      .join("\n")
      .slice(0, 1500);
    if (fallback) fields.extra = fallback;
  }

  return { fields, matchedCount };
}

/**
 * Определяет, что ответ OKI относится к «Экспресс-распаковке» и должен показать
 * блок редактирования и сохранения в «Базу знаний о тебе».
 */
export function isExpressUnpackReply(userText: string, replyText: string): boolean {
  const cleanReply = replyText.trim();
  if (!cleanReply) return false;
  if (parseScenarioBriefCard(userText)?.id === "unpack") return true;
  const lines = cleanReply.replace(/\r\n?/g, "\n").split("\n");
  const hasHeading = lines.some((l) => KB_HEADING_RE.test(l.trim()));
  if (!hasHeading) return false;
  const { matchedCount } = parseExpressUnpackReply(cleanReply);
  return matchedCount >= 2;
}

export function hasAnyExpressUnpackValue(fields: ExpressUnpackKbFields): boolean {
  return (
    EXPRESS_UNPACK_FIELDS.some((f) => fields[f.key].trim().length > 0) ||
    fields.extra.trim().length > 0
  );
}

function normLine(line: string): string {
  return sanitizeDashes(line)
    .toLowerCase()
    .replace(/^[-•*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function mergeLinesIntoLayer(
  existingText: string,
  updates: { key: ExpressUnpackFieldKey; label: string; value: string }[],
  extraLines: string[] = [],
): string {
  const existingLines = existingText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const updateMap = new Map<ExpressUnpackFieldKey, { label: string; value: string }>();
  for (const u of updates) {
    updateMap.set(u.key, { label: u.label, value: cleanText(u.value) });
  }

  const placed = new Set<ExpressUnpackFieldKey>();
  const out: string[] = [];

  for (const rawLine of existingLines) {
    const { rest } = stripBulletPrefix(rawLine);
    const colonIdx = rest.indexOf(":");
    if (colonIdx > 0 && colonIdx <= 48) {
      const key = matchFieldKey(rest.slice(0, colonIdx));
      if (key && updateMap.has(key)) {
        const entry = updateMap.get(key)!;
        if (!placed.has(key) && entry.value) {
          out.push(`${entry.label}: ${entry.value}`);
          placed.add(key);
        }
        continue;
      }
    }
    out.push(sanitizeDashes(rawLine));
  }

  for (const u of updates) {
    if (placed.has(u.key)) continue;
    const val = cleanText(u.value);
    if (val) {
      out.push(`${u.label}: ${val}`);
      placed.add(u.key);
    }
  }

  for (const rawExtra of extraLines) {
    const cleaned = cleanText(rawExtra);
    if (!cleaned) continue;
    out.push(cleaned);
  }

  // Убираем дубли строк с учётом регистра и пробелов
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const line of out) {
    const k = normLine(line);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    deduped.push(line);
  }

  return deduped.join("\n").slice(0, MEMORY_LAYER_MAX).trim();
}

/**
 * Сливает отредактированные поля «Экспресс-распаковки» в три слоя «Моей памяти»
 * (facts, voice, stories) без потери ручных заметок и без дублей.
 */
export function mergeExpressUnpackIntoLayers(
  existing: MemoryLayers,
  fields: ExpressUnpackKbFields,
  lang: "ru" | "en" = "ru",
): MemoryLayers {
  const labelFor = (f: ExpressUnpackFieldMeta) => (lang === "en" ? f.labelEn : f.labelRu);

  const factsUpdates = EXPRESS_UNPACK_FIELDS.filter((f) => f.layer === "facts").map((f) => ({
    key: f.key,
    label: labelFor(f),
    value: fields[f.key],
  }));
  const voiceUpdates = EXPRESS_UNPACK_FIELDS.filter((f) => f.layer === "voice").map((f) => ({
    key: f.key,
    label: labelFor(f),
    value: fields[f.key],
  }));
  const storiesUpdates = EXPRESS_UNPACK_FIELDS.filter((f) => f.layer === "stories").map((f) => ({
    key: f.key,
    label: labelFor(f),
    value: fields[f.key],
  }));

  const extraLines = fields.extra
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return {
    facts: mergeLinesIntoLayer(existing.facts, factsUpdates, extraLines),
    voice: mergeLinesIntoLayer(existing.voice, voiceUpdates),
    stories: mergeLinesIntoLayer(existing.stories, storiesUpdates),
  };
}
