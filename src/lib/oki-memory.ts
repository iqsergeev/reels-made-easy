/**
 * Долгосрочная память OKI о человеке (1.407+): чистая логика без сети и базы.
 *
 * Память из двух частей:
 * - «Из переписки» - короткие факты и предпочтения, которые модель достала из сообщений человека
 *   (таблица public.oki_memory, миграция 0088). Только для платных: извлечение - вызов модели.
 * - «Из профиля и действий» - собирается на лету из «Распаковки», ниши и действий в кабинете,
 *   без вызова модели и без хранения копии (всегда свежая, есть у всех).
 * Сжатый блок памяти подмешивается в системный контекст OKI при каждом ответе (текст и голос).
 */
import { sanitizeDashes } from "./hook-text";

export const OKI_MEMORY_KINDS = ["niche", "style", "goal", "like", "dislike", "fact"] as const;
export type OkiMemoryKind = (typeof OKI_MEMORY_KINDS)[number];

/** Сколько фактов из переписки храним на человека: старые (по последнему упоминанию) вытесняются. */
export const OKI_MEMORY_MAX_FACTS = 40;
/** Длина одного факта. */
export const OKI_MEMORY_FACT_MAX = 160;
/** Сколько новых фактов берём из одного сообщения. */
export const OKI_MEMORY_MAX_PER_TURN = 5;
/** Размер блока памяти в промпте (символы): память не раздувает контекст. */
export const OKI_MEMORY_PROMPT_MAX = 1400;
/** Сообщения длиннее не разбираем целиком - хватит начала. */
export const OKI_MEMORY_INPUT_MAX = 1200;

export type OkiMemoryFact = {
  id: string;
  kind: OkiMemoryKind;
  text: string;
  updatedAt: string;
};

export const OKI_MEMORY_KIND_LABEL_RU: Record<OkiMemoryKind, string> = {
  niche: "Ниша",
  style: "Стиль",
  goal: "Цель",
  like: "Нравится",
  dislike: "Не нравится",
  fact: "О тебе",
};

export function isOkiMemoryKind(v: unknown): v is OkiMemoryKind {
  return typeof v === "string" && (OKI_MEMORY_KINDS as readonly string[]).includes(v);
}

/** Текст факта: одна строка, короткое тире, без кавычек-обёрток, с лимитом длины. */
export function cleanFactText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let t = sanitizeDashes(raw.replace(/\s+/g, " ").trim());
  t = t.replace(/^["«'`]+|["»'`]+$/g, "").trim();
  t = t.replace(/[.;,\s]+$/g, "");
  if (t.length > OKI_MEMORY_FACT_MAX) t = t.slice(0, OKI_MEMORY_FACT_MAX).replace(/\s+\S*$/, "").trim();
  return t;
}

/** Ключ дедупликации: регистр, ё, пунктуация и лишние пробелы не важны. */
export function normFact(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

function stem(w: string): string {
  // Грубая основа слова: «длинные»/«длинных» -> «длинн», «ролики»/«роликов» -> «ролик».
  return w.length > 5 ? w.slice(0, 5) : w;
}

function tokens(text: string): Set<string> {
  return new Set(
    normFact(text)
      .split(" ")
      .filter((w) => w.length > 1)
      .map(stem),
  );
}

/** Почти тот же факт (перефраз): доля общих основ слов. */
export function sameFact(a: string, b: string): boolean {
  const na = normFact(a);
  const nb = normFact(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return false;
  let common = 0;
  for (const w of ta) if (tb.has(w)) common++;
  // По большему набору: «не любит X» и «любит X», «блог про кофе» и «блог про чай» - разные факты.
  return common / Math.max(ta.size, tb.size) >= 0.8;
}

/**
 * Есть ли в сообщении что-то о самом человеке (я, мой, люблю, хочу…). Без этого модель не вызываем:
 * «как загрузить подложки?» фактов о человеке не содержит.
 */
export function mayContainSelfFacts(message: string): boolean {
  const t = message.trim();
  if (t.length < 8) return false;
  // Короткий вопрос к OKI («что ты обо мне знаешь?») - это вопрос, а не рассказ о себе.
  if (/\?\s*$/.test(t) && t.length < 60 && !/(?<!\p{L})я(?!\p{L})/iu.test(t)) return false;
  return /(?<!\p{L})(я|мне|меня|мной|мой|моя|моё|мое|мои|моих|моим|моему|наш|наша|наши|люблю|нравится|нравятся|ненавижу|терплю|хочу|хотел|хотела|цель|веду|снимаю|занимаюсь|работаю|предпочитаю|i|i'm|im|my|me|mine|love|like|hate|prefer|want|goal)(?!\p{L})/iu.test(
    t,
  );
}

export type ExtractedMemory = {
  add: { kind: OkiMemoryKind; text: string }[];
  /** Номера (с 1) старых фактов, которые человек опроверг или заменил. */
  drop: number[];
};

export const OKI_MEMORY_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    add: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { type: "string", enum: [...OKI_MEMORY_KINDS] },
          text: { type: "string" },
        },
        required: ["kind", "text"],
      },
    },
    drop: { type: "array", items: { type: "integer" } },
  },
  required: ["add", "drop"],
} as const;

/** Ответ модели -> факты. Мусор отбрасывается, сбой разбора - пустой результат. */
export function parseExtracted(raw: string, existingCount: number): ExtractedMemory {
  let parsed: unknown;
  try {
    const t = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
    parsed = JSON.parse(t);
  } catch {
    return { add: [], drop: [] };
  }
  const o = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
  const add: ExtractedMemory["add"] = [];
  for (const it of Array.isArray(o["add"]) ? o["add"] : []) {
    const r = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
    const kind = isOkiMemoryKind(r["kind"]) ? r["kind"] : "fact";
    const text = cleanFactText(r["text"]);
    if (text.length < 3) continue;
    if (add.some((a) => sameFact(a.text, text))) continue;
    add.push({ kind, text });
    if (add.length >= OKI_MEMORY_MAX_PER_TURN) break;
  }
  const drop = (Array.isArray(o["drop"]) ? o["drop"] : [])
    .filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= existingCount)
    .filter((n, i, a) => a.indexOf(n) === i);
  return { add, drop };
}

export function extractionInstructions(existing: { kind: OkiMemoryKind; text: string }[]): string {
  return [
    "Ты ведёшь базу знаний о тебе помощника OKI о человеке, который делает короткие ролики для соцсетей.",
    "Из сообщения человека достань только устойчивые факты о НЁМ САМОМ: ниша и тема блога, аудитория, стиль и тон, цели, что ему нравится и что не нравится в роликах, важные факты о деле.",
    "Не записывай вопросы, просьбы к помощнику, разовые задачи, эмоции момента, пароли, телефоны, адреса и другие личные данные.",
    "Каждый факт - одна короткая фраза до 120 символов от третьего лица без имени, на языке сообщения, только короткое тире. Пример: «Ведёт блог про кофе», «Не любит длинные ролики».",
    "kind: niche - ниша и тема; style - стиль и тон; goal - цель; like - нравится; dislike - не нравится; fact - другое важное.",
    "Если факт уже есть в списке ниже - не повторяй его. Если человек опроверг или заменил старый факт - верни его номер в drop и новый факт в add.",
    "Если фактов нет - верни пустые add и drop.",
    existing.length
      ? `Уже известно:\n${existing.map((f, i) => `${i + 1}. [${f.kind}] ${f.text}`).join("\n")}`
      : "Пока ничего не известно.",
  ].join("\n");
}

/** Слить новые факты со старыми: дубли обновляют старую запись, лимит - на весь список. */
export function planMemoryUpdate(
  existing: OkiMemoryFact[],
  extracted: ExtractedMemory,
): { insert: { kind: OkiMemoryKind; text: string }[]; touch: string[]; remove: string[] } {
  const remove = new Set(extracted.drop.map((n) => existing[n - 1]?.id).filter((x): x is string => Boolean(x)));
  const kept = existing.filter((f) => !remove.has(f.id));
  const insert: { kind: OkiMemoryKind; text: string }[] = [];
  const touch: string[] = [];
  for (const a of extracted.add) {
    const dup = kept.find((f) => sameFact(f.text, a.text));
    if (dup) {
      if (!touch.includes(dup.id)) touch.push(dup.id);
      continue;
    }
    // Ниша одна: новая заменяет старую.
    if (a.kind === "niche") for (const f of kept) if (f.kind === "niche") remove.add(f.id);
    insert.push(a);
  }
  // Лимит: самые старые по последнему упоминанию уходят первыми.
  const survivors = kept
    .filter((f) => !remove.has(f.id))
    .sort((x, y) => (touch.includes(y.id) ? 1 : 0) - (touch.includes(x.id) ? 1 : 0) || y.updatedAt.localeCompare(x.updatedAt));
  const overflow = survivors.length + insert.length - OKI_MEMORY_MAX_FACTS;
  if (overflow > 0) for (const f of survivors.slice(survivors.length - overflow)) remove.add(f.id);
  return { insert, touch: touch.filter((id) => !remove.has(id)), remove: [...remove] };
}

/** Сжатый блок памяти для системного контекста OKI. null - помнить нечего. */
export function memoryPromptBlock(
  facts: { kind: OkiMemoryKind; text: string }[],
  derived: string[],
  max = OKI_MEMORY_PROMPT_MAX,
): string | null {
  const lines: string[] = [];
  const order: OkiMemoryKind[] = ["niche", "goal", "style", "like", "dislike", "fact"];
  const sorted = [...facts].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  for (const f of sorted) lines.push(`- ${OKI_MEMORY_KIND_LABEL_RU[f.kind]}: ${f.text}`);
  for (const d of derived) lines.push(`- ${d}`);
  if (!lines.length) return null;
  const head =
    "Что ты помнишь о человеке (из прошлых разговоров, «Базы знаний о тебе» и действий в кабинете). Учитывай это в советах и тоне, не пересказывай без запроса. Если спрашивают, что ты о нём знаешь, - коротко перечисли главное своими словами:";
  let out = head;
  for (const l of lines) {
    if (out.length + l.length + 1 > max) break;
    out += `\n${l}`;
  }
  return out === head ? null : out;
}
