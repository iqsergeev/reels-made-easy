/**
 * Авторасстановка русских ударений перед подачей текста в озвучку (TTS).
 *
 * Порядок:
 *  1. Текст без кириллицы возвращается как есть (не-русский текст не трогаем).
 *  2. Защищённые куски (SSML-теги, ссылки, e-mail, @Image1/@Audio1) не меняются.
 *  3. Локальный сервис расстановки ударений (RU_STRESS_URL, таймаут ~2 с) размечает остальной текст.
 *     Любая ошибка, таймаут или расхождение текста - безопасный fallback: работаем без сервиса.
 *  4. Словарь брендов, транслитераций и частых омографов применяется ВСЕГДА (и при fallback) поверх результата.
 *  5. Результат форматируется под движок: "yandex" - «+» перед ударной гласной, "unicode" - U+0301 после неё.
 *
 * Модуль только готовит копию текста для озвучки. Субтитры, карточки и чат продолжают использовать исходный текст.
 * stripStressMarks() убирает знаки ударений, если размеченный текст всё же попал в субтитры.
 */

export type StressFormat = "yandex" | "unicode";

const ACUTE = "\u0301";
const VOWELS = "аеёиоуыэюяАЕЁИОУЫЭЮЯ";
const CYR = /[а-яёА-ЯЁ]/;
// Класс символов намеренно включает знак ударения U+0301
/* eslint-disable no-misleading-character-class */
const CYR_WORD =
  /\+?[а-яёА-ЯЁ\u0301]+(?:\+?[а-яёА-ЯЁ\u0301]+)*(?:-(?:\+?[а-яёА-ЯЁ\u0301]+(?:\+?[а-яёА-ЯЁ\u0301]+)*))*/g;
/* eslint-enable no-misleading-character-class */

export const RU_STRESS_TIMEOUT_MS = 2000;

/**
 * Словарь: ключ - слово в нижнем регистре без ударений (для латиницы - как пишется бренд),
 * значение - кириллическая запись с «+» перед ударной гласной.
 * Бренды заменяются кириллицей, чтобы движок прочитал их по-русски с нужным ударением.
 */
export const STRESS_DICTIONARY: Record<string, string> = {
  // Бренды и транслитерации
  xreels: "икс-р+илс",
  "xreels.": "икс-р+илс",
  "xreels.one": "икс-р+илс",
  иксрилс: "икс-р+илс",
  "икс-рилс": "икс-р+илс",
  "икс рилс": "икс-р+илс",
  oki: "+оки",
  оки: "+оки",
  reels: "р+илс",
  reel: "р+илс",
  рилс: "р+илс",
  рилз: "р+илс",
  // Частые слова с неочевидным ударением
  контент: "конт+ент",
  контента: "конт+ента",
  контенте: "конт+енте",
  контентом: "конт+ентом",
  контенту: "конт+енту",
  маркетинг: "м+аркетинг",
  маркетинга: "м+аркетинга",
  маркетинге: "м+аркетинге",
  маркетингом: "м+аркетингом",
  маркетингу: "м+аркетингу",
  // Омографы и глаголы, где ошибка слышна сразу
  звонит: "звон+ит",
  звонишь: "звон+ишь",
  звоните: "звон+ите",
  звоним: "звон+им",
  позвонит: "позвон+ит",
  перезвонит: "перезвон+ит",
  включит: "включ+ит",
  включишь: "включ+ишь",
  включите: "включ+ите",
  договор: "догов+ор",
  договора: "догов+ора",
  договору: "догов+ору",
  договором: "догов+ором",
  договоре: "догов+оре",
  договоры: "догов+оры",
  каталог: "катал+ог",
  каталога: "катал+ога",
  каталоге: "катал+оге",
  каталогом: "катал+огом",
  квартал: "кварт+ал",
  красивее: "крас+ивее",
  баловать: "балов+ать",
  облегчить: "облегч+ить",
  углубить: "углуб+ить",
  торты: "т+орты",
  тортов: "т+ортов",
  банты: "б+анты",
  шарфы: "ш+арфы",
  средства: "ср+едства",
  жалюзи: "жалюз+и",
  эксперт: "эксп+ерт",
  эксперты: "эксп+ерты",
};

/** Латинские бренды, которые словарь заменяет даже внутри смешанного текста. */
const LATIN_BRANDS = /(?<![\w@./-])(?:xreels\.one|xreels\.?|oki|reels|reel)(?![\w/-]|\.\w)/gi;

/** Куски, которые нельзя менять: SSML/HTML-теги, ссылки, e-mail, упоминания @Image1 / Audio1 / Video1. */
const PROTECTED =
  /<[^<>]{0,400}>|https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.]+|@?(?:Image|Audio|Video)\d+\b/g;

export function hasCyrillic(text: string): boolean {
  return CYR.test(text);
}

/** Убирает знаки ударений («+» перед гласной и U+0301) - для субтитров и alignment. */
export function stripStressMarks(text: string): string {
  return String(text ?? "")
    .replace(/\u0301/g, "")
    .replace(new RegExp("\\+(?=[" + VOWELS + "])", "g"), "");
}

/** «+» перед гласной -> U+0301 после гласной. */
export function plusToAcute(text: string): string {
  return text.replace(new RegExp("\\+([" + VOWELS + "])", "g"), (_m, v: string) => v + ACUTE);
}

/** U+0301 после гласной -> «+» перед гласной. */
export function acuteToPlus(text: string): string {
  return text.replace(new RegExp("([" + VOWELS + "])\\u0301", "g"), (_m, v: string) => "+" + v);
}

function formatOut(plusText: string, format: StressFormat): string {
  return format === "yandex" ? plusText : plusToAcute(plusText);
}

const isMarked = (word: string) => word.includes("+") || word.includes(ACUTE);

/** Сохраняет регистр первой буквы исходного слова (ОКИ -> Оки, Контент -> Конт+ент). */
function matchCase(src: string, repl: string): string {
  const letters = src.replace(/[^\p{L}]/gu, "");
  if (
    letters.length > 1 &&
    letters === letters.toUpperCase() &&
    letters !== letters.toLowerCase()
  ) {
    // Аббревиатура капсом: для брендов берём словарную форму с заглавной, иначе капс.
    if (/^[a-z]+$/i.test(letters) || letters.length <= 3) {
      const i = repl.search(/[а-яё]/i);
      return i < 0 ? repl : repl.slice(0, i) + repl.charAt(i).toUpperCase() + repl.slice(i + 1);
    }
    return repl.replace(/\+(.)/g, "+$1").toUpperCase();
  }
  const f = letters.charAt(0);
  if (f && f === f.toUpperCase() && f !== f.toLowerCase()) {
    const i = repl.search(/[а-яё]/i);
    return i < 0 ? repl : repl.slice(0, i) + repl.charAt(i).toUpperCase() + repl.slice(i + 1);
  }
  return repl;
}

/**
 * Применяет словарь к тексту в записи «+». Уже размеченные слова не трогает (без двойных ударений).
 * Работает и без сервиса ударений.
 */
export function applyStressDictionary(text: string): string {
  if (!text) return text;
  const plus = acuteToPlus(text);
  // Латинские бренды.
  let out = plus.replace(LATIN_BRANDS, (m: string) => {
    const key = m.toLowerCase();
    const hit = STRESS_DICTIONARY[key] ?? STRESS_DICTIONARY[key.replace(/\.$/, "")];
    return hit ? matchCase(m, hit) : m;
  });
  // «икс рилс» / «икс-рилс» / «иксрилс».
  out = out.replace(
    /(?<![а-яёА-ЯЁ\w+])икс([\s-]?)рилс(?![а-яёА-ЯЁ])/gi,
    (m: string, sep: string) =>
      isMarked(m) ? m : matchCase(m, sep === " " ? "икс-р+илс" : "икс-р+илс"),
  );
  // Кириллические слова словаря.
  out = out.replace(CYR_WORD, (w: string, offset: number, full: string) => {
    const markedBefore = offset > 0 && full.charAt(offset - 1) === "+";
    const hit = STRESS_DICTIONARY[w.toLowerCase().replace(/\+/g, "")];
    // Слово из словаря всегда получает словарное ударение (даже если сервис разметил иначе).
    if (hit && !w.includes("-")) {
      const stressed = matchCase(w.replace(/\+/g, ""), hit);
      return markedBefore ? stressed.replace(/^\+/, "") : stressed;
    }
    // «+» прямо перед словом (в т.ч. после замены латинского бренда) - слово уже размечено.
    if (isMarked(w) || markedBefore) return w;
    return hit ? matchCase(w, hit) : w;
  });
  return out;
}

/** Делит текст на защищённые и обычные сегменты. */
function segments(text: string): { text: string; protected: boolean }[] {
  const res: { text: string; protected: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(PROTECTED)) {
    const i = m.index ?? 0;
    if (i > last) res.push({ text: text.slice(last, i), protected: false });
    res.push({ text: m[0], protected: true });
    last = i + m[0].length;
  }
  if (last < text.length) res.push({ text: text.slice(last), protected: false });
  return res;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type StressOptions = {
  format?: StressFormat;
  /** Переопределение адреса сервиса (по умолчанию RU_STRESS_URL). Пустая строка - только словарь. */
  serviceUrl?: string | null;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
};

function envUrl(): string | null {
  try {
    const v = typeof process !== "undefined" ? process.env?.["RU_STRESS_URL"] : undefined;
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** Сверка: сервис должен вернуть тот же текст, отличающийся только «+» и «ё» вместо «е». */
function sameText(a: string, b: string): boolean {
  const norm = (s: string) =>
    stripStressMarks(s).toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  return norm(a) === norm(b);
}

async function callService(url: string, text: string, opts: StressOptions): Promise<string | null> {
  const f = opts.fetchImpl ?? (fetch as FetchLike);
  try {
    const res = await f(url.replace(/\/$/, "") + "/accent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? RU_STRESS_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { text?: unknown; accented?: unknown };
    const out =
      typeof json.text === "string"
        ? json.text
        : typeof json.accented === "string"
          ? json.accented
          : null;
    if (out == null || !sameText(text, out)) return null;
    return out;
  } catch {
    return null;
  }
}

const cache = new Map<string, string>();
const CACHE_MAX = 500;

/**
 * Главная функция: возвращает копию текста с ударениями в формате движка.
 * Никогда не бросает исключение: при любой проблеме отдаёт текст со словарём или исходный текст.
 */
export async function applyRussianStress(text: string, opts: StressOptions = {}): Promise<string> {
  const format = opts.format ?? "unicode";
  try {
    if (!text || !hasCyrillic(text)) return text;
    const url = opts.serviceUrl === undefined ? envUrl() : opts.serviceUrl;
    const parts = segments(text);
    const out: string[] = [];
    for (const p of parts) {
      if (p.protected || !hasCyrillic(p.text)) {
        // В незащищённом куске без кириллицы всё равно можно встретить латинский бренд рядом с русским текстом.
        out.push(p.protected ? p.text : formatOut(applyStressDictionary(p.text), format));
        continue;
      }
      let base = p.text;
      if (url) {
        const key = p.text;
        const hit = cache.get(key);
        if (hit !== undefined) base = hit;
        else {
          const got = await callService(url, stripStressMarks(p.text), opts);
          if (got != null) {
            base = mergeMarks(p.text, got);
            cache.set(key, base);
            while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
          }
        }
      }
      out.push(formatOut(applyStressDictionary(base), format));
    }
    return out.join("");
  } catch {
    try {
      return formatOut(applyStressDictionary(text), format);
    } catch {
      return text;
    }
  }
}

/** Если исходный кусок уже был размечен вручную, сохраняем ручные ударения, остальное берём у сервиса. */
function mergeMarks(original: string, fromService: string): string {
  const orig = acuteToPlus(original);
  if (!orig.includes("+")) return acuteToPlus(fromService);
  const svcWords = acuteToPlus(fromService).split(/(\s+)/);
  const origWords = orig.split(/(\s+)/);
  if (svcWords.length !== origWords.length) return orig;
  return origWords.map((w, i) => (w.includes("+") ? w : (svcWords[i] ?? w))).join("");
}

/** Только словарь, без сети (синхронно). Для мест, где нельзя ждать сервис. */
export function applyRussianStressDictionaryOnly(
  text: string,
  format: StressFormat = "unicode",
): string {
  try {
    if (!text || !hasCyrillic(text)) return text;
    return segments(text)
      .map((p) => (p.protected ? p.text : formatOut(applyStressDictionary(p.text), format)))
      .join("");
  } catch {
    return text;
  }
}

/** Для тестов. */
export function resetRussianStressCache(): void {
  cache.clear();
}
