/** Единая чистка текстов, которые пишет ИИ: описания роликов, хуки и надписи на видео.
 *
 *  Что делает (по порядку):
 *  1. убирает невидимые и управляющие символы: ZWSP/ZWNJ, LRM/RLM, word joiner и невидимые операторы (U+2060-2064),
 *     BOM, мягкий перенос, теговые символы U+E0000-E007F, bidi-маркеры, «пустые» корейские заполнители;
 *  2. ZWJ и VS16 (U+FE0F) оставляет только внутри эмодзи, чтобы не ломать 1️⃣ ❤️ и составные эмодзи;
 *  3. неразрывные и «тонкие» пробелы превращает в обычный пробел, схлопывает двойные пробелы,
 *     убирает пробелы перед знаками и внутри скобок и ёлочек;
 *  4. длинное и среднее тире - в короткое «-» (правило владельца), диапазоны 10–20 - в 10-20;
 *  5. символ многоточия «…» - в три точки, четыре и больше точек - в три;
 *  6. кавычки: в русском тексте «ёлочки», в английском прямые ", апострофы всегда прямые.
 *
 *  Функция чистая, на вход и выход строка, структура абзацев сохраняется. Старые данные в базе не переписываем:
 *  чистим на выходе генерации, при показе на видео и перед публикацией.
 */

export type HumanizeOptions = {
  /** Язык текста. По умолчанию определяем по буквам: кириллицы больше - ru. */
  lang?: "ru" | "en" | "auto";
};

/** Символы, которых в живом тексте не бывает (ZWJ и вариационные селекторы разбираем отдельно). */
const INVISIBLE_CHARS =
  /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\u3164\uFEFF\uFFA0\uFFF9-\uFFFB\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/** Пробелы нестандартной ширины и неразрывные. */
const ODD_SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;

const PICTO = "\\p{Extended_Pictographic}\\u{1F3FB}-\\u{1F3FF}";
/** ZWJ не между двумя эмодзи (с необязательным VS16 перед ним). */
const STRAY_ZWJ = new RegExp(`(?<![${PICTO}]\\uFE0F?)\\u200D|\\u200D(?![${PICTO}])`, "gu");
/** Вариационные селекторы: VS16 остаётся после эмодзи и внутри keycap (1️⃣ = 1 + VS16 + U+20E3), остальные - лишние. */
const STRAY_VS = new RegExp(`(?<![${PICTO}])\\uFE0F(?!\\u20E3)|[\\uFE00-\\uFE0E]`, "gu");

const DASHES = "\\u2012-\\u2015\\u2212";

export function detectLang(text: string): "ru" | "en" {
  const cyr = (text.match(/[\u0400-\u04FF]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  return cyr >= lat && cyr > 0 ? "ru" : lat > 0 ? "en" : "ru";
}

type Quote = "open" | "close";

/** Двойная кавычка открывает или закрывает: по соседним символам. */
function quoteKind(prev: string, next: string, atLineStart: boolean): Quote {
  const nextBlank = next === "" || /\s/.test(next);
  const prevBlank = atLineStart || prev === "" || /[\s(\[{«\-:;/]/.test(prev);
  if (prevBlank && !nextBlank) return "open";
  if (!prevBlank && nextBlank) return "close";
  if (prevBlank && nextBlank) return "open";
  // Внутри слова или между знаками: после буквы или знака - закрывает.
  return /[\p{L}\p{N}.!?,…)]/u.test(prev) ? "close" : "open";
}

function fixQuotes(text: string, lang: "ru" | "en"): string {
  // Одинарные фигурные и апострофы - всегда прямой апостроф.
  let out = text.replace(/[\u2018\u2019\u201A\u201B\u02BC\u2032]/g, "'");
  const dq = /[\u201C\u201D\u201E\u201F\u2033\u301D\u301E\uFF02"]/g;
  if (lang === "en") return out.replace(dq, '"');
  out = out.replace(dq, (m, offset: number, whole: string) => {
    const prev = whole[offset - 1] ?? "";
    const next = whole[offset + 1] ?? "";
    const atLineStart = offset === 0 || prev === "\n";
    return quoteKind(prev, next, atLineStart) === "open" ? "«" : "»";
  });
  return out;
}

function fixLine(rawLine: string): string {
  let line = rawLine
    .replace(/[ \t]+/g, " ")
    .replace(/«[ ]+/g, "«")
    .replace(/[ ]+»/g, "»")
    .replace(/([(\[])[ ]+/g, "$1")
    .replace(/[ ]+([,.!?;)\]»])/g, "$1")
    .replace(/[ ]+:(?![)(])/g, ":");
  line = line.replace(/[ ]+$/g, "").replace(/^[ ]+/g, "");
  return line;
}

/** Основная функция: убирает следы генерации и приводит знаки к одному виду. */
export function humanizeText(raw: string | null | undefined, opts: HumanizeOptions = {}): string {
  if (raw === null || raw === undefined) return "";
  let text = String(raw).normalize("NFC");
  text = text.replace(/\r\n?|\u2028|\u2029|\u0085/g, "\n");
  text = text.replace(INVISIBLE_CHARS, "").replace(CONTROL_CHARS, (c) => (c === "\t" ? c : ""));
  text = text.replace(STRAY_ZWJ, "");
  text = text.replace(STRAY_VS, "");
  text = text.replace(ODD_SPACES, " ");

  // Тире: диапазон цифр - дефис без пробелов, реплика в начале строки - «- », иначе « - ».
  text = text
    .replace(new RegExp(`(\\d)[ \\t]*[\\u2013\\u2212\\u2012][ \\t]*(\\d)`, "g"), "$1-$2")
    .replace(new RegExp(`^[ \\t]*[${DASHES}][ \\t]*`, "gm"), "- ")
    .replace(new RegExp(`[ \\t]*[${DASHES}][ \\t]*`, "g"), " - ");

  // Многоточие: символ и длинные цепочки точек - три точки.
  text = text.replace(/\u2026/g, "...").replace(/(?:\. ){2,}\./g, "...").replace(/\.{4,}/g, "...");

  const lang = opts.lang && opts.lang !== "auto" ? opts.lang : detectLang(text);
  text = fixQuotes(text, lang);

  text = text
    .split("\n")
    .map(fixLine)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text;
}

/** Хук или надпись на видео: те же правила, абзацы сохраняются. */
export function humanizeHook(raw: string | null | undefined, opts?: HumanizeOptions): string {
  return humanizeText(raw, opts);
}

/** Описание (подпись) к ролику: те же правила, абзацы и блоки 1️⃣-5️⃣ сохраняются. */
export function humanizeCaption(raw: string | null | undefined, opts?: HumanizeOptions): string {
  return humanizeText(raw, opts);
}

/** Невидимое и нестандартное, что санитайзер убирает или заменяет (ZWJ и VS16 внутри эмодзи сюда не входят). */
export const SUSPECT_CHARS = new RegExp(
  `${INVISIBLE_CHARS.source}|${STRAY_ZWJ.source}|${STRAY_VS.source}|${ODD_SPACES.source}|${CONTROL_CHARS.source}`,
  "gu",
);

function codeOf(c: string): string {
  return `U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Показывает невидимые символы метками [U+200B], остальное оставляет как есть. */
export function markInvisible(raw: string): string {
  return raw.replace(SUSPECT_CHARS, (c) => `[${codeOf(c)}]`);
}

/** Сколько раз встретился каждый невидимый или нестандартный символ. */
export function countSuspectChars(raw: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of raw.matchAll(SUSPECT_CHARS)) out[codeOf(m[0])] = (out[codeOf(m[0])] ?? 0) + 1;
  return out;
}
