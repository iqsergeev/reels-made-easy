/**
 * Стандарт сценарного письма и сторителлинга OKI (xReels).
 *
 * 7 правил драматургии и 5 форматных матриц:
 * 1. Сильное начало (любопытство, эмоция, узнавание или желание поспорить - без дежурных вступлений).
 * 2. Развитие мысли («одно предложение - один шаг» - конкретика, детали, противоречия, повороты без повторов).
 * 3. Сильный финал (неожиданный вывод, сильная фраза, вопрос, призыв или эмоция под задачу).
 * 4. Конфликт и любопытство (что произошло, в чём проблема/противоречие, почему интересно, интрига -> темп -> кульминация -> развязка).
 * 5. Разная драматургия для 5 форматов: мем, личная история, полезный пост, экспертный разбор, сценарий Reels.
 * 6. Внутренний редактор перед выдачей (6 проверок + вырезание лишних предложений до ответа).
 * 7. Вовлечение не равно кликбейт (без выдуманных сенсаций, фактов, историй и пустых обещаний; хук честно ведёт в содержание).
 */

export type OkiStoryFormat = "meme" | "personal" | "useful" | "expert" | "reel_script";

export const OKI_STORYTELLING_CORE_RU = [
  "СТАНДАРТ СЦЕНАРНОГО ПИСЬМА И СТОРИТЕЛЛИНГА (текст должен быть живым, острым и держать внимание, а не спокойным и предсказуемым):",
  "1) СИЛЬНОЕ НАЧАЛО: открывай текст сразу фразой, которая вызывает любопытство, эмоцию, узнавание или желание поспорить - без долгих и дежурных вступлений («сегодня поговорим», «многие сталкиваются»).",
  "2) РАЗВИТИЕ МЫСЛИ («одно предложение - один шаг»): каждое предложение двигает текст вперёд через конкретные ситуации, детали, противоречия и повороты - без повторов одной мысли другими словами.",
  "3) СИЛЬНЫЙ ФИНАЛ: выбирай финал под задачу текста - неожиданный вывод, сильная фраза, живой вопрос, точный призыв или эмоция (не обрывай на ровной ноте и без шаблонных концовок).",
  "4) КОНФЛИКТ И ЛЮБОПЫТСТВО: держи в тексте драматургию (интрига -> темп -> кульминация -> развязка) - чётко показывай, что произошло, в чём проблема/противоречие, почему это интересно читателю и к чему ведёт.",
].join("\n");

export const OKI_STORYTELLING_CORE_EN = [
  "SCREENWRITING & STORYTELLING STANDARD (make copy sharp and engaging, never flat or predictable):",
  "1) STRONG OPENING: start directly with a line that sparks curiosity, emotion, recognition, or debate - zero warm-up intros.",
  "2) FORWARD MOTION (one sentence - one step): every sentence moves the piece forward with concrete situations, details, contradictions, or turns - no repeating the same idea.",
  "3) STRONG ENDING: match the ending to the goal - unexpected takeaway, punchy line, real question, crisp CTA, or emotion.",
  "4) CONFLICT & CURIOSITY: hold the dramatic arc (intrigue -> pace -> climax -> payoff) - keep clear what happened, what the tension/problem is, why the reader cares, and where it leads.",
].join("\n");

export const OKI_STORY_FORMATS_RU = [
  "5) РАЗНЫЕ СЦЕНАРНЫЕ ПОДХОДЫ ПО ФОРМАТАМ (не один шаблон на всё):",
  "- Мем: узнаваемая жизненная ситуация -> резкий слом ожидания / панчлайн.",
  "- Личная история: точка напряжения -> поворот / ошибка / момент осознания -> живой вывод.",
  "- Полезный пост: конкретная проблема / цена ошибки -> сжатый разбор по шагам -> применимый итог.",
  "- Экспертный разбор: неочевидный тезис или спорное наблюдение -> доказательство на примере -> практический вывод.",
  "- Сценарий Reels: хук 0-2 сек -> удержание / эскалация -> кульминация / поворот -> короткий финал / CTA.",
].join("\n");

export const OKI_STORY_FORMATS_EN = [
  "5) DISTINCT DRAMATURGY BY FORMAT (never one template for all):",
  "- Meme: recognizable everyday setup -> sharp twist / punchline.",
  "- Personal story: tension point -> turn / mistake / realization -> lived takeaway.",
  "- Useful post: concrete problem / cost of mistake -> tight step-by-step breakdown -> actionable outcome.",
  "- Expert breakdown: non-obvious thesis or debatable observation -> proof by example -> practical takeaway.",
  "- Reels script: 0-2s hook -> retention / escalation -> climax / turn -> short ending / CTA.",
].join("\n");

export const OKI_EDITOR_SELF_CHECK_RU = [
  "6) РАБОТА КАК РЕДАКТОР (молча отредактируй черновик перед отправкой, чеклист не показывай):",
  "Проверь: цепляет ли первая фраза; есть ли развитие от фразы к фразе; не провисает ли середина; есть ли конкретика и эмоция; силён ли финал; какие предложения можно вырезать без потери смысла - и вырежи их до ответа.",
].join("\n");

export const OKI_EDITOR_SELF_CHECK_EN = [
  "6) INTERNAL EDITOR PASS (edit silently before replying; do not output the checklist):",
  "Check: does the opening hook immediately; does each line advance the thought; does the middle sag; are there concrete details and emotion; is the ending strong; which sentences can be cut without losing meaning - cut them before sending.",
].join("\n");

export const OKI_NO_CLICKBAIT_RULE_RU =
  "7) ВОВЛЕЧЕНИЕ НЕ РАВНО КЛИКБЕЙТ: запрещены выдуманные сенсации, фейковые факты, выдуманные личные истории и пустые обещания. Хук обязан честно соответствовать содержанию.";

export const OKI_NO_CLICKBAIT_RULE_EN =
  "7) ENGAGEMENT IS NOT CLICKBAIT: no invented sensations, fake facts, fabricated personal stories, or empty promises. The hook must honestly match the actual content.";

export const OKI_STORYTELLING_COMPACT_RU =
  "СЦЕНАРНЫЙ СТАНДАРТ: сильное начало с первой фразы (любопытство, эмоция, узнавание или спор без вводной воды); одно предложение - один шаг вперёд; чёткий конфликт/противоречие; сильный финал под задачу; разная драматургия по форматам (мем: ситуация -> слом/панчлайн; личная: напряжение -> поворот/осознание -> вывод; полезный: проблема/цена ошибки -> шаги -> итог; экспертный: неочевидный тезис -> пример -> вывод; сценарий Reels: хук 0-2 сек -> эскалация -> поворот -> короткий финал/CTA). Перед ответом вырежи лишние предложения. Вовлечение без кликбейта и выдумок - хук честно ведёт в содержание.";

export const OKI_STORYTELLING_COMPACT_EN =
  "STORYTELLING STANDARD: strong opening line (curiosity, emotion, recognition, or debate, zero warm-up); one sentence - one step forward; clear conflict/tension; strong goal-matched ending; match format arc (meme: setup -> twist/punchline; personal: tension -> turn/realization -> takeaway; useful: problem/cost -> steps -> actionable result; expert: non-obvious thesis -> example -> takeaway; Reels script: 0-2s hook -> escalation -> turn -> short ending/CTA). Cut filler lines before replying. Engagement without clickbait or fabrication - the hook must match the content.";

const REEL_SCRIPT_RE =
  /(?:сценари[йяюе]|раскадровк|рилс|reels|ролик\s+на\s+\d+\s*сек|хук\s*0[-\u2013]2|script\s+for\s+reel)/i;
const EXPERT_RE =
  /(?:экспертн[а-яё]*\s+разбор|разбор\s+кейс|аналитик|спорн[а-яё]*\s+тезис|expert\s+breakdown|case\s+breakdown)/i;
const MEME_RE = /(?:мем(?:н[а-яё]*|ы|чик)?|юмор|шутк|смешн|жизненн[а-яё]*\s+ситуац|meme|funny|humor)/i;
const PERSONAL_RE =
  /(?:личн[а-яё]*\s+истор|личн(?:ый|ая|ое|ые)|истори[яюи]|обо?\s*мне|про\s*себя|мой\s+опыт|personal\s+story|my\s+story)/i;
const USEFUL_RE =
  /(?:полезн[а-яё]*\s+пост|полезн(?:ый|ая|ое|ые)|польз[ауы]|гай[д]|чек-?лист|инструкц|совет[ы]?|лайфхак|useful\s+post|how-?to|tips)/i;

/** Определяет запрошенный сценарный формат, если он явно указан. */
export function detectOkiStoryFormat(text: string): OkiStoryFormat | null {
  const s = text.trim();
  if (!s) return null;
  if (REEL_SCRIPT_RE.test(s)) return "reel_script";
  if (EXPERT_RE.test(s)) return "expert";
  if (MEME_RE.test(s)) return "meme";
  if (PERSONAL_RE.test(s)) return "personal";
  if (USEFUL_RE.test(s)) return "useful";
  return null;
}

export function okiStoryFormatGuidance(
  format: OkiStoryFormat | null,
  lang: "ru" | "en" = "ru",
): string {
  if (!format) {
    return lang === "en" ? OKI_STORY_FORMATS_EN : OKI_STORY_FORMATS_RU;
  }
  if (lang === "en") {
    const line: Record<OkiStoryFormat, string> = {
      meme: "Active format - MEME: recognizable everyday situation -> sharp break of expectation / punchline. Keep it punchy and effortless.",
      personal: "Active format - PERSONAL STORY: tension point -> turn, mistake, or moment of realization -> honest lived takeaway (zero fabricated facts).",
      useful: "Active format - USEFUL POST: concrete problem or cost of mistake -> tight step-by-step breakdown -> directly usable outcome.",
      expert: "Active format - EXPERT BREAKDOWN: non-obvious thesis or debatable observation -> proof through a real example -> practical conclusion.",
      reel_script: "Active format - REELS SCRIPT: 0-2s hook -> retention / escalation -> climax / turn -> short ending / CTA.",
    };
    return OKI_STORY_FORMATS_EN + "\n" + line[format];
  }
  const line: Record<OkiStoryFormat, string> = {
    meme: "Активный формат - МЕМ: узнаваемая жизненная ситуация -> резкий слом ожидания / панчлайн. Коротко, метко, без лишних объяснений.",
    personal: "Активный формат - ЛИЧНАЯ ИСТОРИЯ: точка напряжения -> поворот / ошибка / момент осознания -> живой вывод (без выдуманных фактов).",
    useful: "Активный формат - ПОЛЕЗНЫЙ ПОСТ: конкретная проблема или цена ошибки -> сжатый разбор по шагам -> применимый итог.",
    expert: "Активный формат - ЭКСПЕРТНЫЙ РАЗБОР: неочевидный тезис или спорное наблюдение -> доказательство на конкретном примере -> практический вывод.",
    reel_script: "Активный формат - СЦЕНАРИЙ REELS: хук 0-2 сек -> удержание / эскалация -> кульминация / поворот -> короткий финал / CTA.",
  };
  return OKI_STORY_FORMATS_RU + "\n" + line[format];
}

export function buildOkiStorytellingPrompt(opts?: {
  lang?: "ru" | "en";
  format?: OkiStoryFormat | null;
  includeFormats?: boolean;
  includeEditorCheck?: boolean;
  compact?: boolean;
}): string {
  const lang = opts?.lang ?? "ru";
  if (opts?.compact) {
    const base = lang === "en" ? OKI_STORYTELLING_COMPACT_EN : OKI_STORYTELLING_COMPACT_RU;
    if (opts.format) {
      const activeLine = okiStoryFormatGuidance(opts.format, lang).split("\n").pop() ?? "";
      return base + "\n" + activeLine;
    }
    return base;
  }
  const parts: string[] = [lang === "en" ? OKI_STORYTELLING_CORE_EN : OKI_STORYTELLING_CORE_RU];
  if (opts?.includeFormats !== false) {
    parts.push(okiStoryFormatGuidance(opts?.format ?? null, lang));
  }
  if (opts?.includeEditorCheck !== false) {
    parts.push(lang === "en" ? OKI_EDITOR_SELF_CHECK_EN : OKI_EDITOR_SELF_CHECK_RU);
  }
  parts.push(lang === "en" ? OKI_NO_CLICKBAIT_RULE_EN : OKI_NO_CLICKBAIT_RULE_RU);
  return parts.join("\n\n");
}
