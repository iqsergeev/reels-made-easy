import { hasNoContentCreationDirective, isTemplateOrVisualGenRequest } from "./oki-act";
import { isShortApprovalFollowUp, isWhyConnectSocialsQuestion } from "./oki-approved-rules";
import { isScenarioAnswersBrief } from "./oki-scenario-cards";
import { analysisBranchText, newcomerForkText, questionsBranchText } from "./oki-dec20-funnel";
import { analysisPlanPrompt, analysisScriptPrompt, analyzedHandleFromText, isAlreadyAnalyzedText } from "./oki-analysis-display";
import { helpRetryAnswer, helpSubscriptionRequiredAnswer } from "./oki-reel-ideas";
import { planLimitReason } from "./plan-limit";
/**
 * Следующие шаги OKI в чате: чипы под последним ответом, разбор метки модели
 * и запасной набор по состоянию аккаунта. Без React и сети.
 */
import { chatMessageHasVideo } from "./chat-attachment-parse";
import { resolveOkiReplyLang } from "./oki-reply-lang";

export const OKI_NEXT_IDS = [
  "connect",
  "audit",
  "ideas",
  "neural",
  "images",
  "carousel",
  "backing",
  "unpack",
  "mediaplan",
  "variant",
  "deepen",
  "positioning",
  "directions",
  "script",
  "hooks",
  "plan",
] as const;

export type OkiNextId = (typeof OKI_NEXT_IDS)[number];

/** Чип: шаг из набора OKI или вариант ответа на вопрос OKI («answer-1»...). */
export type OkiNextChipId = OkiNextId | `answer-${number}`;

export type OkiNextChip = {
  id: OkiNextChipId;
  label: string;
  prompt: string;
};

export type OkiNextLang = "ru" | "en";

export type OkiNextContext = {
  lang: OkiNextLang;
  socials: number;
  hasInstagram: boolean;
  paid: boolean;
  hasKnowledge: boolean;
  lastUser?: string;
  lastAnswer?: string;
  capabilitiesReply?: boolean;
  /** «Поставить в медиаплан» только если в сообщении хода есть видеофайл. */
  hasVideo?: boolean;
};

const ID_SET = new Set<string>(OKI_NEXT_IDS);

export function isOkiNextId(v: unknown): v is OkiNextId {
  return typeof v === "string" && ID_SET.has(v);
}

const COPY: Record<OkiNextLang, Record<OkiNextId, { label: string; prompt: string }>> = {
  ru: {
    connect: { label: "Подключить аккаунт", prompt: "Подключить аккаунт" },
    audit: { label: "Разобрать аккаунт", prompt: "Разобрать аккаунт" },
    ideas: { label: "Придумать Reels", prompt: "Придумать Reels" },
    neural: { label: "Создать видео нейросетями", prompt: "Создать видео нейросетями" },
    images: { label: "Создать картинки", prompt: "Создать картинки" },
    carousel: { label: "Сделать карусель", prompt: "Сделать карусель" },
    backing: { label: "Сделать видео с подложкой", prompt: "Сделать видео с подложкой" },
    unpack: { label: "Экспресс-распаковка", prompt: "Экспресс-распаковка" },
    mediaplan: { label: "Поставить в медиаплан", prompt: "Поставить в медиаплан" },
    variant: { label: "Сделать ещё вариант", prompt: "Сделать ещё вариант" },
    deepen: { label: "Продолжить распаковку", prompt: "Продолжить распаковку" },
    positioning: { label: "Уточнить позиционирование", prompt: "Уточнить позиционирование" },
    directions: { label: "Перейти к направлениям контента", prompt: "Перейти к направлениям контента" },
    script: { label: "Написать сценарий", prompt: "Написать сценарий" },
    hooks: { label: "Придумать хуки", prompt: "Придумать хуки" },
    plan: { label: "Собрать контент-план", prompt: "Собрать контент-план" },
  },
  en: {
    connect: { label: "Connect account", prompt: "Connect account" },
    audit: { label: "Analyze an account", prompt: "Analyze an account" },
    ideas: { label: "Come up with Reels", prompt: "Come up with Reels" },
    neural: { label: "Create AI videos", prompt: "Create AI videos" },
    images: { label: "Create images", prompt: "Create images" },
    carousel: { label: "Make a carousel", prompt: "Make a carousel" },
    backing: { label: "Make a backing video", prompt: "Make a backing video" },
    unpack: { label: "Express knowledge base", prompt: "Express knowledge base" },
    mediaplan: { label: "Add to media plan", prompt: "Add to media plan" },
    variant: { label: "Make another version", prompt: "Make another version" },
    deepen: { label: "Keep unpacking", prompt: "Keep unpacking" },
    positioning: { label: "Refine positioning", prompt: "Refine positioning" },
    directions: { label: "Move to content directions", prompt: "Move to content directions" },
    script: { label: "Write a script", prompt: "Write a script" },
    hooks: { label: "Come up with hooks", prompt: "Come up with hooks" },
    plan: { label: "Build a content plan", prompt: "Build a content plan" },
  },
};

export function okiNextChip(id: OkiNextId, lang: OkiNextLang): OkiNextChip {
  const row = COPY[lang][id];
  return { id, label: row.label, prompt: row.prompt };
}

export type OkiChatChipContext = {
  lastAnswer?: string | undefined;
  answerKind?: "text" | "cards" | "ask_act" | "hooks" | undefined;
  answerCta?: string | undefined;
  socials?: number | undefined;
  hasInstagram?: boolean | undefined;
  paid?: boolean | undefined;
  hasKnowledge?: boolean | undefined;
  /** Человек уже выбрал действие в одном из недавних сообщений: ведём до конца, без общих чипов. */
  actionInProgress?: boolean | undefined;
  /** У выбранного аккаунта уже есть готовый разбор. */
  analyzed?: boolean | undefined;
  analyzedHandle?: string | null | undefined;
};

/** Сообщение человека - выбор действия (чип, интент или прикреплённое видео). */
export function isOkiActionChoice(text: string | undefined): boolean {
  if (!text) return false;
  return detectOkiNextFromUser(text) !== null || chatMessageHasVideo(text) || isTemplateOrVisualGenRequest(text);
}

export type OkiDialogueStage = "strategy" | "content" | "production" | "other";

const STRATEGY_RE = /позиционир|распаков|ниш[аеиуы]|целев[а-я]* аудитор|аудитори|стратеги|границ|ценност|концепц|гипотез|экспертн|миссия|уникальн|боли (клиент|аудитор)|кто (ты|я) |о себе|интерес[аы]|позиция|бренд|positioning|strategy|audience|niche|unpack/;
const CONTENT_RE = /рубрик|хук|сценари|контент-план|контент план|идеи (для|постов|роликов)|тем[ыа] (для|роликов|постов)|направлени[яй] контент|script|hooks?\b|content plan|rubric/;
const PRODUCTION_RE = /сделать видео|сделай видео|сними|снять|смонтир|собери (видео|ролик|reels|рилс)|собрать (видео|ролик|reels|рилс)|подложк|нейросет|прикреп|из галере|готов[а-я]* (видео|ролик)|make (a )?video|backing video|edit (a )?video/;

/**
 * Этап диалога для подсказок следующего шага. Стратегия (распаковка, позиционирование, ниша, аудитория, границы)
 * - не толкаем к производству видео. Контент (рубрики, хуки, сценарии, план) - контентные шаги.
 * Производство - только если человек сам просит видео/Reels.
 */
export function detectOkiDialogueStage(lastUser?: string, lastAnswer?: string): OkiDialogueStage {
  const u = (lastUser ?? "").toLowerCase().replace(/ё/g, "е");
  const a = (lastAnswer ?? "").toLowerCase().replace(/ё/g, "е").replace(TAG_RE_STAGE, "");
  if (PRODUCTION_RE.test(u) || chatMessageHasVideo(lastUser ?? "")) return "production";
  if (/^(продолжить распаковку|уточнить позиционирование|keep unpacking|refine positioning)$/.test(u.trim())) return "strategy";
  if (CONTENT_RE.test(u) || /^(перейти к направлениям контента|move to content directions)$/.test(u.trim())) return "content";
  if (STRATEGY_RE.test(u)) return "strategy";
  if (CONTENT_RE.test(a)) return "content";
  if (STRATEGY_RE.test(a)) return "strategy";
  return "other";
}

const TAG_RE_STAGE = /\[\[oki-next:[^\]]*\]\]/gi;

/** Шаги производства видео: на этапе стратегии и контента их не показываем. */
export const OKI_PRODUCTION_IDS: readonly OkiNextId[] = ["backing", "ideas", "neural", "images", "carousel", "mediaplan", "variant"];

/** Шаги этапов стратегии и контента, выбранные текстом/кнопкой: чтобы не предлагать их повторно. */
export function detectOkiStageChoice(text: string | undefined): OkiNextId | null {
  const t = (text ?? "").trim().toLowerCase().replace(/ё/g, "е").replace(/[.!]+$/, "");
  if (!t || t.length > 60) return null;
  if (/^(придумать|придумай|напиши|написать)? ?хуки$|^come up with hooks$|^hooks$/.test(t)) return "hooks";
  if (/^(написать|напиши) сценари[йи]$|^write (a )?script$/.test(t)) return "script";
  if (/^(собрать|собери|сделать|сделай) контент[- ]план$|^контент[- ]план$|^(build|make) (a )?content plan$/.test(t)) return "plan";
  if (/^продолжить распаковку$|^keep unpacking$/.test(t)) return "deepen";
  if (/^уточнить позиционирование$|^refine positioning$/.test(t)) return "positioning";
  if (/^перейти к направлениям контента$|^move to content directions$/.test(t)) return "directions";
  return null;
}

/** Последняя фраза ответа OKI, если это вопрос к пользователю (заканчивается на «?»). */
export function okiTrailingQuestion(answer: string | undefined): string | null {
  const text = stripOkiNextMarkup(answer ?? "").trim();
  if (!text.endsWith("?")) return null;
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const last = lines[lines.length - 1] ?? "";
  const parts = last.split(/(?<=[.!?])\s+/);
  const q = parts[parts.length - 1] ?? last;
  return q.endsWith("?") ? q : null;
}

function capFirst(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function questionOptionLabel(raw: string, first: boolean): string {
  let s = raw.trim().replace(/[?.!]+$/, "").trim();
  if (first) {
    s = s.replace(/^у тебя (уже )?есть\s+/i, "Есть ");
    s = s.replace(/^(тебе )?(удобнее|лучше|хочешь|нужно|нужен|нужна)\s+/i, "");
    s = s.replace(/^do you (already )?have\s+/i, "I have ");
  } else {
    s = s.replace(/^(тебе )?(удобнее|лучше|хочешь|нужно|сразу)\s+/i, "");
    s = s.replace(/^(would you rather|do you prefer to|prefer to|rather)\s+/i, "");
  }
  return capFirst(s.trim());
}

/** Варианты ответа на вопрос-выбор «A, или B?». Пусто, если вопрос открытый. */
export function okiQuestionAnswerChips(answer: string | undefined): OkiNextChip[] {
  const q = okiTrailingQuestion(answer);
  if (!q) return [];
  const parts = q.split(/,?\s+(?:или|or)\s+/i);
  if (parts.length < 2 || parts.length > 3) return [];
  const labels = parts.map((p, i) => questionOptionLabel(p, i === 0));
  if (labels.some((l) => l.length < 3 || l.length > 60)) return [];
  return labels.map((label, i) => ({ id: ("answer-" + (i + 1)) as OkiNextChipId, label, prompt: label }));
}

export function okiStageChips(stage: "strategy" | "content", lang: OkiNextLang): OkiNextChip[] {
  const ids: OkiNextId[] = stage === "strategy" ? ["deepen", "positioning", "directions"] : ["hooks", "script", "plan"];
  return ids.map((id) => okiNextChip(id, lang));
}

/** Кнопки под ответом OKI: по теме реплики, без повтора только что запрошенного действия. «Поставить в медиаплан» - только если в сообщении было видео. */
export function okiChatSuggestionChips(lang: OkiNextLang, lastUser?: string, extra?: OkiChatChipContext): OkiNextChip[] {
  const answer = extra?.lastAnswer;
  const canOfferContent = !lastUser || (!isScenarioAnswersBrief(lastUser) && !hasNoContentCreationDirective(lastUser));
  const completed = analyzedHandleFromText(answer);
  const handle = completed?.handle ?? extra?.analyzedHandle ?? null;
  const analyzed = Boolean(extra?.analyzed || completed || isAlreadyAnalyzedText(answer));

  const build = () => {
    const script: OkiNextChip = {
      id: "script",
      label: lang === "en" ? "Write a Reel script from the analysis" : "Написать сценарий ролика по разбору",
      prompt: analysisScriptPrompt(lang, handle),
    };
    const plan: OkiNextChip = {
      id: "plan",
      label: lang === "en" ? "Build a content plan" : "Собрать контент-план",
      prompt: analysisPlanPrompt(lang, handle),
    };
    return { script, plan };
  };
  const { script, plan } = build();

  if (canOfferContent && (completed || isAlreadyAnalyzedText(answer))) {
    const result: OkiNextChip[] = [script, plan];
    result.push(okiNextChip(extra?.paid === false ? "hooks" : "carousel", lang));
    return result;
  }

  const fork = Boolean(answer && [newcomerForkText("ru"), newcomerForkText("ru", true), newcomerForkText("en"), newcomerForkText("en", true)].includes(answer.trim()));
  if (fork && canOfferContent) {
    // Сам ответ уже предложил разобрать аккаунт или ответить на вопросы. Второй раз анализ не предлагаем.
    if (analyzed) return [script, plan];
    return [];
  }

  const chips = rawOkiChatSuggestionChips(lang, lastUser, extra);
  if (!analyzed) return chips;
  const out: OkiNextChip[] = [];
  for (const chip of chips) {
    const labelAnalyzes = /^(?:разобрать аккаунт|анализ аккаунта|analyze an account|analyze the account)$/iu.test(chip.label.trim());
    let replacement: OkiNextChip | undefined = chip;
    if (chip.id === "audit" || labelAnalyzes) {
      replacement = [script, plan, okiNextChip("hooks", lang)].find((c) =>
        !chips.some((x) => x.id === c.id) && !out.some((x) => x.id === c.id));
    } else if (chip.id === "script") {
      replacement = script;
    } else if (chip.id === "plan") {
      replacement = plan;
    }
    if (replacement && !out.some((c) => c.id === replacement!.id)) out.push(replacement);
  }
  if (chips.length >= 2 && out.length < 2) {
    for (const c of [script, plan, okiNextChip("hooks", lang)]) {
      if (!out.some((x) => x.id === c.id)) out.push(c);
      if (out.length >= 2) break;
    }
  }
  return out;
}

function rawOkiChatSuggestionChips(lang: OkiNextLang, lastUser?: string, extra?: OkiChatChipContext): OkiNextChip[] {
  // Под хуками, выбором действия, ошибкой/повтором, экраном подписки, прямым вопросом и готовым результатом сценария общие чипы не дублируем.
  if (shouldSuppressOkiChips(extra)) return [];
  if (lastUser && isScenarioAnswersBrief(lastUser)) return [];
  // Пользователь прямо запретил запускать создание/сборку контента или попросил ответ без кнопок/виджетов.
  if (lastUser && hasNoContentCreationDirective(lastUser)) return [];
  // После короткого одобрения («Супер»/«Отлично»/«Давай») не накидываем лишние чипы-допродажи.
  if (lastUser && isShortApprovalFollowUp(lastUser)) return [];
  // OKI задал уточняющий вопрос: вопрос-выбор «A, или B?» - даём варианты ответа вместо общих подсказок.
  if (okiTrailingQuestion(extra?.lastAnswer)) {
    const options = okiQuestionAnswerChips(extra?.lastAnswer);
    if (options.length >= 2) return options;
    // Открытый уточняющий вопрос после выбранного шага - ждём ответ, общий блок не нужен.
    if (detectOkiStageChoice(lastUser) || isOkiActionChoice(lastUser)) return [];
  }
  // Человек выбрал действие - ведём его до конца этого действия, общие подсказки не показываем.
  if (extra?.actionInProgress || isOkiActionChoice(lastUser)) return [];
  // Человек выбрал конкретный сценарий (контент-план, хуки, сценарий...) - остаёмся внутри него, без кнопок на другие задачи.
  const pickedTask = detectOkiStageChoice(lastUser);
  if (pickedTask === "plan" || pickedTask === "hooks" || pickedTask === "script") return [];
  // Идёт сборка контент-плана (OKI уточняет или человек отвечает) - не уводим в хуки/сценарии.
  if (isOkiContentPlanFlow(extra?.lastAnswer)) return [];
  // Этап стратегии или контента: контекстные шаги внутри чата, без преждевременного «Сделать видео» / «Придумать Reels».
  const stage = detectOkiDialogueStage(lastUser, extra?.lastAnswer);
  if (stage === "strategy" || stage === "content") {
    const chosen = detectOkiStageChoice(lastUser);
    return okiStageChips(stage, lang).filter((chip) => chip.id !== chosen);
  }
  const hasVideo = Boolean(lastUser && chatMessageHasVideo(lastUser));
  const ctx: OkiNextContext = {
    lang,
    socials: extra?.socials ?? 0,
    hasInstagram: extra?.hasInstagram ?? false,
    paid: extra?.paid ?? false,
    hasKnowledge: extra?.hasKnowledge ?? false,
    ...(lastUser !== undefined ? { lastUser } : {}),
    ...(extra?.lastAnswer !== undefined ? { lastAnswer: extra.lastAnswer } : {}),
    hasVideo,
  };
  const asked = lastUser ? detectOkiNextFromUser(lastUser) : null;
  const resolved = extra?.lastAnswer ? resolveOkiNextChips(extra.lastAnswer, ctx) : { chips: okiNextChips(fallbackOkiNextIds(ctx), lang) };
  const ids = resolved.chips.map((chip) => chip.id).filter(isOkiNextId).filter((id) => id !== asked && (hasVideo || id !== "mediaplan"));
  for (const id of fallbackOkiNextIds(ctx)) {
    if (id === asked || ids.includes(id) || (!hasVideo && id === "mediaplan")) continue;
    ids.push(id);
    if (ids.length >= 4) break;
  }
  if (ids.length < 2) {
    for (const id of ["backing", "unpack", "audit", "connect", "neural"] as const) {
      if (id === asked || ids.includes(id) || (id === "connect" && okiHasConnectedAccount(ctx))) continue;
      ids.push(id);
      if (ids.length >= 2) break;
    }
  }
  if (hasVideo && asked !== "mediaplan" && !ids.includes("mediaplan")) ids.unshift("mediaplan");
  const paid = extra?.paid ?? false;
  const planIds = filterOkiNextIdsForPlan(dropConnectIfConnected(ids, ctx), paid).filter((id) => id !== asked || ids.length < 2);
  return withoutConnectChip(okiNextChips(planIds.slice(0, 4), lang, paid), ctx, paid);
}

/** В демо-доступе (без подписки) эти шаги закрыты: чипы на них не показываем. */
export const OKI_DEMO_LOCKED_IDS: readonly OkiNextId[] = ["audit", "neural", "images", "carousel", "unpack"];

/** Шаги, которые реально доступны в демо-доступе, по порядку приоритета. */
export const OKI_DEMO_FALLBACK_IDS: readonly OkiNextId[] = ["backing", "connect", "ideas", "variant"];

export function filterOkiNextIdsForPlan(ids: readonly OkiNextId[], paid: boolean): OkiNextId[] {
  if (paid) return [...ids];
  const out = ids.filter((id) => !OKI_DEMO_LOCKED_IDS.includes(id));
  for (const id of OKI_DEMO_FALLBACK_IDS) {
    if (out.length >= 2) break;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function okiNextChips(ids: readonly OkiNextId[], lang: OkiNextLang, paid = true): OkiNextChip[] {
  const seen = new Set<OkiNextId>();
  const out: OkiNextChip[] = [];
  for (const id of filterOkiNextIdsForPlan(ids, paid)) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(okiNextChip(id, lang));
    if (out.length === 4) break;
  }
  return out;
}

const TAG_RE = /\[\[oki-next:([a-z,\s]+)\]\]/gi;
const JSON_RE = /\{\s*"oki_next"\s*:\s*\[(.*?)\]\s*\}/gis;
const OPEN_TAG_RE = /\[\[oki-next:[^\]]*$/i;
const OPEN_JSON_RE = /\{\s*"oki_next"\s*:[^}]*$/i;

function idsFromList(raw: string): OkiNextId[] {
  const out: OkiNextId[] = [];
  for (const part of raw.split(/[,\s]+/)) {
    const id = part.trim().replace(/^["']|["']$/g, "").toLowerCase();
    if (isOkiNextId(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Убрать метку шагов из видимого текста. Незакрытый хвост при потоке тоже прячем. */
export function stripOkiNextMarkup(raw: string): string {
  return raw
    .replace(TAG_RE, " ")
    .replace(JSON_RE, " ")
    .replace(OPEN_TAG_RE, "")
    .replace(OPEN_JSON_RE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function parseOkiNextMarkup(raw: string): { text: string; ids: OkiNextId[] } {
  const ids: OkiNextId[] = [];
  const tag = raw.matchAll(TAG_RE);
  for (const m of tag) ids.push(...idsFromList(m[1] ?? ""));
  const json = raw.matchAll(JSON_RE);
  for (const m of json) ids.push(...idsFromList(m[1] ?? ""));
  const unique: OkiNextId[] = [];
  for (const id of ids) if (!unique.includes(id)) unique.push(id);
  return { text: stripOkiNextMarkup(raw), ids: unique.slice(0, 4) };
}

export function detectOkiNextFromUser(text: string): OkiNextId | null {
  const t = text.trim().toLowerCase().replace(/ё/g, "е");
  if (!t) return null;
  if (/подключ[а-я]* аккаунт|connect account|как подключить (instagram|tiktok|youtube|аккаунт)/i.test(t))
    return "connect";
  if (/разбор аккаунт|разобрать аккаунт|analyze (an |the )?account|account analysis/i.test(t)) return "audit";
  if (/придумать reels|come up with reels/i.test(t)) return "ideas";
  if (/видео нейросет|ai video|create ai video/i.test(t)) return "neural";
  if (/создать картинк|create images|сделай картинк/i.test(t)) return "images";
  if (/карусел|carousel/i.test(t)) return "carousel";
  if (/подложк|backdrop \+ hook|backing video/i.test(t)) return "backing";
  if (/экспресс-распаков|express knowledge|база знаний о тебе/i.test(t) && t.length < 80) return "unpack";
  if (/медиаплан|media plan/i.test(t)) return "mediaplan";
  if (/еще вариант|another version|ещё вариант/i.test(t)) return "variant";
  if (/что ты умеешь|what can you do/i.test(t)) return null;
  return null;
}

export function isConnectAccountQuestion(text: string): boolean {
  if (isWhyConnectSocialsQuestion(text)) return false;
  return detectOkiNextFromUser(text) === "connect" || /как подключить/i.test(text);
}

export function isAuditAccountQuestion(text: string): boolean {
  return detectOkiNextFromUser(text) === "audit";
}

/** Ник Instagram из сообщения: @name, ссылка или короткое имя после просьбы о разборе. */
export function parseInstagramHandle(text: string): string | null {
  const raw = text.trim();
  if (!raw || raw.length > 120) return null;
  const link = raw.match(/(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{2,30})\/?/i);
  if (link?.[1] && !/^(p|reel|reels|stories|explore)$/i.test(link[1])) return link[1].replace(/\.$/, "");
  const at = raw.match(/^@([A-Za-z0-9._]{2,30})$/);
  if (at?.[1]) return at[1];
  if (/^[A-Za-z0-9._]{2,30}$/.test(raw) && /[A-Za-z]/.test(raw)) return raw;
  return null;
}

function topicOf(ctx: OkiNextContext): OkiNextId | "capabilities" | "content" | null {
  if (ctx.capabilitiesReply) return "capabilities";
  const fromUser = ctx.lastUser ? detectOkiNextFromUser(ctx.lastUser) : null;
  if (fromUser) return fromUser;
  const a = (ctx.lastAnswer ?? "").toLowerCase();
  if (/подключ/.test(a) && /instagram|tiktok|аккаунт/.test(a) && !okiHasConnectedAccount(ctx)) return "connect";
  if (/разбор/.test(a) && /аккаунт|instagram/.test(a)) return "audit";
  if (/карусел/.test(a)) return "carousel";
  if (/картинк/.test(a)) return "images";
  if (/нейросет|идеи для видео|ролик/.test(a)) return "neural";
  return null;
}

function take(ids: OkiNextId[], n = 4): OkiNextId[] {
  const out: OkiNextId[] = [];
  for (const id of ids) {
    if (!out.includes(id)) out.push(id);
    if (out.length === n) break;
  }
  return out;
}

/** Запасные шаги: всегда 2-4 действия по состоянию и теме последнего хода. */
export function fallbackOkiNextIds(ctx: OkiNextContext): OkiNextId[] {
  const topic = topicOf(ctx);
  const free = !ctx.paid;
  const noSocial = !okiHasConnectedAccount(ctx);

  if (topic === "ideas") {
    return take([free ? "backing" : "neural", "variant", noSocial ? "connect" : "audit", free ? "unpack" : "carousel"]);
  }
  if (topic === "connect") {
    return take(["audit", "neural", "carousel", free ? "backing" : "images"]);
  }
  if (topic === "audit") {
    return take(["neural", "carousel", "images", free ? "backing" : "mediaplan"]);
  }
  if (topic === "neural" || topic === "images" || topic === "carousel" || topic === "variant" || topic === "content") {
    const other: OkiNextId = topic === "carousel" ? "images" : topic === "images" ? "carousel" : "carousel";
    return take(["mediaplan", "variant", other, noSocial ? "connect" : "audit"]);
  }
  if (topic === "backing") {
    return take([free ? "unpack" : "neural", "carousel", noSocial ? "connect" : "audit", "images"]);
  }
  if (topic === "unpack") {
    return take([free ? "backing" : "neural", noSocial ? "connect" : "audit", "carousel", "images"]);
  }
  if (topic === "mediaplan") {
    return take(["variant", "neural", "carousel", noSocial ? "connect" : "audit"]);
  }
  if (topic === "capabilities" || noSocial) {
    if (free) return take([noSocial ? "connect" : "audit", "backing", "unpack", "neural"]);
    return take([noSocial ? "connect" : "audit", "neural", "carousel", "images"]);
  }
  if (!ctx.hasKnowledge && free) return take(["backing", "unpack", "audit", "neural"]);
  if (!ctx.hasInstagram) return take(["audit", "neural", "carousel", "images"]);
  return take(["audit", "neural", "carousel", "images"]);
}

function chipsForVideo(ids: readonly OkiNextId[], ctx: OkiNextContext): OkiNextId[] {
  const allowed = (id: OkiNextId) => ctx.hasVideo === true || id !== "mediaplan";
  const next = ids.filter(allowed);
  if (next.length < 2) {
    for (const id of fallbackOkiNextIds(ctx)) {
      if (!allowed(id) || next.includes(id)) continue;
      next.push(id);
      if (next.length >= 4) break;
    }
  }
  if (ctx.hasVideo === true && !next.includes("mediaplan")) next.unshift("mediaplan");
  return next.slice(0, 4);
}

/** Соцсеть уже подключена: чип «Подключить аккаунт» не предлагаем (добавить ещё - только по явной просьбе человека). */
export function okiHasConnectedAccount(ctx: { socials?: number | undefined; hasInstagram?: boolean | undefined }): boolean {
  return (ctx.socials ?? 0) > 0 || ctx.hasInstagram === true;
}

/** Последний фильтр: демо-добивка тоже не возвращает «Подключить аккаунт», если соцсеть уже подключена. */
function withoutConnectChip(chips: OkiNextChip[], ctx: OkiNextContext, paid: boolean): OkiNextChip[] {
  if (!okiHasConnectedAccount(ctx)) return chips;
  const out = chips.filter((c) => c.id !== "connect");
  if (out.length >= 2 || chips.length === 0) return out;
  const pad: OkiNextId[] = paid ? ["neural", "carousel", "variant"] : ["backing", "ideas", "variant"];
  for (const id of pad) {
    if (out.length >= 2) break;
    if (!out.some((c) => c.id === id)) out.push(okiNextChip(id, ctx.lang));
  }
  return out;
}

function dropConnectIfConnected(ids: readonly OkiNextId[], ctx: OkiNextContext): OkiNextId[] {
  return okiHasConnectedAccount(ctx) ? ids.filter((id) => id !== "connect") : [...ids];
}

export function resolveOkiNextChips(rawAnswer: string, ctx: OkiNextContext): { text: string; chips: OkiNextChip[] } {
  const parsed = parseOkiNextMarkup(rawAnswer);
  const fallback = dropConnectIfConnected(fallbackOkiNextIds(ctx), ctx);
  const modelIds = dropConnectIfConnected(parsed.ids, ctx);
  const ids = chipsForVideo(modelIds.length >= 2 ? modelIds.slice(0, 4) : fallback, ctx);
  const chips = okiNextChips(ids.length >= 2 ? ids : chipsForVideo(fallback, ctx), ctx.lang, ctx.paid);
  return {
    text: parsed.text,
    chips: withoutConnectChip(chips.length >= 2 ? chips : okiNextChips(chipsForVideo(fallback, ctx), ctx.lang, ctx.paid), ctx, ctx.paid),
  };
}

export function connectAccountGuide(lang: OkiNextLang, alreadyConnected: boolean): string {
  if (lang === "en") {
    return alreadyConnected
      ? "You already have a connected account. Pick a network right here to add another one - the login window will open, and once you sign in the account will connect right away."
      : "Pick a network right here - the login window will open, and once you sign in the account will connect right away.";
  }
  return alreadyConnected
    ? "Аккаунт уже подключён. Выбери соцсеть прямо здесь, чтобы добавить ещё один - откроется окно входа, и после авторизации аккаунт сразу подключится."
    : "Выбери соцсеть прямо здесь - откроется окно входа, и после авторизации аккаунт сразу подключится.";
}

export function auditAskHandle(lang: OkiNextLang): string {
  return lang === "en"
    ? "Send the @handle or Instagram link. A link is enough for a quick public breakdown, without connecting the account. Connecting is optional later, only if you want deeper analytics."
    : "Пришли @ник или ссылку на Instagram. Для быстрого разбора хватит ссылки, подключать аккаунт не нужно. Подключение - по желанию, только если захочешь глубокую аналитику.";
}

export function auditNeedConnect(lang: OkiNextLang, handle: string): string {
  return lang === "en"
    ? `Got @${handle}. I’ll start a quick public breakdown without connecting the account. Connecting is optional later for deeper analytics.`
    : `Вижу @${handle}. Сейчас сделаю быстрый разбор по открытым данным, без подключения аккаунта. Подключение понадобится только если захочешь глубокую аналитику.`;
}

/** «Создать видео нейросетями»: в демо - честно про подписку, с подпиской - работаем прямо в чате без увода в разделы. */
export function neuralVideoGuide(lang: OkiNextLang, paid: boolean): string {
  if (lang === "en") {
    return paid
      ? "Tell me the topic right here in the chat - I’ll help write the scenario and start the AI video without leaving this chat."
      : "AI videos open with a subscription - see [Subscription](cabinet:subscription). In the demo you can already make a video with a backing clip: 5 are free.";
  }
  return paid
    ? "Напиши тему ролика прямо здесь в чате - помогу собрать сценарий и запустить видео нейросетями без перехода в другие разделы."
    : "Видео нейросетями открывается с подпиской - подробности в разделе [Подписка](cabinet:subscription). В демо-доступе уже можно сделать видео с подложкой: 5 штук бесплатно.";
}

export function isNeuralVideoQuestion(text: string): boolean {
  return detectOkiNextFromUser(text) === "neural" && text.trim().length < 80;
}

export function okiChipGuideAnswer(
  question: string,
  account?: { platform: string } | null,
  langHint?: OkiNextLang,
  paid?: boolean,
): { kind: "text"; text: string; cta?: "analyze_account" | "connect_account" } | null {
  const lang: OkiNextLang = langHint ?? resolveOkiReplyLang({ question });
  if (paid !== undefined && isNeuralVideoQuestion(question)) {
    return { kind: "text", text: neuralVideoGuide(lang, paid) };
  }
  if (isConnectAccountQuestion(question)) {
    return { kind: "text", cta: "connect_account", text: connectAccountGuide(lang, Boolean(account)) };
  }
  if (isAuditAccountQuestion(question)) {
    if (account?.platform === "instagram") {
      return {
        kind: "text",
        cta: "analyze_account",
        text:
          lang === "en"
            ? "I’ll analyze the selected Instagram right here. The breakdown will show up in this chat."
            : "Сейчас разберу выбранный Instagram прямо здесь. Итог появится в этом чате.",
      };
    }
    return { kind: "text", text: auditAskHandle(lang) };
  }
  return null;
}

/** Короткая добавка к системному промпту: проактивность и метка шагов. */
export function okiNextPromptRule(): string {
  return "Веди сам как напарник: делай работу за человека («Давай я сам соберу...», «Могу прямо сейчас...»), без сухого домашнего задания. В конце ответа добавь строку [[oki-next:id,id]] с 2-4 id: connect, audit, neural, images, carousel, backing, unpack, mediaplan, variant. Без подписки - только backing, connect, ideas, variant. connect ставь, только если соцсеть ещё не подключена. Не повторяй только что запрошенное действие. Если выбранный аккаунт уже разобран, не предлагай audit и не проси снова прислать ник или ссылку: предложи script или plan на основе готового разбора. Если человек уже выбрал действие (чип, сценарий, прикрепил видео, написал «Сделать видео с подложкой», «Подключить аккаунт» и т.п.) - не добавляй строку [[oki-next]] и не предлагай другие действия: веди его по шагам до конца выбранного действия. Эту строку человеку не объясняй. Подсказки подбирай по этапу диалога: пока идёт стратегия, распаковка, позиционирование, ниша, аудитория или границы - только deepen, positioning, directions, без backing, ideas, neural и других шагов производства. На этапе контента (рубрики, хуки, сценарии, план) - hooks, script, plan. Шаги производства видео (backing, neural и т.п.) - только когда позиционирование уже собрано или человек сам просит видео/Reels, и перед этим уточни, есть ли у него свои видео. Все шаги - прямо в этом чате, без переходов в другие разделы.";
}

function shouldSuppressOkiChips(extra?: OkiChatChipContext): boolean {
  if (!extra) return false;
  if (extra.answerKind === "hooks" || extra.answerKind === "ask_act") return true;
  if (extra.answerCta === "retry_help" || extra.answerCta === "describe_product" || extra.answerCta === "connect_account" || extra.answerCta === "subscription_basic" || extra.answerCta === "subscription_full") return true;
  const text = extra.lastAnswer?.trim();
  if (!text) return false;
  if (
    text === questionsBranchText("ru") ||
    text === questionsBranchText("en") ||
    text === analysisBranchText("ru", false) ||
    text === analysisBranchText("ru", true) ||
    text === analysisBranchText("en", false) ||
    text === analysisBranchText("en", true) ||
    text === auditAskHandle("ru") ||
    text === auditAskHandle("en") ||
    text === helpRetryAnswer("ru").text ||
    text === helpRetryAnswer("en").text ||
    text === helpSubscriptionRequiredAnswer("ru").text ||
    text === helpSubscriptionRequiredAnswer("en").text
  ) {
    return true;
  }
  if (/сервер сейчас недоступен|server is unavailable/i.test(text)) return true;
  if (planLimitReason(text)) return true;
  return false;
}

const CONTENT_PLAN_FLOW_RE = /контент[- ]план|план на \d+ (дн|недел)|соберу план|content plan|\d+-day plan/i;

/** Ответ OKI ведёт сборку контент-плана: уточняет нишу/цель или выдаёт план. */
export function isOkiContentPlanFlow(answer: string | undefined): boolean {
  return CONTENT_PLAN_FLOW_RE.test(stripOkiNextMarkup(answer ?? ""));
}
