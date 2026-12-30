/**
 * Когда OKI собирается сделать действие (хуки, сборка, публикация и т.д.),
 * он сначала спрашивает: сам человек или OKI. Если включено «Делать без спроса» -
 * действует сразу.
 */
import { resolveOkiReplyLang } from "./oki-reply-lang";
import { needsDirectOkiAnswer } from "./oki-approved-rules";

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

const NO_CONTENT_CREATION_RE = new RegExp(
  [
    "не\\s+запускай\\s+(?:создание|сборку|генерацию|производство|контент)",
    "не\\s+запускать\\s+(?:создание|сборку|генерацию|производство|контент)",
    "без\\s+(?:запуска\\s+)?(?:создания|сборки|генерации|производства)(?:\\s+контента)?",
    "не\\s+(?:собирай|создавай|генерируй)(?:\\s+(?:контент|видео|ролик|reels|рилс))?",
    "(?:просто|только)\\s+(?:напиши\\s+)?текстом",
    "ответь\\s+текстом",
    "без\\s+(?:кнопок|виджетов|карточек)",
    "do\\s+not\\s+(?:start|launch|run)\\s+content\\s+creation",
    "don't\\s+(?:start|launch|run)\\s+content\\s+creation",
    "without\\s+content\\s+creation",
    "\\btext\\s+only\\b",
    "\\bno\\s+(?:buttons|widgets|cards)\\b",
  ].join("|"),
  "i",
);

const FULL_TEXT_CONTENT_RE = new RegExp(
  [
    "публикаци[ияюейях]",
    "(?:^|\\s)пост(?:а|ов|ы|ах|е|ом)?(?=\\s|$)",
    "(?:^|\\s)стать[ияюей](?=\\s|$)",
    "сценари[ийяюев]",
    "карусел[иьяю]",
    "(?:^|\\s)текст(?:а|ов|ы|ом)?(?=\\s|$)",
    "(?:^|\\s)разбор(?:а|ов|ы)?(?=\\s|$)",
    "подводк[иау]",
    "описани[еяюийямиях]+",
    "(?:^|[\\s«\"'(])подпис(?:ь|и|ей|ью|ях)(?=$|[\\s»\"')?!.,:;])",
    "призыв\\S*\\s+к\\s+действи[юяе]",
    "контент[\\s-]план",
    "(?:для|к)\\s+(?:этого\\s+)?готового\\s+ролика",
    "друг(?:ой|ого|их|ие)\\s+хук",
    "вариант\\S*\\s+с\\s+другим\\s+хуком",
    "иде[юяий]\\s+(?:и\\s+хук\\s+)?для\\s+(?:следующего\\s+)?ролика",
    "ещ[её]\\s+ролик\\s+на\\s+эт[уо]",
    "\\b(?:publications?|posts?|articles?|scripts?|carousels?|captions?|descriptions?|breakdown|cta)\\b",
    "call\\s+to\\s+action",
    "\\bcontent\\s+plan\\b",
    "for\\s+this\\s+finished\\s+reel",
    "alternative\\s+hooks?",
    "another\\s+hook",
    "follow-up\\s+reel",
    "another\\s+reel\\s+on\\s+this\\s+topic",
  ].join("|"),
  "i",
);

const MULTI_PART_TASK_RE = new RegExp(
  [
    "\\b[2-9]\\s+(?:полноценн\\S*\\s+)?(?:публикац|пост|текст|стат|сценари|карусел|вариант|формат|тем)",
    "по\\s+\\d+\\s+(?:заголовк|хук|вариант|иде)",
    "к\\s+кажд(?:ой|ому)",
    "\\b(?:2|3|4|5)\\s+(?:full\\s+)?(?:posts?|publications?|scripts?|articles?)",
    "\\bfor\\s+each\\b",
  ].join("|"),
  "i",
);

/** Пользователь явно запретил запускать создание/сборку контента или просит ответить только текстом без виджетов. */
export function hasNoContentCreationDirective(text: string): boolean {
  const clean = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!clean) return false;
  return NO_CONTENT_CREATION_RE.test(clean);
}

/**
 * Запрос просит полноценный текстовый контент (публикации, посты, статьи, сценарии, карусели, разбор)
 * или многосоставную задачу (несколько типов контента / несколько частей в одном запросе).
 */
export function isFullTextContentRequest(text: string): boolean {
  const clean = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!clean) return false;
  if (FULL_TEXT_CONTENT_RE.test(clean)) return true;
  if (MULTI_PART_TASK_RE.test(clean)) return true;
  const contentTypeMentions = [
    /мемн|иронич|абсурд|meme/.test(clean),
    /личн|истори[ияю]|personal/.test(clean),
    /полезн|экспертн|практич|useful/.test(clean),
  ].filter(Boolean).length;
  if (contentTypeMentions >= 2) return true;
  return false;
}

const TEMPLATE_OR_VISUAL_GEN_RE = new RegExp(
  [
    "по\\s+шаблону",
    "из\\s+шаблона",
    "шаблон[а-я]*\\s+[«\"']",
    "в\\s+стиле\\s+[«\"']",
    "видео\\s+с\\s+нейросет",
    "нейровидео",
    "видеошаблон",
    "фотошаблон",
    "картинк[ауиоей]\\s+(?:по\\s+шаблону|для\\s+поста|с\\s+нуля)",
    "сдела(?:й|ть)\\s+(?:картинк|фото\\s+по\\s+шаблону)",
    "сгенериру[йя]\\S*\\s+(?:фото|картинк|изображени|видео\\s+по\\s+шаблону)",
    "using\\s+the\\s+[\"«'].+?[\"»']\\s+template",
    "in\\s+the\\s+[\"«'].+?[\"»']\\s+style",
    "\\bai\\s+video\\b",
    "\\bcreate\\s+an?\\s+(?:ai\\s+video|image)\\b",
  ].join("|"),
  "i",
);

/** Запрос пришёл с клика по видео-/фото-/карусельному шаблону или просит генерацию нейровидео/фото прямо в чате. */
export function isTemplateOrVisualGenRequest(text: string): boolean {
  const clean = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!clean) return false;
  return TEMPLATE_OR_VISUAL_GEN_RE.test(clean);
}

/**
 * Такие запросы нельзя перехватывать виджетом 3 хуков («Боль / Миф / История») или кнопками запуска сборки:
 * они должны уходить в полноценный текстовый ответ OKI.
 */
export function shouldBypassOkiHookWidget(text: string): boolean {
  return hasNoContentCreationDirective(text) || isFullTextContentRequest(text) || isTemplateOrVisualGenRequest(text) || needsDirectOkiAnswer(text);
}

/**
 * Это просьба что-то сделать, а не вопрос «как / что первым».
 * «Что мне сделать первым?» сюда не попадает.
 */
export function detectOkiAction(text: string): OkiActKind | null {
  const raw = text.trim();
  if (!raw || parseOkiActChoice(raw)) return null;
  if (shouldBypassOkiHookWidget(raw)) return null;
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

export type OkiActChoiceContext = {
  pendingAction: OkiActKind;
  pendingUserText?: string | null | undefined;
  hasWorkshopReel?: boolean | undefined;
  history?: ReadonlyArray<{ role: "user" | "assistant"; text: string }> | undefined;
  overlayState?: {
    stage?: string | null | undefined;
    videoName?: string | null | undefined;
    selectedHeadline?: string | null | undefined;
  } | null | undefined;
};

const EXISTING_REEL_HISTORY_RE =
  /\[video\]:\s*storage:\/\/|готового\s+ролика|finished\s+reel|ролик\s+готов|reel\s+is\s+ready/i;

/**
 * Когда пользователь отвечает «Сделай ты», нельзя отдавать стартовую онбординг-заглушку
 * («Прикрепи через «+» видео, где ты в кадре, и я сделаю из него первый ролик»),
 * если в чате уже есть ролик/заготовка, предыдущий запрос просил текст/описание/хук,
 * или последний вопрос в текущем диалоге был не «Хочешь сделать сам, или сделать мне?».
 */
export function shouldSkipOkiActOnboardingStub(ctx: OkiActChoiceContext): boolean {
  const history = ctx.history ?? [];
  let prevUserFromHistory: string | null = null;
  if (history.length > 0) {
    let lastAssistantIdx = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i]?.role === "assistant") {
        lastAssistantIdx = i;
        break;
      }
    }
    if (lastAssistantIdx >= 0) {
      const lastAssistantText = normalize(history[lastAssistantIdx]!.text);
      const isAskActQuestion =
        lastAssistantText === normalize(OKI_ACT_QUESTION_RU) ||
        lastAssistantText === normalize(OKI_ACT_QUESTION_EN);
      if (!isAskActQuestion) return true;
      for (let i = lastAssistantIdx - 1; i >= 0; i--) {
        if (history[i]?.role === "user") {
          prevUserFromHistory = history[i]!.text;
          break;
        }
      }
    }
  }

  const prevUser = prevUserFromHistory ?? ctx.pendingUserText ?? null;
  if (prevUser && (shouldBypassOkiHookWidget(prevUser) || detectOkiAction(prevUser) === null)) {
    return true;
  }
  if (history.slice(-6).some((m) => m.role === "user" && isTemplateOrVisualGenRequest(m.text))) {
    return true;
  }

  const isOnboardingStubAction =
    ctx.pendingAction === "collect" || ctx.pendingAction === "generic" || ctx.pendingAction === "hooks";
  if (isOnboardingStubAction) {
    if (ctx.hasWorkshopReel) return true;
    const ov = ctx.overlayState;
    if (
      ov &&
      (Boolean(ov.videoName) ||
        Boolean(ov.selectedHeadline) ||
        (typeof ov.stage === "string" && ov.stage !== "awaiting_video"))
    ) {
      return true;
    }
    if (history.some((m) => EXISTING_REEL_HISTORY_RE.test(m.text))) {
      return true;
    }
  }

  return false;
}
