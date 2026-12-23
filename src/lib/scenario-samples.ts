/**
 * «Сценарные ролики» по образцам (1.168, миграция 0057): образцы - рилсы из таблицы владельца
 * (колонка A листа «Лист1»), у каждого текст с первого кадра по абзацам и описание. По ним
 * пишутся тексты на подложку (ровно 3 абзаца) и описание. Здесь только чистые правила без сети.
 */
import { sanitizeDashes } from "./hook-text";
import { humanizeCaption, humanizeText } from "./humanize-text";

export const SCENARIO_SHEET_ID = "1-egANEEuFrE8rVhc6jDfOSoiodXa-o6lE1EmHNTcvx8";
export const SCENARIO_SHEET_NAME = "Лист1";
/** Меньше активных образцов с тремя абзацами - галочку «Сделать сценарные ролики» не показываем. */
export const SCENARIO_SAMPLES_MIN = 5;
/** Сколько образцов подставляем в генерацию. */
export const SCENARIO_SAMPLES_PICK_MIN = 5;
export const SCENARIO_SAMPLES_PICK_MAX = 8;
/** Таблица перечитывается раз в сутки. */
export const SCENARIO_SYNC_EVERY_MS = 24 * 60 * 60 * 1000;
/** Сколько раз пробуем собрать кадр и подпись, потом - «нужна проверка». */
export const SCENARIO_COLLECT_ATTEMPTS = 3;

export const SCENARIO_SAMPLE_STATUSES = ["pending", "active", "review", "inactive"] as const;
export type ScenarioSampleStatus = (typeof SCENARIO_SAMPLE_STATUSES)[number];

/** Лимиты абзацев на подложке (символы): шаблон 110-170/25-90/50-110, жёсткий максимум - max. */
export const SCENARIO_PARAGRAPH_LIMITS = [
  { min: 60, target: [110, 170], max: 175 },
  { min: 15, target: [25, 90], max: 90 },
  { min: 30, target: [50, 110], max: 110 },
] as const;
/** Весь текст на подложке: 3 абзаца через пустую строку. */
export const SCENARIO_TEXT_MAX = 420;
/** Описание: 1200-1900, ориентир 1500; жёсткие границы шире, чтобы не браковать почти готовое. */
export const SCENARIO_CAPTION_MIN = 900;
export const SCENARIO_CAPTION_HARD_MAX = 2200;
/** Совпадение с образцом в столько слов подряд - текст пишем заново. */
export const SCENARIO_COPY_RUN = 4;

export type ScenarioSample = {
  code: string;
  paragraphs: string[];
  caption: string;
  tags: string[];
  collectedAt?: string | null;
};

/** Код рилса из ссылки: instagram.com/reel/<код>/?... -> <код>. Не ссылка на рилс - null. */
export function reelCodeFromUrl(raw: string | null | undefined): string | null {
  const text = String(raw ?? "").trim();
  const m = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,40})/i.exec(
    text,
  );
  return m ? m[1]! : null;
}

export function reelUrl(code: string): string {
  return `https://www.instagram.com/reel/${code}/`;
}

/** Простой разбор CSV (кавычки, "" внутри, переносы в кавычках). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = String(text ?? "").replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Рилсы из колонки A по порядку, без повторов. Пустые строки и не-ссылки пропускаем. */
export function sheetReelCodes(csv: string): { code: string; url: string }[] {
  const seen = new Set<string>();
  const out: { code: string; url: string }[] = [];
  for (const row of parseCsv(csv)) {
    const code = reelCodeFromUrl(row[0]);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, url: reelUrl(code) });
  }
  return out;
}

/** Похоже ли тело ответа на CSV, а не на страницу входа. */
export function looksLikeCsv(contentType: string | null | undefined, body: string): boolean {
  if (/text\/html/i.test(contentType ?? "")) return false;
  return !/^\s*<(!doctype|html)/i.test(body);
}

const HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;

/** Описание без хэштегов и хэштеги отдельным списком. */
export function splitCaption(raw: string | null | undefined): {
  caption: string;
  hashtags: string[];
} {
  const text = String(raw ?? "").replace(/\r\n?/g, "\n");
  const hashtags = [...new Set(text.match(HASHTAG_RE) ?? [])].slice(0, 40);
  const caption = text
    .replace(HASHTAG_RE, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { caption, hashtags };
}

/** Темы образца по словам - для подбора близких образцов. */
export const SCENARIO_THEMES: Record<string, string[]> = {
  family: [
    "мам",
    "пап",
    "жена",
    "жене",
    "жену",
    "женой",
    "муж",
    "сестр",
    "брат",
    "родн",
    "свекр",
    "свекров",
    "тёщ",
    "тещ",
    "сын",
    "доч",
    "бабушк",
    "дед",
    "семь",
    "семей",
    "родител",
    "супруг",
    "ребён",
    "ребен",
    "дети",
    "детей",
    "детск",
  ],
  work: [
    "работ",
    "офис",
    "планёрк",
    "планерк",
    "коллег",
    "начальн",
    "директор",
    "сотрудник",
    "команд",
    "зарплат",
    "увол",
  ],
  business: [
    "бизнес",
    "партнёр",
    "партнер",
    "клиент",
    "ресторан",
    "зал",
    "аренд",
    "магазин",
    "выручк",
    "собственник",
    "компан",
    "кафе",
    "салон",
    "заказ",
  ],
  money: [
    "деньг",
    "рубл",
    "счёт",
    "счет",
    "долг",
    "сумм",
    "заплат",
    "оплат",
    "тысяч",
    "перевёл",
    "перевел",
    "перевела",
    "кредит",
    "наследств",
  ],
  friends: ["друг", "подруг", "товарищ", "сосед"],
  celebration: ["юбиле", "свадьб", "праздник", "тост", "рождени", "гост", "застол", "ужин", "обед"],
};

function lowerText(...parts: string[]): string {
  return parts.join(" ").toLowerCase().replace(/ё/g, "е");
}

/** Темы текста: слово начинается с основы из словаря (не «сказал» для «зал»). */
function themesOf(text: string): string[] {
  const tokens = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return Object.entries(SCENARIO_THEMES)
    .filter(([, stems]) =>
      stems.some((stem) => {
        const w = stem.replace(/ё/g, "е");
        return tokens.some((t) => t.startsWith(w));
      }),
    )
    .map(([theme]) => theme);
}

/** Теги образца: темы и формат (3 абзаца или заголовок). */
export function sampleTags(paragraphs: readonly string[], caption: string): string[] {
  const tags = themesOf(lowerText(...paragraphs, caption.slice(0, 600)));
  tags.push(
    paragraphs.length === 3
      ? "format:3p"
      : paragraphs.length === 1
        ? "format:title"
        : `format:${paragraphs.length}p`,
  );
  return tags;
}

/** Темы, о которых говорит контекст клиента (направление, распаковка). */
export function contextThemes(context: string): string[] {
  return themesOf(lowerText(context));
}

/** Образец годится для генерации: три абзаца и описание. */
export function usableSample(s: Pick<ScenarioSample, "paragraphs" | "caption">): boolean {
  return (
    s.paragraphs.length === 3 &&
    s.paragraphs.every((p) => p.trim()) &&
    s.caption.trim().length > 200
  );
}

/** Последнее слово абзаца 3 - обстановка-концовка (для разнообразия). */
function ending(s: ScenarioSample): string {
  const last = s.paragraphs[2] ?? "";
  return lowerText(last).split(/\s+/).slice(0, 3).join(" ");
}

/**
 * 5-8 образцов: ближе к темам клиента, не больше двух с одной концовкой, при равной
 * близости - свежие, недобор - лучшими из всей базы. random - для разнообразия.
 */
export function pickScenarioSamples(
  samples: readonly ScenarioSample[],
  context: string,
  count = 6,
  random: () => number = Math.random,
): ScenarioSample[] {
  const want = Math.max(SCENARIO_SAMPLES_PICK_MIN, Math.min(SCENARIO_SAMPLES_PICK_MAX, count));
  const themes = new Set(contextThemes(context));
  const pool = samples.filter(usableSample);
  const scored = pool
    .map((s) => ({
      s,
      score:
        s.tags.filter((t) => themes.has(t)).length * 10 +
        (s.collectedAt ? Date.parse(s.collectedAt) / 1e13 : 0) +
        random() * 3,
    }))
    .sort((a, b) => b.score - a.score);
  const picked: ScenarioSample[] = [];
  const endings = new Map<string, number>();
  for (const { s } of scored) {
    if (picked.length >= want) break;
    const key = ending(s);
    if ((endings.get(key) ?? 0) >= 2) continue;
    endings.set(key, (endings.get(key) ?? 0) + 1);
    picked.push(s);
  }
  for (const { s } of scored) {
    if (picked.length >= want) break;
    if (!picked.includes(s)) picked.push(s);
  }
  return picked;
}

/** Текст абзаца: короткие тире, без лишних пробелов. */
function cleanParagraph(raw: unknown): string {
  return humanizeText(sanitizeDashes(String(raw ?? "")))
    .replace(/\s+/g, " ")
    .trim();
}

/** Конец третьего абзаца: многоточие «…» или три точки «...». Санитайзер пишет три точки, оба вида допустимы. */
export const ELLIPSIS_END = /(?:\u2026|\.{3})$/u;

/** Длина абзаца: три точки в конце считаем как один знак, как «…» в шаблоне. */
function paragraphLength(p: string): number {
  return p.replace(/\.{3}$/u, "\u2026").length;
}

/** Абзацы от модели: чистка, не больше трёх, третий кончается тремя точками (допустимо и «…»). */
export function normalizeScenarioParagraphs(raw: unknown): string[] {
  const list = (Array.isArray(raw) ? raw : []).map(cleanParagraph).filter(Boolean).slice(0, 3);
  if (list.length === 3) {
    list[2] = list[2]!.replace(/[.!?…]*\.{2,}$|[.…]+$/u, "").trimEnd() + "...";
  }
  return list;
}

/**
 * Абзац длиннее лимита: отбрасываем предложения с конца, пока не влезет (первое остаётся всегда).
 * Один длинный абзац не повод заново писать весь текст; если не влезло - вернём как есть.
 */
export function fitParagraph(p: string, max: number): string {
  if (paragraphLength(p) <= max) return p;
  const tail = /\.{3}$|…$/u.test(p) ? "..." : "";
  const parts = p
    .replace(/(\.{3}|…)$/u, "")
    .split(/(?<=[.!?»])\s+/u)
    .filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const cand = (tail ? parts.join(" ").replace(/[.!?]+$/u, "") : parts.join(" ")) + tail;
    if (paragraphLength(cand) <= max) return cand;
  }
  return p;
}

/** Что не так с абзацами (пусто - всё хорошо). */
export function scenarioParagraphProblems(paragraphs: readonly string[]): string[] {
  const out: string[] = [];
  if (paragraphs.length !== 3) return ["count"];
  paragraphs.forEach((p, i) => {
    const lim = SCENARIO_PARAGRAPH_LIMITS[i]!;
    if (paragraphLength(p) < lim.min) out.push(`p${i + 1}_short`);
    if (paragraphLength(p) > lim.max) out.push(`p${i + 1}_long`);
  });
  if (!ELLIPSIS_END.test(paragraphs[2]!)) out.push("p3_ellipsis");
  if (paragraphs.some((p) => /[\u2013\u2014]/.test(p))) out.push("dash");
  if (paragraphs.some((p) => /#[\p{L}\p{N}_]/u.test(p))) out.push("hashtag");
  return out;
}

/** Описание: короткие тире, без хэштегов, переносы сохраняем. */
export function cleanScenarioCaption(raw: unknown): string {
  const text = humanizeCaption(sanitizeDashes(String(raw ?? "")));
  return splitCaption(text).caption.slice(0, SCENARIO_CAPTION_HARD_MAX);
}

export function scenarioCaptionProblems(caption: string): string[] {
  const out: string[] = [];
  if (caption.length < SCENARIO_CAPTION_MIN) out.push("caption_short");
  if (caption.length > SCENARIO_CAPTION_HARD_MAX) out.push("caption_long");
  const blocks = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"].filter((b) => caption.includes(b)).length;
  if (blocks < 5) out.push("caption_blocks");
  return out;
}

/** Слова для «ниша» и сторонних сервисов, которых не должно быть в тексте клиента. */
const BANNED = /(^|[^\p{L}])(ниш[аеиуы]|нишей|openai|chatgpt|gpt|google|гугл|zernio|нейросет)/iu;
export function hasBannedWords(text: string): boolean {
  return BANNED.test(text);
}

function words(text: string): string[] {
  return lowerText(text)
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** Все цепочки из n слов подряд. */
export function wordRuns(text: string, n = SCENARIO_COPY_RUN): Set<string> {
  const list = words(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= list.length; i += 1) out.add(list.slice(i, i + n).join(" "));
  return out;
}

/**
 * Служебные слова: цепочка, где значимых слов меньше трёх («и я понял, что», «а на следующий день»), -
 * не копия, а обычная речь и ходовой маркер времени. Иначе почти любой текст по шаблону совпадал бы
 * с образцами, а третий абзац («а на следующий день...») ломал бы всю генерацию.
 */
const FUNCTION_WORDS = new Set(
  "и а но я ты он она оно мы вы они мне меня мной тебе тебя ему его ей её ее нам нас им их что как в во на с со к ко по за из у о об не ни это этот эта же ли бы так то все всё при до для от когда мой моя моё мое мою мои уже ещё еще только вот там тут был была было были есть да нет или чтобы если".split(
    " ",
  ),
);

/** Ходовые слова времени и счёта: «весь день», «через неделю», «3 года» - обычная речь, не авторская находка. */
const COMMON_WORDS = new Set(
  "день дня дней днём недели неделю неделя недели месяц месяца год года лет раз два три утром вечером ночью потом через после следующий следующим следующее весь вся всю всех каждый каждую один одна одну тот та те этот".split(
    " ",
  ),
);

function meaningfulRun(run: string): boolean {
  return (
    run.split(" ").filter((w) => !FUNCTION_WORDS.has(w) && !COMMON_WORDS.has(w) && !/^\d+$/.test(w))
      .length >= 3
  );
}

/** Первая цепочка из n слов, совпавшая с образцами (не из одних служебных слов), или null. */
export function copiedRun(
  text: string,
  sampleRuns: ReadonlySet<string>,
  n = SCENARIO_COPY_RUN,
): string | null {
  for (const run of wordRuns(text, n)) if (sampleRuns.has(run) && meaningfulRun(run)) return run;
  return null;
}

/** Цепочки всех образцов (подложка + описание). */
export function samplesRuns(
  samples: readonly Pick<ScenarioSample, "paragraphs" | "caption">[],
  n = SCENARIO_COPY_RUN,
): Set<string> {
  const out = new Set<string>();
  for (const s of samples) {
    for (const run of wordRuns([...s.paragraphs, s.caption].join("\n"), n)) out.add(run);
  }
  return out;
}

/** 3 абзаца на подложке хранятся одной строкой через пустую строку. */
export function joinScenarioText(paragraphs: readonly string[]): string {
  return paragraphs
    .map((p) => p.trim())
    .filter(Boolean)
    .join("\n\n");
}

export function splitScenarioText(text: string | null | undefined): string[] {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Абзацы сценарного текста на кадре - одна логика для превью 9:16 и сборки.
 * Есть пустые строки - режем по ним; иначе по одиночным переносам; сплошной текст - по предложениям.
 * Не больше max абзацев: лишние склеиваются в последний.
 */
export function scenarioScreenParagraphs(text: string | null | undefined, max = 3): string[] {
  const clean = String(text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!clean) return [];
  let parts = splitScenarioText(clean);
  if (parts.length < 2 && clean.includes("\n")) {
    parts = clean.split("\n").map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  }
  if (parts.length < 2) {
    const flat = clean.replace(/\s+/g, " ");
    const sentences =
      flat.match(/[.!?…]*[^.!?…]+(?:(?:[.!?…]+[»"'”’)\]]*)+|$)/g)?.map((x) => x.trim()).filter(Boolean) ?? [flat];
    if (sentences.length >= 2) {
      const n = Math.min(max, sentences.length);
      const size = Math.ceil(sentences.length / n);
      parts = [];
      for (let i = 0; i < sentences.length; i += size) parts.push(sentences.slice(i, i + size).join(" "));
    } else parts = [flat];
  }
  if (parts.length > max) parts = [...parts.slice(0, max - 1), parts.slice(max - 1).join(" ")];
  return parts;
}

/** Текст сценарной заготовки: абзацы через пустую строку, короткие тире, в пределах лимита. */
export function cleanScenarioText(raw: string | null | undefined): string {
  return joinScenarioText(
    splitScenarioText(humanizeText(sanitizeDashes(String(raw ?? "")))),
  ).slice(0, SCENARIO_TEXT_MAX);
}

/** Строка образца из базы. */
export type ScenarioSampleRow = {
  reel_code: string;
  paragraphs: string[] | null;
  caption: string | null;
  tags: string[] | null;
  status: string;
  collected_at: string | null;
};

export function sampleFromRow(row: ScenarioSampleRow): ScenarioSample {
  return {
    code: row.reel_code,
    paragraphs: (row.paragraphs ?? []).map(String),
    caption: row.caption ?? "",
    tags: (row.tags ?? []).map(String),
    collectedAt: row.collected_at,
  };
}

/** Итог сбора одного рилса: активен или «нужна проверка». */
export function collectedStatus(
  paragraphs: readonly string[],
  caption: string,
): ScenarioSampleStatus {
  return paragraphs.length > 0 && caption.trim().length > 0 ? "active" : "review";
}

/** Решение по строкам таблицы: что добавить, что вернуть, что выключить. */
export function planSheetSync(
  sheet: readonly { code: string; url: string }[],
  existing: readonly { reel_code: string; status: string; paragraphs?: string[] | null }[],
): {
  add: { code: string; url: string }[];
  reactivate: { code: string; status: ScenarioSampleStatus }[];
  deactivate: string[];
} {
  const inSheet = new Set(sheet.map((s) => s.code));
  const byCode = new Map(existing.map((e) => [e.reel_code, e]));
  const add = sheet.filter((s) => !byCode.has(s.code));
  const reactivate = sheet
    .map((s) => byCode.get(s.code))
    .filter((e): e is NonNullable<typeof e> => Boolean(e) && e!.status === "inactive")
    .map((e) => ({
      code: e.reel_code,
      status: ((e.paragraphs?.length ?? 0) > 0 ? "active" : "pending") as ScenarioSampleStatus,
    }));
  const deactivate = existing
    .filter((e) => !inSheet.has(e.reel_code) && e.status !== "inactive")
    .map((e) => e.reel_code);
  return { add, reactivate, deactivate };
}
