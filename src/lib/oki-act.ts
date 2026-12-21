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
    if (kind === "hooks") return "Sure. Attach a clip from your gallery right here with «+», and I'll suggest hooks for it in this chat - you pick the one you like.";
    if (kind === "collect") return "Sure. Attach a clip where you're on camera with «+» right here, pick a simple title or a script hook, and the reel gets assembled in this chat.";
    if (kind === "publish") return "Sure. Tell me which reel and when you want it out - we'll set it up right here in the chat.";
    if (kind === "unpack") return "Sure. Answer a few short questions right here - who you are, what you do and who it's for. Type or speak - I'll write hooks from it.";
    return "Sure. Tell me what you want to do - we'll go through it step by step right here in the chat.";
  }
  if (kind === "hooks") return "Хорошо. Прикрепи видео из галереи прямо здесь через «+», и я предложу к нему хуки в этом чате - выберешь понравившийся.";
  if (kind === "collect") return "Хорошо. Прикрепи через «+» видео, где ты в кадре, выбери простой заголовок или сценарный хук - ролик соберётся прямо здесь, в чате.";
  if (kind === "publish") return "Хорошо. Напиши, какой ролик и когда хочешь выпустить - настроим прямо здесь, в чате.";
  if (kind === "unpack") return "Хорошо. Ответь прямо здесь на пару коротких вопросов - кто ты, чем занимаешься и для кого. Можно текстом или голосом, а я сразу напишу хуки.";
  return "Хорошо. Напиши, что хочешь сделать, - пройдём это по шагам прямо здесь, в чате.";
}

export function okiActPerformText(kind: OkiActKind, lang: "ru" | "en"): string {
  if (lang === "en") {
    if (kind === "hooks") return "Deal, I'll lead - right here in the chat. Attach a clip where you're on camera with «+», and I'll write hooks for it. Or tell me in one line what you do - I'll start with that.";
    if (kind === "collect") return "Deal, I'll lead - right here in the chat. Attach a clip where you're on camera with «+», and I'll make the first reel from it. No clip yet - tell me what you do, and I'll write the first script.";
    if (kind === "publish") return "Deal, I'll lead - right here in the chat. Tell me what you want to post and how often - I'll make the plan and keep the queue filled.";
    if (kind === "unpack") return "Deal, I'll lead - right here in the chat. First question: what do you do and who is it for? Type or speak.";
    return "Deal, I'll lead - right here in the chat. First question: what do you do and who is it for? Then I'll write your first reel script.";
  }
  if (kind === "hooks") return "Договорились, веду я - прямо здесь, в чате. Прикрепи через «+» видео, где ты в кадре, и я напишу к нему хуки. Или в одной фразе расскажи, чем занимаешься, - начну с этого.";
  if (kind === "collect") return "Договорились, веду я - прямо здесь, в чате. Прикрепи через «+» видео, где ты в кадре, и я сделаю из него первый ролик. Видео пока нет - расскажи, чем занимаешься, и я напишу первый сценарий.";
  if (kind === "publish") return "Договорились, веду я - прямо здесь, в чате. Напиши, о чём хочешь выкладывать и как часто, - составлю план и буду держать очередь заполненной.";
  if (kind === "unpack") return "Договорились, веду я - прямо здесь, в чате. Первый вопрос: чем ты занимаешься и для кого? Можно текстом или голосом.";
  return "Договорились, веду я - прямо здесь, в чате. Первый вопрос: чем ты занимаешься и для кого? Дальше напишу сценарий первого ролика.";
}

export function questionLang(text: string, uiLang?: "ru" | "en" | null): "ru" | "en" {
  return resolveOkiReplyLang({ question: text, uiLang: uiLang ?? null });
}
