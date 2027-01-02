import { peekReturnOkiChat, rememberReturnOkiChat } from "@/lib/cabinet-back";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  FileText,
  Image as ImageIcon,
  Plus,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { askCabinetHelpMaybeVoice } from "@/lib/oki-voice-help-client";
import { isPendingOkiVoiceTurn } from "@/lib/oki-voice-client";
import { getChatHelpTurns, saveChatHelpTurn } from "@/lib/onboarding-chat.functions";
import { requestChatAccountAnalysis, saveChatAccountAnalysis } from "@/lib/account-analysis.functions";
import { getOkiAnalysisState } from "@/lib/oki-analysis-state.functions";
import { analysisMessageForDisplay, analysisScriptPrompt, analyzedHandleFromText, explicitAnalysisHandle, alreadyAnalyzedText, isPublicAuditRequest, sameHandle, stripAnalysisLabels, turnText, type OkiAnalysisStage } from "@/lib/oki-analysis-display";
import { OkiAnalysisProgress } from "./OkiAnalysisProgress";
import { chatAnalysisAnswer, productHookDraft, readProductHookDraft, waitForChatAccountAnalysis, withAnalysisTimeout, type ChatAccountAnalysis, type ChatAnalysisInput } from "@/lib/chat-account-analysis";
import { HELP_TURN_PENDING_MS, collapseDuplicateChatTurns } from "@/lib/chat-help-turns";
import { getChatProactiveState, type ChatProactiveState } from "@/lib/chat-proactive.functions";
import {
  EMPTY_MEMORY,
  dismissHint,
  hintStorageKey,
  parseHintMemory,
  pickProactiveHint,
  type HintMemory,
  type ProactiveChip,
  type ProactiveHint,
} from "@/lib/chat-proactive";
import {
  BACKINGS_NUDGE_RU,
  EMPTY_NUDGE_MEMORY,
  nudgeStorageKey,
  parseNudgeMemory,
  shouldShowBackingsNudge,
  type BackingsNudgeMemory,
} from "@/lib/backings-nudge";
import { startInChatAnswer, type HelpAnswer } from "@/lib/cabinet-help";
import { saveHookReaction } from "@/lib/author-unpack.functions";
import {
  fallbackRewriteHook,
  hookFollowUpActions,
  hookReactionReply,
  isHookAngleId,
  type HookReaction,
} from "@/lib/oki-hook-triple";
import { analysisBranchText, questionsBranchText } from "@/lib/oki-dec20-funnel";
import { okiNetworkErrorText } from "@/lib/oki-reply-lang";
import {
  detectOkiNextFromUser,
  isOkiActionChoice,
  okiChatSuggestionChips,
  parseInstagramHandle,
  stripOkiNextMarkup,
  type OkiNextChip,
} from "@/lib/oki-next-steps";
import { OkiNextStepChips } from "./OkiNextStepChips";
import { OkiCopyButton } from "./OkiCopyButton";
import { okiTextSmallTalk } from "@/lib/oki-text-small-talk";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { normalizeOkiDashes } from "@/lib/oki-dashes";
import { ChatSectionText } from "./ChatSectionText";
import { ChatModelPicker, readChatAnswerMode, useChatAnswerMode } from "./ChatModelPicker";
import { shouldRunChatModelChoice } from "@/lib/chat-model-choice";
import { ChatHelpCard } from "./ChatHelpCard";
import { ChatAttachMenu, type ChatAttachmentItem } from "./ChatAttachMenu";
import {
  attachmentLine,
  STORAGE_REF_PREFIX,
  resolveAttachmentUrl,
  splitChatAttachments,
  type ParsedChatAttachment,
} from "@/lib/chat-attachments";
import {
  accountHandle,
  readChatAccountChoice,
  resolveChatAccount,
  saveChatAccountChoice,
  subscribeChatAccountChoice,
  type ChatAccount,
  type ChatAccountPlatform,
} from "@/lib/chat-account";
import { OkiAccountSwitcher } from "./OkiAccountSwitcher";
import {
  OkiSpeakButton,
  useOkiVoiceCallState,
  useOkiVoiceSessionOpen,
} from "./OkiVoiceControls";
import { OkiFace, type OkiFaceState } from "./OkiFace";
import { OkiTypewriter } from "./OkiTypewriter";
import { OkiFirstRun, type FirstRunPrompt } from "./OkiFirstRun";
import { firstRunStorageKey, isFirstRunKeyword, parseFirstRun, FIRST_RUN_RU } from "@/lib/oki-first-run";
import { readOkiVoiceLevel } from "@/lib/oki-voice-session";
import { OKI_NEW_CHAT_EVENT } from "./OkiVoiceBar";
import { OKI_CHAT_VOICE_UI } from "@/lib/oki-chat-voice-ui";
import { ChatMicButton, cancelChatMic } from "./ChatMicButton";
import { canOkiVoice, okiVoiceLockHint } from "@/lib/oki-voice-access";
import { cancelVoiceDictation } from "./VoiceDictationButton";
import { getAuthorUnpackBrief } from "@/lib/author-unpack.functions";
import { OKI_AVATAR } from "@/lib/author-unpack";
import {
  conversationDetail,
  NEW_CHAT_EVENT,
  notifyOkiConversationChanged,
  OKI_CONVERSATION_EVENT,
  notifyOkiConversationsListChanged,
  SINCE_KEY,
} from "@/lib/chat-session";
import { collectTypedIds, markTyped } from "@/lib/chat-typed";
import {
  TYPEWRITER_BOTTOM_MARGIN_PX,
  distanceFromEnd,
  readActiveChatKey,
  readFeedTopInset,
  replyStartTarget,
  openTarget,
  saveActiveChatKey,
  saveChatScroll,
  typewriterFollowTarget,
  chatKey,
} from "@/lib/chat-scroll";
import { listOkiConversations, saveOkiPodlozhkaState, saveOkiWorkshopTurn } from "@/lib/oki-conversations.functions";
import { HELP_ANSWER_TEXT_MAX, readPodlozhkaState } from "@/lib/chat-help-turns";
import { startOkiConversation } from "@/lib/oki-new-chat";
import { ChatUnpackFeed, useChatUnpack } from "./ChatUnpack";
import { okiBlockFromText, okiBlockText, type OkiBlock } from "@/lib/oki-gate";
import { okiBillingLine, okiNoCreditsDetails } from "@/lib/credits";
import { getMyCredits } from "@/lib/credits.functions";
import {
  beginChatTask,
  clearChatAttachments,
  finishChatTask,
  getChatAttachments,
  getChatPendingUploads,
  removeChatAttachment,
  resolveTurnBilling,
  setActiveOkiChat,
  updateLiveCredits,
  updateLiveCreditsFromBilling,
  useOkiChatActivity,
} from "@/lib/oki-chat-activity";
import { BOT_CARD, USER_BUBBLE, USER_SCENARIO_BUBBLE } from "./chat-bubbles";
import { OkiSalesCard } from "./OkiSalesCard";
import { parseWelcome, shouldWelcome, welcomeStorageKey } from "@/lib/oki-welcome";
import { PlanLimitCard } from "./PlanLimitCard";
import { CharCounter } from "./CharCounter";
import { useFocusedChatExamples } from "@/lib/focused-chat-examples";
import { ChatStartCapabilities } from "./ChatStartCapabilities";
import { OkiAnalysisRecovery } from "./OkiAnalysisRecovery";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { planLimitReason } from "@/lib/plan-limit";
import { isDailyLimitMessage } from "@/lib/daily-limit";
import { useLang } from "@/lib/i18n";
import type { CapabilityRoute } from "@/lib/capabilities";
import { OkiPodlozhkaFlow, OkiRestoredPodlozhka, type PodlozhkaApi, type PodlozhkaFlowSnapshot, type PodlozhkaVideo } from "./OkiPodlozhkaFlow";
import { OkiOverlayFunnelEntry, type OverlayFunnelSnapshot } from "./OkiOverlayFunnelEntry";
import { isStoryVideoRequest } from "@/lib/story-video";
import { StoryVideoLazy, type StoryChatState } from "./StoryVideoLazy";
import { OVERLAY_INBOX_REPLY_EN, OVERLAY_INBOX_REPLY_RU, sendToOverlayInbox } from "@/lib/overlay-funnel-inbox";
import { hookTopic, podlozhkaChatTitle, type WorkshopDraftFocus } from "@/lib/podlozhka-project";
import { generatePodlozhkaHooks } from "@/lib/oki-overlay-hooks.functions";
import { adaptLibraryHooksFallback } from "@/lib/oki-overlay-hooks";
import {
  attachVideoToOverlaySession,
  createOverlaySession,
  formatHooksOfferReply,
  isOverlayVideoRequest,
  reduceOverlayUserMessage,
  shouldInterceptOverlayTurn,
  type OkiOverlaySessionState,
} from "@/lib/oki-overlay-flow";
import { shouldRouteVideosToOkiAnalysis } from "@/lib/oki-video-analysis";
import { isRepeatedPhotoFollowUp, isVideoStylingRequest } from "@/lib/oki-approved-rules";
import { OKI_SCENARIO_CARDS, parseScenarioBriefCard, type OkiScenarioCard } from "@/lib/oki-scenario-cards";
import { resolveOkiSubscriptionTier, shouldShowTemplatesScrollHint } from "@/lib/oki-plan-access";
import { shouldShowCompactOkiHeader } from "@/lib/oki-compact-header";
import { parseYappingTeleprompterReply } from "@/lib/teleprompter";
import { ScenarioReaderButton } from "./ScenarioReaderButton";
import { OkiScenarioCards, type OkiExtraFeature } from "./OkiScenarioCards";

const OkiAvatarVideoStudio = lazy(() =>
  import("./ExpertVideoStudio").then((m) => ({ default: m.ExpertVideoStudio })),
);
const OkiVideoMontageStudio = lazy(() =>
  import("./OkiVideoMontageStudio").then((m) => ({ default: m.OkiVideoMontageStudio })),
);
const OkiDirectGenerationEditor = lazy(() =>
  import("./OkiDirectGenerationEditor").then((m) => ({ default: m.OkiDirectGenerationEditor })),
);
import { OkiScenarioFlowCard } from "./OkiScenarioFlowCard";
import { OkiYappingFlow } from "./OkiYappingFlow";
import { OkiUnpackSaveCard } from "./OkiUnpackSaveCard";
import { isExpressUnpackReply } from "@/lib/oki-unpack-kb";
import { OkiCarouselCard } from "./OkiCarouselCard";
import { parseOkiCarouselScript } from "@/lib/oki-carousel-script";
import { OkiStoryboardCard } from "./OkiStoryboardCard";
import { detectOkiStoryboardScript } from "@/lib/oki-storyboard";
import { OkiChatTemplates } from "./OkiChatTemplates";
import { OkiChatSubscriptionCard, buildLockedSubscriptionReplyText } from "./OkiChatSubscriptionCard";
import { OkiAccountConnectCard, type OkiSocialConnectResult } from "./OkiAccountConnectCard";
import type { ConnectPlatform } from "@/lib/instagram-connect";
import type { HubTemplateKind, ProductionTemplatePick } from "./ProductionTemplateHub";
import {
  OKI_TEMPLATE_SCENARIO_ID,
  buildOkiFromScratchPrompt,
  buildOkiTemplatePrompt,
} from "@/lib/oki-template-prompt";


function readSince(): number {
  try {
    const n = Number(window.localStorage.getItem(SINCE_KEY));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** Ход разговора: сообщение человека и ответ помощника (сервер хранит их, перезагрузка не теряет). */
export type AssistantTurn = {
  id: string;
  at: number;
  user: string;
  answer?: HelpAnswer;
  workshopDraftId?: string;
  /** Снимок шага «Видео с подложкой» (JSON): при возврате в чат поток встаёт на тот же шаг. */
  podlozhkaState?: string;
  pending?: boolean;
  /** OKI не ответил моделью: нет подписки или не настроен ИИ (заглушка с кнопками). */
  blocked?: OkiBlock;
  /** Локальная кнопка проверки: запрос статуса, а не новый разбор. */
  analysisCheckAccountId?: string | undefined;
  analysisProgress?: { accountId: string; stage: OkiAnalysisStage; startedAt: number } | undefined;
  analysisRetry?: { accountId: string; action: "start" | "status" } | undefined;
  /** Название выбранной карточки-сценария (показывается плашкой в сообщении человека). */
  scenarioTitle?: string;
};

const MAX_LEN = OKI_INPUT_MAX;

/** Последние 4 хода (вопрос и текст ответа) для OKI. */
function okiHistoryFromTurns(turns: readonly AssistantTurn[], currentQuestion = ""): { role: "user" | "assistant"; text: string }[] {
  const out: { role: "user" | "assistant"; text: string }[] = [];
  const available = turns.filter((x) => !x.pending && !x.blocked);
  const recent = available.slice(-4);
  for (const t of recent) {
    const user = (t.scenarioTitle ? t.scenarioTitle + ": " : "") + t.user;
    if (user.trim()) out.push({ role: "user", text: user.slice(0, 1200) });
    const ans = t.answer && "text" in t.answer && typeof t.answer.text === "string" ? t.answer.text : "";
    if (ans.trim()) out.push({ role: "assistant", text: ans.slice(0, 1200) });
  }
  // Повторное фото и «Делай»: добавляем более ранние сообщения клиента с исходными деталями (лимит сервера - 12 записей).
  if (available.length > recent.length && isRepeatedPhotoFollowUp(currentQuestion, out)) {
    const earlier = available
      .slice(0, -4)
      .map((t) => (t.scenarioTitle ? t.scenarioTitle + ": " : "") + t.user)
      .filter((u) => u.trim())
      .slice(-(12 - out.length))
      .map((u) => ({ role: "user" as const, text: u.slice(0, 1200) }));
    return [...earlier, ...out];
  }
  return out;
}

const bubble = "max-w-[85%] break-words rounded-[20px] px-4 py-3 text-[16px] leading-[1.6]";
/** Кнопка-подсказка на стартовом экране: 15 px, высота 40 px, серая обводка, без цветной заливки. */
const starterChip =
  "chat-glass-chip inline-flex h-10 max-w-full min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-[var(--glass-fill-strong)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function BotBubble({
  children,
  speech,
  autoPlayToken,
  typed,
  replyTurnId,
  onTypeProgress,
  onTypeDone,
  copyText,
  copyLang,
}: {
  children: React.ReactNode;
  speech?: string;
  autoPlayToken?: string;
  /** Макет: новый ответ OKI печатается машинкой. */
  typed?: boolean;
  replyTurnId?: string;
  onTypeProgress?: (caret: HTMLElement | null) => void;
  onTypeDone?: () => void;
  copyText?: string;
  copyLang?: "ru" | "en";
}) {
  const [typing, setTyping] = useState(Boolean(typed));
  const bubble = (
    <div className="flex min-w-0 items-end justify-start gap-1" data-oki-reply-turn={replyTurnId}>
      <div className={BOT_CARD}>
        {typed ? (
          <OkiTypewriter
            {...(onTypeProgress ? { onProgress: onTypeProgress } : {})}
            onDone={() => {
              setTyping(false);
              onTypeDone?.();
            }}
          >
            {children}
          </OkiTypewriter>
        ) : (
          children
        )}
      </div>
      {OKI_CHAT_VOICE_UI && speech ? (
        <OkiSpeakButton text={speech} {...(autoPlayToken ? { autoPlayToken } : {})} />
      ) : null}
    </div>
  );
  // Структура дерева не меняется по окончании печати: иначе OkiTypewriter перемонтируется и печатает ответ второй раз.
  return (
    <div className="min-w-0">
      {bubble}
      {copyText && !(typed && typing) ? (
        <div className="-mt-0.5 flex pl-3">
          <OkiCopyButton text={copyText} lang={copyLang ?? "ru"} />
        </div>
      ) : null}
    </div>
  );
}

/** Таймер примеров обновляет только поле, не перерисовывает всю ленту. */
function WelcomeComposerPlaceholder({
  examples,
  chatKey,
  paused,
  holdMs,
  children,
}: {
  examples: readonly string[];
  chatKey: string | null;
  paused: boolean;
  holdMs?: number;
  children: (hint: string | null) => React.ReactNode;
}) {
  return children(useFocusedChatExamples(examples, chatKey, paused, holdMs));
}

/** Видимый отклик только до ответа на уже отправленный запрос. */
function ChatWorking({ label }: { label: string }) {
  return (
    <div
      className="flex min-w-0 items-center gap-2 py-1 pl-1 text-[15px] font-medium leading-5 text-muted-foreground"
      aria-hidden="true"
      data-testid="assistant-working"
    >
      <span className="flex shrink-0 items-center gap-1">
        {[0, 130, 260].map((delay) => (
          <span
            key={delay}
            className="h-1 w-1 rounded-full bg-current motion-safe:animate-pulse"
            style={{ animationDelay: delay + "ms" }}
          />
        ))}
      </span>
      <span>{label}</span>
    </div>
  );
}

/** Карточка вложения: картинка - миниатюра, файл и видео - иконка и имя. Длинную ссылку на хранилище не показываем. */
function AttachmentCard({
  item,
  onRemove,
  removeLabel,
}: {
  item: ParsedChatAttachment;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const [href, setHref] = useState<string | null>(
    item.url && !item.url.startsWith("storage://") ? item.url : null,
  );
  useEffect(() => {
    let alive = true;
    void resolveAttachmentUrl(item.url).then((u) => {
      if (alive) setHref(u);
    });
    return () => {
      alive = false;
    };
  }, [item.url]);
  const Icon = item.kind === "video" ? Video : item.kind === "image" ? ImageIcon : FileText;
  const body =
    item.kind === "image" && href ? (
      <img
        src={href}
        alt={item.name}
        loading="lazy"
        data-testid="chat-user-image"
        className={
          onRemove
            ? "size-16 rounded-xl object-cover"
            : "max-h-[320px] max-w-[260px] rounded-[20px] object-cover"
        }
      />
    ) : (
      <span className="chat-attach-card inline-flex max-w-[260px] items-center gap-2.5 rounded-2xl px-3 py-2 text-[14px]">
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{item.name}</span>
      </span>
    );
  return (
    <div className="relative" data-testid={`chat-attachment-${item.kind}`}>
      {href && !onRemove ? (
        <a href={href} target="_blank" rel="noreferrer" className="block">
          {body}
        </a>
      ) : (
        body
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={removeLabel}
          data-testid="chat-attachment-remove"
          className="absolute -right-1.5 -top-1.5 grid size-6 cursor-pointer place-items-center rounded-full bg-foreground text-background shadow"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function UserBubble({ children, scenario = false }: { children: React.ReactNode; scenario?: boolean }) {
  const parsed =
    typeof children === "string" ? splitChatAttachments(children) : { text: "", attachments: [] };
  const text = typeof children === "string" ? parsed.text : children;
  return (
    <div className="flex flex-col items-end gap-2">
      {parsed.attachments.length > 0 && (
        <div className="flex max-w-[88%] flex-wrap items-start justify-end gap-2">
          {parsed.attachments.map((a, i) => (
            <AttachmentCard key={`${a.name}-${i}`} item={a} />
          ))}
        </div>
      )}
      {text ? (
        <div className={scenario ? USER_SCENARIO_BUBBLE : USER_BUBBLE}>{text}</div>
      ) : null}
    </div>
  );
}

/**
 * «Чат» - отдельный раздел-помощник. Никаких шагов и обязательных вопросов: человек свободно
 * пишет, помощник отвечает и подсказывает, где что на платформе. Ролики собираются в «Цехе».
 */

/** Только сенсорный ввод (телефон, планшет): там фокус поля открывает клавиатуру. */
function isTouchOnly(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

/** Однострочное поле, которое растёт вместе с текстом, не выше max (px). */
function resizeComposerInput(el: HTMLTextAreaElement | null, max = 128) {
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${Math.min(el.scrollHeight, max)}px`;
}

/** Карточка сценария, чьё приветствие стоит в этом ходе (кроме «Видео с подложкой» со своей воронкой). */
function scenarioCardForIntroTurn(turn: { scenarioTitle?: string; answer?: { kind: string; text?: string } }): OkiScenarioCard | null {
  if (!turn.scenarioTitle || turn.answer?.kind !== "text") return null;
  const text = turn.answer.text ?? "";
  return (
    OKI_SCENARIO_CARDS.find(
      (c) => c.id !== "backing-video" && c.title === turn.scenarioTitle && (c.introReply === text || c.demoIntroReply === text),
    ) ?? null
  );
}

function isScenarioTurn(turn: { scenarioTitle?: string; user: string }): boolean {
  return Boolean(turn.scenarioTitle) || /^\s*Сценарий:\s/i.test(turn.user);
}

export function AssistantChat({
  onOpenSection,
  onOpenCapability,
  legacyProductionAccess = true,
  onOpenWorkshopDraft,
  onPickSubscription,
  onOpenCalendarDay,
  onReady,
  initialTurns,
  initialProactive,
  plan,
  admin = false,
  demoRemaining,
  socialAccounts,
  facebookPageName,
  autopostActive,
  onConnectSocial,
  onConnectPlatform,
  subscriptionExpiresAt,
  podlozhkaApi,
  prefillPrompt,
}: {
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  /** Карточка «Возможностей» под стартовым экраном: открыть редактор вида или модуль, платную генерацию не запускает. */
  legacyProductionAccess?: boolean;
  onOpenCapability?: ((route: CapabilityRoute) => void) | undefined;
  onOpenWorkshopDraft?: ((draft: WorkshopDraftFocus) => void) | undefined;
  /** «Выбрать подписку» в заглушке: экран подписки поверх чата. Нет - открывается раздел «Подписка». */
  onPickSubscription?: (() => void) | undefined;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onReady?: (() => void) | undefined;
  /** Тесты: лента без сервера. */
  initialTurns?: AssistantTurn[];
  /** Тесты: состояние для проактивной подсказки без сервера (null - без подсказки). */
  initialProactive?: ChatProactiveState;
  /** Тариф используется в подсказках после ответа OKI. */
  plan?: "active" | "demo" | undefined;
  /** Владелец: голос как у платной подписки. */
  admin?: boolean | undefined;
  demoRemaining?: number | undefined;
  /** Подключённые аккаунты соцсетей - для разбора, переключения памяти и подсказок в чате. */
  socialAccounts?: ChatAccount[] | undefined;
  facebookPageName?: string | null | undefined;
  autopostActive?: boolean | undefined;
  onConnectSocial?: ((platform: ConnectPlatform, another: boolean) => Promise<OkiSocialConnectResult>) | undefined;
  /** Подключить площадку прямо из переключателя аккаунта в шапке OKI без ухода из чата. */
  onConnectPlatform?: ((platform: ChatAccountPlatform) => void) | undefined;
  /** Срок подписки для строки статуса в шапке чата. */
  subscriptionExpiresAt?: string | null | undefined;
  /** Тесты и макет: подмена сети флоу «Подложки». */
  podlozhkaApi?: PodlozhkaApi | undefined;
  /** Предзаполненный промпт при переходе из раздела «В тренде». */
  prefillPrompt?: { id: number; text: string } | null | undefined;
}) {
  const t = useT();
  const { lang } = useLang();
  const A = t.assistantChat;
  /** «Пройти распаковку» прямо в чате: те же вопросы и сохранение, что в разделе «Распаковка». */
  const unpack = useChatUnpack(lang === "en" ? "en" : "ru");
  const [allTurns, setTurns] = useState<AssistantTurn[]>(initialTurns ?? []);
  // Пустой чат не в «Мои чаты»: как только в диалоге появилось сообщение - перечитать список.
  const turnsCountRef = useRef(allTurns.length);
  useEffect(() => {
    const grew = allTurns.length > turnsCountRef.current;
    turnsCountRef.current = allTurns.length;
    if (!grew) return;
    const t = window.setTimeout(() => notifyOkiConversationsListChanged(), 2500);
    return () => window.clearTimeout(t);
  }, [allTurns.length]);
  const [hookCards, setHookCards] = useState<
    Record<
      string,
      {
        text: string;
        tried: string[];
        reaction?: HookReaction;
        reply?: string;
        busy?: boolean;
      }
    >
  >({});
  /**
   * Сохранённая лента уже пришла с сервера. До этого не рисуем ни пустой стартовый экран, ни поле ввода:
   * иначе при открытии чат сначала показывает стартовый экран, потом верх истории и прыгает вниз (1.38x).
   */
  const [historyLoaded, setHistoryLoaded] = useState(Boolean(initialTurns));
  const [historyFailed, setHistoryFailed] = useState(false);
  const [focusedReply, setFocusedReply] = useState<"capabilities" | "account" | null>(null);
  const [showAddAccountForm, setShowAddAccountForm] = useState(false);
  const [recoverySubOpenTurnId, setRecoverySubOpenTurnId] = useState<string | null>(null);
  const [publicHandleDraft, setPublicHandleDraft] = useState("");
  const [publicHandleNote, setPublicHandleNote] = useState("");
  const [funnelAsk, setFunnelAsk] = useState(false);
  const [activeScenario, setActiveScenario] = useState<OkiScenarioCard | null>(null);
  /** Ходы-приветствия сценария, у которых пользователь закрыл карточку вопросов. */
  const [closedScenarioTurns, setClosedScenarioTurns] = useState<Record<string, boolean>>({});
  const [overlayFunnelTurns, setOverlayFunnelTurns] = useState<Record<string, boolean>>({});
  const [yappingFunnelTurns, setYappingFunnelTurns] = useState<Record<string, boolean>>({});
  const [avatarVideoTurns, setAvatarVideoTurns] = useState<Record<string, boolean>>({});
  const [videoMontageTurns, setVideoMontageTurns] = useState<Record<string, boolean>>({});
  const [directEditorTurns, setDirectEditorTurns] = useState<Record<string, "video" | "image">>({});
  const startScenarioCard = (card: OkiScenarioCard) => {
    setFocusedReply(null);
    if (card.id === "backing-video") {
      const id = "overlay-funnel-" + Date.now();
      setActiveScenario(null);
      setYappingFunnelTurns({});
      setOverlayFunnelTurns({ [id]: true });
      setTurns([
        {
          id,
          at: Date.now(),
          user: card.title,
          scenarioTitle: card.title,
          answer: { kind: "text", text: lang === "en" && card.id === "backing-video" ? (okiTier === "free" ? "You are on demo access: you can upload up to 5 backings for free and build reels right here. Upload a video from your device or pick one you already uploaded." : "Upload videos or photos, or pick ones you already uploaded - then choose the text type (Simple or Scenario) and we will build the reel right here.") : okiTier === "free" && card.demoIntroReply ? card.demoIntroReply : card.introReply },
        },
      ]);
      return;
    }
    if (card.id === "yapping") {
      const id = "yapping-funnel-" + Date.now();
      setActiveScenario(null);
      setOverlayFunnelTurns({});
      setYappingFunnelTurns({ [id]: true });
      setTurns([
        {
          id,
          at: Date.now(),
          user: card.title,
          scenarioTitle: card.title,
          answer: {
            kind: "text",
            text:
              lang === "en"
                ? "Let's prepare a talking-head script for the teleprompter."
                : "Сделаем живой разговорный сценарий под телесуфлёр.",
          },
        },
      ]);
      return;
    }
    setOverlayFunnelTurns({});
    setYappingFunnelTurns({});
    setActiveScenario(card);
    setTurns([
      {
        id: `scenario-${card.id}-${Date.now()}`,
        at: Date.now(),
        user: card.starterPrompt,
        scenarioTitle: card.title,
        answer: { kind: "text", text: okiTier === "free" && card.demoIntroReply ? card.demoIntroReply : card.introReply },
      },
    ]);
  };
  const handleUseChatTemplate = (pick: ProductionTemplatePick) => {
    setFocusedReply(null);
    setActiveScenario(null);
    send(buildOkiTemplatePrompt(pick, lang === "en" ? "en" : "ru"));
  };
  // Редактор открывается сразу в чате: без отправки сообщения, вопросов и запроса к модели.
  const openDirectEditor = (kind: "video" | "image") => {
    const id = "direct-editor-" + kind + "-" + Date.now();
    const title =
      kind === "video"
        ? lang === "en" ? "AI video" : "Видео с нейросетями"
        : lang === "en" ? "AI image" : "Картинка с нейросетями";
    setFocusedReply(null);
    setActiveScenario(null);
    setOverlayFunnelTurns({});
    setYappingFunnelTurns({});
    setAvatarVideoTurns({});
    setDirectEditorTurns({ [id]: kind });
    setTurns([
      {
        id,
        at: Date.now(),
        user: title,
        scenarioTitle: title,
        answer: {
          kind: "text",
          text:
            kind === "video"
              ? lang === "en"
                ? "Describe the video, choose a model and add a photo if you want. Generation starts only when you launch it."
                : "Опиши видео, выбери модель и при желании добавь фото или кадр. Генерация начнётся только после твоего запуска."
              : lang === "en"
                ? "Describe the image, choose a model and add reference photos if you want. Generation starts only when you launch it."
                : "Опиши картинку, выбери модель и при желании добавь фото для образца. Генерация начнётся только после твоего запуска.",
        },
      },
    ]);
  };
  const startExtraFeature = (feature: OkiExtraFeature) => {
    if (feature === "neural-image") {
      openDirectEditor("image");
      return;
    }
    if (feature === "video-montage") {
      const id = "video-montage-" + Date.now();
      const title = lang === "en" ? "Montage from your videos" : "Монтаж из твоих видео";
      setFocusedReply(null);
      setActiveScenario(null);
      setOverlayFunnelTurns({});
      setYappingFunnelTurns({});
      setAvatarVideoTurns({});
      setDirectEditorTurns({});
      setVideoMontageTurns({ [id]: true });
      setTurns([
        {
          id,
          at: Date.now(),
          user: title,
          scenarioTitle: title,
          answer: {
            kind: "text",
            text: lang === "en"
              ? "Upload up to 10 clips right here - I will pick the best takes, trim pauses, and add subtitles and music."
              : "Загрузи до 10 видео прямо здесь - выберу лучшие дубли, вырежу паузы и соберу Reels с субтитрами и музыкой.",
          },
        },
      ]);
      return;
    }
    const id = "avatar-video-" + Date.now();
    const title = lang === "en" ? "Avatar video" : "Видео с аватаром";
    setFocusedReply(null);
    setActiveScenario(null);
    setOverlayFunnelTurns({});
    setYappingFunnelTurns({});
    setVideoMontageTurns({});
    setAvatarVideoTurns({ [id]: true });
    setTurns([
      {
        id,
        at: Date.now(),
        user: title,
        scenarioTitle: title,
        answer: {
          kind: "text",
          text: lang === "en"
            ? "Create a talking avatar video right here. Generation starts only when you launch it."
            : "Сделаем видео с говорящим аватаром прямо здесь. Генерация начнётся только после твоего запуска.",
        },
      },
    ]);
  };
  const handleCreateTemplateFromScratch = (kind: HubTemplateKind) => {
    const scenarioId = OKI_TEMPLATE_SCENARIO_ID[kind];
    const card = scenarioId ? OKI_SCENARIO_CARDS.find((c) => c.id === scenarioId) : undefined;
    if (card) {
      startScenarioCard(card);
      return;
    }
    setFocusedReply(null);
    setActiveScenario(null);
    send(buildOkiFromScratchPrompt(kind, lang === "en" ? "en" : "ru"));
  };
  const focusedReplyRef = useRef<HTMLDivElement>(null);
  const focusedCapabilitiesButtonRef = useRef<HTMLButtonElement>(null);
  /** Ходы, ответ на которые на этом показе ленты ещё писался: только их ответ печатается машинкой (1.479). */
  const liveTurnsRef = useRef<Set<string>>(new Set());
  /** Ответы, печать которых уже началась на этом показе: держим машинку до конца, не перезапускаем. */
  const animTurnsRef = useRef<Set<string>>(new Set());
  /** Идёт смена диалога (выбор в «Твои чаты», удаление открытого): ленту прячем до прихода новой, без стартового экрана. */
  const [switching, setSwitching] = useState(false);
  /** Ключ открытого диалога для позиции прокрутки. */
  const chatKeyRef = useRef<string>("default");
  // Не берём id из localStorage: это позиция прокрутки, а не подтверждённая цель записи.
  const historyConversationIdRef = useRef<string | null>(null);
  const setConversationId = useCallback((id: string | null) => {
    historyConversationIdRef.current = id;
    setCurrentChatId(id);
    setActiveOkiChat(id);
  }, []);
  const podlozhkaApiRef = useRef(podlozhkaApi);
  podlozhkaApiRef.current = podlozhkaApi;
  /** Сохранение шага «Видео с подложкой» в чат «Мои чаты»: по ходу, с паузой, по очереди. */
  const podlozhkaSaveRef = useRef<{ timers: Record<string, ReturnType<typeof setTimeout>>; last: Record<string, string>; chain: Promise<unknown> }>({
    timers: {}, last: {}, chain: Promise.resolve(),
  });
  const persistPodlozhkaState = useCallback((turn: AssistantTurn, state: Record<string, unknown>, title: string) => {
    const json = JSON.stringify(state);
    const box = podlozhkaSaveRef.current;
    if (box.last[turn.id] === json) return;
    clearTimeout(box.timers[turn.id]);
    const gen = convGenRef.current;
    box.timers[turn.id] = setTimeout(() => {
      box.chain = box.chain.then(async () => {
        if (gen !== convGenRef.current) return;
        const answerText = turn.answer?.kind === "text" ? turn.answer.text.slice(0, HELP_ANSWER_TEXT_MAX) : "";
        const res = await saveOkiPodlozhkaState({
          data: {
            conversationId: historyConversationIdRef.current,
            id: turn.id,
            at: turn.at,
            user: turn.user.trim().slice(0, 500) || title,
            title,
            ...(answerText ? { answerText } : {}),
            state,
          },
        }).catch(() => null);
        if (!res?.ok) return;
        box.last[turn.id] = json;
        if (res.conversationId && gen === convGenRef.current && res.conversationId !== historyConversationIdRef.current) {
          setConversationId(res.conversationId);
          chatKeyRef.current = chatKey(res.conversationId);
          saveActiveChatKey(res.conversationId);
        }
        notifyOkiConversationsListChanged();
      });
    }, 700);
  }, [setConversationId]);
  const storyProjectsRef = useRef<Record<string, string>>({});
  const storyMissingRef = useRef<Record<string, boolean>>({});
  const podlozhkaStateCache = useRef(new Map<string, ReturnType<typeof readPodlozhkaState>>());
  const turnPodlozhkaState = (raw: string | undefined) => {
    if (!raw) return null;
    const cache = podlozhkaStateCache.current;
    if (!cache.has(raw)) {
      if (cache.size > 40) cache.clear();
      cache.set(raw, readPodlozhkaState(raw));
    }
    return cache.get(raw) ?? null;
  };
  /** Привязать ролик «Видео с подложкой» к открытому чату или создать чат в «Мои чаты», если его ещё нет. */
  const persistPodlozhkaTurn = useCallback(async (input: { id: string; at: number; user: string; draftId: string; title: string }) => {
    const conversationId = historyConversationIdRef.current;
    const data = { conversationId, draftId: input.draftId, id: input.id, at: input.at, user: input.user, title: input.title };
    const res: { ok: boolean; conversationId?: string | null } = podlozhkaApiRef.current?.saveTurn
      ? await podlozhkaApiRef.current.saveTurn(data)
      : await saveOkiWorkshopTurn({ data });
    if (res.ok && res.conversationId && res.conversationId !== historyConversationIdRef.current) {
      setConversationId(res.conversationId);
      chatKeyRef.current = chatKey(res.conversationId);
      saveActiveChatKey(res.conversationId);
    }
    if (res.ok) notifyOkiConversationsListChanged();
    return res.ok;
  }, [setConversationId]);
  useEffect(() => {
    return () => {
      rememberReturnOkiChat(historyConversationIdRef.current);
      setActiveOkiChat(null);
    };
  }, []);
  const refreshLiveCredits = useCallback(() => {
    if (initialTurns) return;
    void Promise.resolve()
      .then(() => getMyCredits())
      .then((res) => {
        if (res?.ok && res.credits) updateLiveCredits(res.credits);
      })
      .catch(() => {});
  }, [initialTurns]);
  useEffect(() => {
    if (initialTurns) return;
    refreshLiveCredits();
    const onFocus = () => refreshLiveCredits();
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
    };
  }, [initialTurns, refreshLiveCredits]);
  /** Счётчик «встать на сохранённую позицию»: растёт при смене диалога. */
  const [restoreTick, setRestoreTick] = useState(0);
  /** Первый запуск OKI: userId, шаг и есть ли у человека прошлые диалоги. null - ещё не решили или не показываем. */
  const [firstRun, setFirstRun] = useState<{ userId: string; step: number } | null>(null);
  const firstRunRef = useRef<{ userId: string; step: number } | null>(null);
  firstRunRef.current = firstRun;
  const saveFirstRun = (userId: string, step: number, done: boolean) => {
    try {
      window.localStorage.setItem(firstRunStorageKey(userId), JSON.stringify({ step, done }));
    } catch {
      // Нет localStorage - шаг не запомнится.
    }
  };
  const setFirstRunStep = (step: number) => {
    const cur = firstRunRef.current;
    if (!cur) return;
    const next = Math.max(cur.step, step);
    saveFirstRun(cur.userId, next, next >= 5);
    setFirstRun({ userId: cur.userId, step: next });
  };
  /** «Новый чат»: прошлые сообщения не удаляем, просто не показываем (на этом устройстве). */
  const [sinceMark, setSince] = useState(readSince);
  /** Несколько диалогов OKI доступны: метка «Новый чат» больше не прячет историю (у каждого диалога своя). */
  const [multiChat, setMultiChat] = useState(false);
  const since = multiChat ? 0 : sinceMark;
  const turns = useMemo(
    () => collapseDuplicateChatTurns(since ? allTurns.filter((x) => x.at >= since) : allTurns),
    [allTurns, since],
  );
  const [focused, setFocused] = useState(false);
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const activity = useOkiChatActivity();
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  /** Загруженные через «+» вложения для текущего чата (живут в модульном сторе и переживают смену чата). */
  const attachments = getChatAttachments(activity, currentChatId);
  const uploadingAttachment = getChatPendingUploads(activity, currentChatId).length > 0;
  const latestBilledTurnId = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (turns[i]?.answer?.billing) return turns[i]!.id;
    }
    return null;
  }, [turns]);
  /** «Подложка»: ходы с видео из «+» + устойчивая state machine диалога подложки в чате OKI. */
  const [podlozhka, setPodlozhka] = useState<
    Record<
      string,
      {
        video: PodlozhkaVideo;
        request: string;
        conversationId: string | null;
        externalHooks?: string[] | null;
        externalHeadline?: string | null;
        externalExtraText?: string | null;
        buildSignal?: number;
      }
    >
  >({});
  const [overlaySession, setOverlaySession] = useState<OkiOverlaySessionState | null>(null);
  const overlaySessionRef = useRef<OkiOverlaySessionState | null>(null);
  const podlozhkaFunnelRef = useRef<OverlayFunnelSnapshot | null>(null);
  const syncOverlaySession = (next: OkiOverlaySessionState | null) => {
    overlaySessionRef.current = next;
    if (!next) podlozhkaFunnelRef.current = null;
    setOverlaySession(next);
  };
  const resolveActiveOverlayState = () => {
    if (overlaySessionRef.current) {
      return {
        stage: overlaySessionRef.current.stage,
        videoName: overlaySessionRef.current.video?.name ?? null,
        selectedHeadline: overlaySessionRef.current.selectedHeadline,
        extraText: overlaySessionRef.current.extraText,
      };
    }
    const funnel = podlozhkaFunnelRef.current;
    if (funnel && funnel.selectedIds.length > 0) {
      return {
        stage: "hooks_offered" as const,
        videoName: funnel.topic?.trim() ? `подложка (${funnel.topic.trim()})` : "загруженная подложка",
        selectedHeadline: null,
        extraText: null,
      };
    }
    const turnsList = historyTurnsRef.current;
    for (let i = turnsList.length - 1; i >= 0; i--) {
      const parsed = readPodlozhkaState(turnsList[i]?.podlozhkaState);
      if (!parsed) continue;
      if (parsed.kind === "funnel") {
        const ids = Array.isArray(parsed["selectedIds"]) ? parsed["selectedIds"] : [];
        if (ids.length > 0) {
          const topicStr = typeof parsed["topic"] === "string" ? parsed["topic"].trim() : "";
          return {
            stage: "hooks_offered" as const,
            videoName: topicStr ? `подложка (${topicStr})` : "загруженная подложка",
            selectedHeadline: null,
            extraText: null,
          };
        }
      } else if (parsed.kind === "flow") {
        const vid = parsed["video"] as { name?: unknown } | undefined;
        if (vid && typeof vid.name === "string" && vid.name.trim()) {
          return {
            stage: "hooks_offered" as const,
            videoName: vid.name.trim(),
            selectedHeadline: null,
            extraText: null,
          };
        }
      }
    }
    return null;
  };
  const [busy, setBusy] = useState(false);
  /** Синхронный замок: два быстрых нажатия до перерисовки не должны создать два одинаковых хода. */
  const sendLockRef = useRef(false);
  const [waitingTurnId, setWaitingTurnId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState<Record<string, string>>({});
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastPrefillIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!prefillPrompt?.text || lastPrefillIdRef.current === prefillPrompt.id) return;
    lastPrefillIdRef.current = prefillPrompt.id;
    setText(prefillPrompt.text);
    requestAnimationFrame(() => {
      resizeComposerInput(inputRef.current);
      inputRef.current?.focus();
    });
  }, [prefillPrompt]);
  const readyRef = useRef(false);
  /** Номер диалога: растёт при каждой смене («Новый чат», выбор из списка). Запоздавший ответ про прежний диалог в ленту не попадает. */
  const convGenRef = useRef(0);
  /** Лента прокручена вверх: показываем круглую «↓» над полем ввода. */
  const [scrolledUp, setScrolledUp] = useState(false);
  const templatesWrapRef = useRef<HTMLDivElement>(null);
  const startTitleRef = useRef<HTMLHeadingElement>(null);
  const [showTemplatesScrollHint, setShowTemplatesScrollHint] = useState(false);
  const [showCompactHeader, setShowCompactHeader] = useState(false);
  // Стартовый экран: верхняя карточка «Чат с OKI» ушла вверх за край ленты - внизу появляется плавающая панель чата.
  const [startDockBottom, setStartDockBottom] = useState(false);
  const startDockBottomRef = useRef(false);
  const startFormHeightRef = useRef<number | null>(null);
  const startBottomPanelRef = useRef<HTMLDivElement>(null);
  const startGlideFromRef = useRef<{
    direction: "down" | "up";
    left: number;
    top: number;
    width: number;
    height: number;
    feedTop: number;
  } | null>(null);
  const okiTier = resolveOkiSubscriptionTier({ plan, admin, legacyProductionAccess });
  // «Консилиум» входит в платную подписку от 1 690 ₽ (и доступен владельцу).
  const consiliumAllowed = plan === "active" || admin;
  const chatAnswerMode = useChatAnswerMode(consiliumAllowed);
  const openSubscription = () => (onPickSubscription ? onPickSubscription() : onOpenSection?.("subscription"));
  const openLockedSubscriptionInChat = (
    featureTitle: string,
    requiredTier: "basic" | "full",
    scenarioTitle?: string,
  ) => {
    const replyLang = lang === "en" ? "en" : "ru";
    const id = `plan-lock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const at = Date.now();
    const answer: HelpAnswer = {
      kind: "text",
      text: buildLockedSubscriptionReplyText(featureTitle, requiredTier, replyLang),
      cta: requiredTier === "basic" ? "subscription_basic" : "subscription_full",
    };
    const nextTurn: AssistantTurn = {
      id,
      at,
      user: featureTitle,
      answer,
      ...(scenarioTitle ? { scenarioTitle } : {}),
    };
    setFocusedReply(null);
    setActiveScenario(null);
    setTurns((cur) => [...cur, nextTurn]);
    void saveChatHelpTurn({
      data: {
        turn: {
          id,
          at,
          user: featureTitle,
          answer,
        },
      },
    }).catch(() => {});
  };
  const lockedTemplateTitle = (kind: HubTemplateKind) => {
    if (lang === "en") {
      if (kind === "neural") return "Templates: AI video";
      if (kind === "carousels") return "Templates: Carousels";
      return "Templates: Images";
    }
    if (kind === "neural") return "Шаблоны: Видео с нейросетями";
    if (kind === "carousels") return "Шаблоны: Карусели";
    return "Шаблоны: Картинки";
  };
  const updateTemplatesScrollHint = useCallback(() => {
    const feed = feedRef.current;
    const tpl = templatesWrapRef.current;
    if (!feed || !tpl) {
      setShowTemplatesScrollHint(false);
      return;
    }
    const feedRect = feed.getBoundingClientRect();
    const tplRect = tpl.getBoundingClientRect();
    const templatesTopInViewport =
      feedRect.height > 0 && tplRect.top !== 0 ? tplRect.top - feedRect.top : null;
    setShowTemplatesScrollHint(
      shouldShowTemplatesScrollHint({
        scrollHeight: feed.scrollHeight,
        clientHeight: feed.clientHeight,
        scrollTop: feed.scrollTop,
        templatesTopInViewport,
      }),
    );
  }, []);
  const updateCompactHeader = useCallback(() => {
    const feed = feedRef.current;
    if (!feed) {
      setShowCompactHeader(false);
      return;
    }
    const feedRect = feed.getBoundingClientRect();
    const title = startTitleRef.current;
    const titleRect = title?.getBoundingClientRect();
    const heroBottomInViewport =
      feedRect.height > 0 && titleRect && titleRect.height > 0
        ? titleRect.bottom - feedRect.top
        : null;
    setShowCompactHeader(
      shouldShowCompactOkiHeader({
        scrollTop: feed.scrollTop,
        heroBottomInViewport,
      }),
    );
  }, []);
  const updateStartDockBottom = useCallback(() => {
    const feed = feedRef.current;
    const card = composerBoxRef.current;
    const apply = (next: boolean, sourceRect?: DOMRect | null, feedTop = 0) => {
      if (next === startDockBottomRef.current) return;
      if (sourceRect && sourceRect.width > 0 && sourceRect.height > 0) {
        startGlideFromRef.current = {
          direction: next ? "down" : "up",
          left: sourceRect.left,
          top: sourceRect.top,
          width: sourceRect.width,
          height: sourceRect.height,
          feedTop,
        };
      } else {
        startGlideFromRef.current = null;
      }
      startDockBottomRef.current = next;
      setStartDockBottom(next);
    };
    if (!feed || !card) {
      apply(false);
      return;
    }
    if (!startDockBottomRef.current) {
      const form = card.querySelector<HTMLElement>("form");
      const h = form?.getBoundingClientRect().height ?? 0;
      if (h > 0) startFormHeightRef.current = Math.round(h);
    }
    const feedRect = feed.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (feed.scrollTop <= 0 || feedRect.height <= 0 || cardRect.height <= 0) {
      const panelRect = startDockBottomRef.current ? startBottomPanelRef.current?.getBoundingClientRect() : null;
      apply(false, panelRect, feedRect.top);
      return;
    }
    // Низ карточки относительно верхнего края видимой части ленты.
    const cardBottom = cardRect.bottom - feedRect.top;
    // Гистерезис: панель появляется, когда карточка целиком ушла вверх, и прячется, когда она вернулась хотя бы на 28px.
    const next = startDockBottomRef.current ? cardBottom < 28 : cardBottom <= 0;
    const sourceRect = next ? cardRect : startBottomPanelRef.current?.getBoundingClientRect();
    apply(next, sourceRect, feedRect.top);
  }, []);
  const scrollToStartTop = () => {
    const el = feedRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") el.scrollTo({ top: 0, behavior: "smooth" });
    else el.scrollTop = 0;
  };
  const scrollToTemplates = () => {
    const tpl = templatesWrapRef.current;
    if (!tpl) return;
    if (typeof tpl.scrollIntoView === "function") {
      tpl.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (feedRef.current) {
      feedRef.current.scrollTop = tpl.offsetTop;
    }
  };
  const saveTimerRef = useRef(0);
  const onFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
    updateTemplatesScrollHint();
    updateCompactHeader();
    updateStartDockBottom();
    // Позиция в диалоге (1.479): запоминаем с небольшой паузой, чтобы не писать хранилище на каждый кадр.
    if (!initialScrollDoneRef.current || turnsRef.current === 0) return;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const cur = feedRef.current;
      if (cur && turnsRef.current > 0) saveChatScroll(chatKeyRef.current, distanceFromEnd(cur));
    }, 150);
  };
  // Стрелка вниз только когда ниже реально есть что прокрутить: пересчёт при смене содержимого и размера окна.
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    const recalc = () => {
      const cur = feedRef.current;
      if (!cur) return;
      updateTemplatesScrollHint();
      const canScroll = cur.scrollHeight - cur.clientHeight > 4;
      setScrolledUp(canScroll && cur.scrollHeight - cur.scrollTop - cur.clientHeight > 160);
    };
    recalc();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(recalc) : null;
    ro?.observe(el);
    Array.from(el.children).forEach((c) => ro?.observe(c));
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(() => { Array.from(el.children).forEach((c) => ro?.observe(c)); recalc(); }) : null;
    mo?.observe(el, { childList: true, subtree: true });
    window.addEventListener("resize", recalc);
    window.visualViewport?.addEventListener("resize", recalc);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener("resize", recalc);
      window.visualViewport?.removeEventListener("resize", recalc);
    };
    // Один раз на монтирование: без массива зависимостей наблюдатели пересоздавались на каждый рендер,
    // а каждый новый ResizeObserver сразу вызывал recalc -> setState -> рендер -> снова (лишние кадры во время прокрутки).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const scrollToEnd = () => {
    cancelTypewriterFollow();
    stickToEndRef.current = true;
    const el = feedRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
  };
  const [hint, setHint] = useState<ProactiveHint | null>(null);
  const [accountFacts, setAccountFacts] = useState<{ socials: number; direction: boolean } | null>(null);
  /** OKI сам зовёт на «Распаковку», пока профиль автора не подтверждён (1.235). */
  const [oki, setOki] = useState<{ started: boolean; userId: string; welcome: boolean } | null>(
    null,
  );
  /** Приглашение OKI и проактивная подсказка уже решили, показываться ли: только потом можно мягко говорить про платное. */
  const [okiReady, setOkiReady] = useState(false);
  const [hintReady, setHintReady] = useState(false);
  /** Мягкое напоминание про подложки: распаковка пройдена больше суток назад, подложек нет (1.338). */
  const [nudge, setNudge] = useState(false);
  const nudgeMemRef = useRef<{ key: string; mem: BackingsNudgeMemory } | null>(null);
  /** Решение о показе напоминания принято в этот заход - повторный прогон эффекта его не прячет. */
  const nudgeDecidedRef = useRef(false);
  useEffect(() => {
    if (initialTurns) return;
    let alive = true;
    void Promise.resolve()
      .then(() => getAuthorUnpackBrief())
      .then((r) => {
        if (!alive || !r?.show) return;
        let mem = parseWelcome(null);
        try {
          mem = parseWelcome(window.localStorage.getItem(welcomeStorageKey(r.userId)));
        } catch {
          // Приватный режим: память только на эту вкладку.
        }
        setOki({
          started: r.started,
          userId: r.userId,
          welcome: shouldWelcome(mem, r, Date.now()),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setOkiReady(true);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Первый запуск OKI: только если у человека ещё не было ни одного сообщения в чатах OKI и онбординг не пройден.
  useEffect(() => {
    if (initialTurns || lang === "en") return;
    let alive = true;
    void Promise.all([
      Promise.resolve().then(() => getAuthorUnpackBrief()),
      Promise.resolve().then(() => listOkiConversations()).catch(() => null),
    ])
      .then(([brief, convs]) => {
        if (!alive || !brief?.userId) return;
        let mem = parseFirstRun(null);
        try {
          mem = parseFirstRun(window.localStorage.getItem(firstRunStorageKey(brief.userId)));
        } catch {
          // Приватный режим.
        }
        if (mem.done) return;
        const hadChats = Boolean(convs?.items?.some((c) => c.title && c.title.trim()));
        if (mem.step === 1 && hadChats) {
          saveFirstRun(brief.userId, 1, true);
          return;
        }
        setFirstRun({ userId: brief.userId, step: mem.step });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hintMemRef = useRef<{ key: string; mem: HintMemory } | null>(null);

  // Проактивная подсказка: одна, по состоянию аккаунта, не чаще раза в сутки или смены состояния.
  useEffect(() => {
    let alive = true;
    const apply = (state: ChatProactiveState) => {
      if (!alive || !state) return;
      setAccountFacts({ socials: state.facts.socials, direction: state.facts.direction });
      const key = hintStorageKey(state.userId);
      let stored: HintMemory = EMPTY_MEMORY;
      try {
        stored = parseHintMemory(window.localStorage.getItem(key));
      } catch {
        // Приватный режим без localStorage - память только на эту вкладку.
      }
      const res = pickProactiveHint(state.facts, stored, Date.now());
      hintMemRef.current = { key, mem: res.memory };
      saveHintMemory(key, res.memory);
      setHint(res.hint);
      // Напоминание про подложки: показываем, только если сейчас нет другой проактивной подсказки.
      if (!nudgeDecidedRef.current && !res.hint) {
        nudgeDecidedRef.current = true;
        const nKey = nudgeStorageKey(state.userId);
        let nMem: BackingsNudgeMemory = EMPTY_NUDGE_MEMORY;
        try {
          nMem = parseNudgeMemory(window.localStorage.getItem(nKey));
        } catch {
          // Приватный режим без localStorage - память только на эту вкладку.
        }
        const show = shouldShowBackingsNudge(
          { unpackConfirmedAt: state.unpackConfirmedAt ?? null, backings: state.facts.backings },
          nMem,
          Date.now(),
        );
        if (show) nMem = { ...nMem, lastShownAt: Date.now() };
        nudgeMemRef.current = { key: nKey, mem: nMem };
        if (show) saveNudgeMemory(nKey, nMem);
        setNudge(show);
      } else if (!nudgeDecidedRef.current) {
        setNudge(false);
      }
    };
    if (initialProactive !== undefined) apply(initialProactive);
    else
      void Promise.resolve()
        .then(() => getChatProactiveState())
        .then(apply)
        .catch(() => {})
        .finally(() => {
          if (alive) setHintReady(true);
        });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeNudge = (dismissed: boolean) => {
    const cur = nudgeMemRef.current;
    if (cur && dismissed) {
      const mem = { ...cur.mem, dismissedAt: Date.now() };
      nudgeMemRef.current = { key: cur.key, mem };
      saveNudgeMemory(cur.key, mem);
    }
    setNudge(false);
  };

  const closeHint = () => {
    const cur = hintMemRef.current;
    if (hint && cur) {
      const mem = dismissHint(cur.mem, hint.id);
      hintMemRef.current = { key: cur.key, mem };
      saveHintMemory(cur.key, mem);
    }
    setHint(null);
  };

  const onChip = (chip: ProactiveChip) => {
    closeHint();
    if (chip.kind === "section" && chip.section === "unpack") unpack.open();
    else if (chip.kind === "section") onOpenSection?.(chip.section);
    else send(chip.question);
  };

  const ready = useCallback(() => {
    if (readyRef.current) return;
    readyRef.current = true;
    onReady?.();
  }, [onReady]);

  // Сохранённый разговор: после перезагрузки лента та же, недописанный ответ дождёмся.
  useEffect(() => {
    if (initialTurns) {
      ready();
      return;
    }
    let alive = true;
    const gen = convGenRef.current;
    void Promise.resolve()
      .then(() => { const back = peekReturnOkiChat(); return getChatHelpTurns(back ? { data: { conversationId: back } } : undefined); })
      .then((res) => {
        if (!alive) return;
        // Пока грузилась первая лента, диалог сменился: прежняя лента в новый диалог не подмешивается.
        if (gen !== convGenRef.current) {
          setHistoryLoaded(true);
          return;
        }
        setConversationId(res?.conversationId ?? null);
        // A server-confirmed conversation is never filtered by legacy local "new chat" markers.
        if (historyConversationIdRef.current) {
          setMultiChat(true);
          chatKeyRef.current = chatKey(historyConversationIdRef.current);
        }
        const now = Date.now();
        const saved: AssistantTurn[] = (res?.helpTurns ?? []).map((x) => ({
          id: x.id,
          at: x.at,
          user: x.user,
          ...(x.answer ? { answer: x.answer } : {}),
          ...(x.workshopDraftId ? { workshopDraftId: x.workshopDraftId } : {}),
          ...(x.podlozhkaState ? { podlozhkaState: x.podlozhkaState } : {}),
          ...(!x.answer && now - x.at < HELP_TURN_PENDING_MS ? { pending: true } : {}),
        }));
        setTurns((cur) =>
          [...saved, ...cur.filter((c) => !saved.some((s) => s.id === c.id))].sort(
            (a, b) => a.at - b.at,
          ),
        );
        // В том же обновлении, что и лента: первый кадр сразу финальный.
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (alive && gen === convGenRef.current) setHistoryFailed(true);
      })
      .finally(() => {
        if (!alive) return;
        setHistoryLoaded(true);
        ready();
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ответ ещё пишется на сервере (перезагрузили посреди ответа) - раз в 3 секунды спрашиваем.
  const hasPending = turns.some((x) => x.pending && !busy);
  useEffect(() => {
    if (!hasPending) return;
    const id = window.setInterval(() => {
      const gen = convGenRef.current;
      const conversationId = historyConversationIdRef.current;
      void Promise.resolve()
        .then(() => conversationId ? getChatHelpTurns({ data: { conversationId } }) : getChatHelpTurns())
        .then((res) => {
          if (gen !== convGenRef.current) return;
          const server = res?.helpTurns ?? [];
          const now = Date.now();
          setTurns((cur) =>
            cur.map((x) => {
              if (!x.pending) return x;
              const got = server.find((s) => s.id === x.id);
              if (got?.answer) return { ...x, answer: got.answer, pending: false };
              return now - x.at > HELP_TURN_PENDING_MS ? { ...x, pending: false } : x;
            }),
          );
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [hasPending]);

  // Следование экрана за печатной машинкой нового ответа OKI: ставим на начало ответа,
  // двигаем вниз за кареткой и мгновенно отпускаем, как только человек сам трогает прокрутку.
  const typewriterFollowRef = useRef<{ turnId: string; active: boolean } | null>(null);
  const anchoredTypewriterIdsRef = useRef<Set<string>>(new Set());
  const typewriterFollowRafRef = useRef(0);
  const lastTypewriterTargetRef = useRef(-1);
  const cancelTypewriterFollow = useCallback(() => {
    if (typewriterFollowRafRef.current) {
      cancelAnimationFrame(typewriterFollowRafRef.current);
      typewriterFollowRafRef.current = 0;
    }
    typewriterFollowRef.current = null;
    lastTypewriterTargetRef.current = -1;
  }, []);
  const handleTypewriterProgress = useCallback((turnId: string, caret: HTMLElement | null) => {
    const state = typewriterFollowRef.current;
    if (!state?.active || state.turnId !== turnId || !caret) return;
    if (typewriterFollowRafRef.current) cancelAnimationFrame(typewriterFollowRafRef.current);
    typewriterFollowRafRef.current = requestAnimationFrame(() => {
      typewriterFollowRafRef.current = 0;
      const cur = typewriterFollowRef.current;
      const el = feedRef.current;
      if (!cur?.active || cur.turnId !== turnId || !el || !caret.isConnected) return;
      const feedRect = el.getBoundingClientRect();
      const caretRect = caret.getBoundingClientRect();
      const nextTop = typewriterFollowTarget({
        feedBottom: feedRect.bottom,
        feedScrollTop: el.scrollTop,
        feedScrollHeight: el.scrollHeight,
        feedClientHeight: el.clientHeight,
        caretBottom: caretRect.bottom,
        bottomMargin: TYPEWRITER_BOTTOM_MARGIN_PX,
      });
      if (nextTop === null) return;
      if (lastTypewriterTargetRef.current >= 0 && Math.abs(nextTop - lastTypewriterTargetRef.current) < 2) return;
      lastTypewriterTargetRef.current = nextTop;
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (typeof el.scrollTo === "function" && !reduce) {
        el.scrollTo({ top: nextTop, behavior: "smooth" });
      } else {
        el.scrollTop = nextTop;
        lastScrollTopRef.current = el.scrollTop;
      }
    });
  }, []);
  const handleTypewriterDone = useCallback((turnId: string) => {
    const cur = typewriterFollowRef.current;
    if (!cur || cur.turnId !== turnId) return;
    const wasActive = cur.active;
    cancelTypewriterFollow();
    const el = feedRef.current;
    if (!wasActive || !el) return;
    const dist = distanceFromEnd(el);
    if (dist <= 24) {
      stickToEndRef.current = true;
    } else if (dist <= 180) {
      stickToEndRef.current = true;
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (typeof el.scrollTo === "function" && !reduce) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      else el.scrollTop = el.scrollHeight;
    }
  }, [cancelTypewriterFollow]);

  const prevTurnsLenRef = useRef(0);
  useEffect(() => {
    const prev = prevTurnsLenRef.current;
    prevTurnsLenRef.current = turns.length;
    turnsRef.current = turns.length;
    historyTurnsRef.current = turns;
    // Новое сообщение в уже открытой ленте - снова держим низ. Первая загрузка ленты (было 0) -
    // позицию ставит восстановление выше, не перетираем её (1.479).
    if (turns.length > prev && prev > 0) {
      cancelTypewriterFollow();
      stickToEndRef.current = true;
    }
  }, [turns, cancelTypewriterFollow]);

  // Первый показ ленты: сразу внизу, до отрисовки кадра и без плавной прокрутки - лента не едет сверху вниз.
  const initialScrollDoneRef = useRef(false);
  const skipSmoothRef = useRef(false);
  // Открываем чат с перепиской у последних сообщений, внизу ленты (2026-12-20). Сохранённую позицию не берём:
  // из-за неё лента открывалась вверху. Поздние карточки держит pin ниже (stick=true), пока человек сам не уйдёт вверх.
  useLayoutEffect(() => {
    if (!historyLoaded || switching || initialScrollDoneRef.current) return;
    initialScrollDoneRef.current = true;
    const el = feedRef.current;
    if (!el || (turns.length === 0 && !unpack.active)) return;
    if (!initialTurns && restoreTick === 0) chatKeyRef.current = readActiveChatKey();
    const target = openTarget(el);
    el.scrollTop = target.top;
    stickToEndRef.current = target.stick;
    lastScrollTopRef.current = el.scrollTop;
    skipSmoothRef.current = true;
  }, [historyLoaded, switching, turns.length, unpack.active, restoreTick]);
  // Уходим из чата (другой раздел) - запоминаем позицию в открытом диалоге.
  useEffect(
    () => () => {
      window.clearTimeout(saveTimerRef.current);
      const el = feedRef.current;
      if (el && turnsRef.current > 0 && initialScrollDoneRef.current) saveChatScroll(chatKeyRef.current, distanceFromEnd(el));
    },
    [],
  );

  // Новое сообщение - вниз ленты (плавно, только для новых сообщений после первого показа).
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    if (skipSmoothRef.current) {
      skipSmoothRef.current = false;
      return;
    }
    // Пустой стартовый экран: не прокручиваем вниз, иначе при открытой панели OKI место под неё (padding ленты)
    // уезжает вверх и панель ложится на логотип «xReels.».
    if (turns.length === 0 && !unpack.active) {
      el.scrollTop = 0;
      return;
    }
    const activeTw = typewriterFollowRef.current;
    if (activeTw?.active && activeTw.turnId === turns.at(-1)?.id) return;
    if (typeof el.scrollTo === "function")
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
  }, [turns]);

  // Клавиатура на телефоне меняет высоту ленты. Держим ленту на последнем сообщении без плавной прокрутки,
  // если до изменения пользователь был внизу: иначе после выезда клавиатуры видно старые сообщения или пустоту.
  const stickToEndRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    const distance = () => el.scrollHeight - el.scrollTop - el.clientHeight;
    const onManualScrollIntent = () => {
      if (typewriterFollowRef.current?.active) cancelTypewriterFollow();
    };
    const onScroll = () => {
      const top = el.scrollTop;
      // Ушли вверх сами - не тянем вниз и сразу отпускаем следование за печатной машинкой; вернулись к низу - снова держим.
      if (top < lastScrollTopRef.current - 3 && typewriterFollowRef.current?.active) cancelTypewriterFollow();
      if (top < lastScrollTopRef.current - 2 && distance() > 24) stickToEndRef.current = false;
      if (distance() <= 24) stickToEndRef.current = true;
      lastScrollTopRef.current = top;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("touchmove", onManualScrollIntent, { passive: true });
    el.addEventListener("wheel", onManualScrollIntent, { passive: true });
    let raf = 0;
    const pin = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!stickToEndRef.current || turnsRef.current === 0) return;
        el.scrollTop = el.scrollHeight;
        lastScrollTopRef.current = el.scrollTop;
      });
    };
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(pin) : null;
    ro?.observe(el);
    // Содержимое ленты тоже меняет высоту: карточки (например, приглашение на «Распаковку») и картинки появляются позже сообщений.
    // Следим за высотой самих блоков, иначе при открытии клавиатуры лента прыгает с последнего сообщения на добавленный блок.
    const watchChildren = () => {
      if (!ro) return;
      for (const child of Array.from(el.children)) ro.observe(child);
    };
    watchChildren();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(() => { watchChildren(); pin(); }) : null;
    mo?.observe(el, { childList: true, subtree: true });
    const vv = window.visualViewport;
    vv?.addEventListener("resize", pin);
    window.addEventListener("resize", pin);
    return () => {
      cancelAnimationFrame(raf);
      cancelTypewriterFollow();
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("touchmove", onManualScrollIntent);
      el.removeEventListener("wheel", onManualScrollIntent);
      ro?.disconnect();
      mo?.disconnect();
      vv?.removeEventListener("resize", pin);
      window.removeEventListener("resize", pin);
    };
  }, []);
  const turnsRef = useRef(0);
  /** Последние ходы для OKI: короткое продолжение держит начатую тему. */
  const historyTurnsRef = useRef<AssistantTurn[]>([]);

  // Первый запуск: шаг 3 показан, человек сам написал в чат - дальше шаг 4.
  useEffect(() => {
    if (firstRun && firstRun.step === 3 && turns.length > 0) setFirstRunStep(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstRun, turns.length]);

  const send = (value?: string, replaceTurnId?: string) => {
    const typed = (value ?? text).trim();
    if (funnelAsk && typed && value === undefined) {
      setText("");
      setFunnelAsk(false);
      setTurns((cur) => [
        ...cur,
        {
          id: `funnel-a-${Date.now()}`,
          at: Date.now(),
          user: typed,
          answer: {
            kind: "text",
            text: lang === "en" ? "Got it. Let’s go through a few questions." : "Понял. Давай пройдём несколько вопросов.",
          },
        },
      ]);
      unpack.open();
      return;
    }
    // Первый запуск, шаг 1: только явная команда без вложений открывает экран подключения.
    if (value === undefined && attachments.length === 0 && firstRunRef.current?.step === 1 && accounts.length === 0 && isFirstRunKeyword(typed)) {
      setText("");
      onOpenSection?.("socials");
      return;
    }
    const own = value === undefined ? attachments : [];
    if ((!typed && own.length === 0) || busy || sendLockRef.current || unpack.busy !== null) return;
    if (value === undefined && uploadingAttachment) return;
    const lines = own.map((a) => attachmentLine(a, A.attach.attached));
    // Ссылки на вложения не режем лимитом текста: обрезаем только набранный текст.
    const v = [typed.slice(0, MAX_LEN), ...lines].filter(Boolean).join("\n");
    const voice = isPendingOkiVoiceTurn();
    const smallTalk = !voice && own.length === 0 ? okiTextSmallTalk(v) : null;
    // Надиктованный текст: останавливаем распознавание до очистки, чтобы поздний результат не вернул текст в поле.
    cancelVoiceDictation();
    cancelChatMic();
    if (value === undefined) {
      setText("");
      clearChatAttachments(currentChatId);
    }
    // Идёт распаковка в чате: сообщение - ответ на вопрос OKI, а не вопрос помощнику.
    if (!replaceTurnId && unpack.canAnswer && own.length === 0 && !smallTalk && !startInChatAnswer(v) && !readProductHookDraft(v)) {
      unpack.submit(v);
      return;
    }
    const lastTurn = turns[turns.length - 1];
    const waitingHandle =
      Boolean(lastTurn?.answer) &&
      (detectOkiNextFromUser(lastTurn?.user ?? "") === "audit" ||
        /пришли @ник|send the @handle/i.test(lastTurn?.answer && lastTurn.answer.kind !== "cards" ? lastTurn.answer.text : ""));
    const explicitHandle = own.length === 0 ? explicitAnalysisHandle(typed) : null;
    const explicitAccount = explicitHandle
      ? accounts.find((a) => a.platform === "instagram" && sameHandle(a.username, explicitHandle))
      : undefined;
    const explicitAlreadyAnalyzed = Boolean(explicitAccount && (
      analyzedAccounts[explicitAccount.id]?.analyzed ||
      turns.some((t) => sameHandle(analyzedHandleFromText(turnText(t))?.handle, explicitAccount.username))
    ));
    if (!replaceTurnId && explicitAccount && !explicitAlreadyAnalyzed) {
      runChatAnalysisRef.current(undefined, explicitAccount);
      return;
    }
    const publicHandle =
      own.length === 0 && (/^@/.test(typed) || /instagram\.com\//i.test(typed)) ? parseInstagramHandle(typed) : null;
    const typedHandle = waitingHandle && !publicHandle ? parseInstagramHandle(typed) : null;
    if (!replaceTurnId && typedHandle && activeAccountRef.current?.platform === "instagram" && own.length === 0) {
      if (value === undefined) {
        setText("");
        clearChatAttachments(currentChatId);
      }
      runChatAnalysisRef.current();
      return;
    }
    const replacing = replaceTurnId ? turns.find((x) => x.id === replaceTurnId) : undefined;
    const id = replacing ? replacing.id : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = replacing?.at ?? Date.now();
    sendLockRef.current = true;
    const videos = own.filter((a) => a.kind === "video");
    const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
    // Открыта воронка «Видео с подложкой»: прикреплённые фото и видео становятся её подложками.
    const funnelMedia = own.filter((a) => (a.kind === "image" || a.kind === "video") && a.url?.startsWith(STORAGE_REF_PREFIX));
    let funnelTurn: (typeof turns)[number] | undefined;
    for (let i = turns.length - 1; i >= 0; i--) {
      const t = turns[i]!;
      const said = t.answer && t.answer.kind === "text" ? t.answer.text : "";
      if (said === OVERLAY_INBOX_REPLY_RU || said === OVERLAY_INBOX_REPLY_EN) continue;
      funnelTurn = t;
      break;
    }
    // Сюжетный ролик: отдельный режим вместо хуков и раскадровки.
    if (!replaceTurnId && typed && funnelMedia.length === own.length) {
      const prevStory = lastTurn ? (readPodlozhkaState(lastTurn.podlozhkaState) as unknown as StoryChatState | null) : null;
      const followUp = prevStory?.kind === "story" && !prevStory.projectId && !storyProjectsRef.current[lastTurn!.id] && !smallTalk &&
        (storyMissingRef.current[lastTurn!.id] === true || /(сток|своих\s+(видео|исходник|ролик)|без\s+(своих|моих|ai|ии)|озвуч|субтитр|музык|призыв|cta|\d+\s*(с|сек))/i.test(typed));
      if (isStoryVideoRequest(typed) || followUp) {
        const media = funnelMedia.map((a) => ({ chatPath: a.url!.slice(STORAGE_REF_PREFIX.length), name: a.name })).slice(0, 12);
        const ownIds = followUp ? prevStory!.ownIds : undefined;
        const st: StoryChatState = {
          kind: "story",
          request: (followUp ? prevStory!.request + "\n" + typed : typed).slice(-3000),
          ...(media.length ? { media } : {}),
          ...(ownIds?.length ? { ownIds } : {}),
        };
        const turn: AssistantTurn = {
          id, at, user: v,
          answer: { kind: "text", text: "Соберём сюжетный ролик: сцены, озвучка, субтитры и музыка. Сначала покажу сценарий, кадры и стоимость, а соберу только после твоего подтверждения." },
          podlozhkaState: JSON.stringify(st),
        };
        setTurns((cur) => [...cur, turn]);
        persistPodlozhkaState(turn, st, "Сюжетный ролик");
        sendLockRef.current = false;
        return;
      }
    }
    if (!replaceTurnId && funnelTurn && funnelMedia.length > 0 && funnelMedia.length === own.length &&
      !/анализ|разбер|не собирай|analy[sz]/i.test(typed) &&
      !isVideoStylingRequest(typed) &&
      sendToOverlayInbox(funnelTurn.id, funnelMedia.map((a) => ({ chatPath: a.url!.slice(STORAGE_REF_PREFIX.length), name: a.name })), typed)) {
      setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: uiLang === "en" ? OVERLAY_INBOX_REPLY_EN : OVERLAY_INBOX_REPLY_RU } }]);
      sendLockRef.current = false;
      return;
    }
    // Если приложено 2+ видео или пользователь просит анализ / «не собирай» - отправляем ВСЕ видео на ИИ-разбор в OKI,
    // а не открываем сразу карточку сборки с кнопкой «Собрать» на первом случайном ролике.
    if (videos.length > 0 && !shouldRouteVideosToOkiAnalysis(typed, videos.length)) {
      const video = videos[0]!;
      const conversationId = historyConversationIdRef.current;
      const active = overlaySessionRef.current;

      // Защита от сброса: если видео уже в работе и текст выбран/сборка идёт - повторное вложение не откатывает этап!
      if (active && active.stage !== "done") {
        const attached = attachVideoToOverlaySession(active, { name: video.name, url: video.url });
        if (attached.wasDuplicateOrProtected) {
          if (typed) {
            const step = reduceOverlayUserMessage(attached.nextState, typed, uiLang);
            syncOverlaySession(step.nextState);
            if (step.nextState) {
              setPodlozhka((cur) => {
                const entry = cur[active.turnId];
                if (!entry) return cur;
                return {
                  ...cur,
                  [active.turnId]: {
                    ...entry,
                    externalHeadline: step.nextState!.selectedHeadline,
                    externalExtraText: step.nextState!.extraText,
                    ...(step.action === "start_render" ? { buildSignal: (entry.buildSignal ?? 0) + 1 } : {}),
                  },
                };
              });
            }
            setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: step.replyText } }]);
          } else {
            const keepText = uiLang === "en"
              ? `Video is already attached and your selection is saved (${active.selectedHeadline ?? ""}). Reply "Build" or tap Build when ready.`
              : `Видео уже прикреплено, выбор сохранён${active.selectedHeadline ? ` («${active.selectedHeadline}»)` : ""}. Напиши «Сделай» или нажми «Собрать».`;
            setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: keepText } }]);
          }
          sendLockRef.current = false;
          return;
        }
        // Был этап awaiting_video: привязываем видео и сохраняем исходный запрос/текст
        const resumed: OkiOverlaySessionState = { ...attached.nextState, turnId: id };
        syncOverlaySession(resumed);
        setPodlozhka((cur) => ({
          ...cur,
          [id]: {
            video: { name: video.name, url: video.url },
            request: typed || resumed.originalRequest,
            conversationId,
            externalHooks: resumed.hookOptions,
            externalHeadline: resumed.selectedHeadline,
            externalExtraText: resumed.extraText,
          },
        }));
        const resumeReply = resumed.selectedHeadline
          ? uiLang === "en"
            ? `Video is attached. Kept your headline: "${resumed.selectedHeadline}". Reply "Build" or add a short extra line.`
            : `Видео на месте. Сохранил твой заголовок: «${resumed.selectedHeadline}». Добавим короткий доп. текст или напиши «Сделай»?`
          : !podlozhkaApi && video.url?.startsWith(STORAGE_REF_PREFIX)
            ? uiLang === "en" ? "Video is attached. I'm looking at the frame and writing hooks for it." : "Видео на месте. Смотрю кадр и пишу хуки именно под него."
            : formatHooksOfferReply(resumed.hookOptions, uiLang);
        setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: resumeReply } }]);
        sendLockRef.current = false;
        return;
      }

      const initialHooks = adaptLibraryHooksFallback(typed, uiLang);
      const nextSession = createOverlaySession({
        turnId: id,
        video: { name: video.name, url: video.url },
        request: typed,
        hookOptions: initialHooks,
        lang: uiLang,
      });
      syncOverlaySession(nextSession);
      setPodlozhka((cur) => ({
        ...cur,
        [id]: {
          video: { name: video.name, url: video.url },
          request: typed,
          conversationId,
          externalHeadline: nextSession.selectedHeadline,
          externalExtraText: nextSession.extraText,
        },
      }));
      const introReply = nextSession.selectedHeadline
        ? uiLang === "en"
          ? `Video is attached. Locked your headline: "${nextSession.selectedHeadline}". Want a short extra text below, or reply "Build"?`
          : `Видео на месте. Зафиксировал твой заголовок: «${nextSession.selectedHeadline}». Нужен короткий доп. текст ниже или сразу «Сделай»?`
        : !podlozhkaApi && video.url?.startsWith(STORAGE_REF_PREFIX)
          ? uiLang === "en" ? "Video is attached. I'm looking at the frame and writing hooks for it." : "Видео на месте. Смотрю кадр и пишу хуки именно под него."
          : formatHooksOfferReply(nextSession.hookOptions, uiLang);
      setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: introReply } }]);
      sendLockRef.current = false;
      return;
    }

    // Активный сценарий «Видео с текстовой подложкой»: обрабатываем выбор, доп. текст, правки и «Сделай» без потери контекста
    if (videos.length === 0 && !replaceTurnId) {
      const active = overlaySessionRef.current;
      if (active && shouldInterceptOverlayTurn(active, typed, false)) {
        const step = reduceOverlayUserMessage(active, typed, uiLang);
        syncOverlaySession(step.nextState);
        if (step.action === "refresh_hooks" && step.nextState) {
          setTurns((cur) => [...cur, { id, at, user: v, pending: true }]);
          setBusy(true);
          const turnOwnerId = active.turnId;
          const prevHooks = active.hookOptions;
          const req = active.originalRequest;
          const fb = step.feedback ?? typed;
          void (async () => {
            try {
              const srcUrl = active.video?.url ?? "";
              const srcRef = srcUrl.startsWith(STORAGE_REF_PREFIX) ? srcUrl.slice(STORAGE_REF_PREFIX.length) : srcUrl.startsWith("overlay://") ? srcUrl : "";
              const sourced = !podlozhkaApi && srcRef
                ? await import("@/lib/overlay-source-copy.functions")
                    .then(({ generateOverlaySourceCopy }) => generateOverlaySourceCopy({ data: { source: srcRef, request: `${req}. ${fb}`.slice(0, 1200), mode: "simple", lang: uiLang, exclude: prevHooks.slice(0, 12), hasTopic: true } }))
                    .catch(() => null)
                : null;
              if (!podlozhkaApi && srcRef && !sourced?.ok) {
                setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer: { kind: "text", text: uiLang === "en" ? "Couldn't write new hooks for this clip. Try again." : "Не получилось написать новые хуки под этот кадр. Попробуй ещё раз." } } : x)));
                return;
              }
              const res = sourced?.ok
                ? { ok: true, hooks: sourced.copy.hooks }
                : podlozhkaApi?.generateHooks
                ? await podlozhkaApi.generateHooks({ request: req, feedback: fb, exclude: prevHooks, lang: uiLang })
                : await generatePodlozhkaHooks({ data: { request: req, feedback: fb, exclude: prevHooks, lang: uiLang } });
              const fresh = res.ok && res.hooks?.length ? res.hooks : adaptLibraryHooksFallback(req, uiLang, fb, prevHooks);
              const updated: OkiOverlaySessionState = {
                ...step.nextState!,
                hookOptions: fresh,
                stage: "hooks_offered",
              };
              syncOverlaySession(updated);
              setPodlozhka((cur) => {
                const entry = cur[turnOwnerId];
                if (!entry) return cur;
                return { ...cur, [turnOwnerId]: { ...entry, externalHooks: fresh } };
              });
              setTurns((cur) =>
                cur.map((x) => (x.id === id ? { id, at, user: v, answer: { kind: "text", text: formatHooksOfferReply(fresh, uiLang) } } : x)),
              );
            } catch {
              const fresh = adaptLibraryHooksFallback(req, uiLang, fb, prevHooks);
              const updated: OkiOverlaySessionState = { ...step.nextState!, hookOptions: fresh, stage: "hooks_offered" };
              syncOverlaySession(updated);
              setPodlozhka((cur) => {
                const entry = cur[turnOwnerId];
                if (!entry) return cur;
                return { ...cur, [turnOwnerId]: { ...entry, externalHooks: fresh } };
              });
              setTurns((cur) =>
                cur.map((x) => (x.id === id ? { id, at, user: v, answer: { kind: "text", text: formatHooksOfferReply(fresh, uiLang) } } : x)),
              );
            } finally {
              setBusy(false);
              sendLockRef.current = false;
            }
          })();
          return;
        }
        if (step.nextState && active.video) {
          const turnOwnerId = active.turnId;
          setPodlozhka((cur) => {
            const entry = cur[turnOwnerId];
            if (!entry) return cur;
            return {
              ...cur,
              [turnOwnerId]: {
                ...entry,
                externalHeadline: step.nextState!.selectedHeadline,
                externalExtraText: step.nextState!.extraText,
                ...(step.action === "start_render" ? { buildSignal: (entry.buildSignal ?? 0) + 1 } : {}),
              },
            };
          });
        }
        setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: step.replyText } }]);
        sendLockRef.current = false;
        return;
      }

      // Новый запрос на «видео с подложкой» без прикреплённого видео: фиксируем задачу и задаём один конкретный вопрос
      if (!active && isOverlayVideoRequest(typed, false)) {
        const nextSession = createOverlaySession({
          turnId: id,
          video: null,
          request: typed,
          lang: uiLang,
        });
        syncOverlaySession(nextSession);
        const step = reduceOverlayUserMessage(nextSession, typed, uiLang);
        syncOverlaySession(step.nextState);
        setTurns((cur) => [...cur, { id, at, user: v, answer: { kind: "text", text: step.replyText } }]);
        sendLockRef.current = false;
        return;
      }
    }
    stickToEndRef.current = true;
    setTurns((cur) =>
      replacing && cur.some((x) => x.id === id)
        ? cur.map((x) => (x.id === id ? { id, at, user: v, pending: true } : x))
        : [...cur, { id, at, user: v, pending: true }],
    );
    setWaitingTurnId(id);
    setBusy(true);
    const requestChatId = historyConversationIdRef.current;
    const requestGen = convGenRef.current;
    const isStillSameChat = () =>
      convGenRef.current === requestGen ||
      (requestChatId !== null && historyConversationIdRef.current === requestChatId);
    beginChatTask(requestChatId, id, "reply");
    let markUnreadOnFinish = true;
    const clearStream = () =>
      setStreamingText((cur) => {
        if (!(id in cur)) return cur;
        const next = { ...cur };
        delete next[id];
        return next;
      });
    const finish = (answer: HelpAnswer) => {
      clearStream();
      if (answer.billing) updateLiveCreditsFromBilling(answer.billing);
      if (isStillSameChat()) {
        setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer } : x)));
      }
    };
    let gotStreamDelta = false;
    void (async () => {
      try {
        const res = await askCabinetHelpMaybeVoice({
          onDelta: (_delta, full) => {
            if (!isStillSameChat()) return;
            if (!gotStreamDelta) {
              gotStreamDelta = true;
              markTyped(id);
            }
            setStreamingText((cur) => (cur[id] === full ? cur : { ...cur, [id]: full }));
            if (stickToEndRef.current) {
              requestAnimationFrame(() => {
                const el = feedRef.current;
                if (el && stickToEndRef.current) el.scrollTop = el.scrollHeight;
              });
            }
          },
          question: v,
          context: {
            section: "chat",
            lang: lang === "en" ? "en" : "ru",
            history: okiHistoryFromTurns(historyTurnsRef.current.filter((x) => x.id !== id), v),
            chatAccount: activeAccountRef.current
              ? {
                  id: activeAccountRef.current.id,
                  platform: activeAccountRef.current.platform,
                  username: activeAccountRef.current.username,
                }
              : null,
            overlayState: resolveActiveOverlayState(),
          },
          turn: { id, at, section: "chat", keep: true },
          model: readChatAnswerMode(consiliumAllowed),
          voice,
          autoPlayToken: id,
        });
        const blockedKind = res.ok ? undefined : res.blocked;
        if (blockedKind) {
          // Сервер не звал модель: подписки нет или ИИ не настроен. Сообщение человека остаётся, ниже - карточка с кнопками.
          const text = okiBlockText(blockedKind, lang === "en" ? "en" : "ru");
          // «Кредиты закончились»: сервер прислал подписку, остаток и дату нового пакета.
          const account = !res.ok ? res.account : undefined;
          if (account) updateLiveCreditsFromBilling(account);
          if (isStillSameChat()) {
            setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer: { kind: "text", text, ...(account ? { billing: account } : {}) }, blocked: blockedKind } : x)));
          }
          return;
        }
        if (!res.ok && (res.error === "cancelled" || res.error === "empty")) {
          // Голосовой вопрос оборван отбоем или оказался обрывком: служебный код в ленту не пишем, вопрос остаётся без ответа.
          markUnreadOnFinish = false;
          if (isStillSameChat()) {
            setTurns((cur) => cur.map((x) => (x.id === id ? { ...x, pending: false } : x)));
          }
          return;
        }
        finish(res.ok ? res.answer : { kind: "text", text: res.error || A.error });
      } catch {
        // Запрос не дошёл до сервера (связь, устаревшая вкладка): всё равно даём полезные шаги.
        finish(
          (startInChatAnswer(v, activeAccountRef.current, plan === "active" || admin) &&
           activeAccountRef.current && analyzedAccounts[activeAccountRef.current.id]?.analyzed
            ? { kind: "text" as const, text: alreadyAnalyzedText(uiLang, activeAccountRef.current.username) }
            : startInChatAnswer(v, activeAccountRef.current, plan === "active" || admin)) ??
            (smallTalk
              ? { kind: "text", text: smallTalk }
              : { kind: "text", text: okiNetworkErrorText(lang === "en" ? "en" : "ru"), cta: "retry_help" }),
        );
      } finally {
        clearStream();
        finishChatTask(requestChatId, id, { markUnreadIfInactive: markUnreadOnFinish });
        if (convGenRef.current === requestGen) {
          sendLockRef.current = false;
          setWaitingTurnId((current) => (current === id ? null : current));
          setBusy(false);
          // На телефоне не возвращаем фокус сами: иначе после ответа снова выезжает клавиатура и экран дёргается.
          if (!isTouchOnly()) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
        }
      }
    })();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (composing || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };
  useEffect(() => {
    resizeComposerInput(inputRef.current);
  }, [text]);

  // Активный аккаунт в контексте чата: выбор на клиенте (localStorage), уходит в запрос помощника и синхронизируется с «Моей памятью».
  const accounts = useMemo(() => socialAccounts ?? [], [socialAccounts]);
  const [accountChoice, setAccountChoice] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setAccountChoice(readChatAccountChoice());
    return subscribeChatAccountChoice((nextId) => setAccountChoice(nextId));
  }, []);
  const activeAccount = useMemo(
    () => resolveChatAccount(accounts, accountChoice),
    [accounts, accountChoice],
  );
  const handleSelectAccount = useCallback((id: string | null) => {
    setAccountChoice(id);
    saveChatAccountChoice(id);
  }, []);
  const activeAccountRef = useRef<ChatAccount | null>(null);
  activeAccountRef.current = activeAccount;
  const runChatAnalysisRef = useRef<(resume?: AssistantTurn, targetAccount?: ChatAccount) => void>(() => {});
  const analysisRunRef = useRef<AbortController | null>(null);
  const analysisTurnRef = useRef<string | null>(null);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analyzedAccounts, setAnalyzedAccounts] = useState<Record<string, { analyzed: boolean; username: string | null }>>({});
  const activeInstagramId = activeAccount?.platform === "instagram" ? activeAccount.id : null;
  useEffect(() => {
    if (!activeInstagramId || initialTurns) return;
    let alive = true;
    const id = activeInstagramId;
    void Promise.resolve()
      .then(() => getOkiAnalysisState({ data: { accountId: id } }))
      .then((state) => {
        if (alive && state && typeof state.analyzed === "boolean")
          setAnalyzedAccounts((cur) => ({ ...cur, [id]: cur[id]?.analyzed && !state.analyzed ? cur[id]! : state }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // The selected account determines which saved analysis applies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeInstagramId]);
  useEffect(() => () => analysisRunRef.current?.abort(), []);
  const runChatAnalysis = (resume?: AssistantTurn, targetAccount?: ChatAccount) => {
    const owner = targetAccount ?? activeAccountRef.current;
    if (!owner || owner.platform !== "instagram" || analysisRunRef.current) return;
    if (targetAccount && activeAccountRef.current?.id !== targetAccount.id) {
      setAccountChoice(targetAccount.id);
      activeAccountRef.current = targetAccount;
    }
    const resumeAccountId = resume?.analysisRetry?.accountId ?? resume?.analysisCheckAccountId;
    if (resume && resumeAccountId !== owner.id) return;
    const action = resume ? (resume.analysisRetry?.action ?? "status") : "start";
    const run = new AbortController();
    analysisRunRef.current = run;
    setAnalysisBusy(true);
    const gen = convGenRef.current;
    const at = Date.now();
    const conversationId = historyConversationIdRef.current;
    const id = resume?.id ?? ("analysis-" + at + "-" + Math.random().toString(36).slice(2, 8).padEnd(6, "0"));
    analysisTurnRef.current = id;
    const language = lang === "en" ? "en" : "ru";
    const en = language === "en";
    const user = (en ? "Analyze " : "Разбери ") + accountHandle(owner);
    const sameChat = () => !run.signal.aborted && convGenRef.current === gen;
    const current = () => sameChat() && activeAccountRef.current?.id === owner.id;
    let finished = false;
    const update = (answer: HelpAnswer, retry?: "start" | "status") => {
      if (!current()) return;
      finished = true;
      setTurns((cur) => cur.map((turn) => turn.id === id
        ? {
            ...turn, answer, analysisProgress: undefined, analysisCheckAccountId: undefined,
            analysisRetry: retry ? { accountId: owner.id, action: retry } : undefined,
          }
        : turn));
    };
    const setStage = (stage: OkiAnalysisStage) => {
      if (!sameChat() || finished) return;
      setTurns((cur) => cur.map((turn) => turn.id === id && turn.analysisProgress && turn.analysisProgress.stage !== stage
        ? { ...turn, analysisProgress: { ...turn.analysisProgress, stage } }
        : turn));
    };
    let errorRetry: "start" | "status" | undefined = "status";
    const recovery = (status: string) => {
      const followup = en ? "What do you sell and who is it for? I can draft hooks for videos here without analyzing your account."
        : "Что продаёшь и кому? По этим вводным можно подобрать хуки для видео прямо здесь, без разбора аккаунта.";
      update({ kind: "text", cta: "describe_product", text: status + "\n\n" + followup }, errorRetry);
    };
    const request = (data: ChatAnalysisInput) => requestChatAccountAnalysis({ data });
    const observe = (result: ChatAccountAnalysis): ChatAccountAnalysis => {
      if (result.accountId === owner.id && result.state === "pending") setStage(result.stage ?? "fetching");
      return result;
    };

    if (resume) {
      setTurns((cur) => cur.map((turn) => turn.id === id
        ? {
            ...turn,
            answer: { kind: "text", text: en ? "Checking the selected account. The result will appear here." : "Проверяю выбранный аккаунт. Результат появится здесь." },
            analysisProgress: { accountId: owner.id, stage: "checking", startedAt: at },
            analysisCheckAccountId: undefined,
            analysisRetry: undefined,
          }
        : turn));
    } else {
      stickToEndRef.current = true;
      setTurns((cur) => [...cur, {
        id, at, user,
        answer: { kind: "text", text: en ? "Checking the selected account. The result will appear here." : "Проверяю выбранный аккаунт. Результат появится здесь." },
        analysisProgress: { accountId: owner.id, stage: "checking", startedAt: at },
      }]);
    }

    void Promise.resolve().then(async () => {
      if (!current()) return;
      let result: ChatAccountAnalysis = observe(await withAnalysisTimeout(request({ accountId: owner.id, action, lang: language }), run.signal, 30_000));
      if (!current()) return;
      if (resume && action === "status" && result.accountId === owner.id &&
          (result.state === "idle" || (result.state === "failed" && result.reason !== "billing_unavailable"))) {
        // Прошлый разбор завершился ошибкой или не начинался: повторная попытка запускает его заново.
        result = observe(await withAnalysisTimeout(request({ accountId: owner.id, action: "start", lang: language }), run.signal, 30_000));
        if (!current()) return;
      }
      if (result.accountId === owner.id && result.state === "pending") {
        const ready = await waitForChatAccountAnalysis(
          async (data) => observe(await request(data)),
          owner.id,
          { lang: language, signal: run.signal, timeoutMs: 5 * 60_000 },
        );
        if (!current()) return;
        if (ready.state === "waiting_timeout") {
          update({
            kind: "text",
            text: en
              ? "The analysis is taking too long. Try checking again here: I'll show the result as soon as it is ready."
              : "Разбор занял больше времени, чем ожидалось. Нажми «Повторить разбор», чтобы снова проверить результат здесь.",
          }, "status");
          return;
        }
        result = ready;
      }
      if (!current()) return;
      if (result.accountId !== owner.id) {
        update({
          kind: "text",
          text: en ? "I couldn’t verify that the analysis belongs to the selected account. Try again." : "Не удалось подтвердить, что разбор относится к выбранному аккаунту. Попробуй ещё раз.",
        }, "status");
        return;
      }
      if (result.state === "ready") {
        setStage("saving");
        const answer = chatAnalysisAnswer(result.summary, language);
        // Сохраняем до показа результата: F5 сразу после появления ответа уже безопасен.
        const saveConversationId = conversationId ?? historyConversationIdRef.current;
        const saved = saveConversationId && result.analyzedAt
          ? await withAnalysisTimeout(saveChatAccountAnalysis({ data: {
              conversationId: saveConversationId, id, accountId: owner.id, analyzedAt: result.analyzedAt, lang: language,
            } }), run.signal, 15_000).catch(() => null)
          : null;
        setAnalyzedAccounts((cur) => ({ ...cur, [owner.id]: { analyzed: true, username: owner.username } }));
        update({ ...answer, text: saved?.ok ? stripAnalysisLabels(saved.text) : answer.text + (en
          ? "\n\nCouldn't save this analysis to chat history."
          : "\n\nНе удалось сохранить разбор в истории чата.") });
      } else if (result.state === "failed" && result.reason === "billing_unavailable") {
        errorRetry = "start";
        const text = en
          ? "Account analysis is temporarily unavailable because of a billing issue on our side. Buying a subscription won’t fix this issue."
          : "Разбор временно недоступен из-за оплаты на нашей стороне. Покупка подписки не устранит этот сбой.";
        if (result.previous && Number.isFinite(Date.parse(result.previous.analyzedAt))) {
          const date = new Intl.DateTimeFormat(en ? "en-US" : "ru-RU", {
            day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Moscow",
          }).format(new Date(result.previous.analyzedAt));
          const label = en ? `Previous analysis, ${date} (may be out of date):` : `Предыдущий разбор от ${date} (данные могли измениться):`;
          recovery(text + "\n\n" + label + "\n" + stripAnalysisLabels(result.previous.summary));
        } else {
          recovery(text);
        }
      } else if (result.state === "unavailable" && result.reason === "subscription") {
        errorRetry = undefined;
        recovery(en ? "Account analysis requires a subscription." : "Для разбора аккаунта нужна подписка.");
      } else if (result.state === "unavailable" && (result.reason === "no_key" || result.reason === "no_account")) {
        errorRetry = "start";
        recovery(en ? "I can’t analyze this account yet. Check its connection in Social accounts." : "Этот аккаунт пока не получается разобрать. Проверь подключение в разделе «Социальные сети».");
      } else if (result.state === "unavailable" && result.reason === "cooldown") {
        errorRetry = "status";
        recovery(en ? "It’s too early to refresh the analysis. Try again later." : "Обновлять разбор пока рано. Попробуй позже.");
      } else {
        errorRetry = result.state === "failed" ? "start" : "status";
        recovery(result.state === "failed" && result.reason === "provider"
          ? (en ? "I couldn’t load this account’s Reels and stats. Try again." : "Не получилось загрузить ролики и статистику аккаунта. Попробуй ещё раз.")
          : result.state === "failed" && result.reason === "timeout"
            ? (en ? "The analysis timed out. Try again." : "Разбор не успел завершиться. Попробуй ещё раз.")
            : (en ? "I couldn’t get the account analysis. Try again later." : "Не получилось получить разбор аккаунта. Попробуй позже."));
      }
    }).catch(() => {
      errorRetry = "status";
      const error = en ? "I couldn’t load the analysis. Try again later." : "Не получилось загрузить разбор. Попробуй позже.";
      if (resume) update({ kind: "text", text: error }, "status");
      else recovery(error);
    }).finally(() => {
      if (!finished && sameChat()) {
        setTurns((cur) => cur.map((turn) => turn.id === id
          ? {
              ...turn,
              analysisProgress: undefined,
              analysisRetry: { accountId: owner.id, action: "status" as const },
              answer: {
                kind: "text" as const,
                text: current()
                  ? (en ? "The analysis was interrupted. Try again." : "Разбор прервался. Попробуй ещё раз.")
                  : (en ? "You switched to another account, so I stopped waiting for this analysis. Switch back to " : "Выбран другой аккаунт, поэтому ожидание этого разбора остановлено. Вернись к ") + accountHandle(owner) + (en ? " and try again." : " и попробуй ещё раз."),
              },
            }
          : turn));
      }
      if (analysisRunRef.current !== run) return;
      analysisRunRef.current = null;
      analysisTurnRef.current = null;
      if (!run.signal.aborted) setAnalysisBusy(false);
    });
  };
  runChatAnalysisRef.current = runChatAnalysis;
  // Первый запуск ещё на шаге 1, а в текущем чате уже есть переписка: человек не новый, онбординг не нужен.
  useEffect(() => {
    if (firstRun && firstRun.step === 1 && historyLoaded && turns.length > 0) {
      saveFirstRun(firstRun.userId, 1, true);
      setFirstRun(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstRun, historyLoaded, turns.length]);
  // Первый запуск, шаг 1: аккаунт подключили - переходим к шагу 2.
  useEffect(() => {
    if (firstRun && firstRun.step === 1 && accounts.length > 0) setFirstRunStep(2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstRun, accounts.length]);
  // Same welcome on first entry, refresh, and an explicitly created chat; never during history restore.
  const empty = historyLoaded && !switching && !historyFailed && turns.length === 0 && !unpack.active;
  useEffect(() => {
    if (unpack.active && unpack.needChoice) unpack.pickMode("express");
  }, [unpack.active, unpack.needChoice, unpack]);
  const focusedStart = empty;
  const capabilitiesOpen = focusedStart && focusedReply === "capabilities";
  useEffect(() => {
    if (!focusedStart || !focusedReply) return;
    const frame = requestAnimationFrame(() => {
      const reply = focusedReplyRef.current;
      if (!reply) return;
      reply.focus({ preventScroll: true });
      if (focusedReply === "account") {
        reply.scrollIntoView?.({ block: "start" });
        return;
      }

      // Show the start of the guide without scrolling the composer out of sight.
      const feed = feedRef.current;
      const form = inputRef.current?.form;
      const heading = reply.querySelector("h2");
      if (!feed || !form || !heading) return;
      const bounds = feed.getBoundingClientRect();
      const above = form.getBoundingClientRect().top - bounds.top - 8;
      const below = heading.getBoundingClientRect().bottom - bounds.bottom + 12;
      const move = above < 0 ? above : Math.min(Math.max(0, below), above);
      if (Math.abs(move) <= 1) return;
      const top = feed.scrollTop + move;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (typeof feed.scrollTo === "function") feed.scrollTo({ top, behavior: reduce ? "instant" : "smooth" });
      else feed.scrollTop = top;
    });
    return () => cancelAnimationFrame(frame);
  }, [focusedReply, focusedStart]);
  // При явном запросе первого шага не подмешиваем вторую воронку, даже пока сервер
  // отвечает и при повторном открытии истории. Обычные подсказки не помечаем закрытыми.
  const latest = turns.at(-1);
  const guided = Boolean(latest && (
    latest.id.startsWith("analysis-") ||
    (latest.answer?.kind === "text" && latest.answer.cta) ||
    (latest.pending && startInChatAnswer(latest.user))
  ));
  // Макет: ответы на вопросы, заданные в этой сессии, печатаются машинкой; история из памяти - сразу целиком.
  // 1.479: машинкой печатается только ответ, пришедший на этом показе ленты и ни разу не напечатанный раньше.
  // История, возврат в чат, смена вкладки и перерисовка - текст сразу целиком (см. chat-typed.ts).
  const typedIds = useMemo(
    () => new Set(collectTypedIds(turns, liveTurnsRef.current, animTurnsRef.current)),
    [turns],
  );
  // Новый ответ OKI, который печатается машинкой: до отрисовки кадра встаём на начало ответа,
  // а дальше двигаем ленту вниз за кареткой (см. handleTypewriterProgress).
  useLayoutEffect(() => {
    if (!historyLoaded || switching || !initialScrollDoneRef.current) return;
    const el = feedRef.current;
    const latestTurn = turns.at(-1);
    if (!el || !latestTurn || !latestTurn.answer || !typedIds.has(latestTurn.id)) return;
    if (anchoredTypewriterIdsRef.current.has(latestTurn.id)) return;
    const replyEl = Array.from(el.querySelectorAll<HTMLElement>("[data-oki-reply-turn]")).find(
      (node) => node.dataset["okiReplyTurn"] === latestTurn.id,
    );
    if (!replyEl) return;
    anchoredTypewriterIdsRef.current.add(latestTurn.id);
    const feedRect = el.getBoundingClientRect();
    const bubbleRect = replyEl.getBoundingClientRect();
    const target = replyStartTarget({
      feedTop: feedRect.top,
      feedClientHeight: el.clientHeight,
      feedScrollTop: el.scrollTop,
      feedScrollHeight: el.scrollHeight,
      bubbleTop: bubbleRect.top,
      bubbleHeight: bubbleRect.height,
      topInset: readFeedTopInset(el),
      bottomMargin: TYPEWRITER_BOTTOM_MARGIN_PX,
    });
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    stickToEndRef.current = false;
    typewriterFollowRef.current = reduce ? null : { turnId: latestTurn.id, active: true };
    lastTypewriterTargetRef.current = target.top;
    el.scrollTop = target.top;
    lastScrollTopRef.current = el.scrollTop;
    skipSmoothRef.current = true;
    setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  }, [turns, typedIds, historyLoaded, switching]);
  /** Лента ещё грузится (или идёт смена диалога): пустая поверхность без стартового экрана и поля, без промежуточных кадров. */
  const booting = (!historyLoaded || switching || historyFailed) && !unpack.active;
  const okiVoiceOpen = useOkiVoiceSessionOpen();
  const okiCallState = useOkiVoiceCallState();
  // Лицо OKI в плашке и на старте: в разговоре - состояние голоса, иначе пока готовит ответ - точки, в покое - глаза.
  const pillState: OkiFaceState =
    okiCallState ?? (busy || unpack.busy !== null || turns.some((x) => x.pending) ? "thinking" : "idle");
  // Поле по центру - только на пустом чате (стартовый экран). Есть хоть одно сообщение - поле закреплено внизу,
  // лента прокручивается над ним и ничего не перекрывает (1.388: убран переезд в центр у верха ленты).

  // FLIP: при смене стартового экрана на ленту (и обратно) поле не телепортируется, а плавно едет со старого места.
  const composerBoxRef = useRef<HTMLDivElement>(null);
  const lastFormTopRef = useRef<number | null>(null);
  const prevEmptyRef = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    const root = feedRef.current?.closest('[data-testid="assistant-chat"]');
    const form = root?.querySelector<HTMLElement>('[data-testid="assistant-start-form"], [data-testid="assistant-composer"] form');
    const prevEmpty = prevEmptyRef.current;
    const prevTop = lastFormTopRef.current;
    const nowTop = form ? form.getBoundingClientRect().top : null;
    if (prevEmpty !== null && prevEmpty !== empty && prevTop !== null && nowTop !== null && form) {
      const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const box = (empty ? form : composerBoxRef.current) as HTMLElement | null;
      const delta = Math.round(prevTop - nowTop);
      if (box && !reduce && Math.abs(delta) > 2) {
        box.style.transition = "none";
        box.style.transform = `translateY(${delta}px)`;
        void box.getBoundingClientRect();
        requestAnimationFrame(() => {
          box.style.transition = "transform 350ms cubic-bezier(0.22,1,0.36,1)";
          box.style.transform = "";
          const done = () => { box.style.transition = ""; box.removeEventListener("transitionend", done); };
          box.addEventListener("transitionend", done);
        });
      }
    }
    if (!booting) prevEmptyRef.current = empty;
    lastFormTopRef.current = nowTop;
  });
  const S = A.start;
  const focusedChatKey = focusedStart
    ? historyConversationIdRef.current ?? `local-new-chat:${sinceMark}`
    : null;
  // Под голосовой панелью и во время IME примеры не двигаются и не перекрывают ввод.
  const pauseFocusedExample = Boolean(text) || composing || okiVoiceOpen || focusedReply === "account";
  const startPlaceholder = S.focusedExamples[0] ?? A.placeholder;
  /** Прежнее поведение «Новый чат»: прошлые сообщения скрываются меткой времени. */
  const hideOldChat = () => {
    cancelChatMic();
    const now = Date.now();
    setHistoryFailed(false);
    setFocusedReply(null);
    unpack.close();
    setSince(now);
    setFocused(false);
    setText("");
    try {
      window.localStorage.setItem(SINCE_KEY, String(now));
    } catch {
      // Без localStorage - только до перезагрузки.
    }
  };
  /**
   * «Новый чат»: новый пустой диалог OKI, прежний остаётся в списке «Твои чаты» со своей историей.
   * Пока диалоги недоступны (миграция не применена) - как раньше: прошлые сообщения скрываются.
   */
  const startNewChat = () => {
    cancelChatMic();
    void Promise.resolve()
      .then(() => startOkiConversation())
      .then((res) => {
        if (!res?.available) {
          hideOldChat();
          return;
        }
        setMultiChat(true);
        setHistoryFailed(false);
        setFocusedReply(null);
        unpack.close();
        setTurns([]);
        setFocused(false);
        setText("");
        // Список «Твои чаты» в боковом меню перечитает диалоги.
        notifyOkiConversationChanged({ id: res.activeId, fresh: true });
      })
      .catch(() => hideOldChat());
  };
  // «Новый чат» из меню «⋯» в шапке: то же действие, что у кнопки «Новый чат».
  const startNewChatRef = useRef(startNewChat);
  startNewChatRef.current = startNewChat;
  useEffect(() => {
    const onNewChat = () => startNewChatRef.current();
    window.addEventListener(OKI_NEW_CHAT_EVENT, onNewChat);
    return () => window.removeEventListener(OKI_NEW_CHAT_EVENT, onNewChat);
  }, []);

  // «Новый чат» из левого меню: метка уже записана, читаем её и возвращаемся на пустой стартовый экран OKI.
  const closeUnpack = unpack.close;
  useEffect(() => {
    const onNew = () => {
      cancelChatMic();
      closeUnpack();
      setHistoryFailed(false);
      setFocusedReply(null);
      setSince(readSince());
      setFocused(false);
      setText("");
    };
    window.addEventListener(NEW_CHAT_EVENT, onNew);
    return () => window.removeEventListener(NEW_CHAT_EVENT, onNew);
  }, [closeUnpack]);

  useEffect(() => {
    if (initialTurns) return;
    let alive = true;
    void Promise.resolve()
      .then(() => listOkiConversations())
      .then((res) => {
        if (alive && res?.available) {
          setMultiChat(true);
          saveActiveChatKey(res.activeId);
          chatKeyRef.current = chatKey(res.activeId);
          if (!historyConversationIdRef.current && res.activeId) setConversationId(res.activeId);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [initialTurns]);

  // Диалог сменился (новый чат из бокового меню или другой диалог из списка «Твои чаты»):
  // перечитываем ленту активного диалога целиком.
  useEffect(() => {
    if (initialTurns) return;
    let alive = true;
    const onConversation = (e: Event) => {
      cancelChatMic();
      const detail = conversationDetail(e);
      setHistoryFailed(false);
      setFocusedReply(null);
      // Позиция в прежнем диалоге - запоминаем до того, как лента сменится.
      const el = feedRef.current;
      if (el && turnsRef.current > 0 && initialScrollDoneRef.current) saveChatScroll(chatKeyRef.current, distanceFromEnd(el));
      const gen = ++convGenRef.current;
      analysisRunRef.current?.abort();
      analysisRunRef.current = null;
      analysisTurnRef.current = null;
      setAnalysisBusy(false);
      closeUnpack();
      setFocused(false);
      setText("");
      setTurns([]);
      setPodlozhka({});
      setOverlayFunnelTurns({});
      syncOverlaySession(null);
      sendLockRef.current = false;
      setWaitingTurnId(null);
      setBusy(false);
      setConversationId(detail.id ?? null);
      refreshLiveCredits();
      liveTurnsRef.current = new Set();
      animTurnsRef.current = new Set();
      anchoredTypewriterIdsRef.current.clear();
      cancelTypewriterFollow();
      // Свежий «Новый чат» пустой: сразу стартовый экран. Другой диалог - прячем ленту до прихода его истории,
      // чтобы не мелькал стартовый экран и лента не ехала сверху вниз.
      if (!detail.fresh) setSwitching(true);
      if (detail.id !== undefined) {
        chatKeyRef.current = chatKey(detail.id);
        saveActiveChatKey(detail.id);
      }
      const keyKnown = detail.id !== undefined;
      // В том же обновлении, что и новая лента: встаём на позицию диалога в первом же кадре.
      const finishSwitch = () => {
        initialScrollDoneRef.current = false;
        setRestoreTick((n) => n + 1);
        setSwitching(false);
      };
      if (detail.fresh && detail.id) {
        setMultiChat(true);
        finishSwitch();
        return;
      }
      void Promise.resolve()
        .then(async () => {
          if (keyKnown) {
            const res = detail.id
              ? await getChatHelpTurns({ data: { conversationId: detail.id } })
              : { helpTurns: [], conversationId: null };
            return { res, list: null };
          }
          const list = await listOkiConversations().catch(() => null);
          const res = list?.available && list.activeId
            ? await getChatHelpTurns({ data: { conversationId: list.activeId } })
            : await getChatHelpTurns();
          return { res, list };
        })
        .then(({ res, list }) => {
          if (!alive || gen !== convGenRef.current) return;
          setConversationId(detail.id ?? res?.conversationId ?? list?.activeId ?? null);
          if (list?.available) {
            chatKeyRef.current = chatKey(list.activeId);
            saveActiveChatKey(list.activeId);
          }
          const now = Date.now();
          setTurns(
            (res?.helpTurns ?? [])
              .map((x) => ({
                id: x.id,
                at: x.at,
                user: x.user,
                ...(x.answer ? { answer: x.answer } : {}),
                ...(x.workshopDraftId ? { workshopDraftId: x.workshopDraftId } : {}),
                ...(x.podlozhkaState ? { podlozhkaState: x.podlozhkaState } : {}),
          ...(x.podlozhkaState ? { podlozhkaState: x.podlozhkaState } : {}),
                ...(!x.answer && now - x.at < HELP_TURN_PENDING_MS ? { pending: true } : {}),
              }))
              .sort((a, b) => a.at - b.at),
          );
          finishSwitch();
        })
        .catch(() => {
          if (!alive || gen !== convGenRef.current) return;
          setHistoryFailed(true);
          finishSwitch();
        });
    };
    window.addEventListener(OKI_CONVERSATION_EVENT, onConversation);
    return () => {
      alive = false;
      window.removeEventListener(OKI_CONVERSATION_EVENT, onConversation);
    };
  }, [closeUnpack, initialTurns, refreshLiveCredits, setConversationId]);

  const insertLine = (line: string) => {
    setText((cur) => {
      const next = cur.trim() ? `${cur.replace(/\s+$/, "")}\n${line}` : line;
      return next.slice(0, MAX_LEN);
    });
    requestAnimationFrame(() => {
      resizeComposerInput(inputRef.current);
      inputRef.current?.focus();
    });
  };
  /** Подсказка для новичка: текст в поле, курсор в конец - человек дописывает детали и жмёт «Отправить». */
  const applyStarter = (value: string) => {
    setText(value.slice(0, MAX_LEN));
    requestAnimationFrame(() => {
      const el = inputRef.current;
      resizeComposerInput(el);
      if (!el) return;
      el.focus({ preventScroll: true });
      const end = el.value.length;
      el.setSelectionRange?.(end, end);
    });
  };
  const hasText = Boolean(text.trim()) || attachments.length > 0;

  const openVideoPicker = () => {
    // The existing upload input lives in the active composer's form, not in another chat.
    const input = inputRef.current?.form?.querySelector<HTMLInputElement>(
      '[data-testid="chat-attach-input-video"]',
    );
    input?.click();
  };


  const attachStrip =
    attachments.length > 0 ? (
      <div
        className="order-first flex w-full basis-full flex-wrap items-start gap-2 px-1 pb-1 pt-0.5"
        data-testid="chat-attach-cards"
      >
        {attachments.map((a) => (
          <AttachmentCard
            key={a.id}
            item={a}
            removeLabel={A.attach.remove}
            onRemove={() => removeChatAttachment(currentChatId, a.id)}
          />
        ))}
      </div>
    ) : null;

  const textareaProps = {
    ref: inputRef,
    "data-testid": "assistant-input",
    value: text,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setText(e.target.value);
      resizeComposerInput(e.currentTarget);
    },
    onFocus: () => setFocused(true),
    onBlur: () => {
      setFocused(false);
      setComposing(false);
    },
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: () => setComposing(false),
    onKeyDown: onKey,
    maxLength: MAX_LEN,
    "aria-label": A.placeholder,
  };
  const textareaClass =
    "block max-h-32 min-h-6 w-full min-w-0 resize-none overflow-y-auto bg-transparent px-1.5 py-0.5 text-[16px] leading-snug text-foreground outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted-foreground";

  const composer = (start: boolean) => (
    <form
      data-testid={start ? "assistant-start-form" : undefined}
      className={cn(
        "chat-capsule relative flex min-w-0 flex-wrap items-end gap-1 text-left",
        start ? "chat-input-card min-h-[56px] w-full px-2 py-1.5" : "min-h-[42px] items-center px-1.5 py-0.5",
        start && focusedStart && "focus-within:ring-2 focus-within:ring-ring/40",
      )}
      onSubmit={(e) => {
        e.preventDefault();
        if (!composing) send();
      }}
    >
      {attachStrip}
      {start ? (
        <WelcomeComposerPlaceholder
          examples={S.focusedExamples}
          chatKey={focusedChatKey}
          paused={pauseFocusedExample}
          holdMs={8000}
        >
          {(animatedPlaceholder) => (
            <div className="relative w-full min-w-0 basis-full px-2 pb-0.5 pt-1">
              <textarea
                {...textareaProps}
                placeholder={animatedPlaceholder !== null ? "" : startPlaceholder}
                rows={2}
                className={cn(textareaClass, "min-h-[2.25rem] px-1 sm:min-h-[2.5rem]", focusedStart && "text-[15px]")}
              />
              <CharCounter length={text.length} className="absolute right-2 top-0" />
              {animatedPlaceholder !== null && (
                <span
                  aria-hidden="true"
                  data-testid="assistant-typing"
                  // Узкий экран: длинная фраза переносится на следующую строку, а не обрезается (поле в две строки).
                  className={cn(
                    "pointer-events-none absolute inset-x-3 top-2 block whitespace-normal break-words text-left text-[16px] leading-normal text-muted-foreground",
                    focusedStart && "text-[16px] motion-reduce:hidden",
                  )}
                >
                  {animatedPlaceholder}
                  {!focused && (
                    <span className="ml-px inline-block w-px bg-muted-foreground align-middle">
                      &nbsp;
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
        </WelcomeComposerPlaceholder>
      ) : null}
      <ChatAttachMenu
        labels={A.attach}
        chatId={currentChatId}
        onInsert={insertLine}
        buttonClassName="chat-round-btn !size-9"
        testId={start ? "assistant-start-plus" : "assistant-plus"}
      />
      <ChatModelPicker
        compact={!start}
        consiliumAllowed={consiliumAllowed}
        onOpenMcp={onOpenSection ? () => onOpenSection("mcp") : undefined}
        onOpenSubscription={openSubscription}
      />
      {start && <div className="min-w-0 flex-1" aria-hidden="true" />}
      {!start && (
        <div className="relative min-w-0 flex-1 self-center">
          <textarea
            {...textareaProps}
            placeholder={A.placeholder}
            rows={1}
            className={textareaClass}
          />
          <CharCounter length={text.length} className="absolute -top-6 right-2" />
        </div>
      )}
      <div className="flex shrink-0 items-center gap-0.5">
        <ChatMicButton
          value={text}
          onChange={(v) => setText(v.slice(0, MAX_LEN))}
          onInserted={() =>
            requestAnimationFrame(() => {
              resizeComposerInput(inputRef.current);
              inputRef.current?.focus();
            })
          }
          disabled={busy}
          locked={plan === "demo" && !canOkiVoice({ active: false, admin })}
          lockHint={okiVoiceLockHint(lang === "en" ? "en" : "ru")}
          className="chat-icon-btn !bg-transparent !size-9"
        />
        <button
          type="submit"
          aria-label={A.send}
          title={A.send}
          data-testid="assistant-send"
          disabled={!hasText || busy || uploadingAttachment || text.length > MAX_LEN}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-90 disabled:cursor-not-allowed",
            start ? "chat-send-grey size-9 disabled:opacity-60" : "chat-send-btn size-9 disabled:opacity-30",
          )}
        >
          <ArrowUp className="size-[18px]" aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  const focusedActionClass = cn(starterChip, "h-auto min-h-11 whitespace-normal");
  const toggleFocusedReply = (kind: "account" | "capabilities") => {
    setFocusedReply((prev) => prev === kind ? null : kind);
  };
  const hasInstagram = accounts.some((account) => account.platform === "instagram");
  const nextLang = lang === "en" ? "en" : "ru";
  const nextBusy = busy || analysisBusy || turns.some((turn) => turn.pending);
  const analysisContext = (() => {
    const active = activeAccount;
    if (active?.platform === "instagram") {
      const saved = analyzedAccounts[active.id];
      if (saved?.analyzed) return { analyzed: true, handle: saved.username || active.username };
    }
    for (let i = turns.length - 1; i >= 0; i--) {
      const found = analyzedHandleFromText(turnText(turns[i]));
      if (!found) continue;
      if (!active) return { analyzed: true, handle: found.handle };
      if (found.handle && sameHandle(found.handle, active.username)) return { analyzed: true, handle: found.handle };
      if (!found.handle && !found.public) return { analyzed: true, handle: active.username };
    }
    return { analyzed: false, handle: null as string | null };
  })();

  const chipsFor = (
    lastUser?: string,
    lastAnswer?: string,
    _capabilitiesReply = false,
    answerMeta?: { kind?: HelpAnswer["kind"] | undefined; cta?: string | undefined },
  ) =>
    okiChatSuggestionChips(nextLang, lastUser, {
      lastAnswer,
      answerKind: answerMeta?.kind,
      answerCta: answerMeta?.cta,
      actionInProgress: turns.slice(-3).some((t) => isOkiActionChoice(t.user)),
      // Список из кабинета мог ещё не подгрузиться: берём максимум со счётчиком соцсетей из серверных фактов.
      socials: Math.max(accounts.length, accountFacts?.socials ?? 0),
      hasInstagram,
      paid: plan === "active" || admin,
      analyzed: analysisContext.analyzed,
      analyzedHandle: analysisContext.handle,
    });

  const onHookReaction = (
    turnId: string,
    item: { angle: string; label: string; text: string },
    reaction: HookReaction,
  ) => {
    const key = `${turnId}:${item.angle}`;
    const current = hookCards[key];
    if (current?.busy) return;
    const currentText = current?.text ?? item.text;
    const tried = current?.tried ?? [];
    const angle = isHookAngleId(item.angle) ? item.angle : "pain";
    setHookCards((prev) => ({
      ...prev,
      [key]: {
        text: currentText,
        tried,
        reaction,
        reply:
          reaction === "hit"
            ? hookReactionReply("hit", nextLang)
            : nextLang === "en"
              ? "Rewriting this hook..."
              : "Переписываю вариант...",
        busy: true,
      },
    }));
    void saveHookReaction({
      data: {
        hook: currentText,
        reaction,
        lang: nextLang,
        angle,
        triedHooks: tried,
        ...(activeAccountRef.current?.id ? { accountId: activeAccountRef.current.id } : {}),
      },
    })
      .then((res) => {
        if (reaction === "hit") {
          setHookCards((prev) => ({
            ...prev,
            [key]: {
              text: currentText,
              tried,
              reaction: "hit",
              reply: res.ok ? res.reply : hookReactionReply("hit", nextLang),
              busy: false,
            },
          }));
          return;
        }
        const rewritten =
          res.ok && res.rewrittenHook
            ? res.rewrittenHook
            : fallbackRewriteHook({ angle, hook: currentText, reaction, triedHooks: tried, lang: nextLang });
        setHookCards((prev) => ({
          ...prev,
          [key]: {
            text: rewritten,
            tried: [...tried, currentText],
            reply: res.ok ? res.reply : hookReactionReply(reaction, nextLang),
            busy: false,
          },
        }));
      })
      .catch(() => {
        if (reaction === "hit") {
          setHookCards((prev) => ({
            ...prev,
            [key]: {
              text: currentText,
              tried,
              reaction: "hit",
              reply: hookReactionReply("hit", nextLang),
              busy: false,
            },
          }));
          return;
        }
        const rewritten = fallbackRewriteHook({ angle, hook: currentText, reaction, triedHooks: tried, lang: nextLang });
        setHookCards((prev) => ({
          ...prev,
          [key]: {
            text: rewritten,
            tried: [...tried, currentText],
            reply: hookReactionReply(reaction, nextLang),
            busy: false,
          },
        }));
      });
  };
  const onNextStep = (chip: OkiNextChip) => {
    if (nextBusy) return;
    if (chip.id === "audit" && analysisContext.analyzed) {
      send(analysisScriptPrompt(nextLang, analysisContext.handle));
      return;
    }
    if (chip.id === "audit" && hasInstagram) {
      runChatAnalysis();
      return;
    }
    if (chip.id === "unpack") {
      unpack.open();
      return;
    }
    send(chip.prompt);
  };
  useEffect(() => {
    if (booting) {
      setShowTemplatesScrollHint(false);
      setShowCompactHeader(false);
      return;
    }
    if (!focusedStart) {
      startGlideFromRef.current = null;
      startDockBottomRef.current = false;
      setStartDockBottom(false);
      setShowTemplatesScrollHint(false);
      setShowCompactHeader(true);
      return;
    }
    const sync = () => {
      updateTemplatesScrollHint();
      updateCompactHeader();
      updateStartDockBottom();
    };
    sync();
    const raf = window.requestAnimationFrame(sync);
    window.addEventListener("resize", sync);
    const feed = feedRef.current;
    const ro = typeof ResizeObserver !== "undefined" && feed ? new ResizeObserver(sync) : null;
    if (ro && feed) ro.observe(feed);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", sync);
      ro?.disconnect();
    };
  }, [focusedStart, booting, updateTemplatesScrollHint, updateCompactHeader, updateStartDockBottom]);

  // FLIP-анимация перелёта карточки «Чат с OKI» между верхом ленты и нижней плавающей панелью.
  useLayoutEffect(() => {
    const glide = startGlideFromRef.current;
    startGlideFromRef.current = null;
    if (!focusedStart || booting || !glide) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const target =
      glide.direction === "down" && startDockBottom
        ? startBottomPanelRef.current
        : glide.direction === "up" && !startDockBottom
          ? composerBoxRef.current
          : null;
    if (!target) return;

    // Сбрасываем возможную предыдущую незавершённую анимацию перед замером финальной позиции.
    target.classList.remove("oki-dock-landed");
    target.style.transition = "";
    target.style.transform = "";
    target.style.opacity = "";
    target.style.willChange = "";
    delete target.dataset["glide"];

    const to = target.getBoundingClientRect();
    if (to.width <= 0 || to.height <= 0) return;

    const viewportH = typeof window !== "undefined" && window.innerHeight > 0 ? window.innerHeight : 900;
    const fromTop =
      glide.direction === "down"
        ? Math.max(glide.top, glide.feedTop - Math.min(glide.height * 0.35, 56))
        : glide.top;
    const dx = glide.left + glide.width / 2 - (to.left + to.width / 2);
    const rawDy = fromTop + glide.height / 2 - (to.top + to.height / 2);
    const dy =
      glide.direction === "down"
        ? Math.max(-viewportH, Math.min(0, rawDy))
        : Math.min(viewportH, Math.max(0, rawDy));

    if (Math.abs(dy) < 12 && Math.abs(dx) < 12) return;

    const widthRatio = glide.width / to.width;
    const clampedScale = Math.min(1.06, Math.max(0.92, widthRatio));
    const startScale = Math.abs(clampedScale - 1) < 0.01 ? (glide.direction === "down" ? 0.95 : 0.96) : clampedScale;
    const durationMs = glide.direction === "down" ? 460 : 440;

    target.style.transition = "none";
    target.style.willChange = "transform, opacity";
    target.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${startScale.toFixed(3)})`;
    target.style.opacity = glide.direction === "down" ? "0.9" : "0.92";
    target.dataset["glide"] = glide.direction;
    // Фиксируем стартовый кадр до запуска перехода.
    void target.offsetWidth;

    let finished = false;
    let rafId = 0;
    let finishTimer = 0;
    let landStartTimer = 0;
    let landEndTimer = 0;

    const clearInline = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(finishTimer);
      target.removeEventListener("transitionend", onTransitionEnd);
      target.style.transition = "";
      target.style.transform = "";
      target.style.opacity = "";
      target.style.willChange = "";
      delete target.dataset["glide"];
    };

    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.target !== target || e.propertyName !== "transform") return;
      clearInline();
    };

    target.addEventListener("transitionend", onTransitionEnd);
    rafId = window.requestAnimationFrame(() => {
      target.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 260ms ease-out`;
      target.style.transform = "translate3d(0px, 0px, 0) scale(1)";
      target.style.opacity = "1";
    });

    if (glide.direction === "down") {
      landStartTimer = window.setTimeout(() => {
        target.classList.add("oki-dock-landed");
        landEndTimer = window.setTimeout(() => {
          target.classList.remove("oki-dock-landed");
        }, 560);
      }, 300);
    }

    finishTimer = window.setTimeout(clearInline, durationMs + 80);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(finishTimer);
      window.clearTimeout(landStartTimer);
      window.clearTimeout(landEndTimer);
      target.classList.remove("oki-dock-landed");
      clearInline();
    };
  }, [startDockBottom, focusedStart, booting]);

  const compactHeaderVisible = !booting && (!focusedStart || showCompactHeader);
  const lastTurn = turns[turns.length - 1];
  const lastAnswerText =
    lastTurn?.answer?.kind === "cards" ? lastTurn.answer.summary : lastTurn?.answer && "text" in lastTurn.answer ? lastTurn.answer.text : "";

  return (
    <div
      className={cn(
        "chat-surface relative mx-auto flex h-full min-h-0 w-full flex-1 flex-col",
        empty ? "max-w-none" : "max-w-[760px]",
      )}
      data-testid="assistant-chat"
    >
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid="assistant-working-announcement">
        {turns.some((turn) => turn.pending && !turn.answer && turn.id === waitingTurnId) ? A.working : ""}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col" data-testid="assistant-feed-wrap">
      {!booting && (
        <div
          data-testid="oki-compact-scroll-header"
          data-visible={compactHeaderVisible ? "true" : "false"}
          aria-hidden={!compactHeaderVisible}
          className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-center bg-transparent px-16 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]"
        >
          <button
            type="button"
            tabIndex={compactHeaderVisible ? 0 : -1}
            onClick={scrollToStartTop}
            aria-label={lang === "en" ? "Back to top - OKI" : "Наверх к OKI"}
            data-testid="oki-compact-scroll-pill"
            className={cn(
              "cabinet-glass cabinet-glass-pill inline-flex h-10 w-fit max-w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3.5 shadow-sm transition-all duration-200 ease-out hover:bg-[var(--glass-fill-strong)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
              compactHeaderVisible
                ? "pointer-events-auto translate-y-0 scale-100 cursor-pointer opacity-100"
                : "pointer-events-none -translate-y-2 scale-95 opacity-0",
            )}
          >
            <span aria-hidden="true" className="flex shrink-0 items-center">
              <OkiFace
                state={pillState}
                size={20}
                testId="oki-compact-header-face"
                pulse="live"
                levelSource={readOkiVoiceLevel}
              />
            </span>
            <span className="font-display text-[14px] font-semibold leading-none tracking-tight text-foreground">
              OKI
            </span>
          </button>
        </div>
      )}
      {!booting && (
        <div className="pointer-events-none absolute right-3 top-0 z-30 flex items-center pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]">
          <OkiAccountSwitcher
            accounts={accounts}
            active={activeAccount}
            lang={lang === "en" ? "en" : "ru"}
            onSelect={handleSelectAccount}
            onConnectPlatform={onConnectPlatform ?? (onOpenSection ? () => onOpenSection("socials") : undefined)}
            onOpenMemory={onOpenSection ? () => onOpenSection("unpack") : undefined}
          />
        </div>
      )}
      {historyFailed && !unpack.active && (
        <div className="absolute inset-x-4 top-1/3 z-10 mx-auto w-fit max-w-full text-center" role="alert">
          <p>{lang === "en" ? "Couldn’t load your chat history." : "Не удалось загрузить историю чата."}</p>
          <button type="button" className={cn(starterChip, "mt-3")} onClick={() => window.location.reload()}>
            {lang === "en" ? "Try again" : "Повторить"}
          </button>
        </div>
      )}
      {/* Затухание краёв ленты: слои не ловят касания и не трогают сам скролл-контейнер. */}
      <div
        aria-hidden="true"
        data-testid="assistant-feed-fade-top"
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[5] h-12 bg-gradient-to-b from-background to-transparent transition-opacity duration-150",
          compactHeaderVisible ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        aria-hidden="true"
        data-testid="assistant-feed-fade-bottom"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-4 bg-gradient-to-t from-background to-transparent transition-opacity duration-150 sm:hidden",
          focusedStart && !booting && showTemplatesScrollHint ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        ref={feedRef}
        onScroll={onFeedScroll}
        data-testid="assistant-feed"
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain pb-4",
          empty ? "px-0 pt-0" : "px-3 [scrollbar-gutter:stable_both-edges] sm:px-4 pt-[calc(env(safe-area-inset-top,0px)+3.75rem)] lg:pt-[3.75rem]",
          // Пустой чат: стартовый блок занимает ровно высоту окна (cqh), приглашения OKI уходят ниже и не сдвигают его.
          empty && "[container-type:size]",
          // Место под нижнюю плавающую панель чата, чтобы последние шаблоны не прятались под ней.
          focusedStart && startDockBottom && "pb-[calc(env(safe-area-inset-bottom,0px)+7rem)]",
          // Затухание краёв - отдельными слоями поверх ленты (ниже), а не mask-image на самой ленте:
          // смена mask-image на прокручиваемом блоке посреди инерции в iOS Safari обрывает прокрутку (стопор у шаблонов).
        )}
        aria-live="polite"
      >
        <div
          className={cn(
            "w-full min-w-0 transition-opacity duration-150 motion-reduce:transition-none",
            empty ? "flex flex-col" : "space-y-4",
            booting && "pointer-events-none opacity-0",
          )}
          data-booting={booting ? "true" : undefined}
        >
          {focusedStart && (
            <section
              aria-labelledby="assistant-focused-start-title"
              data-testid="assistant-focused-start"
              className={cn(
                "relative isolate mx-auto flex w-full min-w-0 max-w-[808px] flex-col items-stretch px-4 text-left sm:px-6",
                // Телефон: сверху ряд под плашку аккаунта и воздух (~72px), чтобы она не ложилась на «Чат с OKI».
                capabilitiesOpen ? "gap-3 pb-0 pt-[calc(env(safe-area-inset-top,0px)+4.5rem)] lg:pt-28" : "gap-3.5 pb-0 pt-[calc(env(safe-area-inset-top,0px)+4.5rem)] lg:pt-28",
              )}
              style={okiVoiceOpen ? { paddingTop: "max(2rem, var(--oki-bar-space, 0px))" } : undefined}
            >
              {/* Видимое приветствие убрано по просьбе владельца: заголовок остаётся только для скринридеров. */}
              <h1 ref={startTitleRef} id="assistant-focused-start-title" className="sr-only">
                {S.focusedGreeting}
              </h1>
              <div
                ref={composerBoxRef}
                data-testid="assistant-composer"
                data-dock="center"
                className={cn(
                  "oki-start-card w-full rounded-[26px] border border-zinc-200/90 bg-white p-3 pb-2.5 text-left shadow-[0_12px_32px_rgba(15,23,42,0.08)] dark:border-white/[0.18] dark:bg-[rgba(24,24,27,0.96)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.07)] motion-reduce:transition-none",
                  // Карточка уезжает вместе с лентой и гаснет, только когда целиком ушла за верхний край (тогда чат уже внизу).
                  startDockBottom && "pointer-events-none opacity-0",
                )}
                data-docked-bottom={startDockBottom ? "true" : undefined}
              >
                <div data-testid="assistant-start-dock-header" className="mx-0.5 mb-2.5 flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="oki-dock-float inline-flex shrink-0 motion-reduce:animate-none">
                    <OkiFace state="idle" size={34} label="OKI" testId="assistant-start-dock-oki" />
                  </span>
                  <span className="flex min-w-0 flex-col leading-tight">
                    <b className="truncate text-[17px] font-semibold text-zinc-950 dark:text-white sm:text-[18px]">{lang === "en" ? "Chat with OKI" : "Чат с OKI"}</b>
                    <span className="truncate text-[13px] text-zinc-500 dark:text-zinc-400">{lang === "en" ? "describe your task in your own words" : "напиши задачу своими словами"}</span>
                  </span>
                </div>
                {startDockBottom ? (
                  // Поле ввода переехало в нижнюю панель: держим ту же высоту, чтобы лента не прыгала.
                  <div
                    aria-hidden="true"
                    data-testid="assistant-start-form-placeholder"
                    style={{ height: startFormHeightRef.current ?? 96 }}
                  />
                ) : (
                  composer(true)
                )}
              </div>
              <OkiScenarioCards
                onSelect={(card) => {
                  if (card.id === "neural-video") openDirectEditor("video");
                  else startScenarioCard(card);
                }}
                onExtraSelect={startExtraFeature}
                onExtraLockedSelect={(title, requiredTier) => openLockedSubscriptionInChat(title, requiredTier, title)}
                onLockedSelect={(card, requiredTier) => openLockedSubscriptionInChat(card.title, requiredTier, card.title)}
                tier={okiTier}
                lang={lang === "en" ? "en" : "ru"}
                disabled={analysisBusy}
                className="w-full pt-6 sm:pt-8"
              />
              {capabilitiesOpen && (
                <div
                  ref={focusedReplyRef}
                  id="assistant-focused-reply"
                  data-testid="assistant-focused-reply"
                  tabIndex={-1}
                  role="region"
                  aria-label={lang === "en" ? "OKI reply" : "Ответ OKI"}
                  className={cn(BOT_CARD, "w-full text-left outline-none")}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape") return;
                    e.stopPropagation();
                    setFocusedReply(null);
                    focusedCapabilitiesButtonRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <ChatStartCapabilities lang={lang} onOpenSection={onOpenSection} onOpenCapability={onOpenCapability} legacyProductionAccess={legacyProductionAccess} />
                </div>
              )}
              {capabilitiesOpen && !nextBusy && (
                <OkiNextStepChips
                  chips={chipsFor(S.focusedCapabilities, "", true)}
                  disabled={nextBusy}
                  label={A.nextStepsLabel}
                  onPick={onNextStep}
                  className="w-full justify-center"
                />
              )}
            </section>
          )}
          {focusedStart && (
            <div ref={templatesWrapRef} data-testid="oki-chat-templates-anchor" className="mt-8 sm:mt-10">
              <OkiChatTemplates
                lang={lang === "en" ? "en" : "ru"}
                tier={okiTier}
                onUseTemplate={handleUseChatTemplate}
                onCreateFromScratch={handleCreateTemplateFromScratch}
                onLockedClick={(kind) => openLockedSubscriptionInChat(lockedTemplateTitle(kind), "full")}
              />
            </div>
          )}
          {focusedStart && focusedReply === "account" && (
            <div
              ref={focusedReplyRef}
              id="assistant-focused-reply"
              data-testid="assistant-focused-reply"
              tabIndex={-1}
              role="region"
              aria-label={lang === "en" ? "OKI reply" : "Ответ OKI"}
              className="mx-auto w-full min-w-0 max-w-[1200px] px-4 pb-6 outline-none sm:px-6 lg:px-8"
            >
              <BotBubble>
                <div className="space-y-3" data-testid="oki-account-choice">
                  <p>
                    {analysisContext.analyzed
                      ? alreadyAnalyzedText(lang === "en" ? "en" : "ru", analysisContext.handle)
                      : accounts.some((a) => a.platform === "instagram")
                      ? lang === "en"
                        ? "Which account should I analyze? Pick a connected account or add a new one."
                        : "Какой аккаунт разобрать? Выбери подключённый аккаунт или добавь новый."
                      : analysisBranchText(lang === "en" ? "en" : "ru", false)}
                  </p>
                  {hasInstagram && showAddAccountForm ? (
                    <p>{analysisBranchText(lang === "en" ? "en" : "ru", false)}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {accounts
                      .filter((acc) => acc.platform === "instagram")
                      .map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          data-testid="oki-pick-existing-account"
                          disabled={analysisBusy}
                          className={focusedActionClass}
                          onClick={() => {
                            setAccountChoice(acc.id);
                            activeAccountRef.current = acc;
                            setFocusedReply(null);
                            const analyzed = analyzedAccounts[acc.id]?.analyzed ||
                              (analysisContext.analyzed && sameHandle(analysisContext.handle, acc.username));
                            if (analyzed) send(analysisScriptPrompt(nextLang, acc.username));
                            else runChatAnalysis(undefined, acc);
                          }}
                        >
                          {lang === "en"
                            ? `Current: ${accountHandle(acc)}`
                            : `Текущий: ${accountHandle(acc)}`}
                        </button>
                      ))}
                    {hasInstagram ? (
                      <button
                        type="button"
                        data-testid="oki-add-new-account"
                        className={focusedActionClass}
                        aria-expanded={showAddAccountForm}
                        onClick={() => setShowAddAccountForm((open) => !open)}
                      >
                        {lang === "en" ? "Add new account" : "Добавить новый аккаунт"}
                      </button>
                    ) : null}
                  </div>
                  {(!hasInstagram || showAddAccountForm) && (
                    <form
                      data-testid="oki-add-account-form"
                      className="flex min-w-0 flex-col gap-2"
                      onSubmit={(e: FormEvent) => {
                        e.preventDefault();
                        const raw = publicHandleDraft.trim();
                        const handle = parseInstagramHandle(raw);
                        if (!handle) {
                          setPublicHandleNote(
                            lang === "en"
                              ? "Send an Instagram profile link or @handle."
                              : "Пришли ссылку на профиль Instagram или @ник.",
                          );
                          return;
                        }
                        const message = /^@/.test(raw) || /instagram\.com\//i.test(raw) ? raw : "@" + handle;
                        setPublicHandleDraft("");
                        setPublicHandleNote("");
                        setFocusedReply(null);
                        send(message);
                      }}
                    >
                      <input
                        type="text"
                        autoComplete="off"
                        data-testid="oki-chat-public-handle"
                        value={publicHandleDraft}
                        onChange={(e) => setPublicHandleDraft(e.target.value)}
                        placeholder={lang === "en" ? "Link or @handle" : "Ссылка или @ник"}
                        aria-label={lang === "en" ? "Instagram link or handle" : "Ссылка на Instagram или @ник"}
                        className="chat-glass-chip min-h-11 w-full rounded-full px-4 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button type="submit" disabled={!publicHandleDraft.trim()} className={focusedActionClass}>
                        {lang === "en" ? "Analyze" : "Разобрать"}
                      </button>
                      {publicHandleNote ? <p className="text-[14px] text-foreground">{publicHandleNote}</p> : null}
                    </form>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={focusedActionClass}
                      onClick={() => {
                        setFocusedReply(null);
                        setFunnelAsk(true);
                        setTurns([
                          {
                            id: "funnel-q",
                            at: Date.now(),
                            user: lang === "en" ? "A few questions" : "Несколько вопросов",
                            answer: { kind: "text", text: questionsBranchText(lang === "en" ? "en" : "ru") },
                          },
                        ]);
                      }}
                    >
                      {lang === "en" ? "A few questions" : "Несколько вопросов"}
                    </button>
                  </div>
                </div>
              </BotBubble>
            </div>
          )}
          {/* Немного сообщений - лента прилегает к низу, к полю ввода; при переполнении mt-auto не ломает скролл вверх. */}
          {!empty && <div aria-hidden="true" className="mt-auto" data-testid="assistant-feed-bottom-spacer" />}
          {/* Active first-run steps stay in the conversation; the empty welcome owns its entry actions. */}
        {!booting && !focusedStart && !guided && lang !== "en" && firstRun && (firstRun.step >= 2 || accounts.length > 0) && !unpack.active && (
          <div className="mx-auto w-full min-w-0 max-w-[600px] pt-2">
            <OkiFirstRun
              step={firstRun.step === 1 && accounts.length > 0 ? 2 : firstRun.step}
              onConnect={() => onOpenSection?.("socials")}
              onStep={setFirstRunStep}
              onCapability={(route) => {
                if (route.type === "section") onOpenSection?.(route.id);
                else onOpenCapability?.(route);
              }}
              onPrompt={(key: FirstRunPrompt) => send(FIRST_RUN_RU.prompts[key])}
              onUpload={() => {
                openVideoPicker();
              }}
            />
          </div>
          )}
          <div className="mx-auto w-full min-w-0 max-w-[600px] space-y-4" data-testid="assistant-thread">
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-2" data-testid="assistant-turn">
                <UserBubble scenario={Boolean(turn.scenarioTitle)}>
                  {turn.scenarioTitle ? (
                    <div
                      className="mb-1 inline-flex items-center rounded-full bg-[var(--pill)] px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                      data-testid="oki-turn-scenario-badge"
                    >
                      Сценарий · {turn.scenarioTitle}
                    </div>
                  ) : null}
                  <div>{turn.user}</div>
                </UserBubble>
                {turn.answer ? (
                  <>
                    {turn.answer.kind === "text" && (turn.blocked ?? okiBlockFromText(turn.answer.text)) ? (
                      <OkiBlockCard
                        kind={(turn.blocked ?? okiBlockFromText(turn.answer.text))!}
                        isPaid={turn.answer.billing?.plan === "paid" || (turn.answer.billing?.plan === undefined && plan === "active")}
                        details={okiNoCreditsDetails(turn.answer.billing, lang === "en" ? "en" : "ru")}
                        text={turn.answer.text}
                        labels={A.block}
                        onPick={() => (onPickSubscription ? onPickSubscription() : onOpenSection?.("subscription"))}
                        onMore={() => onOpenSection?.("subscription")}
                        onSetup={() => onOpenSection?.("mcp")}
                      />
                    ) : turn.answer.kind !== "cards" && !(turn.answer.kind === "text" && (turn.answer.cta === "describe_product" || turn.answer.cta === "connect_account" || turn.answer.cta === "subscription_basic" || turn.answer.cta === "subscription_full")) && planLimitReason(turn.answer.text) ? (
                      <PlanLimitCard
                        reason={planLimitReason(turn.answer.text) ?? "plan"}
                        onOpenPlan={() => onOpenSection?.("subscription")}
                      />
                    ) : (
                      <>
                        <BotBubble
                          speech={
                            turn.analysisProgress ? "" : normalizeOkiDashes(stripOkiNextMarkup(turn.answer.kind === "cards" ? turn.answer.summary : analysisMessageForDisplay(turn, turn.answer.text)))
                          }
                          autoPlayToken={turn.id}
                          typed={typedIds.has(turn.id)}
                          replyTurnId={turn.id}
                          onTypeProgress={(caret) => handleTypewriterProgress(turn.id, caret)}
                          onTypeDone={() => handleTypewriterDone(turn.id)}
                          copyText={turn.analysisProgress ? "" : normalizeOkiDashes(turn.answer.kind === "cards" ? turn.answer.summary : analysisMessageForDisplay(turn, turn.answer.text))}
                          copyLang={lang === "en" ? "en" : "ru"}
                        >
                          {turn.analysisProgress ? (
                            <OkiAnalysisProgress
                              startedAt={turn.analysisProgress.startedAt}
                              stage={turn.analysisProgress.stage}
                              lang={lang === "en" ? "en" : "ru"}
                            />
                          ) : (
                            <ChatSectionText
                              text={
                                turn.answer.kind === "cards" ? turn.answer.summary : analysisMessageForDisplay(turn, turn.answer.text)
                              }
                              onOpen={onOpenSection}
                            />
                          )}
                        </BotBubble>
                        {(() => {
                          // Вопросы сценария - прямо под приветствием OKI в ленте, а не в поле ввода:
                          // карточка выводится из самого хода и не теряется при сбросе состояния.
                          if (lastTurn?.id !== turn.id || closedScenarioTurns[turn.id]) return null;
                          const card = scenarioCardForIntroTurn(turn) ?? (activeScenario && turn.scenarioTitle === activeScenario.title ? activeScenario : null);
                          if (!card || card.steps.length === 0) return null;
                          return (
                            <div className="ml-5 mr-1 pt-1" data-testid="oki-scenario-flow-inline">
                              <OkiScenarioFlowCard
                                key={turn.id}
                                scenario={card}
                                onClose={() => {
                                  setActiveScenario(null);
                                  setClosedScenarioTurns((cur) => ({ ...cur, [turn.id]: true }));
                                }}
                                onSubmit={(summaryText) => {
                                  setActiveScenario(null);
                                  setClosedScenarioTurns((cur) => ({ ...cur, [turn.id]: true }));
                                  send(summaryText);
                                }}
                              />
                            </div>
                          );
                        })()}
                        {turn.answer.kind === "text" &&
                          !isDailyLimitMessage(turn.answer.text) &&
                          parseScenarioBriefCard(turn.user)?.id === "yapping" && (() => {
                            const parsed = parseYappingTeleprompterReply(stripOkiNextMarkup(turn.answer.text));
                            if (!parsed.script && parsed.openings.length === 0) return null;
                            return (
                              <div className="ml-5 pt-0.5" data-testid="oki-yapping-teleprompter-action">
                                <ScenarioReaderButton
                                  script={parsed.script}
                                  openings={parsed.openings}
                                  className="chat-glass-chip inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border-border bg-transparent px-4 text-sm font-medium text-foreground hover:bg-[var(--glass-fill-strong)] hover:text-foreground"
                                />
                              </div>
                            );
                          })()}
                        {turn.answer.kind === "text" &&
                          !isDailyLimitMessage(turn.answer.text) &&
                          isExpressUnpackReply(turn.user, stripOkiNextMarkup(turn.answer.text)) && (
                            <OkiUnpackSaveCard
                              replyText={stripOkiNextMarkup(turn.answer.text)}
                              lang={lang === "en" ? "en" : "ru"}
                              accountId={activeAccount?.id ?? null}
                              onOpenKnowledgeBase={onOpenSection ? () => onOpenSection("unpack") : undefined}
                            />
                          )}
                        {turn.answer.kind === "text" &&
                          !isDailyLimitMessage(turn.answer.text) &&
                          !scenarioCardForIntroTurn(turn) &&
                          (() => {
                            const carouselScript = parseOkiCarouselScript(
                              turn.user,
                              stripOkiNextMarkup(turn.answer.text),
                            );
                            if (!carouselScript) return null;
                            return (
                              <OkiCarouselCard
                                key={"carousel-" + turn.id}
                                userPrompt={turn.user}
                                script={carouselScript}
                                lang={lang === "en" ? "en" : "ru"}
                                username={activeAccount?.username ? "@" + activeAccount.username.replace(/^@/, "") : ""}
                                defaultExpanded={lastTurn?.id === turn.id}
                              />
                            );
                          })()}
                        {turn.answer.kind === "text" &&
                          !isDailyLimitMessage(turn.answer.text) &&
                          !scenarioCardForIntroTurn(turn) &&
                          (() => {
                            const cleanAnswer = stripOkiNextMarkup(turn.answer.text);
                            const storyboardScript = detectOkiStoryboardScript(turn.user, cleanAnswer);
                            if (!storyboardScript) return null;
                            return (
                              <OkiStoryboardCard
                                key={"storyboard-" + turn.id}
                                chatId={currentChatId}
                                messageId={turn.id}
                                initialScript={storyboardScript}
                                lang={lang === "en" ? "en" : "ru"}
                                defaultExpanded={lastTurn?.id === turn.id}
                              />
                            );
                          })()}
                        {turn.analysisRetry && activeAccount?.platform === "instagram" && turn.analysisRetry.accountId === activeAccount.id && (
                          <button
                            type="button"
                            onClick={() => runChatAnalysis(turn)}
                            disabled={analysisBusy}
                            data-testid="oki-analysis-retry"
                            className="chat-glass-chip ml-5 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            {lang === "en" ? "Retry analysis" : "Повторить разбор"}
                          </button>
                        )}
                        {turn.answer.kind === "text" && isPublicAuditRequest(turn.user) &&
                          (/^Открытую страницу @.+ сейчас прочитать не вышло/.test(turn.answer.text) || turn.answer.text.startsWith("I could not read the public page of @")) && (
                          <button
                            type="button"
                            onClick={() => send(turn.user, turn.id)}
                            disabled={busy || analysisBusy}
                            data-testid="oki-public-analysis-retry"
                            className="chat-glass-chip ml-5 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            {lang === "en" ? "Retry analysis" : "Повторить разбор"}
                          </button>
                        )}
                        {turn.analysisCheckAccountId && activeAccount?.platform === "instagram" && turn.analysisCheckAccountId === activeAccount.id && (
                          <button
                            type="button"
                            onClick={() => runChatAnalysis(turn)}
                            disabled={analysisBusy}
                            data-testid="oki-analysis-check-status"
                            className="chat-glass-chip ml-5 inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm font-medium hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            {lang === "en" ? "Check analysis status" : "Проверить статус разбора"}
                          </button>
                        )}
                        {turn.answer.kind === "text" && turn.answer.observations && turn.answer.observations.length > 0 && (
                          <div className="ml-5 flex flex-wrap gap-2" data-testid="oki-audit-observations">
                            {turn.answer.observations.map((item) => (
                              <button
                                key={item}
                                type="button"
                                onClick={() => send(lang === "en" ? `Closer: ${item}` : `Ближе: ${item}`)}
                                className="chat-glass-chip inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-full px-3 text-left text-[14px] hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {item}
                              </button>
                            ))}
                          </div>
                        )}
                        {turn.answer.kind === "hooks" && (
                          <div className="ml-5 space-y-3" data-testid="oki-hook-triple">
                            {turn.answer.items.map((item) => {
                              const cardKey = `${turn.id}:${item.angle}`;
                              const card = hookCards[cardKey];
                              const activeText = card?.text ?? item.text;
                              const followUps = card?.reaction === "hit" ? hookFollowUpActions(activeText, nextLang) : [];
                              return (
                                <div key={item.angle} className="rounded-2xl border border-border bg-card p-3" data-testid={`oki-hook-card-${item.angle}`}>
                                  <p className="text-[12px] text-muted-foreground">{item.label}</p>
                                  {card?.reply && card.reaction !== "hit" && (
                                    <p className="mt-1 text-[13px] text-muted-foreground" data-testid="oki-hook-reply">
                                      {card.reply}
                                    </p>
                                  )}
                                  <p className="mt-1 text-[15px] leading-snug" data-testid="oki-hook-text">{activeText}</p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {([
                                      ["hit", lang === "en" ? "Landed" : "Зашло"],
                                      ["miss", lang === "en" ? "Missed" : "Мимо"],
                                      ["formal", lang === "en" ? "Too formal" : "Слишком официально"],
                                    ] as const).map(([reaction, label]) => {
                                      const selected = card?.reaction === reaction;
                                      return (
                                        <button
                                          key={reaction}
                                          type="button"
                                          data-testid={`oki-hook-${reaction}`}
                                          aria-pressed={selected}
                                          disabled={card?.busy}
                                          onClick={() => onHookReaction(turn.id, item, reaction)}
                                          className={cn(
                                            "inline-flex min-h-10 cursor-pointer items-center rounded-full px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                                            selected
                                              ? "bg-foreground text-background hover:opacity-90"
                                              : "chat-glass-chip hover:bg-[var(--glass-fill-strong)]",
                                          )}
                                        >
                                          {label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                  {card?.reaction === "hit" && card.reply && (
                                    <div className="mt-3 space-y-2 border-t border-border pt-2.5" data-testid="oki-hook-followup">
                                      <p className="text-[13px] leading-snug text-muted-foreground" data-testid="oki-hook-reply">
                                        {card.reply}
                                      </p>
                                      <div className="flex flex-wrap gap-2" data-testid="oki-hook-next-actions">
                                        {followUps.map((action, idx) => (
                                          <button
                                            key={action.id}
                                            type="button"
                                            disabled={busy}
                                            data-testid={`oki-hook-next-${action.id}`}
                                            onClick={() => send(action.prompt)}
                                            className={cn(
                                              "inline-flex min-h-10 cursor-pointer items-center rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                                              idx === 0
                                                ? "bg-foreground text-background hover:opacity-90"
                                                : "chat-glass-chip hover:bg-[var(--glass-fill-strong)]",
                                            )}
                                          >
                                            {action.label}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {turn.answer.kind === "text" && turn.answer.cta === "describe_product" && (
                          <OkiAnalysisRecovery
                            lang={lang === "en" ? "en" : "ru"}
                            active={plan === "active"}
                            onDescribe={() => applyStarter(productHookDraft(lang === "en" ? "en" : "ru"))}
                            onSubscriptionViewChange={(open) =>
                              setRecoverySubOpenTurnId((cur) => (open ? turn.id : cur === turn.id ? null : cur))
                            }
                          />
                        )}
                        {turn.answer.kind === "text" && (turn.answer.cta === "subscription_basic" || turn.answer.cta === "subscription_full") && (
                          <OkiChatSubscriptionCard
                            defaultPlan={turn.answer.cta === "subscription_basic" ? "backings" : "full"}
                            currentTier={okiTier}
                            lang={lang === "en" ? "en" : "ru"}
                          />
                        )}
                        {turn.answer.kind === "text" && turn.answer.cta === "connect_account" && (
                          <OkiAccountConnectCard
                            lang={lang === "en" ? "en" : "ru"}
                            socialAccounts={accounts}
                            facebookPageName={facebookPageName ?? null}
                            autopostActive={autopostActive ?? plan === "active"}
                            onConnect={onConnectSocial}
                            onPickSubscription={onPickSubscription}
                          />
                        )}
                        {turn.answer.kind === "text" && turn.answer.cta === "analyze_account" && analysisContext.analyzed ? (
                          <button
                            type="button"
                            onClick={() => send(analysisScriptPrompt(nextLang, analysisContext.handle))}
                            disabled={busy || analysisBusy}
                            data-testid="oki-guidance-action"
                            className="chat-glass-chip ml-5 inline-flex min-h-9 cursor-pointer items-center rounded-full px-4 text-sm font-medium hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {lang === "en" ? "Write a Reel script from the analysis" : "Написать сценарий ролика по разбору"}
                          </button>
                        ) : null}
                        {turn.answer.kind === "text" && turn.answer.cta && !(turn.answer.cta === "analyze_account" && analysisContext.analyzed) && turn.answer.cta !== "describe_product" && turn.answer.cta !== "connect_account" && turn.answer.cta !== "subscription_basic" && turn.answer.cta !== "subscription_full" && (
                          <button
                            type="button"
                            onClick={turn.answer.cta === "product_reel"
                              ? () => applyStarter(lang === "en" ? "Make a Reel about my product: " : "Сделай мне Reels про мой продукт: ")
                              : turn.answer.cta === "analyze_account" && activeAccount?.platform === "instagram"
                                ? () => runChatAnalysis()
                                : turn.answer.cta === "retry_help"
                                    ? () => send(turn.user, turn.id)
                                    : unpack.open}
                            disabled={turn.answer.cta === "retry_help" ? busy : analysisBusy}
                            data-testid="oki-guidance-action"
                            className="chat-glass-chip ml-5 inline-flex min-h-9 cursor-pointer items-center rounded-full px-4 text-sm font-medium hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {turn.answer.cta === "product_reel"
                              ? lang === "en" ? "Reel about my product" : "Reels про продукт"
                              : turn.answer.cta === "analyze_account" && activeAccount?.platform === "instagram"
                                ? S.chipUnpack
                                : turn.answer.cta === "retry_help"
                                    ? lang === "en" ? "Try again" : "Попробовать ещё раз"
                                    : lang === "en" ? "Tell us about your product" : "Распаковка продукта"}
                          </button>
                        )}
                        {/* Цена ответа, подписка и остаток из пакета (1.483): только у ответов, где работала модель. Части не рвутся посреди числа. */}
                        {turn.answer.billing ? (
                          <p
                            data-testid="oki-billing"
                            className="min-w-0 break-words pl-5 text-[12px] leading-4 text-muted-foreground"
                          >
                            {okiBillingLine(
                              resolveTurnBilling(
                                turn.answer.billing,
                                activity.liveCredits,
                                turn.id === latestBilledTurnId,
                              ),
                              lang === "en" ? "en" : "ru",
                            )
                              .split(" · ")
                              .map((part, k) => (
                                <span key={k}>
                                  {k ? " · " : ""}
                                  <span className="whitespace-nowrap">{part}</span>
                                </span>
                              ))}
                          </p>
                        ) : null}
                      </>
                    )}
                    {turnPodlozhkaState(turn.podlozhkaState)?.kind === "story" ? (() => {
                      const st = turnPodlozhkaState(turn.podlozhkaState) as unknown as StoryChatState;
                      return (
                        <StoryVideoLazy
                          key={turn.id}
                          request={st.request || turn.user}
                          projectId={st.projectId}
                          media={st.media}
                          ownIds={st.ownIds}
                          onOwn={(ids) => {
                            const next: StoryChatState = { kind: "story", request: st.request, ownIds: ids };
                            setTurns((cur) => cur.map((t) => (t.id === turn.id ? { ...t, podlozhkaState: JSON.stringify(next) } : t)));
                            persistPodlozhkaState(turn, next, "Сюжетный ролик");
                          }}
                          onMissing={(m) => { storyMissingRef.current[turn.id] = m; }}
                          onProject={(projectId) => {
                            storyProjectsRef.current[turn.id] = projectId;
                            const next: StoryChatState = { kind: "story", request: st.request, projectId };
                            setTurns((cur) => cur.map((t) => (t.id === turn.id ? { ...t, podlozhkaState: JSON.stringify(next) } : t)));
                            persistPodlozhkaState(turn, next, "Сюжетный ролик");
                          }}
                        />
                      );
                    })() : overlayFunnelTurns[turn.id] || turnPodlozhkaState(turn.podlozhkaState)?.kind === "funnel" ? (
                      <OkiOverlayFunnelEntry
                        inboxKey={turn.id}
                        onStory={(request, ownIds) => {
                          const st: StoryChatState = { kind: "story", request, ...(ownIds.length ? { ownIds: ownIds.slice(0, 12) } : {}) };
                          const next: AssistantTurn = {
                            id: "story-" + Date.now(), at: Date.now(), user: request,
                            answer: { kind: "text", text: "Соберём сюжетный ролик: сцены, озвучка, субтитры и музыка. Сначала покажу сценарий, кадры и стоимость, а соберу только после твоего подтверждения." },
                            podlozhkaState: JSON.stringify(st),
                          };
                          setTurns((cur) => [...cur, next]);
                          persistPodlozhkaState(next, st, "Сюжетный ролик");
                        }}
                        initialState={turnPodlozhkaState(turn.podlozhkaState)?.kind === "funnel"
                          ? (turnPodlozhkaState(turn.podlozhkaState) as unknown as OverlayFunnelSnapshot)
                          : undefined}
                        onStateChange={(st) => {
                          podlozhkaFunnelRef.current = st;
                          persistPodlozhkaState(turn, st, podlozhkaChatTitle(st.topic, lang === "en" ? "en" : "ru"));
                        }}
                        conversationId={currentChatId}
                        onOpenMediaPlan={onOpenCalendarDay ?? (onOpenSection ? () => onOpenSection("mediaplan") : undefined)}
                        onOpenSubscription={() => openLockedSubscriptionInChat("Видео с подложкой", "basic", "Видео с подложкой")}
                        onSuggestPrompt={(prompt) => send(prompt)}
                        chatBusy={busy}
                        podlozhkaApi={podlozhkaApi}
                      />
                    ) : null}
                    {yappingFunnelTurns[turn.id] ? (
                      <OkiYappingFlow
                        lang={lang === "en" ? "en" : "ru"}
                        onOpenSubscription={() => openLockedSubscriptionInChat("Яппинг", "basic", "Яппинг")}
                      />
                    ) : null}
                    {avatarVideoTurns[turn.id] ? (
                      <div className="w-full min-w-0" data-testid="oki-avatar-video">
                        <Suspense fallback={<p className="text-xs text-muted-foreground">{lang === "en" ? "Loading..." : "Открываю видео с аватаром..."}</p>}>
                          <OkiAvatarVideoStudio />
                        </Suspense>
                      </div>
                    ) : null}
                    {videoMontageTurns[turn.id] ? (
                      <div className="w-full min-w-0" data-testid="oki-video-montage">
                        <Suspense fallback={<p className="text-xs text-muted-foreground">{lang === "en" ? "Loading..." : "Открываю монтаж..."}</p>}>
                          <OkiVideoMontageStudio />
                        </Suspense>
                      </div>
                    ) : null}
                    {directEditorTurns[turn.id] ? (
                      <Suspense fallback={<p className="text-xs text-muted-foreground">{lang === "en" ? "Opening editor..." : "Открываю редактор..."}</p>}>
                        <OkiDirectGenerationEditor
                          kind={directEditorTurns[turn.id]!}
                          lang={lang === "en" ? "en" : "ru"}
                          onOpenSubscription={() =>
                            openLockedSubscriptionInChat(
                              turn.scenarioTitle ?? turn.user,
                              "full",
                              turn.scenarioTitle ?? turn.user,
                            )
                          }
                        />
                      </Suspense>
                    ) : null}
                    {podlozhka[turn.id] ? (
                      <OkiPodlozhkaFlow
                        video={podlozhka[turn.id]!.video}
                        request={podlozhka[turn.id]!.request}
                        conversationId={podlozhka[turn.id]!.conversationId}
                        externalHooks={podlozhka[turn.id]!.externalHooks}
                        externalHeadline={podlozhka[turn.id]!.externalHeadline}
                        externalExtraText={podlozhka[turn.id]!.externalExtraText}
                        buildSignal={podlozhka[turn.id]!.buildSignal}
                        onSnapshot={(snap) => {
                          const entry = podlozhka[turn.id];
                          if (!entry) return;
                          persistPodlozhkaState(
                            turn,
                            { kind: "flow", video: entry.video, request: entry.request, flow: snap },
                            podlozhkaChatTitle(entry.request, lang === "en" ? "en" : "ru"),
                          );
                        }}
                        onHooksReady={(freshHooks) => {
                          const cur = overlaySessionRef.current;
                          if (cur && cur.turnId === turn.id && cur.stage === "hooks_offered") {
                            syncOverlaySession({ ...cur, hookOptions: freshHooks });
                          }
                        }}
                        onSelectionChange={({ headline, extraText: nextExtra }) => {
                          const cur = overlaySessionRef.current;
                          if (cur && cur.turnId === turn.id && cur.stage !== "rendering" && cur.stage !== "done") {
                            syncOverlaySession({
                              ...cur,
                              selectedHeadline: headline,
                              extraText: nextExtra,
                              extraTextDecided: Boolean(nextExtra) || cur.extraTextDecided,
                              stage: cur.stage === "hooks_offered" ? "awaiting_extra_text" : cur.stage,
                            });
                          }
                        }}
                        onRenderStateChange={(status, resultUrl) => {
                          const cur = overlaySessionRef.current;
                          if (cur && cur.turnId === turn.id) {
                            syncOverlaySession({
                              ...cur,
                              renderStatus: status,
                              ...(status === "ready" ? { stage: "done", resultVideoUrl: resultUrl ?? null } : {}),
                              ...(status === "building" || status === "queued" ? { stage: "rendering" } : {}),
                              ...(status === "error" ? { stage: "awaiting_confirmation" } : {}),
                            });
                          }
                        }}
                        onOpenMediaPlan={onOpenCalendarDay ?? (onOpenSection ? () => onOpenSection("mediaplan") : undefined)}
                        onSuggestPrompt={(prompt) => send(prompt)}
                        chatBusy={busy}
                        onPersist={(() => {
                          const persistedReq = podlozhka[turn.id]!.request.slice(0, 500) || (lang === "en" ? "Reel video" : "Видео для ролика");
                          return (draftId: string) => persistPodlozhkaTurn({
                            id: turn.id,
                            at: turn.at,
                            user: persistedReq,
                            draftId,
                            title: podlozhkaChatTitle(persistedReq, lang === "en" ? "en" : "ru"),
                          });
                        })()}
                        api={podlozhkaApi}
                      />
                    ) : turnPodlozhkaState(turn.podlozhkaState)?.kind === "flow" ? (() => {
                      const st = turnPodlozhkaState(turn.podlozhkaState) as unknown as { kind: "flow"; video: PodlozhkaVideo; request: string; flow: PodlozhkaFlowSnapshot | null };
                      return (
                        <OkiPodlozhkaFlow
                          video={st.video}
                          request={st.request}
                          conversationId={currentChatId}
                          initialSnapshot={st.flow}
                          onSnapshot={(snap) => persistPodlozhkaState(
                            turn,
                            { ...st, flow: snap },
                            podlozhkaChatTitle(st.request, lang === "en" ? "en" : "ru"),
                          )}
                          onOpenMediaPlan={onOpenCalendarDay ?? (onOpenSection ? () => onOpenSection("mediaplan") : undefined)}
                          onSuggestPrompt={(prompt) => send(prompt)}
                          chatBusy={busy}
                          api={podlozhkaApi}
                        />
                      );
                    })() : turn.workshopDraftId ? (
                      <OkiRestoredPodlozhka
                        draftId={turn.workshopDraftId}
                        topic={hookTopic(turn.user)}
                        onOpenMediaPlan={onOpenCalendarDay ?? (onOpenSection ? () => onOpenSection("mediaplan") : undefined)}
                        onSuggestPrompt={(prompt) => send(prompt)}
                        chatBusy={busy}
                        api={podlozhkaApi}
                      />
                    ) : null}
                    {turn.answer.kind === "text" && isDailyLimitMessage(turn.answer.text) && (
                      <div className="min-w-0 space-y-2 pl-10" data-testid="chat-limit-mcp">
                        <p className="text-[14px] text-muted-foreground">{A.mcpLimitLine}</p>
                        <div className="flex min-w-0 flex-wrap gap-2">
                          {plan !== "active" && (
                            <button
                              type="button"
                              data-testid="chat-limit-subscribe-button"
                              onClick={openSubscription}
                              className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
                            >
                              {A.block.pick}
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid="chat-limit-mcp-button"
                            onClick={() => onOpenSection?.("mcp")}
                            className={
                              plan !== "active"
                                ? "inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border bg-transparent px-4 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-[var(--glass-fill-strong)]"
                                : "inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
                            }
                          >
                            {A.mcpButton}
                          </button>
                        </div>
                      </div>
                    )}
                    {turn.answer.kind === "cards" && (
                      <ChatHelpCard
                        answer={turn.answer}
                        {...(onOpenCalendarDay ? { onOpenCalendar: onOpenCalendarDay } : {})}
                      />
                    )}
                    {turn.answer.kind === "ask_act" && turns[turns.length - 1]?.id === turn.id && (
                      <div
                        className="flex min-w-0 flex-wrap gap-2 pl-10"
                        role="group"
                        aria-label={t.okiAct.question}
                        data-testid="oki-act-choices"
                      >
                        <button
                          type="button"
                          data-testid="oki-act-self"
                          disabled={busy}
                          onClick={() => send(t.okiAct.self)}
                          className="chat-glass-chip min-h-10 max-w-full cursor-pointer rounded-full px-3.5 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-[var(--glass-fill-strong)] disabled:opacity-50"
                        >
                          {t.okiAct.self}
                        </button>
                        <button
                          type="button"
                          data-testid="oki-act-oki"
                          disabled={busy}
                          onClick={() => send(t.okiAct.oki)}
                          className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[15px] font-medium text-background transition-colors hover:opacity-90 disabled:opacity-50"
                        >
                          {t.okiAct.oki}
                        </button>
                      </div>
                    )}
                  </>
                ) : turn.pending ? (
                  streamingText[turn.id] ? (
                    <BotBubble>
                      <div className="min-w-0 max-w-full break-words" data-testid="oki-streaming-answer">
                        <ChatSectionText text={streamingText[turn.id]!} onOpen={onOpenSection} />
                        <span
                          aria-hidden="true"
                          className="ml-0.5 inline-block h-[1em] w-[2px] translate-y-[2px] animate-pulse bg-foreground/60 align-baseline"
                        />
                      </div>
                    </BotBubble>
                  ) : (
                    waitingTurnId === turn.id && (
                      isPublicAuditRequest(turn.user) ? (
                      <BotBubble>
                        <OkiAnalysisProgress startedAt={turn.at} stage="fetching" lang={lang === "en" ? "en" : "ru"} publicAudit />
                      </BotBubble>
                      ) : (
                      <ChatWorking
                        label={
                          chatAnswerMode !== "own" &&
                          shouldRunChatModelChoice(turn.user, chatAnswerMode) &&
                          (chatAnswerMode !== "consilium" || consiliumAllowed)
                            ? chatAnswerMode === "consilium"
                              ? A.workingConsilium
                              : A.workingModel
                            : A.working
                        }
                      />
                    ))
                  )
                ) : (
                  <>
                    <BotBubble>{okiNetworkErrorText(lang === "en" ? "en" : "ru")}</BotBubble>
                    <button
                      type="button"
                      data-testid="oki-guidance-action"
                      disabled={busy}
                      onClick={() => send(turn.user, turn.id)}
                      className="chat-glass-chip ml-5 inline-flex min-h-9 cursor-pointer items-center rounded-full px-4 text-sm font-medium hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {lang === "en" ? "Try again" : "Попробовать ещё раз"}
                    </button>
                  </>
                )}
                {turn.answer && lastTurn?.id === turn.id && !nextBusy && recoverySubOpenTurnId !== turn.id && !activeScenario && !isScenarioTurn(turn) && !podlozhka[turn.id] && !overlayFunnelTurns[turn.id] && !yappingFunnelTurns[turn.id] && !(turn.answer.kind === "text" && turn.answer.cta === "connect_account") && (
                  <OkiNextStepChips
                    chips={chipsFor(turn.user, lastAnswerText, false, {
                      kind: turn.answer.kind,
                      cta: turn.answer.kind === "text" ? turn.answer.cta : undefined,
                    })}
                    disabled={nextBusy}
                    label={A.nextStepsLabel}
                    onPick={onNextStep}
                  />
                )}
              </div>
            ))}
            {/* Память в чате: вопросы OKI по одному, ответы в поле ввода ниже. */}
            <ChatUnpackFeed
              u={unpack}
              onFillInput={insertLine}
              onOpenSection={onOpenSection}
              onOpenSubscription={() => onOpenSection?.("subscription")}
            />
            {/* Пока на экране приглашение OKI на память, подсказку «Давай начнём с памяти» не показываем (1.237). */}
            {!focusedStart && !guided && hint && !unpack.active && !(oki && hint.id === "direction") && !turns.some((x) => x.pending) && (
              <div className="space-y-2" data-testid="assistant-proactive" data-hint={hint.id}>
                <div className="flex items-start justify-start gap-1">
                  <div className={cn(bubble, "chat-bot-bubble text-foreground")}>{hint.text}</div>
                  <button
                    type="button"
                    onClick={closeHint}
                    aria-label={A.hintDismiss}
                    title={A.hintDismiss}
                    data-testid="assistant-proactive-dismiss"
                    className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <div
                  className="flex min-w-0 flex-wrap gap-2"
                  role="group"
                  aria-label={A.hintChipsLabel}
                  data-testid="assistant-proactive-chips"
                >
                  {hint.chips.map((chip, i) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => onChip(chip)}
                      disabled={busy}
                      data-chip={chip.kind === "section" ? `section:${chip.section}` : "ask"}
                      className={cn(
                        "min-h-10 max-w-full cursor-pointer whitespace-normal break-words rounded-full px-3.5 py-1.5 text-left text-[15px] font-medium transition-colors disabled:opacity-50",
                        i === 0
                          ? "bg-foreground text-background hover:opacity-90"
                          : "border border-border bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      {chip.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={closeHint}
                    className="min-h-10 cursor-pointer rounded-full px-3 py-1.5 text-[15px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {A.hintLater}
                  </button>
                </div>
              </div>
            )}
            {/* Мягкое напоминание про подложки: память заполнена больше суток назад, а подложек нет (1.338). На стартовом экране оно стоит внутри стартового блока. */}
            {!empty && !guided && nudge && !hint && !oki && !turns.some((x) => x.pending) && (
              <BackingsNudgeCard
                onAdd={() => {
                  closeNudge(false);
                  // Из чата OKI никуда не уводим: фокус в поле ввода, видео прикрепляется через «+».
                  inputRef.current?.focus();
                }}
                onClose={() => closeNudge(true)}
              />
            )}
            {/* Мягкая продажа платной: только после подтверждённого профиля, не вместе с другой подсказкой, не чаще раза в сутки. */}
            {!initialTurns &&
              !focusedStart &&
              !guided &&
              okiReady &&
              hintReady &&
              !oki &&
              !hint &&
              !nudge &&
              !turns.some((x) => x.pending) && (
                <OkiSalesCard
                  point="chat"
                />
              )}
          </div>
        </div>
      </div>
      {focusedStart && !booting && (
        <div
          data-testid="oki-start-bottom-dock"
          data-visible={startDockBottom ? "true" : "false"}
          aria-hidden={!startDockBottom}
          inert={!startDockBottom}
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex w-full max-w-[808px] justify-center px-3 sm:px-6 pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] pt-2 motion-reduce:transition-opacity motion-reduce:duration-150 sm:px-6",
            startDockBottom ? "opacity-100" : "opacity-0",
          )}
        >
          <div
            ref={startBottomPanelRef}
            data-testid="oki-start-bottom-dock-panel"
            className={cn(
              "oki-start-bottom-shell oki-dock-panel w-full rounded-[26px] border border-zinc-200/90 bg-white/95 p-0 text-left shadow-[0_8px_24px_rgba(15,23,42,0.10)] backdrop-blur-md dark:border-white/[0.18] dark:bg-[rgba(24,24,27,0.82)] dark:p-1.5 dark:shadow-[0_12px_30px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.07)] dark:backdrop-blur-xl",
              startDockBottom && "pointer-events-auto",
            )}
          >
            {startDockBottom ? (
              <form
                data-testid="assistant-start-bottom-form"
                className="chat-capsule relative flex min-h-[44px] min-w-0 flex-wrap items-center gap-1 px-1 py-0.5 text-left"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!composing) send();
                }}
              >
                {attachStrip}
                <ChatAttachMenu
                  labels={A.attach}
                  chatId={currentChatId}
                  onInsert={insertLine}
                  buttonClassName="chat-round-btn !size-9"
                  testId="assistant-start-plus"
                />
                <span aria-hidden="true" className="oki-dock-float ml-0.5 inline-flex shrink-0 motion-reduce:animate-none">
                  <OkiFace state="idle" size={26} label="OKI" testId="oki-start-bottom-dock-face" />
                </span>
                <div className="relative min-w-0 flex-1 self-center">
                  <textarea
                    {...textareaProps}
                    placeholder={lang === "en" ? "Chat with OKI" : "Чат с OKI"}
                    rows={1}
                    className={textareaClass}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <ChatMicButton
                    value={text}
                    onChange={(v) => setText(v.slice(0, MAX_LEN))}
                    onInserted={() =>
                      requestAnimationFrame(() => {
                        resizeComposerInput(inputRef.current);
                        inputRef.current?.focus();
                      })
                    }
                    disabled={busy}
                    locked={plan === "demo" && !canOkiVoice({ active: false, admin })}
                    lockHint={okiVoiceLockHint(lang === "en" ? "en" : "ru")}
                    className="chat-icon-btn !bg-transparent !size-9"
                  />
                  <button
                    type="submit"
                    aria-label={A.send}
                    title={A.send}
                    data-testid="assistant-send"
                    disabled={!hasText || busy || uploadingAttachment || text.length > MAX_LEN}
                    className="chat-send-grey inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <ArrowUp className="size-[18px]" aria-hidden="true" />
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        </div>
      )}
      {focusedStart && !booting && !startDockBottom && showTemplatesScrollHint && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-center justify-center bg-transparent px-4 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:hidden">
          <button
            type="button"
            data-testid="oki-scroll-to-templates"
            aria-label={lang === "en" ? "Scroll down to templates" : "Прокрутить к шаблонам"}
            onClick={scrollToTemplates}
            className="cabinet-glass cabinet-glass-pill pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-foreground shadow-sm transition-colors hover:bg-[var(--glass-fill-strong)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{lang === "en" ? "Templates below" : "Шаблоны ниже"}</span>
            <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      )}
      </div>
      {!booting && !focusedStart && (
        <div
          ref={composerBoxRef}
          data-testid="assistant-composer"
          data-dock="bottom"
          className={cn(
            "relative z-10 shrink-0 overflow-x-visible bg-transparent px-3 pb-[max(0.375rem,env(safe-area-inset-bottom))] pt-1 sm:px-4",
          )}
        >
          {scrolledUp && (
            <button
              type="button"
              onClick={scrollToEnd}
              aria-label={A.scrollDown}
              title={A.scrollDown}
              data-testid="assistant-scroll-down"
              className="chat-round-btn absolute -top-12 left-1/2 z-20 inline-flex size-10 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-[var(--chat-capsule-border)] shadow-lg"
            >
              <ArrowDown className="size-5" aria-hidden="true" />
            </button>
          )}
          <div className="mx-auto w-full max-w-[600px]" data-testid="assistant-composer-inner">
            {composer(empty)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Заглушка OKI: нет подписки (кнопки подписки), кончились кредиты (подписка + MCP) или не настроен ИИ (кнопка в подключение MCP). Модель не вызывалась. */
function OkiBlockCard({
  kind,
  isPaid = false,
  details = [],
  text,
  labels,
  onPick,
  onMore,
  onSetup,
}: {
  kind: OkiBlock;
  isPaid?: boolean;
  /** Для «Кредиты закончились»: подписка, остаток 0 из N и дата нового пакета. */
  details?: string[];
  text: string;
  labels: {
    pick: string;
    more: string;
    setup: string;
    mcp: string;
    credits: string;
    noCreditsFreeTitle: string;
    noCreditsFreeBody: string;
    noCreditsPaidTitle: string;
    noCreditsPaidBody: string;
  };
  onPick: () => void;
  onMore: () => void;
  onSetup: () => void;
}) {
  return (
    <div className="space-y-2" data-testid="oki-block" data-block={kind}>
      <div className="flex min-w-0 items-end justify-start">
        <div className={BOT_CARD}>
          {kind === "no_credits" ? (
            <div className="space-y-1.5">
              <div className="font-medium text-foreground">
                {isPaid ? labels.noCreditsPaidTitle : labels.noCreditsFreeTitle}
              </div>
              <p className="text-[14px] leading-5 text-muted-foreground">
                {isPaid ? labels.noCreditsPaidBody : labels.noCreditsFreeBody}
              </p>
            </div>
          ) : (
            text
          )}
          {kind === "no_credits" && details.length ? (
            <span className="mt-2 block space-y-0.5 text-[12px] leading-4 text-muted-foreground" data-testid="oki-block-credits-details">
              {details.map((d) => (
                <span key={d} className="block break-words">
                  {d.split(" · ").map((part, k) => (
                    <span key={k}>
                      {k ? " · " : ""}
                      <span className="whitespace-nowrap">{part}</span>
                    </span>
                  ))}
                </span>
              ))}
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2 pl-1">
        {kind === "subscription" ? (
          <>
            <button
              type="button"
              onClick={onPick}
              data-testid="oki-block-pick"
              className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
            >
              {labels.pick}
            </button>
            <button
              type="button"
              onClick={onMore}
              data-testid="oki-block-more"
              className="chat-glass-chip inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full px-4 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-[var(--glass-fill-strong)]"
            >
              {labels.more}
            </button>
          </>
        ) : kind === "no_credits" ? (
          isPaid ? (
            <>
              <button
                type="button"
                onClick={onSetup}
                data-testid="oki-block-mcp"
                className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {labels.mcp}
              </button>
              <button
                type="button"
                onClick={onMore}
                data-testid="oki-block-credits"
                className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border bg-transparent px-4 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-[var(--glass-fill-strong)]"
              >
                {labels.credits}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onPick}
                data-testid="oki-block-pick"
                className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
              >
                {labels.pick}
              </button>
              <button
                type="button"
                onClick={onSetup}
                data-testid="oki-block-mcp"
                className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border bg-transparent px-4 py-1.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-[var(--glass-fill-strong)]"
              >
                {labels.mcp}
              </button>
            </>
          )
        ) : (
          <button
            type="button"
            onClick={onSetup}
            data-testid="oki-block-setup"
            className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
          >
            {labels.setup}
          </button>
        )}
      </div>
    </div>
  );
}

/** Мягкое напоминание про подложки (1.338): на стартовом экране «Чата» и в ленте разговора. */
function BackingsNudgeCard({ onAdd, onClose }: { onAdd: () => void; onClose: () => void }) {
  return (
    <div className="space-y-2" data-testid="assistant-backings-nudge">
      <div className="flex min-w-0 items-end gap-2">
        <OkiFace state="idle" size={32} label="OKI" />
        <div className={cn(bubble, "chat-bot-bubble min-w-0 text-foreground")}>
          {BACKINGS_NUDGE_RU.text}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={BACKINGS_NUDGE_RU.dismiss}
          title={BACKINGS_NUDGE_RU.dismiss}
          data-testid="assistant-backings-nudge-dismiss"
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2 pl-10">
        <button
          type="button"
          onClick={onAdd}
          data-testid="assistant-backings-nudge-add"
          className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90"
        >
          {BACKINGS_NUDGE_RU.add}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-10 cursor-pointer rounded-full px-3 py-1.5 text-[15px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {BACKINGS_NUDGE_RU.later}
        </button>
      </div>
    </div>
  );
}

function saveNudgeMemory(key: string, mem: BackingsNudgeMemory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(mem));
  } catch {
    // Нет localStorage - не страшно, напоминание просто не запомнится.
  }
}

function saveHintMemory(key: string, mem: HintMemory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(mem));
  } catch {
    // Нет localStorage - не страшно, подсказка просто не запомнится.
  }
}
