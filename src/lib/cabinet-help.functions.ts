import { localProductHookAnswer } from "./chat-account-analysis";
import { okiTextSmallTalk } from "./oki-text-small-talk";
import { createServerFn } from "@tanstack/react-start";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { keepAlive } from "./keep-alive.server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { saveHelpTurnFor } from "./onboarding-chat.functions";
import { moscowDateKey } from "./calendar-slots";
import { loadPublications } from "./publish-status.server";
import { loadSocialAccounts } from "./social-accounts.server";
import { formatSlotTime } from "./calendar-slots";
import { ASSISTANT_IDENTITY_EN, ASSISTANT_IDENTITY_RU, startInChatAnswer, connectedAccountsPromptRule, unknownAccountsPromptRule, verifiedConnectedAccounts, isAck, isGreeting, isHelpSection, looksLikeUnpackGate, rewriteDirectionToNiche, isIdentityQuestion, mentionsProvider, type HelpAnswer, type HelpBilling, type HelpCardItem, type HelpContext } from "./cabinet-help";
import { detectOkiAction, hasNoContentCreationDirective, isTemplateOrVisualGenRequest, okiActPerformText, okiActQuestion, okiActSelfText, parseOkiActChoice, questionLang, shouldBypassOkiHookWidget, shouldSkipOkiActOnboardingStub } from "./oki-act";
import { loadLastAskAct, loadOkiActWithoutAsking } from "./oki-act.server";
import type { AccountFacts } from "./next-step";
import { describeStateRu } from "./chat-proactive";
import { DEMO_YAPPING_LIMIT_MESSAGE, DEMO_YAPPING_LIMIT_MESSAGE_EN } from "./demo-limit";
import { isPlanQuestion } from "./oki-sales";
import { parseScenarioBriefCard, scenarioBriefPromptRule } from "./oki-scenario-cards";
import { carouselChatFormatRule, carouselStructureRules, isCarouselRequest } from "./carousel-structure";
import { audienceUnpackPromptRule, isAudienceUnpackRequest } from "./oki-audience-principles";
import { capVoiceReply } from "./oki-voice";
import { sanitizeDashes } from "./hook-text";
import { normalizeOkiAnswerDashes, normalizeOkiDashes, OKI_DASH_RULE_RU } from "./oki-dashes";
import { humanizeRussianText } from "./text-humanizer.server";
import { okiBlockText, type OkiBlock } from "./oki-gate";
import { buildPublishedAnswer, buildScheduleAnswer, classifyHelp, generateVoiceHelpText, resolveDay, streamVoiceHelpText, voiceGuideRu } from "./cabinet-help.server";
import { activeTopicPromptBlock, isActiveTopicFollowUp } from "./oki-active-topic";
import {
  isPhotoAnimationRequest,
  isRepeatedPhotoFollowUp,
  isVideoModelChoiceRequest,
  isVideoStylingRequest,
  okiDecember30ContextRule,
  okiDecember30Rules,
  attachedVideoContextPromptRule,
  contentPlanNeedNichePromptRule,
  contentPlanNeedNicheText,
  hasVideoInChatContext,
  isExistingPhoneVideosRequest,
  isShortApprovalFollowUp,
  isShortContentPlanRequest,
  isWhyConnectSocialsQuestion,
  phoneVideosPromptRule,
  reelLinkFallbackPromptRule,
  shortApprovalPromptRule,
  whyConnectSocialsPromptRule,
} from "./oki-approved-rules";
import { formatOverlayStateForPrompt } from "./oki-overlay-flow";
import { okiProfileTopicsRule, shouldRunChatModelChoice } from "./chat-model-choice";

export { shouldRunChatModelChoice } from "./chat-model-choice";
import { isConnectAccountQuestion, isNeuralVideoQuestion, okiChipGuideAnswer, parseInstagramHandle, stripOkiNextMarkup } from "./oki-next-steps";

/** Есть ли подписка (или владелец) - для ответа про видео нейросетями без вызова модели. */
async function loadNeuralPaid(userId: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadUserFeatures } = await import("./user-features");
    if ((await loadUserFeatures(supabaseAdmin, userId)).admin) return true;
    const { loadUnpackPaid } = await import("./unpack.server");
    return await loadUnpackPaid(userId);
  } catch {
    return false;
  }
}
import { resolveOkiReplyLang, type OkiReplyLang } from "./oki-reply-lang";
import { formatPublicInstagramAudit } from "./oki-public-audit";
import { analyzedHandleFromText, alreadyAnalyzedText, explicitAnalysisHandle, sameHandle, stripAnalysisLabels } from "./oki-analysis-display";
import { isAuditAccountQuestion } from "./oki-next-steps";
import { analysisBranchText, detectDec20Choice, okiPlanPromptRule, questionsBranchText } from "./oki-dec20-funnel";
import {
  hasReelIdeaTopic,
  helpRetryAnswer,
  helpSubscriptionRequiredAnswer,
  isReelIdeasRequest,
  looksLikeGenericHelpMenu,
  reelIdeasNeedTopicAnswer,
  reelIdeasPromptRule,
} from "./oki-reel-ideas";

const POSTER_BUCKET = "reel-posters";
const SIGNED_URL_TTL = 3600;

export const contextSchema = z.object({
  section: z.string().refine(isHelpSection),
  calendarDay: z.string().nullable().optional(),
  scheduledCount: z.number().optional(),
  libraryReady: z.number().optional(),
  libraryArchive: z.number().optional(),
  socials: z.array(z.string()).optional(),
  autopilotOn: z.boolean().optional(),
  autopilotMode: z.string().nullable().optional(),
  /** Активный аккаунт, выбранный в шапке «Чата» (null - «Без аккаунта»). */
  chatAccount: z
    .object({ id: z.string().max(120).optional(), platform: z.string().max(20), username: z.string().max(80) })
    .nullable()
    .optional(),
  lang: z.enum(["ru", "en"]).optional(),
  /** Последние ходы этого чата: короткое продолжение держит начатую тему. */
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(OKI_INPUT_MAX) }))
    .max(12)
    .optional(),
  /** Активное состояние задачи «Видео с текстовой подложкой» в чате OKI (защита от потери контекста). */
  overlayState: z
    .object({
      stage: z.enum(["awaiting_video", "hooks_offered", "awaiting_extra_text", "awaiting_confirmation", "rendering", "done"]),
      videoName: z.string().max(200).nullable().optional(),
      selectedHeadline: z.string().max(200).nullable().optional(),
      extraText: z.string().max(100).nullable().optional(),
    })
    .nullable()
    .optional(),
});

function helpLang(
  data: { question: string; context?: { lang?: OkiReplyLang | undefined } | null },
): OkiReplyLang {
  return resolveOkiReplyLang({ question: data.question, uiLang: data.context?.lang ?? null });
}

export const askCabinetHelp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        question: z.string().trim().min(1).max(OKI_INPUT_MAX),
        context: contextSchema,
        /** Ход в ленте: сервер сам сохраняет сообщение и ответ, перезагрузка их не теряет. */
        turn: z
          .object({
            id: z.string().max(80),
            at: z.number(),
            section: z.string().max(40).optional(),
            /** Сообщение точно останется в ленте (разговор, вопрос, после итогов) - сохранить сразу. */
            keep: z.boolean().optional(),
          })
          .optional(),
        /** Голосовой вопрос: короткий быстрый ответ, без полного гида кабинета. */
        voice: z.boolean().optional(),
        /** Модель ИИ, выбранная в поле ввода «Чата» (ai-models.ts). Нет или «Скоро» - «Смарт-режим». */
        model: z.string().max(60).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling }> => {
    const base = data.turn
      ? {
          id: data.turn.id,
          at: data.turn.at,
          user: data.question,
          ...(data.turn.section ? { section: data.turn.section } : {}),
        }
      : null;
    // keepAlive: если страницу перезагрузили посреди ответа, сервер всё равно допишет ответ в историю.
    return keepAlive(
      (async () => {
        if (base && data.turn?.keep) await saveHelpTurnFor(context.userId, base);
        const res = await answerHelp(data, context.userId, data.turn?.id ?? null);
        // Нет подписки или ключа ИИ: модель не вызывалась. Сообщение остаётся в ленте с карточкой-заглушкой (текст совпадает с клиентским).
        if (base && !res.ok && res.blocked)
          await saveHelpTurnFor(context.userId, {
            ...base,
            answer: { kind: "text", text: okiBlockText(res.blocked, helpLang(data)), ...(res.account ? { billing: res.account } : {}) },
          });
        // Готовый ответ помощника пишем сами; «hooks» браузер доделает (переписать хуки или ответ онбординга).
        if (base && res.ok && res.intent === "help") await saveHelpTurnFor(context.userId, { ...base, answer: res.answer });
        return res;
      })(),
    );
  });


async function resolveOkiAction(
  userId: string,
  question: string,
  ctx?: Pick<z.infer<typeof contextSchema>, "history" | "overlayState">,
): Promise<{ ok: true; intent: "help"; answer: HelpAnswer } | null> {
  const lang = questionLang(question);
  // Повторное фото с коротким подтверждением продолжает исходный запрос - отвечает модель с историей.
  if (
    isRepeatedPhotoFollowUp(question, ctx?.history) &&
    (ctx?.history ?? []).some((h) => h.role === "user" && (isPhotoAnimationRequest(h.text) || isVideoModelChoiceRequest(h.text)))
  )
    return null;
  const choice = parseOkiActChoice(question);
  if (choice) {
    const pending = await loadLastAskAct(userId);
    if (pending) {
      if (
        choice === "oki" &&
        shouldSkipOkiActOnboardingStub({
          pendingAction: pending.action,
          pendingUserText: pending.userText,
          hasWorkshopReel: pending.hasWorkshopReel,
          history: ctx?.history,
          overlayState: ctx?.overlayState,
        })
      ) {
        return null;
      }
      if (choice !== "self" && pending.action === "hooks") {
        return { ok: true, intent: "help", answer: await chatHooksAnswer(userId, lang) };
      }
      const text = choice === "self" ? okiActSelfText(pending.action, lang) : okiActPerformText(pending.action, lang);
      return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(userId, text) } };
    }
  }
  const action = detectOkiAction(question);
  if (!action) return null;
  if (action === "hooks") return { ok: true, intent: "help", answer: await chatHooksAnswer(userId, lang) };
  if (await loadOkiActWithoutAsking(userId)) {
    return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(userId, okiActPerformText(action, lang)) } };
  }
  return { ok: true, intent: "help", answer: { kind: "ask_act", text: okiActQuestion(lang), action } };
}

/** «База знаний о тебе» человека (с учётом выбранного аккаунта) для промпта OKI. Сбой - пусто. */
async function loadPortraitLine(userId: string, accountId?: string | null): Promise<string> {
  try {
    const server = await import("./author-unpack.server");
    const { memoryPortraitPromptLine, memoryLayersPromptLine, buildMemoryPortrait } = await import("./memory-portrait");
    if (accountId) {
      const resolved = await server.loadMemoryForAccount(userId, accountId, "ru");
      if (resolved.layers.facts || resolved.layers.voice || resolved.layers.stories) {
        return memoryLayersPromptLine(resolved.layers);
      }
      if (resolved.portrait) return memoryPortraitPromptLine(resolved.portrait);
      return "";
    }
    const saved = await server.loadMemoryPortrait(userId);
    const layers = await server.loadMemoryLayers(userId);
    if (layers.facts || layers.voice || layers.stories) {
      return memoryLayersPromptLine(layers);
    }
    if (saved.text) return memoryPortraitPromptLine(saved.text);
    const res = await server.loadAuthorRow(userId);
    if (!res?.row?.confirmed_at) return "";
    const { parseAuthorProfile } = await import("./author-unpack");
    return memoryPortraitPromptLine(buildMemoryPortrait(parseAuthorProfile(res.row.profile), "ru"));
  } catch {
    return "";
  }
}

/** Что узнали о кредитах до вызова модели: админ не платит (oki-billing.server.ts). */
type CreditsRef = { admin: boolean; account?: import("./oki-billing.server").CreditAccount | null };

/** Кредитов меньше 1 - модель не зовём, в ленте карточка «Кредиты закончились». null - можно отвечать. */
async function creditsBlock(userId: string, question: string, ref: CreditsRef, lang?: "ru" | "en"): Promise<{ ok: false; error: string; blocked: OkiBlock; account: HelpBilling } | null> {
  const gate = await (await import("./oki-billing.server")).okiCreditsGate(userId);
  // Карточка «Кредиты закончились» показывает подписку, остаток 0 из N и дату нового пакета.
  if (!gate.ok) return { ok: false, error: okiBlockText("no_credits", lang ?? questionLang(question)), blocked: "no_credits", account: gate.info };
  ref.admin = gate.admin;
  ref.account = gate.account;
  return null;
}

/** Можно ли списывать кредиты за этот ответ OKI: за сбой сервера / заглушку повтора не списываем никогда. */
export function isBillableHelpResult(result: HelpResult): boolean {
  if (!result.ok) return false;
  if (result.answer.kind === "text") {
    if (result.answer.cta === "retry_help") return false;
    const t = result.answer.text.trim();
    if (
      t === helpRetryAnswer("ru").text ||
      t === helpRetryAnswer("en").text ||
      /сервер сейчас недоступен|server is unavailable/i.test(t) ||
      t === helpSubscriptionRequiredAnswer("ru").text ||
      t === helpSubscriptionRequiredAnswer("en").text
    ) {
      return false;
    }
  }
  return true;
}

/** Списать кредиты за ответ с моделью и приложить к ответу цену и остаток (строка под ответом в чате). */
async function withCharge<R extends HelpResult>(
  userId: string,
  turnId: string | null | undefined,
  ref: CreditsRef,
  run: () => Promise<R>,
  deferred?: { charge?: import("./oki-billing.server").PendingChatModelCharge },
): Promise<R> {
  const [{ collectAiUsage }, billing] = await Promise.all([import("./ai-usage.server"), import("./oki-billing.server")]);
  const { result, calls, scope } = await collectAiUsage(run);
  if (!calls.length && !deferred?.charge) return result;
  // Ответ не получился (сбой сервера, таймаут, заглушка повтора) - вызовы только в журнал, без списания кредитов.
  const billable = isBillableHelpResult(result);
  const info = calls.length
    ? await billing.chargeAiUsage({
        userId,
        calls,
        admin: ref.admin,
        billableKinds: billable ? billing.OKI_BILLABLE_CALL_KINDS : [],
        turnId: turnId ?? null,
        scope,
        account: ref.account ?? null,
      })
    : null;
  // Консилиум и отдельная модель: доплата считается после основного списания, под ответом - вся сумма.
  if (deferred?.charge && result.ok) {
    const combined = await billing.settleChatModelCharge({
      userId,
      pending: deferred.charge,
      base: info,
      previous: result.answer.billing,
    });
    return { ...result, answer: { ...result.answer, billing: combined } };
  }
  if (!info || !billable || !result.ok) return result;
  return { ...result, answer: { ...result.answer, billing: info } };
}

export async function answerHelp(
  data: { question: string; context: z.infer<typeof contextSchema>; voice?: boolean | undefined; model?: string | undefined },
  userId: string,
  turnId?: string | null,
  onDelta?: ((delta: string, full: string) => void) | undefined,
): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling }> {
  const delta = onDelta
    ? (part: string, full: string) => onDelta(normalizeOkiDashes(part), normalizeOkiDashes(full))
    : undefined;
  const res = await answerHelpUnnormalized(data, userId, turnId, delta);
  if (!res.ok) return { ...res, error: normalizeOkiDashes(res.error) };
  return { ...res, answer: normalizeOkiAnswerDashes(res.answer) };
}

async function answerHelpUnnormalized(
  data: { question: string; context: z.infer<typeof contextSchema>; voice?: boolean | undefined; model?: string | undefined },
  userId: string,
  turnId?: string | null,
  onDelta?: ((delta: string, full: string) => void) | undefined,
): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling }> {
  const lang = helpLang(data);
  // Структурированный бриф пошагового сценария («Сценарий: ...») всегда идёт напрямую в генерацию результата,
  // минуя справочные и кнопочные перехватчики (иначе «Разбор аккаунта» или «Подписка на продолжение» перехватываются).
  const scenarioCard = parseScenarioBriefCard(data.question);
  if (!scenarioCard) {
    // Справочный шаг не вызывает модель и доступен без подписки и подключённой соцсети.
    // Уже идёт конкретная тема или сценарий: короткое продолжение («И что делать?») отвечает модель по истории, без общих заготовок.
    const followUp = data.context.section === "chat" && isActiveTopicFollowUp(data.question, data.context.history);
    const start =
      data.context.section === "chat" && !followUp && startInChatAnswer(data.question)
        ? startInChatAnswer(data.question, data.context.chatAccount, await loadNeuralPaid(userId))
        : null;
    const account = data.context.section === "chat" ? data.context.chatAccount : null;
    const loadStored = () => import("./oki-analysis-state.server").then((m) => m.loadStoredChatAnalysis(userId, account));
    const historyAnalysis = [...(data.context.history ?? [])].reverse()
      .filter((h) => h.role === "assistant")
      .map((h) => analyzedHandleFromText(h.text))
      .filter((h): h is NonNullable<typeof h> => Boolean(h));
    const publicFromHistory = !account
      ? historyAnalysis.find((h) => h.public)
      : undefined;

    if (start) {
      const stored = await loadStored();
      if (stored) return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(helpLang(data), stored.username) } };
      if (publicFromHistory) return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(helpLang(data), publicFromHistory.handle) } };
      return { ok: true, intent: "help", answer: start };
    }
    const neuralPaid =
      data.context.section === "chat" && isNeuralVideoQuestion(data.question) ? await loadNeuralPaid(userId) : undefined;
    const genericAnalysis = data.context.section === "chat" &&
      (isAuditAccountQuestion(data.question) || detectDec20Choice(data.question) === "analysis");
    if (genericAnalysis) {
      const stored = await loadStored();
      if (stored) return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(lang, stored.username) } };
      if (publicFromHistory) return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(lang, publicFromHistory.handle) } };
    }
    const chipGuide = data.context.section === "chat" ? okiChipGuideAnswer(data.question, data.context.chatAccount, lang, neuralPaid) : null;
    if (chipGuide) return { ok: true, intent: "help", answer: chipGuide };
    const dec20 = data.context.section === "chat" ? detectDec20Choice(data.question) : null;
    if (dec20 === "questions")
      return { ok: true, intent: "help", answer: { kind: "text", cta: "unpack", text: questionsBranchText(lang) } };
    if (dec20 === "analysis") {
      const connected = data.context.chatAccount?.platform === "instagram";
      return {
        ok: true,
        intent: "help",
        answer: {
          kind: "text",
          text: analysisBranchText(lang, connected),
          ...(connected ? { cta: "analyze_account" as const } : {}),
        },
      };
    }
    if (data.context.section === "chat" && isReelIdeasRequest(data.question)) {
      const facts = await (await import("./oki-reel-ideas.server")).loadReelIdeaFacts(userId);
      if (!hasReelIdeaTopic(facts)) return { ok: true, intent: "help", answer: reelIdeasNeedTopicAnswer(lang) };
    }
    if (data.context.section === "chat" && !followUp && isShortContentPlanRequest(data.question)) {
      const facts = await (await import("./oki-reel-ideas.server")).loadReelIdeaFacts(userId);
      if (!hasReelIdeaTopic(facts)) {
        return { ok: true, intent: "help", answer: { kind: "text", text: contentPlanNeedNicheText(lang) } };
      }
    }
    const handleRaw = data.question.trim();
    const explicitHandle = data.context.section === "chat" ? explicitAnalysisHandle(handleRaw) : null;
    const handle =
      explicitHandle ??
      (data.context.section === "chat" && (/^@/.test(handleRaw) || /instagram\.com\//i.test(handleRaw))
        ? parseInstagramHandle(handleRaw)
        : null);
    if (handle) {
      const stored = account && sameHandle(account.username, handle) ? await loadStored() : null;
      if (stored) return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(lang, stored.username) } };
      if (historyAnalysis.some((h) => sameHandle(h.handle, handle)))
        return { ok: true, intent: "help", answer: { kind: "text", text: alreadyAnalyzedText(lang, handle) } };
      const { runPublicInstagramAudit } = await import("./oki-public-audit.server");
      const report = await runPublicInstagramAudit(handle, lang);
      const answer = formatPublicInstagramAudit(handle, lang, report);
      const memory = (await import("./oki-public-audit")).publicAuditMemoryText(handle, lang, report);
      if (memory) {
        const unpack = await import("./author-unpack.server");
        const seeded = await unpack.seedMemoryPortraitIfEmpty(userId, memory).catch(() => false);
        if (seeded) {
          const { splitMemoryPortrait } = await import("./memory-portrait");
          await unpack.saveMemoryLayers(userId, splitMemoryPortrait(memory, lang)).catch(() => false);
        }
      }
      return { ok: true, intent: "help", answer };
    }
    // Свободная беседа в текстовом чате: отвечаем на саму реплику, без состояния публикаций,
    // вызова модели, записи в Память и затрат. Явные «что делать» имеют приоритет выше.
    const smallTalk = !data.voice && data.context.section === "chat" && !followUp ? okiTextSmallTalk(data.question) : null;
    if (smallTalk) return { ok: true, intent: "help", answer: { kind: "text", text: smallTalk } };
    // Пользователь сам отправил оба поля аварийной формы. Только текстовые заготовки:
    // без вызова провайдера, квоты, кредитов, публикации или записи в «База знаний о тебе».
    const productDraft = data.context.section === "chat" ? localProductHookAnswer(data.question) : null;
    if (productDraft) return { ok: true, intent: "help", answer: productDraft };
  }
  // Серверная заглушка: проверка подписки и ключа ИИ ДО любого обращения к модели (экономит токены).
  const blocked = await (await import("./oki-gate.server")).checkOkiAccess(userId, undefined, Boolean(data.voice));
  if (blocked) return { ok: false, error: okiBlockText(blocked, lang), blocked };
  if (data.voice && !(await (await import("./oki-voice-access.server")).userCanOkiVoice(userId))) {
    return { ok: false, error: okiBlockText("subscription", lang), blocked: "subscription" };
  }
  if (!data.voice && data.context.section === "chat") {
    const { okiTextMode } = await import("./oki-text-mode.server");
    if (okiTextMode() === "unavailable") {
      return { ok: false, error: okiBlockText("not_configured", lang), blocked: "not_configured" } as const;
    }
  }
  const ref: CreditsRef = { admin: false };
  const deferred: { charge?: import("./oki-billing.server").PendingChatModelCharge } = {};
  return withCharge(userId, turnId, ref, async () => {
    // Консилиум или отдельный флагман: сырой черновик OKI в поток не отдаём - клиент видит статус ожидания,
    // а затем сразу финальный усиленный ответ с реальным списанием.
    const draftDelta = onDelta && (await suppressDraftStream(data, userId)) ? undefined : onDelta;
    let res = data.voice ? await answerHelpVoice(data, userId, ref) : await answerHelpPaid(data, userId, ref, draftDelta);
    // Память: после ответа - фоном достать факты о человеке из его сообщения (только платным, проверка внутри).
    // Вызов внутри сбора: если модель памяти ответит позже, он попадёт в журнал с 0 кредитов.
    const accountId = data.context.chatAccount?.id ?? null;
    if (isBillableHelpResult(res)) rememberLater(userId, data.question, data.voice ? "voice" : "chat", accountId);
    // Выбор нейросети в «Чате»: «Консилиум» (по умолчанию), одна из 4 флагманских моделей или «Своя нейросеть».
    if (!data.voice && data.context.section === "chat") {
      try {
        res = await applyChatModelChoice(res, data, userId, deferred);
        if (deferred.charge) deferred.charge.turnId = turnId ?? null;
      } catch (e) {
        console.error("[consilium] skipped", e instanceof Error ? e.message : "error");
      }
    }
    return res;
  }, deferred);
}

const SINGLE_MODEL_LABEL: Record<string, string> = {
  "grok-4.7": "Grok 4.7",
  "gpt-6.3-astra": "GPT-6.3 Astra",
  "claude-opus-5-6": "Claude Opus 5.6",
  "gemini-3.1-pro": "Gemini 3.1 Pro",
};

/** Активная платная подписка (от 1 690 ₽) или владелец - условие доступа к «Консилиуму». */
export async function consiliumSubscriptionAllowed(userId: string): Promise<boolean> {
  return loadNeuralPaid(userId);
}

/** Подавлять ли поток сырого черновика OKI: выбран режим, он настроен, запрос подходит и (для Консилиума) есть платная подписка. */
async function suppressDraftStream(
  data: { question: string; context: z.infer<typeof contextSchema>; voice?: boolean | undefined; model?: string | undefined },
  userId: string,
): Promise<boolean> {
  try {
    if (data.voice || data.context.section !== "chat") return false;
    const pricing = await import("./consilium-pricing");
    const choice = pricing.normalizeChatModel(data.model);
    if (choice === "own" || !shouldRunChatModelChoice(data.question, choice)) return false;
    const consilium = await import("./consilium.server");
    if (!consilium.consiliumConfigured()) return false;
    if (choice === "consilium" && !(await consiliumSubscriptionAllowed(userId))) return false;
    return true;
  } catch {
    return false;
  }
}

async function applyChatModelChoice<R extends HelpResult>(
  res: R,
  data: { question: string; context: z.infer<typeof contextSchema>; model?: string | undefined },
  userId: string,
  deferred: { charge?: import("./oki-billing.server").PendingChatModelCharge },
): Promise<R> {
  const pricing = await import("./consilium-pricing");
  const choice = pricing.normalizeChatModel(data.model);
  if (choice === "own") return res;
  const consilium = await import("./consilium.server");
  if (!consilium.consiliumConfigured()) return res;
  if (!res.ok || res.intent !== "help" || res.answer.kind !== "text") return res;
  if (!isBillableHelpResult(res)) return res;
  const q = data.question.trim();
  if (!shouldRunChatModelChoice(q, choice)) return res;
  // «Консилиум» - только с активной платной подпиской от 1 690 ₽ (и владельцу). Без неё - обычный ответ OKI.
  if (choice === "consilium" && !(await consiliumSubscriptionAllowed(userId))) return res;
  const draft = res.answer.text;
  if (!draft.trim()) return res;
  const lang = helpLang(data);
  const memoryContext = await okiMemory(userId, 1200, data.context.chatAccount?.id ?? null).catch(() => null);
  const usageApi = await import("./ai-usage.server");
  let text: string;
  let note: string;
  let extraUsage: Array<{ model: string; promptTokens: number; completionTokens: number; ok: boolean }> = [];
  if (choice === "consilium") {
    const out = await consilium.runConsilium({ question: q, draft, history: data.context.history, lang, memoryContext });
    if (!out.applied) return res;
    text = out.text;
    extraUsage = out.usage;
    note =
      lang === "en"
        ? "Consilium: " + out.experts + " of " + out.total + " participants worked on this answer."
        : "Консилиум: над ответом работали " + out.experts + " из " + out.total + " участников.";
  } else {
    const out = await consilium.runSingleModel(choice, { question: q, draft, history: data.context.history, lang, memoryContext });
    if (!out.applied) return res;
    text = out.text;
    extraUsage = out.usage;
    note = lang === "en" ? "Answer by " + SINGLE_MODEL_LABEL[choice] + "." : "Ответ модели " + SINGLE_MODEL_LABEL[choice] + ".";
  }
  // Цена = фактическая закупка всех вызовов этого ответа (черновик OKI + участники + синтез) × 2, минимум 1 кредит.
  const recorded = usageApi.peekAiUsageCalls().filter((c) => c.ok && !/memory|greeting/.test(c.kind));
  const recordedExtra = recorded.some((c) => c.kind.startsWith("consilium") || c.kind.startsWith("chat-model"));
  const calls = recordedExtra ? recorded : [...recorded, ...extraUsage.filter((u) => u.ok)];
  const target = pricing.creditsForPurchase(calls);
  deferred.charge = {
    target,
    turnId: null,
    experts: extraUsage.filter((u) => u.ok).length,
    label: choice,
  };
  return {
    ...res,
    answer: {
      ...res.answer,
      text: normalizeOkiDashes(text + "\n\n" + note),
    },
  };
}

function rememberLater(userId: string, message: string, source: "chat" | "voice", accountId?: string | null): void {
  void import("./oki-memory.server")
    .then((m) => m.rememberFromMessage(userId, message, source, undefined, accountId))
    .catch(() => {});
}

/** Сжатая память OKI для промпта; не дольше ms, чтобы ответ не ждал базу. */
async function okiMemory(userId: string, ms: number, accountId?: string | null): Promise<string | null> {
  try {
    const [block, portrait] = await Promise.all([
      (await import("./oki-memory.server")).memoryBlockWithin(userId, ms, accountId).catch(() => null),
      // Портрет из раздела «База знаний о тебе» (с учётом активного аккаунта) - в каждом ответе, текст и голос.
      Promise.race([loadPortraitLine(userId, accountId), new Promise<string>((r) => setTimeout(() => r(""), ms))]),
    ]);
    return [block, portrait].filter(Boolean).join("\n\n") || null;
  } catch {
    return null;
  }
}

async function answerHelpPaid(
  data: { question: string; context: z.infer<typeof contextSchema>; voice?: boolean | undefined; model?: string | undefined },
  userId: string,
  ref: CreditsRef = { admin: false },
  onDelta?: ((delta: string, full: string) => void) | undefined,
): Promise<{ ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling }> {
  const context = { userId };
  {
    // «Кто тебя создал?», «На какой модели ты работаешь?» - всегда один ответ, без ИИ и без названий моделей.
    if (isIdentityQuestion(data.question))
      return { ok: true, intent: "help", answer: { kind: "text", text: helpLang(data) === "en" ? ASSISTANT_IDENTITY_EN : ASSISTANT_IDENTITY_RU } };
    // Приветствие и короткое «ок/спасибо» - живой ответ по контексту (модель, при сбое - пул вариантов), без гейта по распаковке.
    if ((isGreeting(data.question) || isAck(data.question)) && !isActiveTopicFollowUp(data.question, data.context.history)) {
      const { answerCasual } = await import("./chat-greeting.server");
      const kind = isGreeting(data.question) ? "greeting" : "ack";
      const res = await answerCasual(data.question, kind, loadFacts(context.userId), context.userId, new Date(), data.model, helpLang(data));
      return { ok: true, intent: "help", answer: { kind: "text", text: res.text } };
    }
    const scenarioCard = parseScenarioBriefCard(data.question);
    let yappingDemoLimited = false;
    if (scenarioCard?.id === "yapping") {
      const { readYapingDemoQuota } = await import("./yaping-demo-limit.server");
      const quota = await readYapingDemoQuota(context.userId);
      if (!quota.unlimited && !quota.allowed) {
        const lang = helpLang(data);
        return {
          ok: true,
          intent: "help",
          answer: {
            kind: "text",
            text: lang === "en" ? DEMO_YAPPING_LIMIT_MESSAGE_EN : DEMO_YAPPING_LIMIT_MESSAGE,
          },
        };
      }
      yappingDemoLimited = !quota.unlimited;
    }
    if (!scenarioCard) {
      const acted = await resolveOkiAction(context.userId, data.question, data.context);
      if (acted) return acted;
    }
    // Дальше будет вызов модели: чат работает строго по балансу кредитов (без дневного лимита вопросов).
    const noCredits = await creditsBlock(context.userId, data.question, ref, helpLang(data));
    if (noCredits) return noCredits;
    let classified: Awaited<ReturnType<typeof classifyHelp>>;
    // Тариф и профиль человека: OKI честно и лично отвечает про платную версию, платным ничего не продаёт (oki-sales.ts).
    const sales = await import("./oki-sales.server");
    const activeAccountId = data.context.chatAccount?.id ?? null;
    const [facts, salesCtx, memory] = await Promise.all([
      loadFacts(context.userId),
      sales.loadSalesContext(context.userId),
      okiMemory(context.userId, 1500, activeAccountId),
    ]);
    if (!scenarioCard && isPlanQuestion(data.question)) {
      const lang = helpLang(data);
      const text = await sales.answerPlanQuestion(data.question, salesCtx, lang, data.model);
      return { ok: true, intent: "help", answer: { kind: "text", text } };
    }
    try {
      // Картинки и видео из вложений: читаем свои файлы из приватного бакета и отдаём модели как изображения/кадры (только после проверки доступа выше).
      const [chatImages, chatVideos, videoAnalysis] = await Promise.all([
        import("./chat-image-input.server"),
        import("./chat-video-input.server"),
        import("./oki-video-analysis"),
      ]);
      const lang = helpLang(data);
      const preparedVideos = chatVideos.prepareChatVideos(data.question);
      const prepared = chatImages.prepareChatQuestion(preparedVideos.text);
      const images = prepared.imageCount ? await chatImages.loadChatImages(context.userId, prepared.imagePaths) : [];
      const loadedVideos = preparedVideos.videoCount
        ? await chatVideos.loadChatVideoFrames(context.userId, preparedVideos.videos, { imageOffset: images.length })
        : { frames: [], summaries: [] };
      const allImages = [...images, ...loadedVideos.frames];
      const hasVideos = preparedVideos.videoCount > 0;
      const stateText = [facts ? stateLine(facts) : "", sales.salesStateLine(salesCtx)].filter(Boolean).join(". ") || null;
      const ideaFacts =
        !scenarioCard && !hasVideos && isReelIdeasRequest(data.question)
          ? await (await import("./oki-reel-ideas.server")).loadReelIdeaFacts(context.userId)
          : null;
      const topicRule = activeTopicPromptBlock(data.context.history, lang);
      const videoRule = hasVideos && isVideoStylingRequest(data.question)
        ? lang === "en"
          ? "The user attached a video. Base the styling and subtitles only on the attached video and the information the user provided."
          : "Пользователь прикрепил видео. Оформление и субтитры строй только по прикреплённому видео и информации от пользователя."
        : hasVideos
        ? videoAnalysis.okiVideoAnalysisPromptRule(
            preparedVideos.videoCount,
            videoAnalysis.isVideoAnalysisOnlyRequest(preparedVideos.text),
            lang,
          )
        : null;
      const baseRule = scenarioCard
        ? scenarioBriefPromptRule(scenarioCard, lang)
        : ideaFacts
          ? reelIdeasPromptRule(ideaFacts, lang)
          : null;
      // Ссылка на Reels: настоящий разбор ролика в контекст модели (при сбое - мягкий фолбэк с 2 путями в чате).
      const reelRule = await (await import("./oki-reel-link-context")).reelLinkContext(context.userId, data.question, lang);
      const reelFallbackRule = !reelRule ? reelLinkFallbackPromptRule(data.question, lang) : null;
      const hasVideoInContext = hasVideoInChatContext(data.question, data.context.history, data.context.overlayState?.videoName);
      const attachedVideoRule = hasVideoInContext ? attachedVideoContextPromptRule(lang) : null;
      const isPhoneVideos = isExistingPhoneVideosRequest(data.question);
      const phoneVideosRule = isPhoneVideos ? phoneVideosPromptRule(lang) : null;
      const shortApprovalRule = isShortApprovalFollowUp(data.question) ? shortApprovalPromptRule(lang) : null;
      const whyConnectRule = isWhyConnectSocialsQuestion(data.question) ? whyConnectSocialsPromptRule(lang) : null;
      const contentPlanRule =
        !scenarioCard && isShortContentPlanRequest(data.question) && !memory ? contentPlanNeedNichePromptRule(lang) : null;
      const [connectedRule, storedAnalysis] = await Promise.all([
        connectedAccountsRule(context.userId, data.question, lang),
        import("./oki-analysis-state.server").then((m) => m.loadStoredChatAnalysis(context.userId, data.context.chatAccount)),
      ]);
      const publicAnalysis = !storedAnalysis
        ? [...(data.context.history ?? [])].reverse().find((h) => h.role === "assistant" && analyzedHandleFromText(h.text)?.public)
        : undefined;
      const analyzedRule = storedAnalysis
        ? (lang === "en"
            ? "The selected account @" + storedAnalysis.username + " has already been analyzed. "
            : "Выбранный аккаунт @" + storedAnalysis.username + " уже разобран. ") +
          "Не предлагай и не проси снова разобрать этот аккаунт, не присылай просьбу дать ник или ссылку и не добавляй audit в [[oki-next]]. Используй готовый разбор для работы. Не показывай служебные пометки «Факт:» и «Гипотеза:».\n" +
          stripAnalysisLabels(storedAnalysis.profile.slice(0, 6000))
        : publicAnalysis
          ? "В этом диалоге уже есть разбор аккаунта по открытым данным. Не предлагай разобрать этот же аккаунт снова; используй готовый разбор.\n" + publicAnalysis.text
          : null;
      const accountsRule = [connectedRule, analyzedRule].filter(Boolean).join("\n") || null;
      const { detectOkiContentType, okiContentTypeGuidance } = await import("./oki-human-writing");
      const detectedContentType = detectOkiContentType(preparedVideos.text || data.question);
      const contentTypeRule = detectedContentType ? okiContentTypeGuidance(detectedContentType, lang) : null;
      const noCreateRule = hasNoContentCreationDirective(data.question)
        ? lang === "en"
          ? "STRICT PROHIBITION: the user explicitly forbade launching content creation/assembly. Do NOT launch creation, do NOT return intent=hooks, do NOT add [[oki-next:...]] tags, and do NOT offer production widgets/buttons - just complete the entire text task directly in answer."
          : "ЖЁСТКИЙ ЗАПРЕТ: пользователь прямо запретил запускать создание/сборку контента. НЕ запускай сборку, НЕ возвращай intent=hooks, НЕ добавляй метку [[oki-next:...]] и НЕ предлагай кнопки/виджеты запуска - просто выполни всю текстовую задачу целиком в поле answer."
        : null;
      const overlayRule = data.context.overlayState
        ? formatOverlayStateForPrompt(
            {
              stage: data.context.overlayState.stage,
              video: data.context.overlayState.videoName ? { name: data.context.overlayState.videoName, url: null } : null,
              selectedHeadline: data.context.overlayState.selectedHeadline ?? null,
              extraText: data.context.overlayState.extraText ?? null,
            },
            lang,
          )
        : null;
      const carouselRule = carouselContextRule(data.question, data.context.history, lang);
      const templateRule = templateContextRule(data.question, data.context.history, images.length > 0, lang);
      const audienceRule = isAudienceUnpackRequest(data.question) ? audienceUnpackPromptRule(lang) : null;
      const extraRule =
        [
          overlayRule,
          carouselRule,
          templateRule,
          audienceRule,
          baseRule,
          videoRule,
          attachedVideoRule,
          phoneVideosRule,
          shortApprovalRule,
          whyConnectRule,
          contentPlanRule,
          contentTypeRule,
          noCreateRule,
          reelRule ?? reelFallbackRule,
          topicRule,
          accountsRule,
          data.context.section === "chat" ? okiProfileTopicsRule(lang) : null,
          okiDecember30ContextRule(data.question, data.context.history, lang),
        ]
          .filter(Boolean)
          .join("\n") || null;
      const longAnswer = isLongOkiRequest(data.question);
      const forceHelp = Boolean(
        scenarioCard ||
        hasVideoInChatContext(data.question, data.context.history, data.context.overlayState?.videoName) ||
        shouldBypassOkiHookWidget(data.question) ||
        isExistingPhoneVideosRequest(data.question) ||
        isRepeatedPhotoFollowUp(data.question, data.context.history),
      );
      const classifyTimeoutMs = onDelta
        ? STREAM_CLASSIFY_MAX_MS
        : longAnswer
          ? LONG_CLASSIFY_TIMEOUT_MS
          : hasVideos
            ? CLASSIFY_TIMEOUT_MS + 25_000
            : allImages.length || scenarioCard
              ? CLASSIFY_TIMEOUT_MS + 15_000
              : CLASSIFY_TIMEOUT_MS;
      let streamedAny = false;
      const streamOpt = onDelta
        ? {
            forceHelp,
            onAnswerDelta: (delta: string, full: string) => {
              streamedAny = true;
              onDelta(delta, full);
            },
          }
        : undefined;
      const ask = (question: string, imgs: string[]) =>
        classifyHelpWithRetry(
          () =>
            withAbortTimeout(
              (signal) =>
                classifyHelp(question, data.context as HelpContext, stateText, data.model, context.userId, memory, imgs, lang, extraRule, signal, longAnswer, streamOpt),
              classifyTimeoutMs,
            ),
          () => !streamedAny,
        );
      if (!prepared.imageCount && !hasVideos) {
        classified = await ask(data.question, []);
      } else {
        const textWithImages = prepared.imageCount ? chatImages.questionWithImages(prepared, images.length) : prepared.text;
        const promptQuestion = hasVideos
          ? chatVideos.questionWithVideos(textWithImages, preparedVideos, loadedVideos, lang)
          : textWithImages;
        try {
          classified = await ask(promptQuestion, allImages);
        } catch (e) {
          // Провайдер не принял картинку/кадр (формат, размер): отвечаем по тексту и честно говорим, что медиа прочитать не вышло.
          const { XaiHttpError } = await import("./ai-client.server");
          const { OpenAiHttpError } = await import("./openai-client.server");
          const isHttp400 = (e instanceof XaiHttpError || e instanceof OpenAiHttpError) && e.status === 400;
          if (!allImages.length || !isHttp400) throw e;
          const fallbackImagesText = prepared.imageCount ? chatImages.questionWithImages(prepared, 0) : prepared.text;
          const fallbackVideosLoaded = {
            frames: [],
            summaries: loadedVideos.summaries.map((s) => ({ ...s, frameStart: null, frameEnd: null, frameCount: 0 })),
          };
          const fallbackQuestion = hasVideos
            ? chatVideos.questionWithVideos(fallbackImagesText, preparedVideos, fallbackVideosLoaded, lang)
            : fallbackImagesText;
          classified = await ask(fallbackQuestion, []);
        }
      }
    } catch (e) {
      if (isOkiNotPaidError(e)) {
        console.error("cabinet help classify blocked: no active paid subscription");
        return { ok: true, intent: "help", answer: helpSubscriptionRequiredAnswer(helpLang(data)) };
      }
      console.error("cabinet help classify failed", e instanceof Error ? e.message : "error");
      // ИИ не ответил после повтора: коротко просим повторить, без общего меню и чужого задания.
      return { ok: true, intent: "help", answer: helpRetryAnswer(helpLang(data)) };
    }
    // Хуки и ролики делаются в «Цехе»: чат - помощник, сам ничего не собирает.
    const hasVideoAttachment = hasVideoInChatContext(data.question, data.context.history, data.context.overlayState?.videoName);
    const bypassHookWidget =
      shouldBypassOkiHookWidget(data.question) ||
      isExistingPhoneVideosRequest(data.question) ||
      isRepeatedPhotoFollowUp(data.question, data.context.history);
    if (!scenarioCard && !hasVideoAttachment && !bypassHookWidget && classified.intent === "hooks") {
      const lang = helpLang(data);
      return { ok: true, intent: "help", answer: await chatHooksAnswer(context.userId, lang) };
    }
    if (classified.intent === "help" || scenarioCard || hasVideoAttachment || (bypassHookWidget && classified.intent === "hooks")) {
      const raw =
        classified.answer || "Не до конца понял вопрос - сформулируй чуть конкретнее, например: «как загрузить подложки».";
      if (looksLikeUnpackGate(raw) || looksLikeGenericHelpMenu(raw)) {
        if (isReelIdeasRequest(data.question)) {
          const facts = await (await import("./oki-reel-ideas.server")).loadReelIdeaFacts(context.userId);
          if (!hasReelIdeaTopic(facts)) return { ok: true, intent: "help", answer: reelIdeasNeedTopicAnswer(helpLang(data)) };
        }
        return { ok: true, intent: "help", answer: helpRetryAnswer(helpLang(data)) };
      }
      const text = humanizeRussianText(rewriteDirectionToNiche(mentionsProvider(raw) ? ASSISTANT_IDENTITY_RU : raw));
      if (scenarioCard?.id === "yapping" && yappingDemoLimited) {
        const { recordDemoYappingScenario } = await import("./yaping-demo-limit.server");
        keepAlive(
          recordDemoYappingScenario(context.userId, "oki-yapping").catch((e) =>
            console.error("yaping demo usage record failed", e instanceof Error ? e.message : "error"),
          ),
        );
      }
      return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(context.userId, text) } };
    }
    try {
      const items = await loadUserReels(context.userId);
      if (classified.intent === "library") {
        // «Мой контент» - только подтверждённые в «Цехе» ролики (T-80); архива больше нет - есть фильтр «Вышли».
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { filterApprovedOutputIds } = await import("./reel-approval");
        const approved = new Set(await filterApprovedOutputIds(supabaseAdmin, items.map((i) => i.id)));
        const lib = items.filter((i) => approved.has(i.id) || i.scheduledFor || i.published);
        const published = lib.filter((i) => i.published).length;
        const planned = lib.filter((i) => !i.published && i.scheduledFor).length;
        const unplanned = lib.length - published - planned;
        const text =
          `В библиотеке ${lib.length} ${reelWord(lib.length)}: в плане - ${planned}, ещё не в плане - ${unplanned}, вышли - ${published}.` +
          (unplanned > 0 ? " Могу помочь выбрать слоты и подготовить описание для них прямо здесь в чате." : "");
        return { ok: true, intent: "help", answer: { kind: "text", text: await withTask(context.userId, text) } };
      }
      if (classified.intent === "published") {
        const published = items
          .filter((i) => i.published)
          .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""))
          .slice(0, 10)
          .map(toCard);
        return { ok: true, intent: "help", answer: buildPublishedAnswer(published) };
      }
      const range = resolveDay(classified.period, classified.day ?? data.context.calendarDay ?? null);
      const scheduled = items
        .filter((i) => i.scheduledFor && i.day && i.day >= range.from && i.day <= range.to)
        .sort((a, b) => (a.scheduledFor ?? "").localeCompare(b.scheduledFor ?? ""))
        .map(toCard);
      return { ok: true, intent: "help", answer: buildScheduleAnswer(scheduled, range.label, range.calendarDay) };
    } catch (e) {
      console.error("cabinet help data failed", e instanceof Error ? e.message : "error");
      return { ok: false, error: "Не получилось загрузить данные. Попробуй ещё раз." };
    }
  }
}

function isOkiNotPaidError(e: unknown): boolean {
  return e instanceof Error && (e.name === "OkiNotPaidError" || e.message === "oki: no active paid subscription");
}

const CLASSIFY_TIMEOUT_MS = 60_000;
/** Долгий ответ: чуть больше, чем ждёт сама модель (OKI_CHAT_LONG_TIMEOUT_MS). */
const LONG_CLASSIFY_TIMEOUT_MS = 240_000;
/** Предохранительный потолок для потокового ответа (пока идут чанки, транспорт держит idle-таймаут 90 с). */
const STREAM_CLASSIFY_MAX_MS = 600_000;

/** Запрос на большой объём: контент-план или 10+ роликов/постов/идей. Такой ответ модель пишет дольше минуты. */
/** Правила структуры карусели, если текущий запрос или недавний диалог про карусель. */
function carouselContextRule(
  question: string,
  history: readonly { role?: string; text?: string; content?: string }[] | undefined,
  lang: "ru" | "en",
): string | null {
  const recent = (history ?? [])
    .slice(-4)
    .map((h) => String(h.text ?? h.content ?? ""))
    .join("\n");
  if (!isCarouselRequest(question) && !isCarouselRequest(recent)) return null;
  return [...carouselStructureRules(lang), carouselChatFormatRule(lang)].join("\n");
}

/** Правила работы с выбранным видео-/фотошаблоном прямо в чате OKI (без онбординга и без увода в другие разделы). */
function templateContextRule(
  question: string,
  history: readonly { role?: string; text?: string; content?: string }[] | undefined,
  hasAttachedImages: boolean,
  lang: "ru" | "en",
): string | null {
  const recentUser = (history ?? [])
    .slice(-6)
    .filter((h) => h.role === "user")
    .map((h) => String(h.text ?? h.content ?? ""))
    .join("\n");
  const isTemplate = isTemplateOrVisualGenRequest(question) || isTemplateOrVisualGenRequest(recentUser);
  if (!isTemplate || isCarouselRequest(question)) return null;
  if (lang === "en") {
    const mediaLine = hasAttachedImages
      ? "- The user already attached an image - use it with the chosen template and immediately provide the adapted scene/prompt and next concrete step right here in chat."
      : "- If this template needs a photo/reference (hero, portrait, product, or 2 photos for a start-to-end transition) and none is attached yet, briefly confirm the template (optionally 1-2 lines adapted to their niche) and ask them to attach their photo via «+» right here in chat so you can proceed immediately.";
    return [
      "TEMPLATE CONTEXT IN CHAT: the user picked a specific video or photo template and wants to work on it right here in this chat.",
      "- Stay strictly on the chosen template, keep it concise and practical, never ask 'Want to do it yourself, or should I do it?', never ask for 'a clip where you're on camera', never drop into generic onboarding ('Come up with hooks / Write a script / Build a content plan'), and never send the user to another cabinet page.",
      mediaLine,
      "- If the user replies 'You do it' in this template thread, stay on this exact template: ask specifically for the photo via «+» if still missing, or deliver the adapted template result immediately if no photo is missing.",
    ].join("\n");
  }
  const mediaLine = hasAttachedImages
    ? "- Фото уже прикреплено - опирайся именно на него и выбранный шаблон, сразу выдай адаптированную сцену/промпт и конкретный следующий шаг по шаблону прямо здесь в чате."
    : "- Если для этого шаблона нужно фото/референс (фото героя, портрет, продукт или 2 кадра для перехода) и фото ещё не прикреплено - коротко подтверди шаблон (при желании адаптируй 1-2 строками под нишу пользователя) и попроси прикрепить фото через «+» прямо здесь в чате (или 2 фото, если нужен стартовый и конечный кадр), чтобы сразу продолжить.";
  return [
    "КОНТЕКСТ ШАБЛОНА В ЧАТЕ: пользователь выбрал конкретный видео- или фотошаблон и работает с ним прямо здесь в чате.",
    "- Отвечай строго по выбранному шаблону, коротко и по делу, на «ты», с коротким тире (-), без общего онбординга.",
    "- НИКОГДА не спрашивай «Хочешь сделать сам, или сделать мне?», НИКОГДА не проси «видео, где ты в кадре», НИКОГДА не сбрасывайся в общие шаги («Придумать хуки / Написать сценарий / Собрать контент-план») и НИКОГДА не отправляй пользователя в «Мой контент» или на другие страницы кабинета - всё делаем прямо в этом чате.",
    mediaLine,
    "- Если пользователь написал «Сделай ты» в этом треде - продолжай строго этот же шаблон: если нужное фото ещё не прикреплено, конкретно попроси прикрепить его через «+» для этого шаблона; если фото уже есть или не требуется - сразу выдай готовый результат по шаблону.",
  ].join("\n");
}

export function isLongOkiRequest(question: string): boolean {
  const q = question.toLowerCase();
  if (/контент[- ]?план|content[- ]?plan|медиа[- ]?план/.test(q)) return true;
  if (/карусел|carousel/.test(q)) return true;
  const m = q.match(/(\d{2,3})\s*(?:\S+\s+){0,2}?(ролик|видео|рилс|пост|публикац|иде|хук|сценари|карусел|слайд|reel|video|post|idea|hook|script|slide)/);
  return !!m && Number(m[1]) >= 10;
}

function withAbortTimeout<T>(run: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timeout"));
    }, ms);
  });
  return Promise.race([run(controller.signal), timeout]).finally(() => clearTimeout(timer));
}

/** Обрыв связи с моделью повторяем один раз. Долгий таймаут не дублируем, чтобы не сжигать двойные токены. */
async function classifyHelpWithRetry<T>(run: () => Promise<T>, canRetry: () => boolean = () => true): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!canRetry()) throw e;
    if (e instanceof Error && e.message === "timeout") throw e;
    const { isTransientAiError } = await import("./author-unpack.server");
    if (!isTransientAiError(e)) throw e;
    console.error("cabinet help classify retry", e instanceof Error ? e.message : "error");
    await new Promise((resolve) => setTimeout(resolve, 400));
    return await run();
  }
}

/** Ответ чата без чужого «Следующего задания»: ведёт сама реплика, а не шаг аккаунта. */
async function chatHooksAnswer(userId: string, lang: "ru" | "en"): Promise<HelpAnswer> {
  const items = await (await import("./oki-hook-triple.server")).buildChatHookTriple(userId, lang);
  const text =
    lang === "en"
      ? "Three hooks, three angles. Tap what landed, what missed, or what feels too formal."
      : "Три хука, три угла. Нажми, что зашло, что мимо и что слишком официально.";
  return { kind: "hooks", text, items };
}

async function withTask(_userId: string, text: string): Promise<string> {
  const { stripPassiveTail } = await import("./next-step");
  return stripPassiveTail(stripOkiNextMarkup(text));
}


type HelpResult = { ok: true; intent: "hooks" | "help"; answer: HelpAnswer } | { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling };

/** Подключённые соцсети из базы (social_accounts + основной Instagram/TikTok в profiles + страница Facebook) - не из состояния браузера. */
async function loadConnectedAccounts(userId: string): Promise<{ platform: string; username: string }[] | null> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
    const [loaded, fb] = await Promise.all([
      loadSocialAccounts(db, userId),
      db.from("profiles").select("zernio_facebook_account_id, facebook_page_name").eq("user_id", userId).maybeSingle(),
    ]);
    const out = verifiedConnectedAccounts(loaded.items);
    const row = (fb as { data?: Record<string, unknown> | null }).data;
    if (row && row["zernio_facebook_account_id"]) out.push({ platform: "facebook", username: String(row["facebook_page_name"] ?? "") });
    return out;
  } catch {
    return null;
  }
}

async function connectedAccountsRule(userId: string, question: string, lang: "ru" | "en"): Promise<string | null> {
  const accounts = await Promise.race([
    loadConnectedAccounts(userId),
    new Promise<null>((r) => setTimeout(() => r(null), 1500)),
  ]);
  // Подписка или админ (profiles.subscription_status + флаг админа): модель не должна предлагать демо-офферы.
  const planRule = okiPlanPromptRule(await loadNeuralPaid(userId), lang);
  if (accounts === null) return [unknownAccountsPromptRule(lang), planRule].filter(Boolean).join("\n");
  return [connectedAccountsPromptRule(accounts, lang, isConnectAccountQuestion(question)), planRule].filter(Boolean).join("\n");
}

async function voiceInstructions(userId: string, accountId?: string | null): Promise<string> {
  // Память берём из кэша или ждём совсем недолго: голос должен начать отвечать сразу.
  const memoryP = okiMemory(userId, 600, accountId);
  const cached = peekCachedFacts(userId);
  const facts = cached ? await cached : null;
  if (!facts) {
    // Не ждём загрузку фактов: первый ответ должен начаться сразу. Подгружаем для следующих ходов.
    void loadFacts(userId);
  }
  let next: string | null = null;
  let state: string | null = null;
  if (facts) {
    state = stateLine(facts);
    const { nextStep } = await import("./next-step");
    next = nextStep(facts)?.text ?? null;
  }
  const accountsRule = await connectedAccountsRule(userId, "", "ru");
  const connected = Boolean(accountsRule && accountsRule.startsWith("Уже подключены"));
  const nextText = connected && /подключи (аккаунт|instagram)/i.test(next ?? "") ? null : next;
  return [voiceGuideRu(state, nextText, await memoryP), okiDecember30Rules("ru"), accountsRule, OKI_DASH_RULE_RU].filter(Boolean).join("\n");
}

function finalizeVoiceText(question: string, raw: string): string {
  const cleaned = rewriteDirectionToNiche(mentionsProvider(raw) ? ASSISTANT_IDENTITY_RU : raw);
  const text = humanizeRussianText(stripOkiNextMarkup(cleaned) || helpRetryAnswer("ru").text);
  return normalizeOkiDashes(capVoiceReply(text));
}

async function answerHelpVoice(
  data: { question: string; context: z.infer<typeof contextSchema> },
  userId: string,
  ref: CreditsRef = { admin: false },
): Promise<HelpResult> {
  if (isIdentityQuestion(data.question))
    return { ok: true, intent: "help", answer: { kind: "text", text: helpLang(data) === "en" ? ASSISTANT_IDENTITY_EN : ASSISTANT_IDENTITY_RU } };
  // Голос: «Тут?» / «Привет» - сразу вариант из пула под шаг человека, без ожидания модели (важна скорость озвучки).
  if (isGreeting(data.question) || isAck(data.question)) {
    const text = await voiceCasualText(data.question, userId, helpLang(data));
    return { ok: true, intent: "help", answer: { kind: "text", text } };
  }
  const noCredits = await creditsBlock(userId, data.question, ref, helpLang(data));
  if (noCredits) return noCredits;
  try {
    const instructions = await voiceInstructions(userId, data.context.chatAccount?.id ?? null);
    const started = Date.now();
    const raw = await generateVoiceHelpText(data.question, instructions, userId);
    console.info("[oki-voice]", JSON.stringify({ stage: "llm", mode: "voice", ms: Date.now() - started, chars: raw.length }));
    const text = finalizeVoiceText(data.question, raw);
    return { ok: true, intent: "help", answer: { kind: "text", text } };
  } catch (e) {
    if (isOkiNotPaidError(e)) {
      console.error("cabinet help voice blocked: no active paid subscription");
      return { ok: false, error: okiBlockText("subscription", helpLang(data)), blocked: "subscription" };
    }
    console.error("cabinet help voice failed", e instanceof Error ? e.message : "error");
    return { ok: true, intent: "help", answer: helpRetryAnswer(helpLang(data)) };
  }
}

export type VoiceHelpEvent =
  | { type: "delta"; text: string }
  | { type: "sentence"; text: string }
  | { type: "done"; ok: true; intent: "help"; answer: HelpAnswer }
  | { type: "done"; ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling }
  | { type: "timing"; timing: Record<string, number> };

/** Поток голосового ответа: первая законченная фраза уходит отдельно, чтобы сразу начать озвучку. */
export async function streamAnswerHelpVoice(
  data: { question: string; context: z.infer<typeof contextSchema> },
  userId: string,
  originalEmit: (ev: VoiceHelpEvent) => void,
): Promise<void> {
  const emit = (ev: VoiceHelpEvent) => {
    if (ev.type === "delta" || ev.type === "sentence") originalEmit({ ...ev, text: normalizeOkiDashes(ev.text) });
    else if (ev.type === "done" && ev.ok) originalEmit({ ...ev, answer: normalizeOkiAnswerDashes(ev.answer) });
    else if (ev.type === "done" && !ev.ok) originalEmit({ ...ev, error: normalizeOkiDashes(ev.error) });
    else originalEmit(ev);
  };
  const start =
    data.context.section === "chat" && startInChatAnswer(data.question)
      ? startInChatAnswer(data.question, data.context.chatAccount, await loadNeuralPaid(userId))
      : null;
  if (start) {
    const stored = await (await import("./oki-analysis-state.server")).loadStoredChatAnalysis(userId, data.context.chatAccount);
    if (stored) {
      const answer = { kind: "text" as const, text: alreadyAnalyzedText(helpLang(data), stored.username) };
      emit({ type: "sentence", text: answer.text });
      emit({ type: "done", ok: true, intent: "help", answer });
      return;
    }
    emit({ type: "sentence", text: start.text });
    emit({ type: "done", ok: true, intent: "help", answer: start });
    return;
  }
  const blockedVoice = await (await import("./oki-gate.server")).checkOkiAccess(userId, undefined, true);
  if (!blockedVoice && !(await (await import("./oki-voice-access.server")).userCanOkiVoice(userId))) {
    emit({ type: "done", ok: false, error: okiBlockText("subscription", helpLang(data)), blocked: "subscription" });
    return;
  }
  if (blockedVoice) {
    emit({ type: "done", ok: false, error: okiBlockText(blockedVoice, helpLang(data)), blocked: blockedVoice });
    return;
  }
  // Итог («done») придерживаем до списания: в нём уходит цена ответа и остаток кредитов.
  const ref: CreditsRef = { admin: false };
  let done: Extract<VoiceHelpEvent, { type: "done" }> | null = null;
  const final = await withCharge(userId, null, ref, async (): Promise<HelpResult> => {
    await streamAnswerHelpVoiceInner(data, userId, ref, (ev) => {
      if (ev.type === "done") done = ev;
      else emit(ev);
    });
    const d = done as Extract<VoiceHelpEvent, { type: "done" }> | null;
    if (!d) return { ok: false, error: "empty" };
    return d.ok
      ? { ok: true, intent: "help", answer: d.answer }
      : { ok: false, error: d.error, ...(d.blocked ? { blocked: d.blocked } : {}), ...(d.account ? { account: d.account } : {}) };
  });
  if (!done) return;
  emit(final.ok ? { type: "done", ok: true, intent: "help", answer: final.answer } : (done as Extract<VoiceHelpEvent, { type: "done" }>));
}

async function streamAnswerHelpVoiceInner(
  data: { question: string; context: z.infer<typeof contextSchema> },
  userId: string,
  ref: CreditsRef,
  emit: (ev: VoiceHelpEvent) => void,
): Promise<void> {
  {
    // Память: после готового ответа - фоном достать факты из сказанного (только платным, проверка внутри).
    const outer = emit;
    emit = (ev) => {
      outer(ev);
      if (ev.type === "done" && ev.ok) rememberLater(userId, data.question, "voice", data.context.chatAccount?.id ?? null);
    };
  }
  const { firstReadySentence } = await import("./oki-voice");
  const { createServerStageTimer } = await import("./oki-latency");
  const timer = createServerStageTimer();
  const rawEmit = emit;
  emit = (ev) => {
    if (ev.type === "sentence") {
      timer.mark("first_sentence");
      rawEmit({ type: "timing", timing: { ...timer.stages } });
    }
    rawEmit(ev);
  };
  if (isIdentityQuestion(data.question)) {
    const text = helpLang(data) === "en" ? ASSISTANT_IDENTITY_EN : ASSISTANT_IDENTITY_RU;
    emit({ type: "sentence", text });
    emit({ type: "done", ok: true, intent: "help", answer: { kind: "text", text } });
    return;
  }
  if (isGreeting(data.question) || isAck(data.question)) {
    const text = await voiceCasualText(data.question, userId, helpLang(data));
    emit({ type: "sentence", text });
    emit({ type: "done", ok: true, intent: "help", answer: { kind: "text", text } });
    return;
  }
  // «Сам или мне?» и «Делать без спроса» работают и в голосовом режиме.
  const acted = await resolveOkiAction(userId, data.question, data.context);
  timer.mark("act");
  if (acted) {
    emit({ type: "sentence", text: acted.answer.kind === "cards" ? acted.answer.summary : acted.answer.text });
    emit({ type: "done", ok: true, intent: "help", answer: acted.answer });
    return;
  }
  const noCredits = await creditsBlock(userId, data.question, ref, helpLang(data));
  if (noCredits) {
    emit({ type: "done", ok: false, error: noCredits.error, blocked: noCredits.blocked, account: noCredits.account });
    return;
  }
  try {
    const instructions = await voiceInstructions(userId, data.context.chatAccount?.id ?? null);
    timer.mark("instructions");
    const started = Date.now();
    let sentFirst = false;
    const raw = await streamVoiceHelpText(data.question, instructions, async (_delta, full) => {
      emit({ type: "delta", text: sanitizeDashes(full) });
      if (sentFirst) return;
      const rawFirst = firstReadySentence(full);
      if (rawFirst) {
        sentFirst = true;
        const first = humanizeRussianText(rawFirst);
        emit({ type: "sentence", text: sanitizeDashes(first) });
        console.info("[oki-voice]", JSON.stringify({ stage: "llm-first-sentence", ms: Date.now() - started, chars: first.length }));
      }
    }, userId);
    console.info("[oki-voice]", JSON.stringify({ stage: "llm", mode: "voice-stream", ms: Date.now() - started, chars: raw.length }));
    const text = finalizeVoiceText(data.question, raw || helpRetryAnswer(helpLang(data)).text);
    if (!sentFirst) emit({ type: "sentence", text });
    emit({ type: "done", ok: true, intent: "help", answer: { kind: "text", text } });
  } catch (e) {
    if (isOkiNotPaidError(e)) {
      console.error("cabinet help voice stream blocked: no active paid subscription");
      emit({ type: "done", ok: false, error: okiBlockText("subscription", helpLang(data)), blocked: "subscription" });
      return;
    }
    console.error("cabinet help voice stream failed", e instanceof Error ? e.message : "error");
    const retry = helpRetryAnswer(helpLang(data));
    emit({ type: "sentence", text: retry.text });
    emit({ type: "done", ok: true, intent: "help", answer: retry });
  }
}

/** Голос: пул приветствий под шаг человека, без ожидания модели. */
async function voiceCasualText(question: string, userId: string, uiLang?: "ru" | "en"): Promise<string> {
  const [{ fallbackGreeting, greetingLang, moscowDayPart, casualKind }, facts] = await Promise.all([
    import("./chat-greeting"),
    peekCachedFacts(userId) ?? Promise.resolve(null),
  ]);
  void loadFacts(userId);
  const { dayPart, moscowTime } = moscowDayPart();
  return fallbackGreeting({
    lang: greetingLang(question, uiLang),
    kind: casualKind(question) ?? "greeting",
    question,
    dayPart,
    moscowTime,
    name: null,
    facts: facts
      ? {
          unpack: facts.direction,
          unpackStarted: facts.direction,
          backings: facts.backings,
          reels: facts.reels,
          toApprove: facts.toApprove ?? 0,
          socials: facts.socials,
          planned: facts.planned,
          published: facts.published,
          keywordBots: facts.keywordBots ?? 0,
        }
      : null,
    nextPost: null,
    previous: [],
  });
}

function peekCachedFacts(userId: string): Promise<AccountFacts | null> | null {
  const hit = factsCache.get(userId);
  if (hit && Date.now() - hit.at < 10_000) return hit.facts;
  return null;
}


/** Состояние аккаунта читаем один раз на вопрос: и для промпта, и для следующего задания. */
const factsCache = new Map<string, { at: number; facts: Promise<AccountFacts | null> }>();
function loadFacts(userId: string): Promise<AccountFacts | null> {
  const hit = factsCache.get(userId);
  if (hit && Date.now() - hit.at < 10_000) return hit.facts;
  const facts = import("./next-step.server").then((m) => m.loadAccountFacts(userId)).catch(() => null);
  factsCache.set(userId, { at: Date.now(), facts });
  if (factsCache.size > 500) factsCache.delete(factsCache.keys().next().value as string);
  return facts;
}

function stateLine(f: AccountFacts): string {
  return describeStateRu({
    direction: f.direction,
    backings: f.backings,
    reels: f.reels,
    awaiting: f.awaiting ?? 0,
    socials: f.socials,
    keywordBots: f.keywordBots ?? 0,
    planned: f.planned,
    published: f.published,
  });
}

type Row = {
  id: string;
  hook: string;
  scheduledFor: string | null;
  day: string | null;
  at: string | null;
  published: boolean;
  posterUrl: string | null;
  platform: HelpCardItem["platform"] | null;
  handle: string | null;
};

function toCard(row: Row): HelpCardItem {
  return {
    id: row.id,
    time: row.scheduledFor ? formatSlotTime(row.scheduledFor, "ru") : row.at ? formatSlotTime(row.at, "ru") : "",
    hook: row.hook,
    posterUrl: row.posterUrl ?? null,
    platform: row.platform ?? null,
    handle: row.handle ?? null,
    day: row.day,
  };
}

function reelWord(n: number): string {
  const m = Math.abs(n) % 100;
  const d = m % 10;
  if (m > 10 && m < 20) return "роликов";
  if (d === 1) return "ролик";
  if (d >= 2 && d <= 4) return "ролика";
  return "роликов";
}

async function loadUserReels(userId: string): Promise<Row[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: batches, error: bErr } = await supabaseAdmin
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId);
  if (bErr) throw bErr;
  const ids = (batches ?? []).map((b) => b.id as string);
  if (!ids.length) return [];
  const { data: outputs, error: oErr } = await supabaseAdmin
    .from("reel_batch_outputs")
    .select("id, hook_text, scheduled_for, publish_status, poster_path, created_at")
    .in("batch_id", ids);
  if (oErr) throw oErr;
  const rows = (outputs ?? []) as {
    id: string;
    hook_text: string | null;
    scheduled_for: string | null;
    publish_status: string | null;
    poster_path: string | null;
    created_at?: string | null;
  }[];
  const posters = rows.filter((r) => r.poster_path).map((r) => r.poster_path!);
  const posterUrl = new Map<string, string>();
  if (posters.length) {
    const signed = await supabaseAdmin.storage.from(POSTER_BUCKET).createSignedUrls(posters, SIGNED_URL_TTL);
    const byPath = new Map((signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
    for (const r of rows) {
      if (r.poster_path) {
        const u = byPath.get(r.poster_path);
        if (u) posterUrl.set(r.id, u);
      }
    }
  }
  const [pubsRes, socialRes, profileRes] = await Promise.all([
    loadPublications(supabaseAdmin, rows.map((r) => r.id)),
    loadSocialAccounts(supabaseAdmin, userId),
    supabaseAdmin
      .from("profiles")
      .select("instagram_username, tiktok_username, facebook_page_name")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const profileLinks = (profileRes.data ?? null) as {
    instagram_username?: string | null;
    tiktok_username?: string | null;
    facebook_page_name?: string | null;
  } | null;
  const byAccountId = new Map(socialRes.items.map((a) => [a.id, a]));
  const primaryHandle = (platform: HelpCardItem["platform"]): string | null => {
    if (!platform) return null;
    if (platform === "facebook") return profileLinks?.facebook_page_name ?? null;
    const fromMulti = socialRes.items.find((a) => a.platform === platform && a.primary)
      ?? socialRes.items.find((a) => a.platform === platform);
    if (fromMulti?.username) return fromMulti.username;
    if (platform === "instagram") return profileLinks?.instagram_username ?? null;
    if (platform === "tiktok") return profileLinks?.tiktok_username ?? null;
    return null;
  };
  const fallbackPlatform: HelpCardItem["platform"] =
    socialRes.items[0]?.platform
    ?? (profileLinks?.instagram_username ? "instagram" : profileLinks?.tiktok_username ? "tiktok" : profileLinks?.facebook_page_name ? "facebook" : null);

  return rows.map((r) => {
    const pubs = pubsRes.byOutput.get(r.id) ?? [];
    const activePub =
      pubs.find((pb) => pb.status === "published")
      ?? pubs.find((pb) => pb.status === "scheduled" || pb.status === "publishing")
      ?? pubs[0];
    const platform: HelpCardItem["platform"] = activePub?.platform ?? fallbackPlatform;
    const acc = activePub?.accountId ? byAccountId.get(activePub.accountId) : undefined;
    const handle = acc?.username ?? primaryHandle(platform);
    const published = r.publish_status === "published" || pubs.some((pb) => pb.status === "published");
    const publishedAt = pubs.find((pb) => pb.status === "published")?.publishedAt ?? null;
    return {
      id: r.id,
      hook: (r.hook_text ?? "").trim(),
      scheduledFor: r.scheduled_for,
      day: r.scheduled_for ? moscowDateKey(new Date(r.scheduled_for)) : null,
      at: publishedAt ?? r.created_at ?? r.scheduled_for,
      published,
      posterUrl: posterUrl.get(r.id) ?? null,
      platform,
      handle,
    };
  });
}
