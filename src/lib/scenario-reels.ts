/** «Сценарные ролики» - второй вид во вкладке «Ролики с заголовками».
 *
 *  Простые - короткий хук под направление и подпись с кодовым словом (как раньше).
 *  Сценарные - придуманная правдоподобная история клиента по направлению автора (у личного блога - история из жизни): длинный хук-история
 *  на белой плашке (150-200 знаков, ключевые слова КАПСОМ, поворот в скобках, в конце «):»)
 *  и подпись-продолжение около 1900 знаков. Кодового слова и «продолжения» нет.
 *  Формула взята из разбора охватных Reels (docs в PR).
 *
 *  Функции здесь чистые: ими пользуются генерация на сервере, воркер-API и экран предпросмотра.
 */
import { HOOK_SCENARIO_MAX, sanitizeDashes } from "./hook-text";
import { humanizeCaption, humanizeHook } from "./humanize-text";

export const REEL_STYLES = ["simple", "scenario"] as const;
export type ReelStyle = (typeof REEL_STYLES)[number];
export const DEFAULT_REEL_STYLE: ReelStyle = "scenario";

export function parseReelStyle(value: unknown): ReelStyle {
  return value === "scenario" ? "scenario" : "simple";
}

/** Длина хука-истории на видео. Цель 150-200, жёсткий предел для ручной правки - 220. */
export const SCENARIO_HOOK_MIN = 110;
export const SCENARIO_HOOK_TARGET_MIN = 150;
export const SCENARIO_HOOK_TARGET_MAX = 200;
export const SCENARIO_HOOK_MAX = HOOK_SCENARIO_MAX;
/** Подпись к посту: цель около 1900, лимит Instagram 2200. */
export const SCENARIO_CAPTION_TARGET = 1900;
export const SCENARIO_CAPTION_MAX = 2200;
export const SCENARIO_HASHTAGS_MAX = 4;

/** Обещание продолжения: в сценарных роликах его не пишем. */
const SEQUEL_LINE = /(скоро\s+продолжени|продолжение\s+(следует|будет|в\s+следующ)|во\s+второй\s+части|в\s+следующем\s+(посте|ролике|видео)|part\s*2|to\s+be\s+continued|stay\s+tuned|coming\s+soon|next\s+part|sequel)/iu;
/** Призыв с кодовым словом: «Напиши «ГАЙД» в комментариях» / Comment “WORD”. Сценарным он не нужен. */
const CODE_WORD_LINE = /(напиши(те)?|пиши(те)?|оставь(те)?)\s+[«"“„']\s*[\p{L}\p{N}]+\s*[»"”']\s*(в\s+коммент|мне|в\s+директ|в\s+личк)|comment\s+[“"«']\s*[\p{L}\p{N}]+\s*[”"»']|кодов(ое|ым)\s+слов/iu;

/**
 * Пометка, что история выдумана: «Это вымышленная история», «имена изменены», «все совпадения случайны».
 * История и так выдуманная (без реальных людей и брендов), но объявлять об этом зрителю не нужно.
 */
export const FICTION_NOTE =
  /(вымышлен|выдуман|придуман|сочинён|сочинен)\p{L}*\s+(\p{L}+\s+)?(истори|персонаж|геро|сюжет|ситуаци|случа|рассказ|клиент)|(истори|персонаж|геро|сюжет|ситуаци|случа|рассказ)\p{L}*\s+(\p{L}+\s+)?(вымышлен|выдуман|придуман|сочинён|сочинен)|это\s+вымысел|(все|любые)\s+совпадени\p{L}*\s+(с\s+реальн\p{L}*\s+\p{L}+\s+)?случайн|имена\s+(\p{L}+\s+){0,3}изменен|основан\p{L}*\s+на\s+реальн|по\s+мотивам\s+реальн|\bfictional\b|\bfictitious\b|\bmade[- ]up\s+(story|character)|\binvented\s+(story|character)|any\s+resemblance|names\s+(have\s+been\s+|were\s+)?changed|based\s+on\s+(a\s+)?(true|real)\s+(story|events)|this\s+(story\s+)?is\s+(fiction|not\s+real)/iu;

/** Есть ли в тексте пометка «история вымышленная». */
export function hasFictionNote(text: string): boolean {
  return FICTION_NOTE.test(text);
}

/** Убирает предложения и скобки с пометкой «история вымышленная». */
function stripFictionNote(text: string): string {
  if (!FICTION_NOTE.test(text)) return text;
  return text
    .replace(/\s*\([^()]*\)/gu, (m) => (FICTION_NOTE.test(m) ? "" : m))
    .split(/(?<=[.!?…])\s+/u)
    .filter((sentence) => !FICTION_NOTE.test(sentence))
    .join(" ")
    .trim();
}

function lines(text: string): string[] {
  return text.replace(/\r\n?/g, "\n").split("\n");
}

/** Хук для видео: одна строка, короткие тире, без кавычек по краям, заканчивается на «):». */
export function finalizeScenarioHook(raw: unknown): string {
  let text = humanizeHook(sanitizeDashes(typeof raw === "string" ? raw : ""))
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["«“]+|["»”]+$/g, "")
    .trim();
  text = stripFictionNote(text);
  if (!text) return "";
  // Хвост формулы: «(поворот):». Модель иногда забывает двоеточие или закрывающую скобку.
  text = text.replace(/[.!…\s]+$/u, "");
  if (/\)\s*:$/.test(text)) text = text.replace(/\)\s*:$/, "):");
  else if (/\)$/.test(text)) text = `${text}:`;
  else if (text.lastIndexOf("(") > text.lastIndexOf(")")) text = `${text}):`;
  else if (!text.endsWith(":")) text = `${text}:`;
  if (text.length > SCENARIO_HOOK_MAX) {
    const cut = text.slice(0, SCENARIO_HOOK_MAX - 2).replace(/\s+\S*$/u, "").replace(/[,.;:\s]+$/u, "");
    text = cut.lastIndexOf("(") > cut.lastIndexOf(")") ? `${cut}):` : `${cut}:`;
  }
  return text;
}

/** Хук годится: нужной длины и с поворотом в конце. */
export function isScenarioHookUsable(hook: string): boolean {
  return hook.length >= SCENARIO_HOOK_MIN && hook.length <= SCENARIO_HOOK_MAX && /\):$/.test(hook) && !hasFictionNote(hook);
}

function cleanHandle(handle: string | null | undefined): string {
  return (handle ?? "").trim().replace(/^@+/, "").replace(/[^A-Za-z0-9._]/g, "").slice(0, 30);
}

/**
 * Подпись: короткие тире, без «продолжения» и кодового слова, @ только свой,
 * не больше 4 хэштегов, в пределах 2200 знаков.
 */
export function finalizeScenarioCaption(
  raw: unknown,
  opts: { handle?: string | null; lang?: "ru" | "en"; /** Текст после ручной правки: @ не трогаем. */ keepMentions?: boolean } = {},
): string {
  const handle = cleanHandle(opts.handle);
  const own = handle ? `@${handle}` : "";
  const text = humanizeCaption(sanitizeDashes(typeof raw === "string" ? raw : ""));
  const out: string[] = [];
  for (const rawLine of lines(text)) {
    let line = rawLine.replace(/[ \t]+$/g, "");
    if (FICTION_NOTE.test(line)) {
      line = stripFictionNote(line);
      if (!line) continue;
    }
    if (SEQUEL_LINE.test(line) || CODE_WORD_LINE.test(line)) {
      // Выкидываем только предложения с обещанием/словом, остальное в строке оставляем.
      const kept = line
        .split(/(?<=[.!?…])\s+/u)
        .filter((s) => !SEQUEL_LINE.test(s) && !CODE_WORD_LINE.test(s))
        .join(" ")
        .trim();
      if (!kept) continue;
      line = kept;
    }
    // Чужие и выдуманные @: оставляем только свой ник, иначе убираем упоминание.
    if (!opts.keepMentions) line = line.replace(/(^|[\s(])@([A-Za-z0-9._]{2,30})/g, (_m, pre: string, nick: string) =>
      own && nick.toLowerCase() === handle.toLowerCase() ? `${pre}${own}` : own && /подпи|follow/i.test(line) ? `${pre}${own}` : pre,
    );
    line = line.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.!?:])/g, "$1");
    out.push(line);
  }
  // Хэштеги: не больше четырёх, в последней строке.
  const tags: string[] = [];
  const body = out
    .map((line) =>
      line.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, (m) => {
        const tag = m.trim();
        if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
        return "";
      }).trimEnd(),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const tagLine = tags.slice(0, SCENARIO_HASHTAGS_MAX).join(" ");
  let caption = tagLine ? `${body}\n\n${tagLine}` : body;
  if (caption.length > SCENARIO_CAPTION_MAX) {
    // Режем целыми абзацами с конца истории, концовку (вопрос, призывы, подписка, теги) сохраняем.
    const paras = body.split(/\n{2,}/);
    const tail = paras.slice(-3);
    let head = paras.slice(0, -3);
    const fits = () => [...head, ...tail, ...(tagLine ? [tagLine] : [])].join("\n\n").length <= SCENARIO_CAPTION_MAX;
    while (head.length > 1 && !fits()) head = head.slice(0, -1);
    caption = [...head, ...tail, ...(tagLine ? [tagLine] : [])].join("\n\n");
    if (caption.length > SCENARIO_CAPTION_MAX) caption = caption.slice(0, SCENARIO_CAPTION_MAX).replace(/\s+\S*$/u, "");
  }
  return caption;
}

/** Подпись годится: достаточно длинная и с пунктами истории. */
export function isScenarioCaptionUsable(caption: string): boolean {
  return caption.length >= 900 && caption.length <= SCENARIO_CAPTION_MAX && /1️⃣/.test(caption) && /5️⃣/.test(caption);
}

/** Кто герой истории: чтобы в одной партии не было пяти «клиенток». */
const ARCHETYPES_RU = [
  "клиентка",
  "предприниматель",
  "новичок без опыта",
  "бывший сотрудник",
  "ученица",
  "партнёр по бизнесу",
  "руководитель отдела",
  "конкурент",
  "подрядчик",
  "постоянный клиент",
];
const ARCHETYPES_EN = [
  "a client",
  "a small business owner",
  "a beginner",
  "a former employee",
  "a student",
  "a business partner",
  "a department head",
  "a competitor",
  "a contractor",
  "a long-time client",
];

export function scenarioArchetype(index: number, lang: "ru" | "en" = "ru", offset = 0): string {
  const list = lang === "en" ? ARCHETYPES_EN : ARCHETYPES_RU;
  return list[(index + offset) % list.length]!;
}

/** Герои историй личного блога: жизнь автора, без клиентов и договоров. */
const PERSONAL_ARCHETYPES_RU = [
  "я сам(а)",
  "мама",
  "лучшая подруга",
  "сосед по подъезду",
  "попутчик в поезде",
  "бывший одноклассник",
  "младший брат",
  "бабушка",
  "незнакомец в кафе",
  "коллега с прошлой работы",
];
const PERSONAL_ARCHETYPES_EN = [
  "me",
  "my mom",
  "my best friend",
  "a neighbor",
  "a stranger on a train",
  "an old classmate",
  "my younger brother",
  "my grandma",
  "a stranger in a cafe",
  "a former coworker",
];

export function scenarioPersonalArchetype(index: number, lang: "ru" | "en" = "ru", offset = 0): string {
  const list = lang === "en" ? PERSONAL_ARCHETYPES_EN : PERSONAL_ARCHETYPES_RU;
  return list[(index + offset) % list.length]!;
}
