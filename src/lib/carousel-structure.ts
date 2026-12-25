/**
 * Структура карусели xReels: роли слайдов (хук, акцентный второй, тело, призыв),
 * чередование ритма (текст / цифра / визуальный акцент) и макеты слайдов.
 * Чистые функции без сети - используются планом карусели, чатом OKI и обоими рендерами.
 */
import { sanitizeDashes } from "./hook-text";

export const SLIDE_LAYOUTS = ["hook", "accent", "text", "number", "stats", "compare", "checklist", "cta"] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export type SlideStat = { label: string; value: string };
export type SlideCompare = { leftLabel: string; left: string; rightLabel: string; right: string };

/** Дополнительные поля макета слайда (все опциональны, старые карусели рисуются как раньше). */
export type SlideLayoutFields = {
  layout?: SlideLayout | undefined;
  /** Крупная цифра для цифрового слайда, например «3x» или «40%». */
  bigNum?: string | undefined;
  /** Строки статистики: подпись + значение. */
  stats?: SlideStat[] | undefined;
  /** Пункты чек-листа или списка. */
  items?: string[] | undefined;
  /** Две колонки сравнения (до/после, обычно/лучше). */
  compare?: SlideCompare | undefined;
};

export function isSlideLayout(v: unknown): v is SlideLayout {
  return typeof v === "string" && (SLIDE_LAYOUTS as readonly string[]).includes(v);
}

const clean = (s: unknown, max: number) => sanitizeDashes(typeof s === "string" ? s : "").replace(/\s+/g, " ").trim().slice(0, max);

/** Читает поля макета из сырого объекта, отбрасывая мусор. */
export function readLayoutFields(raw: unknown): SlideLayoutFields {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: SlideLayoutFields = {};
  if (isSlideLayout(r["layout"])) out.layout = r["layout"];
  const bigNum = clean(r["bigNum"], 12);
  if (bigNum) out.bigNum = bigNum;
  if (Array.isArray(r["stats"])) {
    const stats = r["stats"]
      .map((x) => {
        const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
        return { label: clean(o["label"], 60), value: clean(o["value"], 16) };
      })
      .filter((x) => x.label && x.value)
      .slice(0, 4);
    if (stats.length >= 2) out.stats = stats;
  }
  if (Array.isArray(r["items"])) {
    const items = r["items"].map((x) => clean(x, 90)).filter(Boolean).slice(0, 5);
    if (items.length >= 2) out.items = items;
  }
  const c = r["compare"];
  if (c && typeof c === "object") {
    const o = c as Record<string, unknown>;
    const cmp = {
      leftLabel: clean(o["leftLabel"], 24),
      left: clean(o["left"], 120),
      rightLabel: clean(o["rightLabel"], 24),
      right: clean(o["right"], 120),
    };
    if (cmp.left && cmp.right) out.compare = cmp;
  }
  return out;
}

/** Копирует только заданные поля макета (для spread в нормализованный слайд). */
export function pickLayoutFields(f: SlideLayoutFields): SlideLayoutFields {
  const out: SlideLayoutFields = {};
  if (f.layout) out.layout = f.layout;
  if (f.bigNum) out.bigNum = f.bigNum;
  if (f.stats) out.stats = f.stats;
  if (f.items) out.items = f.items;
  if (f.compare) out.compare = f.compare;
  return out;
}

type TextSlide = { title: string; subtitle: string } & SlideLayoutFields;

const BULLET_RE = /^(?:[-•*✓✔]|\d{1,2}[.)])\s+(.+)$/;
const NUM_RE = /(?:^|[\s(«"])([+\-]?\d{1,4}(?:[.,]\d+)?\s?(?:%|x|х|×|к|тыс\.?|млн\.?)?)(?=$|[\s).,!?:;»"])/i;
const COMPARE_RE = /(^|\n)\s*(до|после|было|стало|обычно|лучше|раньше|теперь|before|after)\s*[:\-]/i;

function bulletItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .map((l) => BULLET_RE.exec(l)?.[1]?.trim() ?? "")
    .filter(Boolean);
}

function compareFromText(text: string): SlideCompare | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const left = lines.find((l) => /^(до|было|обычно|раньше|before)\s*[:\-]/i.test(l));
  const right = lines.find((l) => /^(после|стало|лучше|теперь|after)\s*[:\-]/i.test(l));
  if (!left || !right) return null;
  const split = (l: string) => {
    const m = /^([^:\-]+)[:\-]\s*(.+)$/.exec(l);
    return m ? { label: m[1]!.trim(), text: m[2]!.trim() } : null;
  };
  const a = split(left);
  const b = split(right);
  if (!a || !b) return null;
  return { leftLabel: a.label.slice(0, 24), left: a.text.slice(0, 120), rightLabel: b.label.slice(0, 24), right: b.text.slice(0, 120) };
}

function stripCompareLines(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((l) => !/^\s*(до|после|было|стало|обычно|лучше|раньше|теперь|before|after)\s*[:\-]/i.test(l))
    .join("\n")
    .trim();
}

/** Цифра, которая уже есть в тексте слайда (ничего не придумываем). */
export function findSlideNumber(s: Pick<TextSlide, "title" | "subtitle" | "bigNum">): string {
  if (s.bigNum) return s.bigNum;
  for (const t of [s.title, s.subtitle]) {
    const m = NUM_RE.exec(t ?? "");
    if (m?.[1]) return m[1].replace(/\s+/g, "");
  }
  return "";
}

function inferBodyLayout(s: TextSlide): SlideLayout {
  if (s.layout && s.layout !== "hook" && s.layout !== "cta") return s.layout;
  if (s.compare || COMPARE_RE.test(s.subtitle)) return "compare";
  if ((s.items && s.items.length >= 2) || bulletItems(s.subtitle).length >= 2) return "checklist";
  if (s.stats && s.stats.length >= 2) return "stats";
  if (findSlideNumber(s)) return "number";
  return "text";
}

/**
 * Расставляет роли и ритм: слайд 1 - хук, слайд 2 - акцентный, последний - призыв,
 * в теле не больше двух текстовых слайдов подряд (третий становится визуальным акцентом).
 * Цифровой макет ставится только если цифра реально есть в тексте слайда.
 */
export function applyCarouselStructure<T extends TextSlide>(slides: readonly T[]): T[] {
  const n = slides.length;
  let textRun = 0;
  return slides.map((raw, i) => {
    const s: T = { ...raw };
    if (i === 0) {
      s.layout = "hook";
      return s;
    }
    if (i === n - 1 && n >= 3) {
      s.layout = "cta";
      return s;
    }
    if (i === 1) {
      s.layout = "accent";
      textRun = 0;
      return s;
    }
    let layout = inferBodyLayout(s);
    if (layout === "number") {
      const num = findSlideNumber(s);
      if (num) s.bigNum = num;
      else layout = "text";
    }
    if (layout === "compare" && s.compare) {
      s.subtitle = stripCompareLines(s.subtitle);
    }
    if (layout === "compare" && !s.compare) {
      const cmp = compareFromText(s.subtitle);
      if (cmp) {
        s.compare = cmp;
        s.subtitle = stripCompareLines(s.subtitle);
      }
      else layout = (s.items && s.items.length >= 2) || bulletItems(s.subtitle).length >= 2 ? "checklist" : "accent";
    }
    if (layout === "checklist" && !(s.items && s.items.length >= 2)) {
      const items = bulletItems(s.subtitle);
      if (items.length >= 2) {
        s.items = items.slice(0, 5);
        s.subtitle = s.subtitle
          .split(/\r?\n/)
          .filter((l) => !BULLET_RE.test(l.trim()))
          .join("\n")
          .trim();
      } else layout = "accent";
    }
    if (layout === "stats" && !(s.stats && s.stats.length >= 2)) layout = "text";
    if (layout === "accent") {
      // Акцентный макет в теле - визуальная пауза.
      textRun = 0;
    } else if (layout === "text") {
      textRun += 1;
      if (textRun > 2) {
        layout = "accent";
        textRun = 0;
      }
    } else {
      textRun = 0;
    }
    s.layout = layout;
    return s;
  });
}

export const STRUCTURED_LAYOUTS: readonly SlideLayout[] = ["accent", "number", "stats", "compare", "checklist"];

export function isStructuredLayout(layout: SlideLayout | undefined): boolean {
  return Boolean(layout && STRUCTURED_LAYOUTS.includes(layout));
}

/** Какой макет рисовать: явный или по позиции (старые карусели без layout - прежний вид). */
export function effectiveLayout(slide: SlideLayoutFields, index: number, total: number): SlideLayout | null {
  if (slide.layout) return slide.layout;
  void index;
  void total;
  return null;
}

/** Подсказка свайпа на первом слайде. */
export function swipeHintText(lang: "ru" | "en" = "ru"): string {
  return lang === "en" ? "SWIPE" : "ЛИСТАЙ";
}

/** Слова, с которых второй слайд не должен начинаться (он самостоятельный). */
export const SECOND_SLIDE_CONTINUATION_RE = /^\s*(продолжа|теперь подробнее|как мы говорили|как сказано выше|итак,|далее|continue|as we said)/i;

/** Правила структуры карусели для промптов (план карусели и чат OKI). */
export function carouselStructureRules(lang: "ru" | "en" = "ru"): string[] {
  if (lang === "en") {
    return [
      "Carousel structure: 8-12 slides, 10 by default unless the user asked for another count; a short topic may have fewer, every slide must add meaning.",
      "Slide 1 is the HOOK: one headline, 8-10 words max, one idea. Use one of 6 hook formulas: mistake-panic (N mistakes in X that cost you Y), number + result (How to get X in Y time), open loop (I stopped X, after Y came Z), forbidden advice (what no expert in the niche will tell you), personal vs common (everyone says X, I do the opposite and get Y), direct pain as a question.",
      "Slide 2 is a STANDALONE accent slide: it must read as if it were the first one, never start with 'continue', 'now in detail' or 'as we said'. Question on slide 1 -> fact or number on slide 2; promise -> concrete example; pain -> a turn of that pain.",
      "Body slides: one idea per slide, headline up to 8 words, body 2-3 short lines and 20-30 words max, key word first, short sentences, active voice. Add micro-hooks to the next slide.",
      "Rhythm: alternate text slides, number slides (one big real number or fact with a short caption) and visual accents (before/after, two-column comparison, checklist). Never more than two text slides in a row.",
      "Numbers only from the user's own data or memory. Never invent statistics, results, client quotes or cases; if there are no numbers, use a concrete example or step.",
      "Last slide is a concrete CTA with a clear benefit: follow the profile, write a code word in the comments, or use the link in bio - use the CTA the user chose, otherwise 'save this and follow'.",
      "Never use the long dash, emoji, 'not X, but Y' contrasts, negation lists, cliches or stretched metaphors.",
      "Caption: exactly 3-4 sentences. First names the topic and the reader's situation, the next add a useful takeaway, the last repeats the same CTA as the last slide. No hashtags or emoji unless asked.",
    ];
  }
  return [
    "Структура карусели: 8-12 слайдов, по умолчанию 10, если пользователь не назвал другое число; для короткой темы можно меньше, но каждый слайд добавляет смысл.",
    "Слайд 1 - ХУК: один заголовок до 8-10 слов, одна мысль. Возьми одну из 6 формул хука: ошибка-паника (N ошибок в X, которые стоят тебе Y), цифра + результат (как получить X за Y), открытый цикл (я перестал X, через Y случилось Z), запретный совет (то, что не скажет ни один эксперт ниши), личное против общего (все говорят X, я делаю наоборот и получаю Y), прямая боль в форме вопроса.",
    "Слайд 2 - АКЦЕНТНЫЙ и самостоятельный: читается так, будто он первый, никогда не начинается с «продолжаем», «теперь подробнее», «как мы говорили». Вопрос на первом - цифра или факт на втором; обещание - конкретный пример; боль - разворот этой боли.",
    "Слайды тела: одна мысль на слайд, заголовок до 8 слов, тело 2-3 короткие строки и до 20-30 слов, главное слово в начале, короткие предложения, активный залог. Между слайдами ставь микро-крючки к следующему.",
    "Ритм: чередуй текстовые слайды, цифровые (одна крупная реальная цифра или факт с короткой подписью) и визуальные акценты (до/после, сравнение в две колонки, чек-лист). Больше двух текстовых слайдов подряд не ставь.",
    "Цифры - только из данных пользователя или его памяти. Не выдумывай статистику, результаты, цитаты и кейсы клиентов; если цифр нет, дай конкретный пример или шаг.",
    "Последний слайд - конкретный призыв с понятной пользой: подписаться на профиль, написать кодовое слово в комментариях или перейти по ссылке в шапке профиля. Бери призыв, который выбрал пользователь, иначе «сохрани и подпишись».",
    "Без длинного тире, эмодзи, противопоставлений «не X, а Y», перечислений через отрицание, пустых слов и натянутых метафор. Обращение на «ты».",
    "Описание публикации: ровно 3-4 предложения. Первое называет тему и ситуацию читателя, следующие дают полезный вывод, последнее повторяет тот же призыв, что на последнем слайде. Без хештегов и эмодзи, если не просили.",
  ];
}

/** Формат ответа OKI по слайдам, чтобы карточка карусели в чате разобрала роли. */
export function carouselChatFormatRule(lang: "ru" | "en" = "ru"): string {
  if (lang === "en") {
    return [
      "Output each slide as a separate block: 'Slide 1 (hook)', 'Slide 2 (accent)', then body slides with a role in brackets - 'Slide 3 (text)', 'Slide 4 (number)', 'Slide 5 (checklist)', 'Slide 6 (compare)' - and the last 'Slide N (CTA)'.",
      "On a number slide put the big number first in the headline. On a checklist slide write items as lines starting with '- '. On a compare slide write two lines 'Before: ...' and 'After: ...'.",
      "Take the niche, audience and tone from the user's memory; do not ask extra starting questions if the topic is clear. If the topic is missing, ask one short question.",
      "After the slides add the block 'Post caption' with 3-4 sentences, then one line: 'Shall we approve the text? If it is ok, tap Create carousel and I will build the visuals. If something needs a fix, tell me.'",
    ].join(" ");
  }
  return [
    "Выдай каждый слайд отдельным блоком: «Слайд 1 (хук)», «Слайд 2 (акцентный)», дальше слайды тела с ролью в скобках - «Слайд 3 (текст)», «Слайд 4 (цифра)», «Слайд 5 (чек-лист)», «Слайд 6 (сравнение)» - и последний «Слайд N (призыв)».",
    "На цифровом слайде поставь крупную цифру первой в заголовке. На слайде чек-листа пиши пункты строками с «- ». На слайде сравнения пиши две строки «До: ...» и «После: ...».",
    "Нишу, аудиторию и тон бери из памяти пользователя; лишних стартовых вопросов не задавай, если тема понятна. Если темы нет, задай один короткий вопрос.",
    "После слайдов добавь блок «Описание публикации» на 3-4 предложения, затем одну строку: «Согласуем текст? Если ок - нажми «Создать карусель», и я соберу визуал. Если что-то поправить - скажи.»",
  ].join(" ");
}

export function isCarouselRequest(text: string): boolean {
  return /карусел|carousel|слайд|slides?\b/i.test(text ?? "");
}
