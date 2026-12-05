/** Числа в хуках: в шаблонах и на карточке - цифрами, не прописью.
 *  Существующие тексты в базе не переписываем: нормализуем только при показе
 *  и при новой генерации. На само видео типографика карточки не влияет.
 */
export const HOOK_DIGITS_RULE =
  'Write every number as digits, never as words: "7 лет", "90%", "10 minutes" - not "семь лет", "ninety percent", "ten minutes".';

export type HookStatPart =
  | { kind: "text"; value: string }
  | { kind: "stat"; number: string; unit: string; glue: string };

type Entry = { value: number; kind: "ones" | "tens" | "hundreds" | "scale" };

const RU_NUM: Record<string, Entry> = {
  ноль: { value: 0, kind: "ones" },
  нуль: { value: 0, kind: "ones" },
  один: { value: 1, kind: "ones" },
  одна: { value: 1, kind: "ones" },
  одно: { value: 1, kind: "ones" },
  одного: { value: 1, kind: "ones" },
  одну: { value: 1, kind: "ones" },
  одним: { value: 1, kind: "ones" },
  одной: { value: 1, kind: "ones" },
  одни: { value: 1, kind: "ones" },
  два: { value: 2, kind: "ones" },
  две: { value: 2, kind: "ones" },
  двух: { value: 2, kind: "ones" },
  двумя: { value: 2, kind: "ones" },
  три: { value: 3, kind: "ones" },
  трех: { value: 3, kind: "ones" },
  трёх: { value: 3, kind: "ones" },
  тремя: { value: 3, kind: "ones" },
  четыре: { value: 4, kind: "ones" },
  четырех: { value: 4, kind: "ones" },
  четырёх: { value: 4, kind: "ones" },
  четырьмя: { value: 4, kind: "ones" },
  пять: { value: 5, kind: "ones" },
  пяти: { value: 5, kind: "ones" },
  пятью: { value: 5, kind: "ones" },
  шесть: { value: 6, kind: "ones" },
  шести: { value: 6, kind: "ones" },
  шестью: { value: 6, kind: "ones" },
  семь: { value: 7, kind: "ones" },
  семи: { value: 7, kind: "ones" },
  семью: { value: 7, kind: "ones" },
  восемь: { value: 8, kind: "ones" },
  восьми: { value: 8, kind: "ones" },
  восьмью: { value: 8, kind: "ones" },
  восемью: { value: 8, kind: "ones" },
  девять: { value: 9, kind: "ones" },
  девяти: { value: 9, kind: "ones" },
  девятью: { value: 9, kind: "ones" },
  десять: { value: 10, kind: "ones" },
  десяти: { value: 10, kind: "ones" },
  десятью: { value: 10, kind: "ones" },
  одиннадцать: { value: 11, kind: "ones" },
  одиннадцати: { value: 11, kind: "ones" },
  двенадцать: { value: 12, kind: "ones" },
  двенадцати: { value: 12, kind: "ones" },
  тринадцать: { value: 13, kind: "ones" },
  тринадцати: { value: 13, kind: "ones" },
  четырнадцать: { value: 14, kind: "ones" },
  четырнадцати: { value: 14, kind: "ones" },
  пятнадцать: { value: 15, kind: "ones" },
  пятнадцати: { value: 15, kind: "ones" },
  шестнадцать: { value: 16, kind: "ones" },
  шестнадцати: { value: 16, kind: "ones" },
  семнадцать: { value: 17, kind: "ones" },
  семнадцати: { value: 17, kind: "ones" },
  восемнадцать: { value: 18, kind: "ones" },
  восемнадцати: { value: 18, kind: "ones" },
  девятнадцать: { value: 19, kind: "ones" },
  девятнадцати: { value: 19, kind: "ones" },
  двадцать: { value: 20, kind: "tens" },
  двадцати: { value: 20, kind: "tens" },
  двадцатью: { value: 20, kind: "tens" },
  тридцать: { value: 30, kind: "tens" },
  тридцати: { value: 30, kind: "tens" },
  тридцатью: { value: 30, kind: "tens" },
  сорок: { value: 40, kind: "tens" },
  сорока: { value: 40, kind: "tens" },
  пятьдесят: { value: 50, kind: "tens" },
  пятидесяти: { value: 50, kind: "tens" },
  пятьюдесятью: { value: 50, kind: "tens" },
  шестьдесят: { value: 60, kind: "tens" },
  шестидесяти: { value: 60, kind: "tens" },
  шестьюдесятью: { value: 60, kind: "tens" },
  семьдесят: { value: 70, kind: "tens" },
  семидесяти: { value: 70, kind: "tens" },
  семьюдесятью: { value: 70, kind: "tens" },
  восемьдесят: { value: 80, kind: "tens" },
  восьмидесяти: { value: 80, kind: "tens" },
  восьмьюдесятью: { value: 80, kind: "tens" },
  восемьюдесятью: { value: 80, kind: "tens" },
  девяносто: { value: 90, kind: "tens" },
  девяноста: { value: 90, kind: "tens" },
  сто: { value: 100, kind: "hundreds" },
  ста: { value: 100, kind: "hundreds" },
  двести: { value: 200, kind: "hundreds" },
  двухсот: { value: 200, kind: "hundreds" },
  двумястами: { value: 200, kind: "hundreds" },
  триста: { value: 300, kind: "hundreds" },
  трехсот: { value: 300, kind: "hundreds" },
  трёхсот: { value: 300, kind: "hundreds" },
  тремястами: { value: 300, kind: "hundreds" },
  четыреста: { value: 400, kind: "hundreds" },
  четырехсот: { value: 400, kind: "hundreds" },
  четырёхсот: { value: 400, kind: "hundreds" },
  четырьмястами: { value: 400, kind: "hundreds" },
  пятьсот: { value: 500, kind: "hundreds" },
  пятисот: { value: 500, kind: "hundreds" },
  пятьюстами: { value: 500, kind: "hundreds" },
  шестьсот: { value: 600, kind: "hundreds" },
  шестисот: { value: 600, kind: "hundreds" },
  шестьюстами: { value: 600, kind: "hundreds" },
  семьсот: { value: 700, kind: "hundreds" },
  семисот: { value: 700, kind: "hundreds" },
  семьюстами: { value: 700, kind: "hundreds" },
  восемьсот: { value: 800, kind: "hundreds" },
  восьмисот: { value: 800, kind: "hundreds" },
  восьмьюстами: { value: 800, kind: "hundreds" },
  восемьюстами: { value: 800, kind: "hundreds" },
  девятьсот: { value: 900, kind: "hundreds" },
  девятисот: { value: 900, kind: "hundreds" },
  девятьюстами: { value: 900, kind: "hundreds" },
  тысяча: { value: 1000, kind: "scale" },
  тысячи: { value: 1000, kind: "scale" },
  тысячу: { value: 1000, kind: "scale" },
  тысяч: { value: 1000, kind: "scale" },
  тысячей: { value: 1000, kind: "scale" },
  миллион: { value: 1_000_000, kind: "scale" },
  миллиона: { value: 1_000_000, kind: "scale" },
  миллиону: { value: 1_000_000, kind: "scale" },
  миллионом: { value: 1_000_000, kind: "scale" },
  миллионов: { value: 1_000_000, kind: "scale" },
  миллиард: { value: 1_000_000_000, kind: "scale" },
  миллиарда: { value: 1_000_000_000, kind: "scale" },
  миллиардов: { value: 1_000_000_000, kind: "scale" },
};

const EN_NUM: Record<string, Entry> = {
  zero: { value: 0, kind: "ones" },
  one: { value: 1, kind: "ones" },
  two: { value: 2, kind: "ones" },
  three: { value: 3, kind: "ones" },
  four: { value: 4, kind: "ones" },
  five: { value: 5, kind: "ones" },
  six: { value: 6, kind: "ones" },
  seven: { value: 7, kind: "ones" },
  eight: { value: 8, kind: "ones" },
  nine: { value: 9, kind: "ones" },
  ten: { value: 10, kind: "ones" },
  eleven: { value: 11, kind: "ones" },
  twelve: { value: 12, kind: "ones" },
  thirteen: { value: 13, kind: "ones" },
  fourteen: { value: 14, kind: "ones" },
  fifteen: { value: 15, kind: "ones" },
  sixteen: { value: 16, kind: "ones" },
  seventeen: { value: 17, kind: "ones" },
  eighteen: { value: 18, kind: "ones" },
  nineteen: { value: 19, kind: "ones" },
  twenty: { value: 20, kind: "tens" },
  thirty: { value: 30, kind: "tens" },
  forty: { value: 40, kind: "tens" },
  fifty: { value: 50, kind: "tens" },
  sixty: { value: 60, kind: "tens" },
  seventy: { value: 70, kind: "tens" },
  eighty: { value: 80, kind: "tens" },
  ninety: { value: 90, kind: "tens" },
  hundred: { value: 100, kind: "scale" },
  hundreds: { value: 100, kind: "scale" },
  thousand: { value: 1000, kind: "scale" },
  thousands: { value: 1000, kind: "scale" },
  million: { value: 1_000_000, kind: "scale" },
  millions: { value: 1_000_000, kind: "scale" },
  billion: { value: 1_000_000_000, kind: "scale" },
  billions: { value: 1_000_000_000, kind: "scale" },
};

const HALF: Record<string, number> = {
  полтора: 1.5,
  полторы: 1.5,
  полутора: 1.5,
};

const PERCENT_WORDS = new Set([
  "процент",
  "процента",
  "процентов",
  "процентами",
  "percent",
  "percents",
  "percentage",
]);

const LEXICON = new Map<string, Entry>();
for (const [k, v] of Object.entries(RU_NUM)) LEXICON.set(k, v);
for (const [k, v] of Object.entries(EN_NUM)) LEXICON.set(k, v);

const TOKEN = /(\p{L}+(?:-\p{L}+)*|\d+(?:[.,]\d+)?|[^\p{L}\d]+)/gu;

type Piece = { word: boolean; value: string };

function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const value = m[0]!;
    out.push({ word: /[\p{L}\d]/u.test(value[0] ?? ""), value });
  }
  return out;
}

function lookup(word: string): Entry | null {
  const key = word.toLowerCase();
  return LEXICON.get(key) ?? null;
}

function isEnglishWord(word: string): boolean {
  return /^[a-z]+s?$/i.test(word);
}

function formatAmount(n: number, scale: number, scaleWord = ""): string {
  if (!Number.isFinite(n)) return String(n);
  const en = isEnglishWord(scaleWord);
  if (scale >= 1_000_000 && n % 1_000_000 === 0) {
    return `${n / 1_000_000} ${en ? "million" : "млн"}`;
  }
  if (scale === 1000 && n >= 1000 && n % 1000 === 0 && n < 1_000_000) {
    const k = n / 1000;
    if (Number.isInteger(k)) return `${k} ${en ? "k" : "тыс"}`;
    return String(n);
  }
  if (Number.isInteger(n)) return String(n);
  const rounded = Math.round(n * 10) / 10;
  const raw = String(rounded);
  return en ? raw : raw.replace(".", ",");
}

/** Слова-единицы, при которых пропись переводим в цифры. Без единицы «два» не трогаем. */
const UNIT_WORDS = new Set([
  ...PERCENT_WORDS,
  "млн",
  "миллион",
  "миллиона",
  "миллиону",
  "миллионом",
  "миллионов",
  "million",
  "millions",
  "тыс",
  "тыс.",
  "тысяча",
  "тысячи",
  "тысячу",
  "тысяч",
  "thousand",
  "thousands",
  "k",
  "к",
  "лет",
  "год",
  "года",
  "году",
  "годы",
  "годом",
  "year",
  "years",
  "yr",
  "yrs",
  "месяц",
  "месяца",
  "месяце",
  "месяцу",
  "месяцев",
  "мес",
  "мес.",
  "month",
  "months",
  "неделя",
  "недели",
  "неделю",
  "недель",
  "нед",
  "нед.",
  "week",
  "weeks",
  "день",
  "дня",
  "дней",
  "day",
  "days",
  "час",
  "часа",
  "часов",
  "hour",
  "hours",
  "hr",
  "hrs",
  "минута",
  "минуты",
  "минуту",
  "минуте",
  "минут",
  "мин",
  "мин.",
  "minute",
  "minutes",
  "min",
  "mins",
  "секунда",
  "секунды",
  "секунду",
  "секунде",
  "секунд",
  "сек",
  "сек.",
  "second",
  "seconds",
  "sec",
  "secs",
  "рубль",
  "рубля",
  "рублей",
  "руб",
  "руб.",
  "подписчик",
  "подписчика",
  "подписчиков",
  "follower",
  "followers",
  "раз",
  "раза",
  "time",
  "times",
  "просмотр",
  "просмотра",
  "просмотров",
  "view",
  "views",
  "x",
  "×",
  "%",
  "₽",
  "$",
  "€",
  "£",
]);

/** "twenty-five" - два числа через дефис; "роликов-миллионников" не разбиваем. */
function expandHyphenNumber(word: string): Piece[] | null {
  if (!word.includes("-")) return null;
  const bits = word.split("-");
  if (bits.length < 2 || bits.some((b) => !b || !(lookup(b) || HALF[b.toLowerCase()] !== undefined))) {
    return null;
  }
  const out: Piece[] = [];
  bits.forEach((b, i) => {
    if (i) out.push({ word: false, value: "-" });
    out.push({ word: true, value: b });
  });
  return out;
}

function flattenFrom(items: Piece[], start: number): { flat: Piece[]; map: number[] } {
  const flat: Piece[] = [];
  const map: number[] = [];
  for (let i = start; i < items.length; i += 1) {
    const p = items[i]!;
    const exp = p.word ? expandHyphenNumber(p.value) : null;
    if (exp) {
      for (const e of exp) {
        flat.push(e);
        map.push(i - start + 1);
      }
    } else {
      flat.push(p);
      map.push(i - start + 1);
    }
  }
  return { flat, map };
}

type Parsed = { value: number; count: number; scale: number; scaleWord: string };

function parsePhrase(items: Piece[], start: number): Parsed | null {
  const { flat, map } = flattenFrom(items, start);
  let i = 0;
  const first = flat[i];
  if (!first?.word) return null;

  const half = HALF[first.value.toLowerCase()];
  if (half !== undefined) return { value: half, count: map[0] ?? 1, scale: 1, scaleWord: "" };

  let total = 0;
  let current = 0;
  let consumed = 0;
  let used = false;
  let lastScale = 1;
  let lastScaleWord = "";
  let sawOnesOrTens = false;
  let sawHundreds = false;

  while (i < flat.length) {
    const p = flat[i];
    if (!p) break;
    if (!p.word) {
      // hyphen or space inside "twenty-five" / "двадцать пять"
      if (/^[\s\u00A0\-]+$/.test(p.value) && consumed > 0) {
        i += 1;
        continue;
      }
      break;
    }
    if (/^\d/.test(p.value)) break;
    const ent = lookup(p.value);
    if (!ent) break;

    if (ent.kind === "hundreds") {
      if (sawHundreds || current >= 100) break;
      current += ent.value;
      sawHundreds = true;
    } else if (ent.kind === "tens") {
      if (sawOnesOrTens && current % 100 !== 0) break;
      current += ent.value;
      sawOnesOrTens = true;
    } else if (ent.kind === "ones") {
      if (sawOnesOrTens && current % 10 !== 0 && current % 100 < 20 && current % 100 !== 0) break;
      if (current % 10 !== 0 && current % 100 >= 20) break;
      // "одиннадцать" already complete; don't also accept trailing ones after teens
      if (current % 100 >= 10 && current % 100 <= 19) break;
      current += ent.value;
      sawOnesOrTens = true;
    } else {
      const mul = current === 0 ? 1 : current;
      total += mul * ent.value;
      if (ent.value >= lastScale) {
        lastScale = ent.value;
        lastScaleWord = p.value;
      }
      current = 0;
      sawOnesOrTens = false;
      sawHundreds = false;
    }
    used = true;
    consumed = map[i] ?? 0;
    i += 1;
  }

  if (!used) return null;
  const value = total + current;
  return { value, count: consumed, scale: lastScale, scaleWord: lastScaleWord };
}

/** Переводит числа-слова в цифры. Остальной текст не трогает. */
export function wordsToDigits(raw: string): string {
  const text = raw ?? "";
  if (!text) return "";
  const items = pieces(text);
  let out = "";
  let i = 0;
  while (i < items.length) {
    const parsed = parsePhrase(items, i);
    if (!parsed) {
      out += items[i]!.value;
      i += 1;
      continue;
    }
    let next = i + parsed.count;
    while (next < items.length && items[next] && !items[next]!.word && /^[\s\u00A0]+$/.test(items[next]!.value)) {
      next += 1;
    }
    const nextWord = items[next]?.word ? items[next]!.value.toLowerCase() : "";
    const nextNorm = nextWord.replace(/\.$/, "");
    const isPct = Boolean(nextWord) && PERCENT_WORDS.has(nextWord);
    const isUnit = Boolean(nextWord) && (UNIT_WORDS.has(nextWord) || UNIT_WORDS.has(nextNorm));
    const isScale = parsed.scale >= 1000;
    if (!isPct && !isUnit && !isScale) {
      for (const p of items.slice(i, i + parsed.count)) out += p.value;
      i += parsed.count;
      continue;
    }
    const digits = formatAmount(parsed.value, parsed.scale, parsed.scaleWord);
    if (isPct) {
      out += `${digits.replace(/ (млн|тыс|million|k)$/, "")}%`;
      i = next + 1;
      continue;
    }
    out += digits;
    i += parsed.count;
  }
  return out;
}

/** Единицы, которые в карточке стоят рядом с крупной цифрой. Длинные формы первыми. */
export const HOOK_STAT_UNITS =
  "%|процентов|процента|процент|percentages?|percents?|pct|" +
  "млн|миллионов|миллиона|миллион|millions?|" +
  "тыс\\.?|тысяч[аиу]?|thousand|thousands|k|к|" +
  "лет|года|году|годы|годом|год|years?|yrs?|" +
  "месяцев|месяца|месяц(?:ев|а|у|е)?|мес\\.?|months?|" +
  "недель|недели|неделю|неделя|нед\\.?|weeks?|" +
  "дней|дня|день|days?|" +
  "часов|часа|час|hours?|hrs?|" +
  "минут[уыеа]?|мин\\.?|minutes?|mins?|" +
  "секунд[уыеа]?|сек\\.?|seconds?|secs?|" +
  "рублей|рубля|руб\\.?|₽|\\$|€|£|" +
  "подписчиков|подписчика|подписчик|followers?|" +
  "просмотров|просмотра|просмотр|views?|" +
  "раз|times?|x|×";

const STAT_RE = new RegExp(
  `(\\d+(?:[ \\u00A0]?\\d{3})*(?:[.,]\\d+)?)(?:\\s*)(${HOOK_STAT_UNITS})(?![\\p{L}\\p{N}])`,
  "giu",
);

function glueOf(full: string, number: string, unit: string): string {
  const start = full.indexOf(number);
  const unitAt = full.lastIndexOf(unit);
  if (start < 0 || unitAt < start) return full.slice(number.length, Math.max(0, full.length - unit.length));
  return full.slice(start + number.length, unitAt);
}

/** Разбивает хук на обычный текст и пары «цифра + единица». */
export function splitHookStats(raw: string): HookStatPart[] {
  const text = raw ?? "";
  if (!text) return [];
  const parts: HookStatPart[] = [];
  let last = 0;
  const re = new RegExp(STAT_RE.source, "giu");
  for (const m of text.matchAll(re)) {
    const index = m.index ?? 0;
    if (index > last) parts.push({ kind: "text", value: text.slice(last, index) });
    const number = m[1] ?? "";
    const unit = m[2] ?? "";
    parts.push({ kind: "stat", number, unit, glue: glueOf(m[0] ?? "", number, unit) });
    last = index + (m[0]?.length ?? 0);
  }
  if (last < text.length) parts.push({ kind: "text", value: text.slice(last) });
  return parts.length ? parts : [{ kind: "text", value: text }];
}

/** Первая пара «число + единица» после перевода прописи в цифры. */
export function parseHookNumberUnit(raw: string): { number: string; unit: string } | null {
  const part = splitHookStats(wordsToDigits(raw)).find((p) => p.kind === "stat");
  return part && part.kind === "stat" ? { number: part.number, unit: part.unit } : null;
}

/** Текст хука для карточки: числа-слова уже цифрами. */
export function hookTextForCard(raw: string): string {
  return wordsToDigits(raw);
}
