import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  FileText,
  Image as ImageIcon,
  Plus,
  ScanSearch,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { askCabinetHelpMaybeVoice } from "@/lib/oki-voice-help-client";
import { isPendingOkiVoiceTurn } from "@/lib/oki-voice-client";
import { getChatHelpTurns } from "@/lib/onboarding-chat.functions";
import { HELP_TURN_PENDING_MS } from "@/lib/chat-help-turns";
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
  BACKINGS_NUDGE_SECTION,
  EMPTY_NUDGE_MEMORY,
  nudgeStorageKey,
  parseNudgeMemory,
  shouldShowBackingsNudge,
  type BackingsNudgeMemory,
} from "@/lib/backings-nudge";
import { fallbackHelpText, type HelpAnswer } from "@/lib/cabinet-help";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";
import { ChatSectionText } from "./ChatSectionText";
import { ChatHelpCard } from "./ChatHelpCard";
import { ChatAttachMenu, type ChatAttachmentItem } from "./ChatAttachMenu";
import {
  attachmentLine,
  resolveAttachmentUrl,
  splitChatAttachments,
  type ParsedChatAttachment,
} from "@/lib/chat-attachments";
import { McpStatusBadge } from "./McpStatusBadge";
import { ChatAccountSwitcher } from "./ChatAccountSwitcher";
import { ChatModelPicker } from "./ChatModelPicker";
import { useChatAiModel } from "@/lib/ai-model-pref";
import {
  readChatAccountChoice,
  resolveChatAccount,
  saveChatAccountChoice,
  type ChatAccount,
} from "@/lib/chat-account";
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
import { cancelVoiceDictation } from "./VoiceDictationButton";
import { getAuthorUnpackBrief } from "@/lib/author-unpack.functions";
import { OKI_AVATAR } from "@/lib/author-unpack";
import {
  NEW_CHAT_EVENT,
  notifyOkiConversationChanged,
  OKI_CONVERSATION_EVENT,
  SINCE_KEY,
} from "@/lib/chat-session";
import { listOkiConversations } from "@/lib/oki-conversations.functions";
import { startOkiConversation } from "@/lib/oki-new-chat";
import { ChatUnpackFeed, useChatUnpack } from "./ChatUnpack";
import { okiBlockFromText, okiBlockText, type OkiBlock } from "@/lib/oki-gate";
import { BOT_CARD, USER_BUBBLE } from "./chat-bubbles";
import { OkiSalesCard } from "./OkiSalesCard";
import { OkiWelcome } from "./OkiWelcome";
import { parseWelcome, shouldWelcome, welcomeStorageKey } from "@/lib/oki-welcome";
import { OkiFeedbackCard } from "./OkiFeedbackCard";
import { lastVisitedSection } from "@/lib/oki-feedback";
import { PlanLimitCard } from "./PlanLimitCard";
import { CharCounter } from "./CharCounter";
import { useTypingPlaceholder } from "@/lib/typing-placeholder";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { planLimitReason } from "@/lib/plan-limit";
import { isDailyLimitMessage } from "@/lib/daily-limit";
import { useLang } from "@/lib/i18n";
import { getPayMethod } from "@/lib/lava-methods";
import { DEMO_VIDEOS } from "@/lib/demo-limit";
import { DiscountBadge, useDiscountActive } from "./PriceTag";
import { PRICE_DISCOUNT, oldPrice } from "@/lib/price-discount";
import { CapabilitiesBlock } from "./CapabilitiesBlock";
import type { CapabilityRoute } from "@/lib/capabilities";
import { OkiPodlozhkaFlow, type PodlozhkaApi, type PodlozhkaVideo } from "./OkiPodlozhkaFlow";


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
  pending?: boolean;
  /** OKI не ответил моделью: нет подписки или не настроен ИИ (заглушка с кнопками). */
  blocked?: OkiBlock;
};

const MAX_LEN = OKI_INPUT_MAX;

const bubble = "max-w-[88%] break-words rounded-[20px] px-4 py-3 text-[13px] leading-[1.6]";

function BotBubble({
  children,
  speech,
  autoPlayToken,
  typed,
}: {
  children: React.ReactNode;
  speech?: string;
  autoPlayToken?: string;
  /** Макет: новый ответ OKI печатается машинкой. */
  typed?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-end justify-start gap-1">
      <div className={BOT_CARD}>{typed ? <OkiTypewriter>{children}</OkiTypewriter> : children}</div>
      {OKI_CHAT_VOICE_UI && speech ? (
        <OkiSpeakButton text={speech} {...(autoPlayToken ? { autoPlayToken } : {})} />
      ) : null}
    </div>
  );
}

/** Пока помощник готовит ответ: маленький круглый знак xReels и переливающееся слово «Работает». */
function ChatWorking({ label }: { label: string }) {
  return (
    <div
      className="flex items-center justify-start gap-2.5 py-1 pl-1"
      role="status"
      aria-live="polite"
      data-testid="assistant-working"
    >
      <OkiFace state="thinking" size={28} testId="assistant-working-face" />
      <span className="chat-working-text text-[13px] font-medium leading-none">{label}</span>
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

function UserBubble({ children }: { children: React.ReactNode }) {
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
        <div className={USER_BUBBLE}>{text}</div>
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

export function AssistantChat({
  onOpenSection,
  onOpenAnalysis,
  onOpenCapability,
  onPickSubscription,
  onOpenCalendarDay,
  onReady,
  initialTurns,
  initialProactive,
  plan,
  socialAccounts,
  podlozhkaApi,
}: {
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  /** Кнопка под полем ввода (1.458): «Разбор аккаунта» - раздел или заглушка подписки. Чат и его API не трогает. */
  onOpenAnalysis?: (() => void) | undefined;
  /** Карточка «Возможностей» под стартовым экраном: открыть редактор вида или модуль, платную генерацию не запускает. */
  onOpenCapability?: ((route: CapabilityRoute) => void) | undefined;
  /** «Выбрать подписку» в заглушке: экран подписки поверх чата. Нет - открывается раздел «Подписка». */
  onPickSubscription?: (() => void) | undefined;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onReady?: (() => void) | undefined;
  /** Тесты: лента без сервера. */
  initialTurns?: AssistantTurn[];
  /** Тесты: состояние для проактивной подсказки без сервера (null - без подсказки). */
  initialProactive?: ChatProactiveState;
  /** Тариф: плашка подписки на стартовом экране - только без активной подписки. */
  plan?: "active" | "demo" | undefined;
  /** Подключённые аккаунты соцсетей - для переключателя аккаунта в шапке «Чата». */
  socialAccounts?: ChatAccount[] | undefined;
  /** Тесты и макет: подмена сети флоу «Подложки». */
  podlozhkaApi?: PodlozhkaApi | undefined;
}) {
  const t = useT();
  const { lang } = useLang();
  const A = t.assistantChat;
  const [aiModel, setAiModel] = useChatAiModel();
  /** «Пройти распаковку» прямо в чате: те же вопросы и сохранение, что в разделе «Распаковка». */
  const unpack = useChatUnpack(lang === "en" ? "en" : "ru");
  const [allTurns, setTurns] = useState<AssistantTurn[]>(initialTurns ?? []);
  /**
   * Сохранённая лента уже пришла с сервера. До этого не рисуем ни пустой стартовый экран, ни поле ввода:
   * иначе при открытии чат сначала показывает стартовый экран, потом верх истории и прыгает вниз (1.38x).
   */
  const [historyLoaded, setHistoryLoaded] = useState(Boolean(initialTurns));
  const typedSeenRef = useRef<Set<string>>(new Set());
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
    () => (since ? allTurns.filter((x) => x.at >= since) : allTurns),
    [allTurns, since],
  );
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState("");
  /** Загруженные через «+» вложения: карточки над полем, в сообщение уходят строкой со ссылкой. */
  const [attachments, setAttachments] = useState<ChatAttachmentItem[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  /** «Подложка» (этап 1): ходы с видео из «+» - OKI ведёт проект сам, без запроса к модели. */
  const [podlozhka, setPodlozhka] = useState<Record<string, { video: PodlozhkaVideo; request: string }>>({});
  const [busy, setBusy] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const readyRef = useRef(false);
  /** Номер диалога: растёт при каждой смене («Новый чат», выбор из списка). Запоздавший ответ про прежний диалог в ленту не попадает. */
  const convGenRef = useRef(0);
  /** Лента прокручена вверх: показываем круглую «↓» над полем ввода. */
  const [scrolledUp, setScrolledUp] = useState(false);
  const onFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 160);
  };
  const scrollToEnd = () => {
    const el = feedRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    else el.scrollTop = el.scrollHeight;
  };
  const [hint, setHint] = useState<ProactiveHint | null>(null);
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
    if (chip.kind === "section") onOpenSection?.(chip.section);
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
      .then(() => getChatHelpTurns())
      .then((res) => {
        if (!alive) return;
        // Пока грузилась первая лента, диалог сменился: прежняя лента в новый диалог не подмешивается.
        if (gen !== convGenRef.current) {
          setHistoryLoaded(true);
          return;
        }
        const now = Date.now();
        const saved: AssistantTurn[] = (res?.helpTurns ?? []).map((x) => ({
          id: x.id,
          at: x.at,
          user: x.user,
          ...(x.answer ? { answer: x.answer } : {}),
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
      .catch(() => {})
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
      void Promise.resolve()
        .then(() => getChatHelpTurns())
        .then((res) => {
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

  useEffect(() => {
    turnsRef.current = turns.length;
    if (turns.length > 0) stickToEndRef.current = true;
  }, [turns]);

  // Первый показ ленты: сразу внизу, до отрисовки кадра и без плавной прокрутки - лента не едет сверху вниз.
  const initialScrollDoneRef = useRef(false);
  const skipSmoothRef = useRef(false);
  useLayoutEffect(() => {
    if (!historyLoaded || initialScrollDoneRef.current) return;
    initialScrollDoneRef.current = true;
    const el = feedRef.current;
    if (!el || (turns.length === 0 && !unpack.active)) return;
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
    skipSmoothRef.current = true;
  }, [historyLoaded, turns.length, unpack.active]);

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
    const onScroll = () => {
      const top = el.scrollTop;
      // Ушли вверх сами - не тянем вниз; вернулись к низу - снова держим.
      if (top < lastScrollTopRef.current - 2 && distance() > 24) stickToEndRef.current = false;
      if (distance() <= 24) stickToEndRef.current = true;
      lastScrollTopRef.current = top;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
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
      el.removeEventListener("scroll", onScroll);
      ro?.disconnect();
      mo?.disconnect();
      vv?.removeEventListener("resize", pin);
      window.removeEventListener("resize", pin);
    };
  }, []);
  const turnsRef = useRef(0);

  // Первый запуск: шаг 3 показан, человек сам написал в чат - дальше шаг 4.
  useEffect(() => {
    if (firstRun && firstRun.step === 3 && turns.length > 0) setFirstRunStep(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstRun, turns.length]);

  const send = (value?: string) => {
    const typed = (value ?? text).trim();
    // Первый запуск, шаг 1: «подключить», «аккаунт», «начать» открывают экран подключения.
    if (value === undefined && firstRunRef.current?.step === 1 && accounts.length === 0 && isFirstRunKeyword(typed)) {
      setText("");
      onOpenSection?.("socials");
      return;
    }
    const own = value === undefined ? attachments : [];
    if ((!typed && own.length === 0) || busy || unpack.busy !== null) return;
    if (value === undefined && uploadingAttachment) return;
    const lines = own.map((a) => attachmentLine(a, A.attach.attached));
    // Ссылки на вложения не режем лимитом текста: обрезаем только набранный текст.
    const v = [typed.slice(0, MAX_LEN), ...lines].filter(Boolean).join("\n");
    // Надиктованный текст: останавливаем распознавание до очистки, чтобы поздний результат не вернул текст в поле.
    cancelVoiceDictation();
    cancelChatMic();
    if (value === undefined) {
      setText("");
      setAttachments([]);
    }
    // Идёт распаковка в чате: сообщение - ответ на вопрос OKI, а не вопрос помощнику.
    if (unpack.canAnswer && own.length === 0) {
      unpack.submit(v);
      return;
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = Date.now();
    const video = own.find((a) => a.kind === "video");
    if (video) {
      setPodlozhka((cur) => ({ ...cur, [id]: { video: { name: video.name, url: video.url }, request: typed } }));
      setTurns((cur) => [
        ...cur,
        { id, at, user: v, answer: { kind: "text", text: "Принял, видео на месте 👌" } },
      ]);
      return;
    }
    setTurns((cur) => [...cur, { id, at, user: v, pending: true }]);
    setBusy(true);
    const finish = (answer: HelpAnswer) =>
      setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer } : x)));
    void (async () => {
      try {
        const voice = isPendingOkiVoiceTurn();
        const res = await askCabinetHelpMaybeVoice({
          question: v,
          context: {
            section: "chat",
            chatAccount: activeAccountRef.current
              ? {
                  platform: activeAccountRef.current.platform,
                  username: activeAccountRef.current.username,
                }
              : null,
          },
          turn: { id, at, section: "chat", keep: true },
          voice,
          model: aiModel,
          autoPlayToken: id,
        });
        const blockedKind = res.ok ? undefined : res.blocked;
        if (blockedKind) {
          // Сервер не звал модель: подписки нет или ИИ не настроен. Сообщение человека остаётся, ниже - карточка с кнопками.
          const text = okiBlockText(blockedKind, lang === "en" ? "en" : "ru");
          setTurns((cur) => cur.map((x) => (x.id === id ? { id, at, user: v, answer: { kind: "text", text }, blocked: blockedKind } : x)));
          return;
        }
        if (!res.ok && (res.error === "cancelled" || res.error === "empty")) {
          // Голосовой вопрос оборван отбоем или оказался обрывком: служебный код в ленту не пишем, вопрос остаётся без ответа.
          setTurns((cur) => cur.map((x) => (x.id === id ? { ...x, pending: false } : x)));
          return;
        }
        finish(res.ok ? res.answer : { kind: "text", text: res.error || A.error });
      } catch {
        // Запрос не дошёл до сервера (связь, устаревшая вкладка): всё равно даём полезные шаги.
        finish({ kind: "text", text: fallbackHelpText(v) });
      } finally {
        setBusy(false);
        // На телефоне не возвращаем фокус сами: иначе после ответа снова выезжает клавиатура и экран дёргается.
        if (!isTouchOnly()) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      }
    })();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };
  useEffect(() => {
    resizeComposerInput(inputRef.current);
  }, [text]);

  // Активный аккаунт в контексте чата: выбор на клиенте (localStorage), уходит в запрос помощника.
  const accounts = useMemo(() => socialAccounts ?? [], [socialAccounts]);
  const [accountChoice, setAccountChoice] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    setAccountChoice(readChatAccountChoice());
  }, []);
  const activeAccount = useMemo(
    () => resolveChatAccount(accounts, accountChoice),
    [accounts, accountChoice],
  );
  const activeAccountRef = useRef<ChatAccount | null>(null);
  activeAccountRef.current = activeAccount;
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
  const selectAccount = (id: string | null) => {
    setAccountChoice(id);
    saveChatAccountChoice(id);
  };

  const empty = historyLoaded && turns.length === 0 && !unpack.active;
  // Макет: ответы на вопросы, заданные в этой сессии, печатаются машинкой; история из памяти - сразу целиком.
  const typedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const t of turns) if (t.pending || typedSeenRef.current.has(t.id)) ids.add(t.id);
    ids.forEach((id) => typedSeenRef.current.add(id));
    return ids;
  }, [turns]);
  /** Лента ещё грузится: пустая поверхность без стартового экрана и поля, чтобы не было промежуточных кадров. */
  const booting = !historyLoaded && !unpack.active;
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
  // Подсказка-печатная машинка в пустом поле стартового экрана: примеры печатаются по буквам, пока поле пустое и без фокуса.
  // Пока открыта панель разговора с OKI, подсказка стоит на месте (под панелью ничего не двигается).
  const animating = empty && !focused && !text && !okiVoiceOpen;
  const typed = useTypingPlaceholder(S.examples, animating);
  const price = getPayMethod(lang === "en" ? "card_foreign" : "card_ru").price.replace(
    / /g,
    "\u00a0",
  );
  // Скидка 50% - только показ, как в карточке оплаты; прячется сама после PRICE_DISCOUNT.endsAt.
  const discount = useDiscountActive();
  const planTitle = S.planTitle(price);
  const priceAt = planTitle.indexOf(price);
  /** Прежнее поведение «Новый чат»: прошлые сообщения скрываются меткой времени. */
  const hideOldChat = () => {
    const now = Date.now();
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
    void Promise.resolve()
      .then(() => startOkiConversation())
      .then((res) => {
        if (!res?.available) {
          hideOldChat();
          return;
        }
        setMultiChat(true);
        unpack.close();
        setTurns([]);
        setFocused(false);
        setText("");
        // Список «Твои чаты» в боковом меню перечитает диалоги.
        notifyOkiConversationChanged();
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
      closeUnpack();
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
        if (alive && res?.available) setMultiChat(true);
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
    const onConversation = () => {
      const gen = ++convGenRef.current;
      closeUnpack();
      setFocused(false);
      setText("");
      setTurns([]);
      void Promise.resolve()
        .then(() => getChatHelpTurns())
        .then((res) => {
          // Диалог сменился ещё раз, пока ждали ответ: берём только последний.
          if (!alive || gen !== convGenRef.current) return;
          const now = Date.now();
          setTurns(
            (res?.helpTurns ?? [])
              .map((x) => ({
                id: x.id,
                at: x.at,
                user: x.user,
                ...(x.answer ? { answer: x.answer } : {}),
                ...(!x.answer && now - x.at < HELP_TURN_PENDING_MS ? { pending: true } : {}),
              }))
              .sort((a, b) => a.at - b.at),
          );
        })
        .catch(() => {});
    };
    window.addEventListener(OKI_CONVERSATION_EVENT, onConversation);
    return () => {
      alive = false;
      window.removeEventListener(OKI_CONVERSATION_EVENT, onConversation);
    };
  }, [closeUnpack, initialTurns]);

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
  const hasText = Boolean(text.trim()) || attachments.length > 0;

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
            onRemove={() => setAttachments((cur) => cur.filter((x) => x.id !== a.id))}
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
    onBlur: () => setFocused(false),
    onKeyDown: onKey,
    maxLength: MAX_LEN,
    "aria-label": A.placeholder,
  };
  const textareaClass =
    "block max-h-32 min-h-7 w-full min-w-0 resize-none overflow-y-auto bg-transparent px-2 py-0.5 text-[14px] leading-normal text-foreground outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted-foreground";

  const composer = (start: boolean) => (
    <form
      data-testid={start ? "assistant-start-form" : undefined}
      className={cn(
        "chat-capsule relative flex min-w-0 flex-wrap items-end gap-1 text-left",
        start ? "chat-input-card min-h-[68px] w-full p-2.5" : "min-h-[52px] items-center p-1.5",
      )}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {attachStrip}
      {start ? (
        <div className="relative w-full min-w-0 basis-full px-2 pb-1 pt-1.5">
          <textarea
            {...textareaProps}
            placeholder={animating ? "" : A.placeholder}
            rows={2}
            className={cn(textareaClass, "min-h-[52px] px-1")}
          />
          <CharCounter length={text.length} className="absolute right-2 top-0" />
          {animating && (
            <span
              aria-hidden="true"
              data-testid="assistant-typing"
              // Узкий экран: длинная фраза переносится на следующую строку, а не обрезается (поле в две строки).
              className="pointer-events-none absolute inset-x-3 top-2 block whitespace-normal break-words text-left text-[14px] leading-normal text-muted-foreground"
            >
              {typed}
              <span className="ml-px inline-block w-px animate-pulse bg-muted-foreground align-middle">
                &nbsp;
              </span>
            </span>
          )}
        </div>
      ) : null}
      <ChatAttachMenu
        labels={A.attach}
        onInsert={insertLine}
        onAttach={(item) => setAttachments((cur) => [...cur, item])}
        onUploadingChange={setUploadingAttachment}
        testId={start ? "assistant-start-plus" : "assistant-plus"}
      />
      {start && <ChatModelPicker value={aiModel} onChange={setAiModel} />}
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
          className={cn("chat-icon-btn !bg-transparent", start ? "!size-11" : "!size-10")}
        />
        <button
          type="submit"
          aria-label={A.send}
          title={A.send}
          data-testid="assistant-send"
          disabled={!hasText || busy || uploadingAttachment || text.length > MAX_LEN}
          className={cn(
            "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-90 disabled:cursor-not-allowed",
            start ? "chat-send-grey size-11 disabled:opacity-60" : "chat-send-btn size-10 disabled:opacity-30",
          )}
        >
          <ArrowUp className="size-5" aria-hidden="true" />
        </button>
      </div>
    </form>
  );

  return (
    <div
      className={cn(
        "chat-surface mx-auto flex h-full min-h-0 w-full flex-1 flex-col",
        empty ? "max-w-none" : "max-w-[760px]",
      )}
      data-testid="assistant-chat"
    >
      <ChatAccountSwitcher
        accounts={accounts}
        active={activeAccount}
        labels={A.account}
        onSelect={selectAccount}
        onConnect={() => onOpenSection?.("socials")}
      />
      {!empty && !booting && (
        <div
          className="relative flex min-h-[48px] shrink-0 items-center justify-center px-4 pb-2 pt-2"
          data-testid="assistant-header"
        >
          {/* Плавающая плашка сверху по центру: круглый знак OKI и имя. */}
          {!empty && (
            <div
              className="chat-pill inline-flex min-h-10 max-w-[60%] items-center gap-2 rounded-full py-1 pl-1 pr-4 text-[15px] font-medium"
              data-testid="assistant-pill"
            >
              <OkiFace
                state={pillState}
                size={32}
                testId="assistant-pill-face"
                cut="var(--chat-capsule)"
                pulse="live"
                levelSource={readOkiVoiceLevel}
              />
              <span className="min-w-0 truncate">OKI</span>
            </div>
          )}
        </div>
      )}
      <div
        ref={feedRef}
        onScroll={onFeedScroll}
        data-testid="assistant-feed"
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain pb-4",
          empty ? "px-0 pt-0" : "px-4 pt-4",
          // Пустой чат: стартовый блок занимает ровно высоту окна (cqh), приглашения OKI уходят ниже и не сдвигают его.
          empty && "[container-type:size]",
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
          {empty && (
            <div
              className={cn(
                "relative isolate flex min-h-[100cqh] w-full min-w-0 items-center overflow-hidden px-4",
                // 1.460: на телефоне стартовый блок по высоте содержимого - «Возможности xReels» видны уже на первом экране.
                "max-lg:min-h-0 max-lg:items-start",
              )}
              // Идёт голосовой разговор: панель OKI стоит сверху, стартовый экран опускается под неё и не перекрывается.
              style={okiVoiceOpen ? { paddingTop: "var(--oki-bar-space, 0px)" } : undefined}
              data-testid="assistant-start-wrap"
            >
              {/* Свечение за стартовым блоком: серое, из токена foreground с малой прозрачностью, плавно уходит в фон страницы без краёв. */}
              <div
                aria-hidden="true"
                data-testid="assistant-glow"
                className="pointer-events-none absolute inset-0 -z-10"
              />
              <section
                data-testid="assistant-start"
                className="mx-auto flex w-full min-w-0 max-w-[760px] flex-col items-center gap-5 py-8 text-center sm:py-10 max-lg:gap-3 max-lg:pb-0 max-lg:pt-1 max-lg:[@media(max-height:740px)]:gap-1"
              >
                {/* Живое лицо OKI над заголовком: фиксированный размер, вокруг ничего не сдвигается. */}
                {/* Макет: мордочка OKI вместо буквы «O» - «[морда]KI». Отдельного лица над заголовком больше нет. */}
                <h1
                  aria-label={S.title}
                  data-testid="assistant-start-logo"
                  className="inline-flex items-center justify-center font-display text-[44px] font-bold leading-none tracking-tight sm:text-[56px]"
                >
                  <span
                    aria-hidden="true"
                    className="relative mr-[0.06em] inline-block shrink-0"
                    style={{ width: "0.76em", height: "0.76em" }}
                  >
                    <OkiFace
                      state={pillState}
                      fluid
                      testId="assistant-start-face"
                      pulse="live"
                      levelSource={readOkiVoiceLevel}
                      className="absolute inset-0"
                    />
                  </span>
                  <span aria-hidden="true">{S.title.slice(1)}</span>
                </h1>
                {/* УТП системы от лица OKI: статичное, в две строки - первое и второе предложение отдельно. */}
                <p
                  className="-mt-2 w-full max-w-[680px] text-balance text-[clamp(11px,3.4vw,15px)] leading-snug text-muted-foreground sm:text-[17px]"
                  data-testid="assistant-start-utp"
                >
                  <span className="block max-sm:whitespace-nowrap" data-testid="assistant-start-utp-line1">
                    {S.utpLine1}
                  </span>{" "}
                  <span className="block" data-testid="assistant-start-utp-line2">
                    {S.utpLine2}
                  </span>
                </p>
                {/* Пустой чат: как только человек начал печатать (в поле есть текст), под подзаголовком появляется приветствие-подсказка.
                    Поле остаётся по центру, блок ничего не перекрывает. Стерли текст - подсказка пропадает. */}
                {text.trim() && (
                  <div
                    className="flex w-full min-w-0 flex-col items-center gap-1 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200"
                    data-testid="assistant-typing-hint"
                    role="status"
                  >
                    <p className="max-w-[560px] text-balance text-[20px] font-semibold leading-tight text-foreground sm:text-[24px]">
                      {S.typingHintTitle}
                    </p>
                    <p className="max-w-[560px] text-balance text-[14px] leading-snug text-muted-foreground sm:text-[15px]">
                      {S.typingHintText}
                    </p>
                  </div>
                )}
                <div className="relative flex w-full min-w-0 flex-col items-center">
                  <div className="relative z-10 w-full min-w-0">{composer(true)}</div>
                  <McpStatusBadge
                    variant="tab"
                    className="-mt-2"
                    onOpen={() => onOpenSection?.("mcp")}
                  />
                </div>
                {/* Одна строка под полем ввода: тонкая иконка и серый текст, без рамки и заливки. «Обновить память» стартует интервью здесь же, в чате. */}
                <ul
                  className="flex w-full min-w-0 flex-col items-stretch text-left"
                  aria-label={S.chipsLabel}
                  data-testid="assistant-start-chips"
                >
                  <li className="min-w-0">
                    <button
                      type="button"
                      data-testid="assistant-start-unpack"
                      onClick={onOpenAnalysis ?? unpack.open}
                      className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3 text-left text-[16px] text-muted-foreground transition-colors hover:bg-[var(--chat-btn)] hover:text-foreground"
                    >
                      <ScanSearch className="size-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      <span className="min-w-0 truncate">{S.chipUnpack}</span>
                    </button>
                  </li>
                </ul>
                {/* Мягко ведём по порядку: сначала память, потом подложки (1.338). Только пока память не пройдена. */}
                {oki && (
                  <p
                    className="w-full min-w-0 px-3 text-left text-[13px] leading-snug text-muted-foreground"
                    data-testid="assistant-start-path"
                  >
                    {S.pathHint}
                  </p>
                )}
                {/* Стартовый экран занимает весь экран, поэтому напоминание про подложки показываем прямо в нём (1.338). */}
                {nudge && !hint && !oki && (
                  <div className="w-full min-w-0 max-w-[560px] text-left">
                    <BackingsNudgeCard
                      onAdd={() => {
                        closeNudge(false);
                        onOpenSection?.(BACKINGS_NUDGE_SECTION);
                      }}
                      onClose={() => closeNudge(true)}
                    />
                  </div>
                )}
                {plan === "demo" && (
                  <div
                    data-testid="assistant-start-plan"
                    className="mt-1 flex w-full min-w-0 items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black px-3 py-2 text-left text-white lg:gap-3 lg:px-4 lg:py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold leading-snug lg:text-[14px]">
                        {discount && priceAt >= 0 ? (
                          <>
                            {planTitle.slice(0, priceAt)}
                            <span className="whitespace-nowrap">
                              <del
                                data-testid="assistant-start-plan-old"
                                aria-label={lang === "en" ? "Old price" : "Старая цена"}
                                className="font-medium text-white/55"
                              >
                                {oldPrice(price).replace(/ /g, "\u00a0")}
                              </del>{" "}
                              {price}
                            </span>
                            {planTitle.slice(priceAt + price.length)}
                          </>
                        ) : (
                          planTitle
                        )}
                      </p>
                      {discount && (
                        <div
                          data-testid="assistant-start-plan-discount"
                          className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 max-lg:mt-0.5 max-lg:gap-x-1.5"
                        >
                          <DiscountBadge className="border-white/25 bg-white/10 px-2 text-[11px] text-white max-lg:px-1.5 max-lg:py-0 max-lg:text-[10px] max-lg:leading-4" />
                          <span className="text-[12px] text-white/60 max-lg:text-[10px]">
                            {PRICE_DISCOUNT.note[lang === "en" ? "en" : "ru"]}
                          </span>
                        </div>
                      )}
                      {/* На телефоне описание спрятано, чтобы карточка была вдвое ниже (1.459); для чтения с экрана текст остаётся. */}
                      <p className="mt-0.5 text-[13px] leading-snug text-white/75 max-lg:sr-only">
                        {S.planText(DEMO_VIDEOS)}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="assistant-start-plan-pay"
                      onClick={() => onOpenSection?.("subscription")}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center rounded-full bg-white px-4 text-[14px] font-semibold text-black transition-opacity hover:opacity-90 max-lg:h-8 max-lg:px-3 max-lg:text-[13px]"
                    >
                      {S.planButton}
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
          {/* Первый запуск OKI: шаги текстом в ленте, под стартовым экраном и перед «Возможностями». */}
        {!booting && lang !== "en" && firstRun && !unpack.active && (
          <div className="mx-auto w-full min-w-0 max-w-[640px] px-4 pt-2">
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
                const input = document.querySelector<HTMLInputElement>('[data-testid="chat-attach-input-video"]');
                if (input) input.click();
                else send(FIRST_RUN_RU.prompts.upload);
              }}
            />
          </div>
          )}
          {/* «Возможности xReels»: под стартовым экраном, в той же прокрутке - чат уходит вверх, когда листаешь вниз. Только на русском: английских текстов пока нет. */}
          {empty && !booting && lang !== "en" && (
            <CapabilitiesBlock
              onOpen={(route) => {
                if (route.type === "oki") {
                  const feed = feedRef.current;
                  feed?.scrollTo({ top: 0, behavior: "smooth" });
                  feed?.querySelector<HTMLTextAreaElement>('[data-testid="assistant-input"]')?.focus({ preventScroll: true });
                } else if (route.type === "section") onOpenSection?.(route.id);
                else onOpenCapability?.(route);
              }}
            />
          )}
          <div
            className={cn("mx-auto w-full min-w-0 max-w-[640px] space-y-4", empty && "px-4 pt-6")}
          >
            {oki && oki.welcome && !unpack.active && !firstRun && (
              <OkiWelcome
                userId={oki.userId}
                variant="chat"
                onOpenSection={(id) => (id === "unpack" ? unpack.open() : onOpenSection?.(id))}
                onHide={() => setOki(null)}
              />
            )}
            {oki && !oki.welcome && !unpack.active && !firstRun && (
              <div className="space-y-2" data-testid="assistant-oki">
                <div className="flex min-w-0 items-end gap-2">
                  <OkiFace state="idle" size={32} label="OKI" />
                  <div className={BOT_CARD}>
                    {oki.started
                      ? "Это OKI. Мы не закончили знакомство - осталось пару вопросов, и я соберу твой профиль. Потом - подложки в «Производстве»: на них собираются ролики."
                      : "Если захочешь, познакомимся: сначала память - несколько простых вопросов о тебе и твоих клиентах, потом подложки в «Производстве». Так ролики получаются под тебя."}
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2 pl-10">
                  <button
                    type="button"
                    onClick={unpack.open}
                    data-testid="assistant-oki-start"
                    className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[13px] font-medium text-background transition-opacity hover:opacity-90"
                  >
                    {oki.started ? "Продолжить заполнение памяти" : "Заполнить память"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOki(null)}
                    className="min-h-10 cursor-pointer rounded-full px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {A.hintLater}
                  </button>
                </div>
              </div>
            )}
            {/* Одно приветствие: пока говорит OKI, общего «Я помощник xReels» нет. */}
            {!oki && !empty && !(unpack.active && turns.length === 0) && !firstRun && (
              <BotBubble speech={A.greeting} typed>
                <span data-testid="assistant-greeting">
                  <ChatSectionText text={A.greeting} onOpen={onOpenSection} />
                </span>
              </BotBubble>
            )}
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-2" data-testid="assistant-turn">
                <UserBubble>{turn.user}</UserBubble>
                {turn.answer ? (
                  <>
                    {turn.answer.kind === "text" && (turn.blocked ?? okiBlockFromText(turn.answer.text)) ? (
                      <OkiBlockCard
                        kind={(turn.blocked ?? okiBlockFromText(turn.answer.text))!}
                        text={turn.answer.text}
                        labels={A.block}
                        onPick={() => (onPickSubscription ? onPickSubscription() : onOpenSection?.("subscription"))}
                        onMore={() => onOpenSection?.("subscription")}
                        onSetup={() => onOpenSection?.("mcp")}
                      />
                    ) : turn.answer.kind !== "cards" && planLimitReason(turn.answer.text) ? (
                      <PlanLimitCard
                        reason={planLimitReason(turn.answer.text) ?? "plan"}
                        onOpenPlan={() => onOpenSection?.("subscription")}
                      />
                    ) : (
                      <BotBubble
                        speech={
                          turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text
                        }
                        autoPlayToken={turn.id}
                        typed={typedIds.has(turn.id)}
                      >
                        <ChatSectionText
                          text={
                            turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text
                          }
                          onOpen={onOpenSection}
                        />
                      </BotBubble>
                    )}
                    {podlozhka[turn.id] ? (
                      <OkiPodlozhkaFlow
                        video={podlozhka[turn.id]!.video}
                        request={podlozhka[turn.id]!.request}
                        onOpenWorkshop={() => onOpenSection?.("studio")}
                        api={podlozhkaApi}
                      />
                    ) : null}
                    {turn.answer.kind === "text" && isDailyLimitMessage(turn.answer.text) && (
                      <div className="min-w-0 space-y-2 pl-10" data-testid="chat-limit-mcp">
                        <p className="text-[14px] text-muted-foreground">{A.mcpLimitLine}</p>
                        <button
                          type="button"
                          data-testid="chat-limit-mcp-button"
                          onClick={() => onOpenSection?.("mcp")}
                          className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[13px] font-medium text-background transition-colors hover:opacity-90"
                        >
                          {A.mcpButton}
                        </button>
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
                          className="min-h-10 max-w-full cursor-pointer rounded-full border border-border bg-background px-3.5 py-1.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                        >
                          {t.okiAct.self}
                        </button>
                        <button
                          type="button"
                          data-testid="oki-act-oki"
                          disabled={busy}
                          onClick={() => send(t.okiAct.oki)}
                          className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[13px] font-medium text-background transition-colors hover:opacity-90 disabled:opacity-50"
                        >
                          {t.okiAct.oki}
                        </button>
                      </div>
                    )}
                  </>
                ) : turn.pending ? (
                  <ChatWorking label={A.working} />
                ) : (
                  <BotBubble>{A.error}</BotBubble>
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
            {hint && !unpack.active && !(oki && hint.id === "direction") && !turns.some((x) => x.pending) && (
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
                        "min-h-10 max-w-full cursor-pointer whitespace-normal break-words rounded-full px-3.5 py-1.5 text-left text-[13px] font-medium transition-colors disabled:opacity-50",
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
                    className="min-h-10 cursor-pointer rounded-full px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {A.hintLater}
                  </button>
                </div>
              </div>
            )}
            {/* Мягкое напоминание про подложки: память заполнена больше суток назад, а подложек нет (1.338). На стартовом экране оно стоит внутри стартового блока. */}
            {!empty && nudge && !hint && !oki && !turns.some((x) => x.pending) && (
              <BackingsNudgeCard
                onAdd={() => {
                  closeNudge(false);
                  onOpenSection?.(BACKINGS_NUDGE_SECTION);
                }}
                onClose={() => closeNudge(true)}
              />
            )}
            {/* Мягкая продажа платной: только после подтверждённого профиля, не вместе с другой подсказкой, не чаще раза в сутки. */}
            {!initialTurns &&
              okiReady &&
              hintReady &&
              !oki &&
              !hint &&
              !nudge &&
              !turns.some((x) => x.pending) && (
                <OkiSalesCard
                  point="chat"
                  onOpenSubscription={() => onOpenSection?.("subscription")}
                />
              )}
            {/* Вопрос про обратную связь: изредка, при тех же условиях, что и продажа; одна инициатива OKI за сессию. Точечно - про раздел, где человек только что был. */}
            {!initialTurns &&
              okiReady &&
              hintReady &&
              !oki &&
              !hint &&
              !nudge &&
              !turns.some((x) => x.pending) && (
                <OkiFeedbackCard point="chat" section={lastVisitedSection()} />
              )}
          </div>
        </div>
      </div>
      {!empty && !booting && (
        <div
          ref={composerBoxRef}
          data-testid="assistant-composer"
          data-dock="bottom"
          className={cn(
            "chat-surface relative z-10 shrink-0 overflow-x-visible px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 sm:px-4",
            "shadow-[0_-14px_28px_-18px_rgba(0,0,0,0.55)]",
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
          <div className="mx-auto w-full max-w-[760px]">
            <McpStatusBadge className="mb-1.5" onOpen={() => onOpenSection?.("mcp")} />
            {composer(false)}
          </div>
        </div>
      )}
    </div>
  );
}

/** Заглушка OKI: нет подписки (кнопки подписки) или не настроен ИИ (кнопка в подключение MCP). Модель не вызывалась. */
function OkiBlockCard({
  kind,
  text,
  labels,
  onPick,
  onMore,
  onSetup,
}: {
  kind: OkiBlock;
  text: string;
  labels: { pick: string; more: string; setup: string };
  onPick: () => void;
  onMore: () => void;
  onSetup: () => void;
}) {
  return (
    <div className="space-y-2" data-testid="oki-block" data-block={kind}>
      <div className="flex min-w-0 items-end justify-start">
        <div className={BOT_CARD}>{text}</div>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2 pl-1">
        {kind === "subscription" ? (
          <>
            <button
              type="button"
              onClick={onPick}
              data-testid="oki-block-pick"
              className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[13px] font-medium text-background transition-opacity hover:opacity-90"
            >
              {labels.pick}
            </button>
            <button
              type="button"
              onClick={onMore}
              data-testid="oki-block-more"
              className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border px-4 py-1.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-muted"
            >
              {labels.more}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onSetup}
            data-testid="oki-block-setup"
            className="inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full bg-foreground px-4 py-1.5 text-left text-[13px] font-medium text-background transition-opacity hover:opacity-90"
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
          className="min-h-10 max-w-full cursor-pointer rounded-full bg-foreground px-3.5 py-1.5 text-left text-[13px] font-medium text-background transition-opacity hover:opacity-90"
        >
          {BACKINGS_NUDGE_RU.add}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-10 cursor-pointer rounded-full px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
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
