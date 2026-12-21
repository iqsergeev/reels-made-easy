/**
 * Когда OKI собирается сделать действие (хуки, сборка, публикация и т.д.),
 * он сначала спрашивает: сам человек или OKI. Если включено «Делать без спроса» -
 * действует сразу.
 */
import { resolveOkiReplyLang } from "./oki-reply-lang";

export type OkiActKind = "hooks" | "collect" | "publish" | "unpack" | "generic";

export const OKI_ACT_QUESTION_RU = "Хочешь сделать сам, или сделать мне?";
export const OKI_ACT_QUESTION_EN = "Want to do it yourself, or should I do it?";
export const OKI_ACT_SELF_RU = "Сделаю сам";
export const OKI_ACT_OKI_RU = "Сделай ты";
export const OKI_ACT_SELF_EN = "I'll do it";
export const OKI_ACT_OKI_EN = "You do it";

export type OkiActChoice = "self" | "oki";

function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[?!.,!…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Разбирает ответ на вопрос «сам или я»: текст или голос. */
export function parseOkiActChoice(text: string): OkiActChoice | null {
  const t = normalize(text);
  if (!t) return null;
  if (
    t === "сделаю сам" ||
    t === "сам" ||
    t === "я сам" ||
    t === "я сделаю сам" ||
    t === "разберусь сам" ||
    t === "сделаю это сам" ||
    t === OKI_ACT_SELF_EN.toLowerCase() ||
    t === "i'll do it" ||
    t === "i will do it" ||
    t === "myself" ||
    t === "i'll do it myself"
  )
    return "self";
  if (
    t === "сделай ты" ||
    t === "ты" ||
    t === "сделай за меня" ||
    t === "сделай мне" ||
    t === "за меня" ||
    t === "сделай сам ты" ||
    t === OKI_ACT_OKI_EN.toLowerCase() ||
    t === "you do it" ||
    t === "do it for me" ||
    t === "you"
  )
    return "oki";
  return null;
}

/**
 * Это просьба что-то сделать, а не вопрос «как / что первым».
 * «Что мне сделать первым?» сюда не попадает.
 */
export function detectOkiAction(text: string): OkiActKind | null {
  const raw = text.trim();
  if (!raw || parseOkiActChoice(raw)) return null;
  const t = normalize(raw);
  if (!t) return null;
  const asksHow = /^(как |что |чем |где |куда |когда |сколько |какие |какой |какая |зачем |почему |можно ли |подскажи |объясни |how |what |where |when |why |can )/.test(
    t,
  );
  const imperative = /(сделай|собери|напиши|опубликуй|запусти|включи|заполни|проведи|подбери|выложи|запланируй|write |make |build |collect |publish |create |start )/.test(
    t,
  );
  if (asksHow && !imperative) return null;

  if (/(хук|заголовк|\bhook\b|headline)/.test(t) && (imperative || /(напиш|подбер|сдела|собери|write|make)/.test(t)))
    return "hooks";
  if (/(опублик|вылож|запланируй|автопилот публикации|\bpublish\b|schedule the|post them)/.test(t)) return "publish";
  if (
    /(ролик|\breel\b|видео|подложк)/.test(t) &&
    (imperative || /(собери|собрать|сгенер|build|collect|create)/.test(t))
  )
    return "collect";
  if (/(распаков|памят|баз[аыеуой]\s+знаний|unpack|memory|knowledge base|профиль)/.test(t) && (imperative || /(пройд|заполни|проведи|собери)/.test(t))) return "unpack";
  if (/^(сделай|сделать мне|собери|напиши|опубликуй|запусти|подбери)\b/.test(t)) return "generic";
  return null;
}

export function okiActQuestion(lang: "ru" | "en"): string {
  return lang === "en" ? OKI_ACT_QUESTION_EN : OKI_ACT_QUESTION_RU;
}

export function okiActSelfText(kind: OkiActKind, lang: "ru" | "en"): string {
  if (lang === "en") {
    if (kind === "hooks")
      return "Then do this: open the [Workshop](cabinet:studio), pick your clips and tap Collect - each one gets a hook. For sharper hooks, go through [Knowledge base about you](cabinet:unpack) first.";
    if (kind === "collect")
      return "Open the [Workshop](cabinet:studio): upload or pick clips, then tap Collect. I'll stay nearby if you get stuck.";
    if (kind === "publish")
      return "You can publish from the [Media plan](cabinet:mediaplan) or turn on publishing autopilot in your profile. There you pick what goes out and when.";
    if (kind === "unpack")
      return "Open [Knowledge base about you](cabinet:unpack) and pick «Quick, ~5 min» (a few short questions, then hook titles, clip text and a call to action) or «Detailed» for a precise profile. You can type or speak.";
    return "Go to the section you need in the cabinet - [Workshop](cabinet:studio), [Knowledge base about you](cabinet:unpack) or [Media plan](cabinet:mediaplan) - and do the steps there. If you get stuck, ask me.";
  }
  if (kind === "hooks")
    return "Тогда так: открой [Контент-завод](cabinet:studio), выбери подложки и нажми «Собрать» - к каждой подложке подберутся хуки. Чтобы они были точнее, сначала пройди [База знаний о тебе](cabinet:unpack).";
  if (kind === "collect")
    return "Открой [Контент-завод](cabinet:studio): загрузи или отметь подложки и нажми «Собрать». Если застрянешь - спроси меня.";
  if (kind === "publish")
    return "Публиковать можно в [Медиаплане](cabinet:mediaplan) или через автопилот публикации в профиле. Там ты выбираешь, что выходит и когда.";
  if (kind === "unpack")
    return "Открой [База знаний о тебе](cabinet:unpack) и выбери «Быстро, ~5 мин» (несколько коротких вопросов, и сразу хуки-заголовки, текст на подложку и призыв к действию) или «Подробно» для точного профиля. Отвечать можно текстом или голосом.";
  return "Зайди в нужный раздел кабинета - [Контент-завод](cabinet:studio), [База знаний о тебе](cabinet:unpack) или [Медиаплан](cabinet:mediaplan) - и сделай шаги там. Если застрянешь, спроси меня.";
}

export function okiActPerformText(kind: OkiActKind, lang: "ru" | "en"): string {
  if (lang === "en") {
    if (kind === "hooks")
      return "Deal, I'll lead. Open the [Workshop](cabinet:studio), mark your clips, and I'll pick a hook for each. If you haven't done [Knowledge base about you](cabinet:unpack) yet, start there - the hooks will be sharper.";
    if (kind === "collect")
      return "Deal, I'll lead. Open the [Workshop](cabinet:studio): mark the clips, I'll walk you through Collect so the reels get assembled.";
    if (kind === "publish")
      return "Deal, I'll lead. Open the [Media plan](cabinet:mediaplan) - I'll show you what to put in the slots. You can also turn on publishing autopilot in your profile, and I'll keep the queue filled.";
    if (kind === "unpack")
      return "Deal, I'll lead. Open [Knowledge base about you](cabinet:unpack) - pick «Quick, ~5 min» and I'll ask a few short questions, then write hook titles, clip text and a call to action right away. Want it precise - pick «Detailed».";
    return "Deal, I'll lead. Tell me what to start with, or open the [Workshop](cabinet:studio) - I'll guide the next step.";
  }
  if (kind === "hooks")
    return "Договорились, веду я. Открой [Контент-завод](cabinet:studio), отметь подложки - я подберу хук к каждой. Если ещё не проходил [База знаний о тебе](cabinet:unpack), лучше начать с неё: хуки будут точнее.";
  if (kind === "collect")
    return "Договорились, веду я. Открой [Контент-завод](cabinet:studio): отметь подложки, и я проведу тебя через «Собрать», чтобы ролики собрались.";
  if (kind === "publish")
    return "Договорились, веду я. Открой [Медиаплан](cabinet:mediaplan) - покажу, что поставить в слоты. Можно также включить автопилот публикации в профиле, и я буду поддерживать очередь.";
  if (kind === "unpack")
    return "Договорились, веду я. Открой [База знаний о тебе](cabinet:unpack) - выбери «Быстро, ~5 мин»: я задам несколько коротких вопросов и сразу напишу хуки-заголовки, текст на подложку и призыв к действию. Нужно точно - выбери «Подробно».";
  return "Договорились, веду я. Напиши, с чего начать, или открой [Контент-завод](cabinet:studio) - я подскажу следующий шаг.";
}

export function questionLang(text: string, uiLang?: "ru" | "en" | null): "ru" | "en" {
  return resolveOkiReplyLang({ question: text, uiLang: uiLang ?? null });
}
