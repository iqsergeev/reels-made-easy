/**
 * Карусели «с продолжением» (1.487): код или длинная мысль, которые перетекают со слайда на слайд.
 * Здесь только чистая логика - разбиение на слайды детерминированное и не зависит от браузера:
 * ширину текста считаем по таблице ширин символов (а не по canvas), поэтому число слайдов
 * одинаковое на телефоне, на компьютере и в тестах. Рисует carousel-flow-render.ts.
 */
import { sanitizeDashes } from "./hook-text";

export type FlowMode = "code" | "text";
export type FlowStyleId = "paper" | "terminal" | "lagoon";
export const FLOW_MODES: readonly FlowMode[] = ["code", "text"];
export const FLOW_STYLES: readonly FlowStyleId[] = ["paper", "terminal", "lagoon"];
export const FLOW_STYLE_LABELS: Record<FlowStyleId, string> = {
  paper: "Бумага",
  terminal: "Ночной редактор",
  lagoon: "Лагуна",
};
export const FLOW_MODE_LABELS: Record<FlowMode, string> = {
  code: "Код по слайдам",
  text: "Текст с продолжением",
};

/** Что хранится в карусели (CarouselDoc.flow). Слайды из этого считаются заново при каждом показе. */
export type FlowSpec = {
  mode: FlowMode;
  style: FlowStyleId;
  /** Заголовок обложки. */
  title: string;
  /** Подзаголовок обложки. */
  subtitle: string;
  /** Код или длинный текст, который раскладываем по слайдам. В тексте *слово* - акцент. */
  body: string;
  /** Подпись языка в окне редактора: js, py, sql... */
  lang: string;
  /** Имя файла во вкладке окна редактора. */
  file: string;
  /** Вывод на последнем слайде. */
  outro: string;
  /** Кнопка на последнем слайде, пусто - без кнопки. */
  cta: string;
  /** Сколько слайдов с телом хотим (без обложки и финала). Алгоритм подбирает кегль под это число. */
  pages: number;
};

export const FLOW_PAGES_MIN = 1;
export const FLOW_PAGES_MAX = 8;
export const FLOW_BODY_MAX = 4000;
export const FLOW_CODE_LINES_MAX = 140;

export type Palette = {
  bg: string;
  bg2: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  /** Окно редактора. */
  win: string;
  winBar: string;
  winBorder: string;
  gutter: string;
  code: Record<TokenKind, string>;
  /** Тело текста - с засечками или без. */
  serif: boolean;
};

export type TokenKind = "plain" | "kw" | "str" | "com" | "num" | "fn" | "punct";

/** Три оформления. Без фиолетового и жёлтого. */
export const FLOW_PALETTES: Record<FlowStyleId, Palette> = {
  paper: {
    bg: "#f3efe6",
    bg2: "#ebe5d8",
    text: "#17181c",
    muted: "#6e6a61",
    accent: "#d9532b",
    accentText: "#ffffff",
    win: "#fffdf8",
    winBar: "#f1ebdf",
    winBorder: "#ddd4c3",
    gutter: "#b3a993",
    code: {
      plain: "#1f2328",
      kw: "#c2410c",
      str: "#15803d",
      com: "#8c8578",
      num: "#0369a1",
      fn: "#1d4ed8",
      punct: "#55524b",
    },
    serif: true,
  },
  terminal: {
    bg: "#0b0e13",
    bg2: "#121821",
    text: "#e6edf3",
    muted: "#8b98a5",
    accent: "#4ade80",
    accentText: "#0b0e13",
    win: "#0f141b",
    winBar: "#161d27",
    winBorder: "#243040",
    gutter: "#3f4c5c",
    code: {
      plain: "#e6edf3",
      kw: "#f87171",
      str: "#86efac",
      com: "#6b7785",
      num: "#7dd3fc",
      fn: "#93c5fd",
      punct: "#9aa7b4",
    },
    serif: false,
  },
  lagoon: {
    bg: "#0d3b42",
    bg2: "#0a2a30",
    text: "#f1f5f4",
    muted: "#a7c4c2",
    accent: "#ff8a65",
    accentText: "#0a2a30",
    win: "#082127",
    winBar: "#0c2d34",
    winBorder: "#1d5560",
    gutter: "#3f6f73",
    code: {
      plain: "#e8f1f0",
      kw: "#ff8a65",
      str: "#a7f3d0",
      com: "#6f9a9a",
      num: "#7dd3fc",
      fn: "#5eead4",
      punct: "#9cc0bd",
    },
    serif: false,
  },
};

// ---------- Ширина текста без браузера ----------

export type FontKind = "sans" | "serif" | "mono";
const WIDE = new Set([..."шщжмюыфШЩЖМЮЫФmwMW@%"]);
const NARROW = new Set([..."iljtfrI.,:;!'|()[]{}\"«»"]);
/** Средние ширины классов символов в em, с запасом на жирное начертание (замерены на Inter и Georgia). */
const EM: Record<
  "sans" | "serif",
  { sp: number; wide: number; nar: number; dig: number; up: number; low: number; oth: number }
> = {
  sans: { sp: 0.26, wide: 0.92, nar: 0.38, dig: 0.63, up: 0.72, low: 0.6, oth: 0.48 },
  serif: { sp: 0.25, wide: 0.88, nar: 0.35, dig: 0.52, up: 0.7, low: 0.53, oth: 0.38 },
};
/** Ширина строки в px для кегля size. Не зависит от браузера, поэтому разбиение везде одинаковое. */
export function textWidth(s: string, size: number, kind: FontKind = "sans"): number {
  if (kind === "mono") return [...s].length * 0.6 * size;
  const t = EM[kind];
  let em = 0;
  for (const ch of s) {
    if (ch === " " || ch === "\u00a0") em += t.sp;
    else if (WIDE.has(ch)) em += t.wide;
    else if (NARROW.has(ch)) em += t.nar;
    else if (/[0-9]/.test(ch)) em += t.dig;
    else if (/[A-ZА-ЯЁ]/.test(ch)) em += t.up;
    else if (/[a-zа-яё]/.test(ch)) em += t.low;
    else em += t.oth;
  }
  return em * size;
}

// ---------- Текст: слова, неразрывные связки, перенос ----------

export type Word = { text: string; em: boolean };
export type TextLine = { words: Word[]; /** После строки конец абзаца. */ paraEnd: boolean };

/** Короткие слова, которые не оставляем в конце строки: приклеиваем к следующему. */
const HANGING = new Set(
  "в во к ко с со у о об обо от ото до за из изо на по не ни и а но да же ли бы что как для при про без над под над перед через или то это мы вы я ты он она их его её".split(
    " ",
  ),
);
export function isHanging(word: string): boolean {
  const w = word.replace(/[*«"(]/g, "").toLowerCase();
  if (!w) return false;
  if (/^\d+([.,]\d+)?$/.test(w)) return true;
  return HANGING.has(w) || (/^[а-яё]{1,2}$/.test(w) && w !== "ок");
}

type Unit = Word[];

/** Абзац -> неразрывные блоки: висячий предлог едет со следующим словом, тире - с предыдущим. */
export function toUnits(paragraph: string): Unit[] {
  const raw = paragraph.split(/\s+/).filter(Boolean);
  const words: Word[] = [];
  let em = false;
  for (let t of raw) {
    let thisEm = em;
    if (t.startsWith("*")) {
      thisEm = true;
      em = true;
      t = t.slice(1);
    }
    if (t.endsWith("*") || /\*[.,:;!?»)]*$/.test(t)) {
      t = t.replace(/\*([.,:;!?»)]*)$/, "$1");
      em = false;
    }
    t = t.replace(/\*/g, "");
    if (t) words.push({ text: t, em: thisEm });
  }
  const units: Unit[] = [];
  let pending: Word[] = [];
  for (const w of words) {
    if (w.text === "-" && units.length && !pending.length) {
      units[units.length - 1]!.push(w);
      continue;
    }
    pending.push(w);
    if (!isHanging(w.text)) {
      units.push(pending);
      pending = [];
    }
  }
  if (pending.length) {
    if (units.length) units[units.length - 1]!.push(...pending);
    else units.push(pending);
  }
  return units;
}

const unitText = (u: Unit) => u.map((w) => w.text).join(" ");

/** Перенос абзацев по ширине. Блок шире строки режем по словам - чтобы ничего не вылезло за край. */
export function wrapText(text: string, size: number, maxW: number, kind: FontKind): TextLine[] {
  const lines: TextLine[] = [];
  const paras = text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const para of paras) {
    let cur: Word[] = [];
    const flush = () => {
      if (cur.length) lines.push({ words: cur, paraEnd: false });
      cur = [];
    };
    for (const unit of toUnits(para)) {
      const pieces: Unit[] =
        textWidth(unitText(unit), size, kind) <= maxW ? [unit] : unit.map((w) => [w]);
      for (const piece of pieces) {
        const next = [...cur, ...piece];
        if (!cur.length || textWidth(unitText(next), size, kind) <= maxW) cur = next;
        else {
          flush();
          cur = [...piece];
        }
      }
    }
    flush();
    if (lines.length) lines[lines.length - 1]!.paraEnd = true;
  }
  return lines;
}

/** Делим n строк на k страниц как можно ровнее: ритм одинаковый на всех слайдах. */
export function balance(n: number, k: number): number[] {
  const base = Math.floor(n / k);
  const extra = n % k;
  return Array.from({ length: k }, (_, i) => base + (i < extra ? 1 : 0));
}

export type TextPage = {
  kind: "text";
  lines: TextLine[];
  /** Страница начинается с середины предложения - ставим «…» в начале. */
  contFromPrev: boolean;
  /** Мысль обрывается на этой странице - ставим «→ дальше». */
  contToNext: boolean;
};
export type CodeRow = {
  /** Номер строки исходника, у продолжения переноса - null. */ num: number | null;
  text: string;
};
export type CodePage = {
  kind: "code";
  rows: CodeRow[];
  /** Первая строка следующей страницы: рисуем её срезанной по низу окна, на следующем слайде она целиком. */
  peek: CodeRow | null;
  /** Последняя строка прошлой страницы - бледно сверху, чтобы глаз сразу нашёл стык. */
  ghost: CodeRow | null;
};
export type FlowPage = TextPage | CodePage;
export type FlowLayout = {
  pages: FlowPage[];
  /** Кегль тела, один на все слайды. */
  size: number;
  lineHeight: number;
  /** Сколько символов влезает в строку кода (для mono). */
  cols: number;
  /** Не влезло даже на максимум слайдов мелким кеглем - хвост обрезан. */
  truncated: boolean;
};

/** Геометрия тела слайда 1080x1350 - одна и для разбиения, и для рисования. */
export const FLOW_GEOM = {
  W: 1080,
  H: 1350,
  pad: 88,
  textTop: 230,
  textBottom: 1350 - 200,
  /** Окно редактора. */
  winTop: 200,
  winBottom: 1350 - 170,
  winBar: 64,
  winPadX: 28,
  winPadY: 26,
  gutterCols: 3,
};

export const TEXT_SIZES = [72, 66, 60, 56, 52, 48, 44, 40];
export const CODE_SIZES = [38, 36, 34, 31, 28, 26, 24];
export const lineHeightFor = (size: number, mode: FlowMode) =>
  Math.round((size * (mode === "code" ? 1.5 : 1.36)) / 2) * 2;

function endsSentence(line: TextLine | undefined): boolean {
  const last = line?.words[line.words.length - 1]?.text ?? "";
  return /[.!?…»"]$/.test(last);
}

/** Пауза между абзацами - половина строки. */
export const paraGap = (lh: number) => Math.round(lh * 0.5);

/** Высота страницы: строки плюс паузы после абзацев (кроме паузы после последней строки). */
export function pageHeight(lines: TextLine[], lh: number): number {
  return lines.reduce(
    (h, l, i) => h + lh + (l.paraEnd && i < lines.length - 1 ? paraGap(lh) : 0),
    0,
  );
}

export function layoutText(body: string, wantPages: number, serif: boolean): FlowLayout {
  const g = FLOW_GEOM;
  const maxW = g.W - g.pad * 2;
  const avail = g.textBottom - g.textTop;
  const kind: FontKind = serif ? "serif" : "sans";
  const want = clampPages(wantPages);
  let best: { size: number; lines: TextLine[]; perPage: number } | null = null;
  for (const size of TEXT_SIZES) {
    const lh = lineHeightFor(size, "text");
    const perPage = Math.floor(avail / lh);
    const lines = wrapText(body, size, maxW, kind);
    best = { size, lines, perPage };
    if (Math.ceil(pageHeight(lines, lh) / (perPage * lh)) <= want) break;
  }
  const { size, perPage } = best!;
  const lh = lineHeightFor(size, "text");
  let lines = best!.lines;
  let truncated = false;
  const cap = perPage * FLOW_PAGES_MAX;
  if (lines.length > cap) {
    lines = lines.slice(0, cap);
    truncated = true;
  }
  // Сначала ровно по числу строк, потом лишнее (из-за пауз между абзацами) переносим на следующую страницу.
  const k = Math.max(1, Math.ceil(pageHeight(lines, lh) / (perPage * lh)));
  const chunks: TextLine[][] = [];
  let at = 0;
  for (const c of balance(lines.length, k)) {
    chunks.push(lines.slice(at, at + c));
    at += c;
  }
  for (let p = 0; p < chunks.length; p++) {
    while (chunks[p]!.length > 1 && pageHeight(chunks[p]!, lh) > avail) {
      const moved = chunks[p]!.pop()!;
      if (p + 1 >= chunks.length) chunks.push([]);
      chunks[p + 1]!.unshift(moved);
    }
  }
  if (chunks.length > FLOW_PAGES_MAX) {
    chunks.length = FLOW_PAGES_MAX;
    truncated = true;
  }
  // Последняя страница из одной строки выглядит как ошибка - забираем строку с прошлой.
  const last = chunks[chunks.length - 1]!;
  const prevChunk = chunks[chunks.length - 2];
  if (prevChunk && last.length === 1 && prevChunk.length > 2) last.unshift(prevChunk.pop()!);
  const pages: TextPage[] = [];
  for (const chunk of chunks.filter((c) => c.length)) {
    const prev = pages[pages.length - 1];
    const prevLast = prev?.lines[prev.lines.length - 1];
    const cont = Boolean(prev) && !endsSentence(prevLast);
    if (prev) prev.contToNext = cont;
    pages.push({ kind: "text", lines: chunk, contFromPrev: cont, contToNext: false });
  }
  return { pages, size, lineHeight: lh, cols: 0, truncated };
}

// ---------- Код ----------

/** Табы в пробелы, без хвостовых пробелов и пустых строк по краям, длинное тире - в короткое. */
export function normalizeCode(code: string): string[] {
  const lines = sanitizeCodeDashes(code)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\t/g, "  ").replace(/\s+$/, ""));
  while (lines.length && !lines[0]!.trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  return lines.slice(0, FLOW_CODE_LINES_MAX);
}

/** В коде пробелы значимы: меняем только сами символы длинного и среднего тире. */
export function sanitizeCodeDashes(s: string): string {
  return (s ?? "").replace(/[\u2014\u2013]/g, "-");
}

/** Длинную строку кода переносим по пробелу или знаку, продолжение - с отступом и без номера. */
export function wrapCodeLine(line: string, num: number, cols: number): CodeRow[] {
  if (line.length <= cols) return [{ num, text: line }];
  const indent = (line.match(/^\s*/)?.[0] ?? "").slice(0, Math.max(0, cols - 12)) + "  ";
  const rows: CodeRow[] = [];
  let rest = line;
  let first = true;
  while (rest.length) {
    const room = first ? cols : cols - indent.length;
    if (rest.length <= room) {
      rows.push({ num: first ? num : null, text: first ? rest : indent + rest });
      break;
    }
    let cut = -1;
    for (let i = room; i > room * 0.5; i--) {
      if (/[\s,;(+=&|]/.test(rest[i - 1]!)) {
        cut = i;
        break;
      }
    }
    if (cut < 0) cut = room;
    const head = rest.slice(0, cut).replace(/\s+$/, "");
    rows.push({ num: first ? num : null, text: first ? head : indent + head });
    rest = rest.slice(cut).replace(/^\s+/, "");
    first = false;
  }
  return rows;
}

export function layoutCode(body: string, wantPages: number): FlowLayout {
  const g = FLOW_GEOM;
  const want = clampPages(wantPages);
  const src = normalizeCode(body);
  const innerW = g.W - g.pad * 2 - g.winPadX * 2;
  const innerH = g.winBottom - g.winTop - g.winBar - g.winPadY * 2;
  let pick: { size: number; cols: number; rows: CodeRow[]; perPage: number } | null = null;
  for (const size of CODE_SIZES) {
    const charW = 0.6 * size;
    const cols = Math.floor(innerW / charW) - (g.gutterCols + 1);
    const lh = lineHeightFor(size, "code");
    // Последний ряд окна - срезанная строка следующего слайда.
    const perPage = Math.floor(innerH / lh) - 1;
    const rows = src.flatMap((l, i) => wrapCodeLine(l, i + 1, cols));
    pick = { size, cols, rows, perPage };
    // Крупный кегль берём, только если переносов мало: код с кучей переносов читается хуже мелкого.
    const wrapped = rows.length - src.length;
    if (Math.ceil(rows.length / perPage) <= want && wrapped <= Math.max(1, src.length * 0.08))
      break;
  }
  const { size, cols, perPage } = pick!;
  let rows = pick!.rows;
  let truncated = false;
  if (rows.length > perPage * FLOW_PAGES_MAX) {
    rows = rows.slice(0, perPage * FLOW_PAGES_MAX);
    truncated = true;
  }
  const k = Math.max(1, Math.ceil(rows.length / perPage));
  const counts = balance(rows.length, k);
  // Границы страниц: не начинаем слайд с пустой строки - сдвигаем её в конец прошлого.
  const starts: number[] = [];
  let at = 0;
  for (const c of counts) {
    starts.push(at);
    at += c;
  }
  for (let p = 1; p < starts.length; p++) {
    let s = starts[p]!;
    while (s < rows.length && !rows[s]!.text.trim() && s - starts[p - 1]! < perPage) s++;
    starts[p] = s;
  }
  const pages: CodePage[] = [];
  for (let p = 0; p < starts.length; p++) {
    const from = starts[p]!;
    const to = p + 1 < starts.length ? starts[p + 1]! : rows.length;
    if (to <= from) continue;
    pages.push({ kind: "code", rows: rows.slice(from, to), peek: null, ghost: null });
  }
  for (let p = 0; p < pages.length; p++) {
    const next = pages[p + 1];
    const prev = pages[p - 1];
    pages[p]!.peek = next ? next.rows[0]! : null;
    pages[p]!.ghost = prev ? prev.rows[prev.rows.length - 1]! : null;
  }
  return { pages, size, lineHeight: lineHeightFor(size, "code"), cols, truncated };
}

function clampPages(n: number): number {
  return Math.min(FLOW_PAGES_MAX, Math.max(FLOW_PAGES_MIN, Math.round(n) || 3));
}

export function layoutFlow(spec: FlowSpec): FlowLayout {
  return spec.mode === "code"
    ? layoutCode(spec.body, spec.pages)
    : layoutText(spec.body, spec.pages, FLOW_PALETTES[spec.style].serif);
}

// ---------- Подсветка кода ----------

const KEYWORDS = new Set(
  (
    "const let var function return if else for while do switch case break continue new class extends import from export default async await try catch finally throw typeof instanceof in of null undefined true false this " +
    "def lambda elif pass None True False and or not is with as yield print self " +
    "select from where join on group by order limit insert into values update set delete create table and or not null as"
  ).split(" "),
);

export type Token = { text: string; kind: TokenKind };

/** Простая детерминированная подсветка одной строки: комментарии, строки, числа, ключевые слова, вызовы. */
export function highlight(line: string, lang = ""): Token[] {
  const out: Token[] = [];
  const hashComments =
    /^(py|python|sh|bash|yaml|yml|rb|ruby)$/i.test(lang) ||
    (!/^(js|ts|tsx|jsx|css|sql)$/i.test(lang) && /^\s*#/.test(line));
  let i = 0;
  const push = (text: string, kind: TokenKind) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  while (i < line.length) {
    const rest = line.slice(i);
    if (
      rest.startsWith("//") ||
      (rest.startsWith("--") && /^sql$/i.test(lang)) ||
      (hashComments && rest.startsWith("#"))
    ) {
      push(rest, "com");
      break;
    }
    const ch = line[i]!;
    if (ch === '"' || ch === "'" || ch === "\u0060") {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === "\\" ? 2 : 1;
      push(line.slice(i, Math.min(line.length, j + 1)), "str");
      i = j + 1;
      continue;
    }
    const num = rest.match(/^\d+(\.\d+)?/);
    if (num && !/[\wа-яё]/i.test(line[i - 1] ?? "")) {
      push(num[0], "num");
      i += num[0].length;
      continue;
    }
    const word = rest.match(/^[A-Za-z_$а-яёА-ЯЁ][\wа-яёА-ЯЁ$]*/);
    if (word) {
      const w = word[0];
      const after = line.slice(i + w.length);
      push(w, KEYWORDS.has(w) ? "kw" : /^\s*\(/.test(after) ? "fn" : "plain");
      i += w.length;
      continue;
    }
    push(ch, /\s/.test(ch) ? "plain" : "punct");
    i++;
  }
  return out;
}

// ---------- Нормализация хранимого ----------

const clip = (s: unknown, max: number) =>
  sanitizeDashes(typeof s === "string" ? s : "")
    .trim()
    .slice(0, max);

export function normalizeFlow(raw: unknown): FlowSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const mode: FlowMode =
    r["mode"] === "code" ? "code" : r["mode"] === "text" ? "text" : ("" as FlowMode);
  if (!mode) return null;
  const bodyRaw = typeof r["body"] === "string" ? r["body"] : "";
  const body =
    mode === "code"
      ? normalizeCode(bodyRaw).join("\n").slice(0, FLOW_BODY_MAX)
      : clip(bodyRaw.replace(/[ \t]+\n/g, "\n"), FLOW_BODY_MAX);
  if (!body.trim()) return null;
  return {
    mode,
    style: FLOW_STYLES.includes(r["style"] as FlowStyleId)
      ? (r["style"] as FlowStyleId)
      : mode === "code"
        ? "terminal"
        : "paper",
    title: clip(r["title"], 140),
    subtitle: clip(r["subtitle"], 200),
    body,
    lang: clip(r["lang"], 12)
      .replace(/[^\w+#.-]/g, "")
      .toLowerCase(),
    file: clip(r["file"], 40).replace(/[\s/\\]+/g, "-"),
    outro: clip(r["outro"], 220),
    cta: clip(r["cta"], 40),
    pages: clampPages(typeof r["pages"] === "number" ? r["pages"] : 3),
  };
}
