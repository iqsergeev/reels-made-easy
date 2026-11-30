import {
  cloneElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { DEMO_VIDEOS as EXPRESS_REELS } from "@/lib/demo-limit";
import type { FeedUpload } from "@/components/cabinet/ChatBackingsDock";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Copy,
  LoaderCircle,
  ArrowUp,
  Menu,
  Pencil,
  RotateCcw,
  Settings,
  X,
} from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sheetCloseFocusClass } from "@/components/cabinet/sheet-close";
import { NICHES, type Brief, type NicheId } from "@/lib/cabinet-content";
import { subtypeLabel } from "@/lib/niche-label";
import { useT, type CabinetDict } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { useOnbTheme } from "@/lib/onboarding-theme";
import {
  BotsPanel,
  SettingsSheet,
  Typewriter,
  TypingDots,
  type OnbShellNav,
} from "./OnboardingShell";
import {
  getChatHelpTurns,
  getOnboardingChat,
  saveChatHelpTurn,
  onboardingChatAct,
  type OnboardingChatAction,
} from "@/lib/onboarding-chat.functions";
import {
  NICHE_SUBTYPE_MAX,
  ONB_ANSWER_MAX,
  ONB_REFINE_MAX,
  ONB_START,
  guessDirection,
  onbAssumptions,
  onbBrief,
  onbHistory,
  onbProgress,
  onbVerdict,
  prevStep,
  type OnbLinkReport,
  type OnbResults,
  type OnbState,
  type OnbStep,
  type OnbTextStep,
  ONB_BACKINGS_MAX,
} from "@/lib/onboarding-chat";
import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import { HELP_TURN_PENDING_MS, rewriteReplyText } from "@/lib/chat-help-turns";
import {
  HELP_SECTION_LABEL,
  isHelpSection,
  isOffTopicStepMessage,
  type HelpAnswer,
  type HelpContext,
  type HelpSection,
} from "@/lib/cabinet-help";
import { CHAT_HISTORY_AT, CHAT_VIDEOS_AT, dedupePaywall, orderChatTimeline, placeTurnsBeforeAnswers } from "@/lib/chat-timeline";
import { jobCreatedAt } from "@/lib/chat-jobs";
import { ChatVideoTimelineCtx, isTimelineHost } from "./chat-video-timeline-ctx";
import { VoiceDictationButton } from "./VoiceDictationButton";
import { ChatHelpCard } from "./ChatHelpCard";
import { ChatSectionText } from "./ChatSectionText";
import { chatHasAnswer, setChatAnswered } from "./telegram-status";
import { getChatNextStep, type ChatNextStep } from "@/lib/next-step.functions";
import type { ChatSectionId } from "@/lib/cabinet-chat-links";

type ChatHelpTurn = {
  id: string;
  at: number;
  user: string;
  section?: HelpSection;
  answer?: HelpAnswer;
  /** Ответ ещё в пути (только в этой вкладке; сохранённый ход без ответа точки не крутит). */
  pending?: boolean;
};

type Action = OnboardingChatAction;

/** Что чат отдаёт кабинету после завершения: то же, что сервер уже сохранил в профиль. */
export type OnboardingDone = Pick<
  Brief,
  "niche" | "nicheSubtype" | "about" | "product" | "audience" | "tone" | "notes"
>;

export type OnboardingChatProps = {
  /** funnel - шаг воронки нового пользователя, overlay - устаревший оверлей, tab - вкладка «Чат». */
  variant: "funnel" | "overlay" | "tab";
  /** Подпись шага воронки («Шаг 2 из 6»). */
  eyebrow?: string;
  /** fresh - пройденный чат начать заново, refine - открыть «Уточнить» или продолжить распаковку. */
  start?: "fresh" | "refine";
  onDone: (brief: OnboardingDone) => void;
  onClose?: () => void;
  /** Кнопка «Выбрать тариф» в бесплатном чате. */
  onOpenPlan?: (() => void) | undefined;
  /** Панели «Боты и автоматизация» и «Настройки»: переходы в разделы кабинета. */
  nav?: OnbShellNav;
  /** Тесты: начальное состояние без сервера. */
  initialState?: OnbState;
  /** «Создать видео» под хуком: ролик собирается прямо в чате (вкладка «Чат»). */
  onCreateVideo?: ((hook: ChatHook, backingPath?: string) => void) | undefined;
  /** Экспресс: подложки человека и кнопка загрузки (шаг «загрузи 1-3 подложки» перед хуками). */
  backings?:
    | {
        items: { path: string; name: string }[];
        onUpload: () => void;
        /** Выбор файлов прямо из кнопки (нативный input - надёжно на iPhone) и карточки загрузки в ленте. */
        accept?: string;
        onFiles?: (files: File[]) => void;
        uploads?: FeedUpload[];
        onRetry?: (id: string) => void;
      }
    | undefined;
  /** Сообщения кабинета после итогов: сборка роликов, готовые видео, подписка. */
  children?: ReactNode;
  /** Вместо шестерёнки слева от поля: кнопка «Загрузить» с подложками (вкладка «Чат»). */
  composerLead?: ReactNode;
  /** Под полем ввода: лента подложек и ход загрузки. */
  composerBelow?: ReactNode;
  /** Текст, который нужно подставить в поле чата и при необходимости сразу отправить. */
  composeRequest?: ComposeRequest | null;
  onComposeConsumed?: () => void;
  /** Кнопка «Открыть в календаре» в карточке данных. */
  onOpenCalendarDay?: (day: string | null) => void;
  /** Сообщение после карточек помощника (например, подписка всегда в самом низу). */
  afterHelp?: ReactNode;
  /** Закреплено прямо над полем ввода (кнопка «Оформить подписку за …», когда бесплатные кончились). */
  composerPin?: ReactNode;
  /** Первая загрузка чата закончилась (есть лента или ошибка): можно снимать заставку. */
  onReady?: (() => void) | undefined;
};

export type ComposeRequest = {
  text: string;
  section?: HelpSection;
  context?: HelpContext;
  autoSend?: boolean;
  nonce: number;
};

/**
 * Пузырь по ширине текста, не шире 80% строки чата. Слова переносятся целиком
 * (overflow-wrap: break-word), длинная ссылка без пробелов - только если не влезает.
 * Строка-обёртка всегда во всю ширину (w-full): иначе внутри items-end процент
 * считается от ширины самого пузыря и «Тут?» рвётся на «Ту» / «т?».
 */
const bubbleBase =
  "w-fit min-w-0 max-w-[80%] whitespace-pre-line break-words [word-break:normal] rounded-3xl px-4 py-2.5 text-[15px] leading-snug";

/**
 * Следующее задание после итогов распаковки - по состоянию аккаунта (подложки, первый ролик, соцсети…).
 * Обновляется при возврате на вкладку: загрузил подложки - задание сменится.
 */
function NextTaskBubble({
  refreshKey,
  onOpenSection,
}: {
  refreshKey: string;
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
}) {
  const [task, setTask] = useState<ChatNextStep>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      void getChatNextStep()
        .then((s) => {
          if (alive) setTask(s);
        })
        .catch(() => {});
    load();
    const onFocus = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      alive = false;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refreshKey]);
  if (!task) return null;
  return (
    <div data-testid="chat-next-task" data-step={task.id}>
      <BotBubble>
        <ChatSectionText text={task.text} onOpen={onOpenSection} />
      </BotBubble>
    </div>
  );
}

/** Сообщение бота: просто текст слева, без пузыря - как в мессенджерах с ИИ. */
export function BotBubble({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex w-full justify-start" data-role="bot">
      <div
        className={cn(
          "min-w-0 max-w-[94%] whitespace-pre-line break-words [word-break:normal] px-0.5 text-[15.5px] leading-relaxed text-foreground",
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function UserBubble({
  children,
  onEdit,
  editLabel,
}: {
  children: ReactNode;
  onEdit?: (() => void) | undefined;
  editLabel: string;
}) {
  const body = (
    <>
      <span>{children}</span>
      {onEdit && (
        <Pencil
          className="ml-2 inline size-3.5 shrink-0 align-[-2px] opacity-70"
          aria-hidden="true"
        />
      )}
    </>
  );
  return (
    <div className="flex w-full justify-end" data-role="user">
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`${editLabel}: ${typeof children === "string" ? children : ""}`}
          className={cn(
            bubbleBase,
            "cursor-pointer rounded-br-lg bg-muted text-left text-foreground transition-colors hover:bg-accent",
          )}
        >
          {body}
        </button>
      ) : (
        <div className={cn(bubbleBase, "rounded-br-lg bg-muted text-foreground")}>{body}</div>
      )}
    </div>
  );
}

const chipClass =
  "min-h-[40px] cursor-pointer rounded-full border px-3.5 py-1.5 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/**
 * «Загрузить подложки»: настоящий <label> с input внутри. На iPhone программный
 * input.click() из другого места иногда не открывает галерею - нажатие на label открывает всегда.
 */
function UploadChip({
  children,
  accept,
  disabled,
  onFiles,
}: {
  children: ReactNode;
  accept: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label
      data-testid="onb-backings-upload"
      aria-disabled={disabled || undefined}
      className={cn(
        chipClass,
        "relative inline-flex items-center gap-1.5 border-border bg-background text-foreground hover:bg-muted",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
      )}
    >
      {children}
      <input
        type="file"
        multiple
        accept={accept}
        disabled={disabled}
        data-testid="onb-backings-input"
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

/** Карточка загружаемого видео в ленте: миниатюра, имя, полоса в %, статус, «Повторить». */
function UploadCard({
  item,
  labels,
  onRetry,
}: {
  item: FeedUpload;
  labels: { uploading: string; done: string; retry: string };
  onRetry?: ((id: string) => void) | undefined;
}) {
  const pct = item.percent;
  return (
    <div className="flex justify-end" data-testid="onb-upload-card" data-status={item.status}>
      <div className="flex w-full max-w-[300px] min-w-0 items-center gap-3 rounded-2xl rounded-br-md border border-border bg-card p-2">
        <div className="relative aspect-[9/16] w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
          {item.previewUrl &&
            (item.isImage ? (
              <img src={item.previewUrl} alt="" className="size-full object-cover" />
            ) : (
              <video
                src={`${item.previewUrl}#t=0.1`}
                muted
                playsInline
                preload="metadata"
                className="size-full object-cover"
                aria-hidden="true"
              />
            ))}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{item.name}</p>
          {item.status === "error" ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className="text-[12px] text-destructive" role="alert">
                {item.error}
              </span>
              {onRetry && (
                <button
                  type="button"
                  data-testid="onb-upload-retry"
                  onClick={() => onRetry(item.id)}
                  className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-border px-2.5 text-[12px] font-medium hover:bg-muted"
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  {labels.retry}
                </button>
              )}
            </div>
          ) : (
            <>
              <div
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? undefined}
                aria-label={item.name}
              >
                {pct === null ? (
                  <div className="onb-indeterminate h-full w-1/3 rounded-full bg-foreground" />
                ) : (
                  <div
                    className="h-full rounded-full bg-foreground transition-[width] duration-300"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                )}
              </div>
              <p
                className="mt-1 flex items-center gap-1 text-[12px] text-muted-foreground"
                data-testid="onb-upload-status"
              >
                {item.status === "done" ? (
                  <>
                    <Check className="size-3.5" aria-hidden="true" />
                    {labels.done}
                  </>
                ) : (
                  <>
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    {labels.uploading}
                    {pct !== null && <span className="tabular-nums"> {pct}%</span>}
                  </>
                )}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Бот работает: пузырь со спиннером и бегущей полосой (подбор хуков, новая генерация). */
function GeneratingBubble({ label }: { label: string }) {
  return (
    <div className="flex justify-start" role="status" aria-live="polite" data-testid="onb-generating">
      <div className="w-full max-w-[300px] rounded-2xl rounded-bl-md bg-muted px-3.5 py-3">
        <p className="flex items-center gap-2 text-[14px]">
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          {label}
        </p>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-background/70">
          <div className="onb-indeterminate h-full w-1/3 rounded-full bg-foreground/70" />
        </div>
      </div>
    </div>
  );
}

function Chip({
  children,
  onClick,
  disabled,
  muted,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "min-h-[40px] cursor-pointer rounded-full border px-3.5 py-1.5 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        muted
          ? "border-border bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
          : "border-border bg-background text-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/** Подпись направления для фразы «Похоже, твоё направление - Недвижимость, риелтор». */
export function directionPhrase(t: CabinetDict, niche: NicheId, subtype: string): string {
  const sub = subtypeLabel(t, niche, subtype);
  return sub ? `${t.niches[niche].label}, ${sub.toLowerCase()}` : t.niches[niche].label;
}

function chatDirectionLabel(
  t: CabinetDict,
  d: { niche: NicheId; subtype: string; source?: string },
): string {
  if (d.source === "user" && d.subtype && !(d.subtype in t.nicheSubtypes)) return d.subtype;
  return directionPhrase(t, d.niche, d.subtype);
}

/** {{поле}} в сценарии - подсветкой: это человек вписывает сам. */
function Placeholders({ text }: { text: string }) {
  const parts = text.split(/(\{\{[^{}]{1,80}\}\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\{\{.*\}\}$/.test(p) ? (
          <mark key={i} className="rounded bg-accent px-1 text-brand">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function LinkReport({ report, t }: { report: OnbLinkReport; t: CabinetDict }) {
  const L = t.onboardingChat.links;
  const anyRead = report.results.some((r) => r.ok);
  return (
    <BotBubble>
      <ul className="space-y-1">
        {report.results.map((r) => (
          <li key={r.url} className="flex gap-1.5">
            <span aria-hidden="true">{r.ok ? "✓" : "✕"}</span>
            <span className="min-w-0 break-words">
              <b>{L.kind[r.kind]}</b> {r.kind === "site" ? r.handle : `@${r.handle}`}
              {" - "}
              {r.ok
                ? [L.read, r.subscribers ? L.subscribers(r.subscribers) : ""]
                    .filter(Boolean)
                    .join(", ")
                : L.reason[r.reason ?? "error"]}
            </span>
          </li>
        ))}
      </ul>
      {!anyRead && <p className="mt-2">{L.noneRead}</p>}
      {anyRead && !report.summary && <p className="mt-2">{L.noSummary}</p>}
      {report.summary && (
        <div className="mt-2 space-y-1.5">
          {report.summary.topic && (
            <p>
              <b>{L.topic}:</b> {report.summary.topic}
            </p>
          )}
          {report.summary.tone && (
            <p>
              <b>{L.tone}:</b> {report.summary.tone}
            </p>
          )}
          {report.summary.audience && (
            <p>
              <b>{L.audience}:</b> {report.summary.audience}
            </p>
          )}
          {(["plus", "minus"] as const).map((kind) => {
            const pts = report.summary!.points.filter((p) => p.kind === kind);
            if (!pts.length) return null;
            return (
              <div key={kind}>
                <b>{kind === "plus" ? L.plus : L.minus}:</b>
                <ul className="mt-0.5 list-disc pl-5">
                  {pts.map((p) => (
                    <li key={p.text}>{p.text}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </BotBubble>
  );
}

function CopyButton({ text, t }: { text: string; t: CabinetDict }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-full px-2 text-[13px] font-semibold text-brand hover:underline"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? (
        <Check className="size-3.5" aria-hidden="true" />
      ) : (
        <Copy className="size-3.5" aria-hidden="true" />
      )}
      {done ? t.onboardingChat.results.copied : t.onboardingChat.results.copy}
    </button>
  );
}

/** Маленькая кнопка «Скопировать» только иконкой: главное действие у хука - «Создать видео». */
function CopyIconButton({ text, t }: { text: string; t: CabinetDict }) {
  const [done, setDone] = useState(false);
  const F = t.chatFlow;
  return (
    <button
      type="button"
      aria-label={done ? F.copied : F.copyText}
      title={done ? F.copied : F.copyText}
      className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? (
        <Check className="size-4" aria-hidden="true" />
      ) : (
        <Copy className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

export type ChatHook = { text: string; caption: string };

function HookVariant({
  item,
  t,
  onCreate,
  backing,
}: {
  item: ChatHook;
  t: CabinetDict;
  onCreate?: ((item: ChatHook, backingPath?: string) => void) | undefined;
  /** Экспресс: подложка, на которую ляжет этот хук. */
  backing?: { label: string; path: string } | undefined;
}) {
  const copyText = item.caption ? `${item.text}\n\n${item.caption}` : item.text;
  return (
    <li className="pl-0.5" data-testid="chat-hook">
      {backing && (
        <p
          className="mb-0.5 min-w-0 truncate text-[12px] font-semibold uppercase tracking-wide text-muted-foreground"
          data-testid="chat-hook-backing"
        >
          {backing.label}
        </p>
      )}
      <p className="font-medium">{item.text}</p>
      {item.caption ? (
        <div className="mt-1.5 rounded-xl bg-muted/60 p-2.5">
          <p className="whitespace-pre-line text-[13px] leading-snug text-muted-foreground">
            {item.caption}
          </p>
          {!onCreate && (
            <div className="-mx-1 mt-1 flex justify-end">
              <CopyButton text={item.caption} t={t} />
            </div>
          )}
        </div>
      ) : null}
      {onCreate && (
        <div className="mt-2 flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            className="h-10 rounded-full bg-foreground px-4 text-[14px] font-semibold text-background hover:bg-foreground/90"
            onClick={() => (backing ? onCreate(item, backing.path) : onCreate(item))}
          >
            <Clapperboard aria-hidden="true" />
            {t.chatFlow.createVideo}
          </Button>
          <CopyIconButton text={copyText} t={t} />
        </div>
      )}
    </li>
  );
}

function Results({
  results,
  t,
  assumptions,
  upsell,
  onOpenPlan,
  extend,
  onExtend,
  onCreate,
  tied,
}: {
  onCreate?: ((item: ChatHook, backingPath?: string) => void) | undefined;
  /** Экспресс: подложки, к которым по очереди привязаны хуки. */
  tied?: { label: string; path: string }[] | undefined;
  results: OnbResults;
  t: CabinetDict;
  assumptions: boolean;
  upsell?: boolean;
  onOpenPlan?: (() => void) | undefined;
  extend?: boolean;
  onExtend?: (() => void) | undefined;
}) {
  const R = t.onboardingChat.results;
  const hasPlaceholders = results.scripts.some((s) => /\{\{/.test(s.speech));
  return (
    <div className="space-y-3" data-testid="onboarding-results">
      {results.headlines.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-3.5">
          <h3 className="text-[15px] font-semibold">{R.headlines}</h3>
          <ol className="mt-2 list-decimal space-y-3 pl-5 text-[15px]">
            {results.headlines.map((h) => (
              <HookVariant key={h.text} item={h} t={t} onCreate={onCreate} />
            ))}
          </ol>
          <p className="mt-2 text-[13px] text-muted-foreground">{R.headlinesNote}</p>
        </section>
      )}
      {results.hooks.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-3.5">
          <h3 className="text-[15px] font-semibold">{R.hooks}</h3>
          <ol className="mt-2 list-decimal space-y-3 pl-5 text-[15px]">
            {results.hooks.map((h, i) => (
              <HookVariant
                key={h.text}
                item={h}
                t={t}
                onCreate={onCreate}
                backing={tied?.length ? tied[i % tied.length] : undefined}
              />
            ))}
          </ol>
        </section>
      )}
      {results.scripts.length > 0 && (
        <section className="space-y-3">
          <h3 className="px-1 text-[15px] font-semibold">{R.scripts}</h3>
          {hasPlaceholders && (
            <p className="px-1 text-[13px] text-muted-foreground">{R.placeholderNote}</p>
          )}
          {results.scripts.map((s, i) => (
            <article
              key={`${i}-${s.title}`}
              className="rounded-2xl border border-border bg-card p-3.5 text-[15px]"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="font-semibold">{s.title}</h4>
                <CopyButton text={`${s.hook}\n\n${s.speech}`} t={t} />
              </div>
              <p className="mt-1.5 font-semibold text-brand">«{s.hook}»</p>
              <div className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                {R.speech}
              </div>
              <p className="mt-0.5 whitespace-pre-line">
                <Placeholders text={s.speech} />
              </p>
              {s.shots.length > 0 && (
                <>
                  <div className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {R.shots}
                  </div>
                  <ol className="mt-0.5 list-decimal pl-5">
                    {s.shots.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ol>
                </>
              )}
              {s.onScreen && (
                <>
                  <div className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {R.onScreen}
                  </div>
                  <p className="mt-0.5">{s.onScreen}</p>
                </>
              )}
            </article>
          ))}
        </section>
      )}
      {results.checks.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-3.5 text-[15px]">
          <h3 className="font-semibold">{R.checks}</h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {results.checks.map((c) => (
              <li key={c}>
                <Placeholders text={c} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {assumptions && <p className="px-1 text-[13px] text-muted-foreground">{R.assumptions}</p>}
      {upsell && (
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[15px] leading-snug">{R.upsell}</p>
          {onOpenPlan && (
            <Button
              variant="hero"
              size="lg"
              className={cn(cabinetCtaClass, "mt-3 w-full sm:w-auto")}
              onClick={onOpenPlan}
            >
              {R.upsellButton}
            </Button>
          )}
        </div>
      )}
      {extend && onExtend && (
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <p className="text-[15px] leading-snug">{t.onboardingChat.q.extend}</p>
          <Button
            variant="hero"
            size="lg"
            className={cn(cabinetCtaClass, "mt-3 w-full sm:w-auto")}
            onClick={onExtend}
          >
            {R.extendButton}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Онбординг-чат: вопросы по одному, ответы чипами или текстом, правка любого ответа,
 * разбор ссылок, направление с подтверждением и готовые тексты. Ход хранится на сервере.
 */
export function OnboardingChat({
  variant,
  eyebrow,
  start,
  onDone,
  onClose,
  onOpenPlan,
  nav,
  backings,
  initialState,
  onReady,
  onCreateVideo,
  children,
  composerLead,
  composerBelow,
  composeRequest,
  onComposeConsumed,
  onOpenCalendarDay,
  afterHelp,
  composerPin,
}: OnboardingChatProps) {
  const t = useT();
  const theme = useOnbTheme();
  const [panel, setPanel] = useState<null | "bots" | "settings">(null);
  const closePanel = useCallback(() => setPanel(null), []);
  /** Первый показанный вопрос не печатаем: он уже был на экране до перезагрузки. */
  const firstQuestionRef = useRef<string | null>(null);
  const { lang } = useLang();
  const C = t.onboardingChat;
  const [state, setState] = useState<OnbState | null>(initialState ?? null);
  const [loadFailed, setLoadFailed] = useState(false);
  // Полоска «Подключить Telegram» появляется после первого ответа о себе - без перезагрузки.
  useEffect(() => {
    if (state) setChatAnswered(chatHasAnswer(state));
  }, [state]);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState<null | { label: string; echo?: string }>(null);
  /** Сообщение, отправленное, пока я печатаю: уходит сразу после ответа (1.166). */
  const [queued, setQueued] = useState<null | {
    value: string;
    meta?: { section?: HelpSection; context?: HelpContext };
  }>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [pickNiche, setPickNiche] = useState<NicheId | null>(null);
  const [other, setOther] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const [composerH, setComposerH] = useState(0);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const pinnedToBottom = useRef(true);
  const scrollingSelf = useRef(false);
  const lastScrollTop = useRef(0);
  const [away, setAway] = useState(false);
  const autoRef = useRef<string>("");
  const doneRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [helpTurns, setHelpTurns] = useState<ChatHelpTurn[]>([]);
  const sendRef = useRef<
    (value?: string, meta?: { section?: HelpSection; context?: HelpContext }) => void
  >(() => {});
  // Я ответил - отправляем то, что человек написал, пока я печатал. Порядок в ленте - как он писал.
  useEffect(() => {
    if (busy || !queued) return;
    const next = queued;
    setQueued(null);
    sendRef.current(next.value, next.meta);
  }, [busy, queued]);

  const act = useCallback(
    async (action: Action, label: string, echo?: string): Promise<OnbState | null> => {
      setBusy({ label, ...(echo ? { echo } : {}) });
      setError(null);
      try {
        const res = await onboardingChatAct({ data: { action, lang } });
        if (res.ok) {
          setState(res.state);
          return res.state;
        }
        if (res.state) setState(res.state);
        setError(res.error);
        return null;
      } catch {
        setError(
          lang === "en"
            ? "Something went wrong. Try again."
            : "Что-то пошло не так. Попробуй ещё раз.",
        );
        return null;
      } finally {
        setBusy(null);
      }
    },
    [lang],
  );

  // После трёх готовых роликов бесплатному - один раз предложение полной распаковки с подпиской.
  const upsellReelsAsked = useRef(false);
  const markUpsellReels = useCallback(() => {
    if (upsellReelsAsked.current) return;
    upsellReelsAsked.current = true;
    const at = new Date().toISOString();
    setState((s) => (s && !s.upsellReelsAt ? { ...s, upsellReelsAt: at } : s));
    void onboardingChatAct({ data: { action: { type: "upsell_reels_shown" }, lang } })
      .then((res) => {
        const saved = res.ok ? res.state.upsellReelsAt : undefined;
        if (saved) setState((s) => (s ? { ...s, upsellReelsAt: saved } : s));
      })
      .catch(() => undefined);
  }, [lang]);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const res = await getOnboardingChat();
      if (!res.ok) {
        setLoadFailed(true);
        return;
      }
      // Сохранённый разговор с помощником: встаёт в ленту по времени, отправленное сейчас не теряем.
      const now = Date.now();
      // Ответ ещё пишется на сервере (перезагрузили посреди ответа) - крутим точки и дожидаемся.
      const saved: ChatHelpTurn[] = (res.available ? (res.helpTurns ?? []) : []).map((t) =>
        !t.answer && now - t.at < HELP_TURN_PENDING_MS ? { ...t, pending: true } : t,
      );
      if (saved.length)
        setHelpTurns((cur) =>
          [...saved, ...cur.filter((t) => !saved.some((x) => x.id === t.id))].sort(
            (a, b) => a.at - b.at,
          ),
        );
      if (!res.available) {
        setUnavailable(true);
        setState({ ...ONB_START });
        return;
      }
      // «Пройти онбординг заново» всегда начинает с первого вопроса: и после «Готово»,
      // и если человек дошёл до результатов, но «Готово» не нажал.
      if (start === "fresh" && (res.state.completedAt || onbHistory(res.state).length > 0)) {
        setState(res.state);
        await act({ type: "restart" }, C.typing);
        return;
      }
      if (start === "refine" && res.state.direction?.confirmed && res.state.step !== "refine") {
        setState(res.state);
        if (res.state.tier === "paid" && !res.state.full) {
          await act({ type: "extend" }, C.q.extend);
          return;
        }
        await act({ type: "reopen_refine" }, C.typing);
        return;
      }
      if (
        res.state.tier === "paid" &&
        !res.state.full &&
        res.state.completedAt &&
        res.state.direction
      ) {
        setState(res.state);
        return;
      }
      setState(res.state);
    } catch {
      setLoadFailed(true);
    }
  }, [act, start, C.typing, C.q.extend]);

  useEffect(() => {
    if (initialState) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Есть ход без ответа: раз в 3 секунды спрашиваем сервер, он сам допишет ответ.
  const hasPending = helpTurns.some((t) => t.pending);
  useEffect(() => {
    if (!hasPending) return;
    const id = window.setInterval(() => {
      void Promise.resolve()
        .then(() => getChatHelpTurns())
        .then((res) => {
          const server = res?.helpTurns ?? [];
          const now = Date.now();
          setHelpTurns((cur) =>
            cur.map((t) => {
              if (!t.pending) return t;
              const got = server.find((x) => x.id === t.id);
              if (got?.answer) return { ...t, answer: got.answer, pending: false };
              return now - t.at > HELP_TURN_PENDING_MS ? { ...t, pending: false } : t;
            }),
          );
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(id);
  }, [hasPending]);

  const readyRef = useRef(false);
  useEffect(() => {
    if (readyRef.current || (!state && !loadFailed)) return;
    readyRef.current = true;
    onReady?.();
  }, [state, loadFailed, onReady]);

  // Автоматические ходы: определить направление, подготовить тексты.
  useEffect(() => {
    if (!state || busy || error || initialState) return;
    if (
      variant !== "tab" &&
      state.step === "direction" &&
      !state.direction &&
      autoRef.current !== "detect"
    ) {
      autoRef.current = "detect";
      void act({ type: "detect" }, C.q.directionThinking);
    } else if (
      state.step === "results" &&
      state.direction?.confirmed &&
      !state.results &&
      autoRef.current !== "generate"
    ) {
      autoRef.current = "generate";
      void act({ type: "generate" }, state.tier === "free" ? C.q.generatingFree : C.q.generating);
    } else if (state.step !== "direction" && state.step !== "results") {
      autoRef.current = "";
    }
  }, [
    state,
    busy,
    error,
    act,
    C.q.directionThinking,
    C.q.generating,
    C.q.generatingFree,
    initialState,
  ]);

  /**
   * Что прокручивает ленту: сам блок ленты (компьютер) или документ (телефон, 1.104 -
   * чат как обычная страница, чтобы Safari сам держал поле над клавиатурой).
   */
  const scrollBox = (): HTMLElement | null => {
    const el = scrollerRef.current;
    if (!el) return null;
    if (typeof window !== "undefined" && getComputedStyle(el).overflowY === "visible") {
      return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
    }
    return el;
  };

  const scrollToBottom = (smooth = false) => {
    const el = scrollBox();
    if (!el) return;
    scrollingSelf.current = true;
    pinnedToBottom.current = true;
    if (typeof el.scrollTo === "function")
      el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    else el.scrollTop = el.scrollHeight;
    lastScrollTop.current = el.scrollHeight;
    setAway(false);
    window.setTimeout(
      () => {
        scrollingSelf.current = false;
      },
      smooth ? 320 : 50,
    );
  };

  const onFeedScroll = () => {
    const el = scrollBox();
    if (!el || scrollingSelf.current) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = gap < 120;
    if (atBottom) {
      pinnedToBottom.current = true;
      setAway(false);
    } else if (el.scrollTop < lastScrollTop.current - 2) {
      // Только жест человека вверх снимает «прилипание». Рост ленты сверху не должен.
      pinnedToBottom.current = false;
      setAway(true);
    }
    lastScrollTop.current = el.scrollTop;
  };
  const onFeedScrollRef = useRef(onFeedScroll);
  onFeedScrollRef.current = onFeedScroll;

  // На телефоне ленту прокручивает документ: слушаем и прокрутку окна.
  useEffect(() => {
    if (variant !== "tab") return;
    const h = () => {
      if (scrollBox() !== scrollerRef.current) onFeedScrollRef.current();
    };
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, [variant]);

  useEffect(() => {
    if (variant !== "tab") {
      endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
      return;
    }
    const el = scrollerRef.current;
    if (!el) return;
    const maybe = () => {
      if (pinnedToBottom.current) scrollToBottom(false);
    };
    const mo = new MutationObserver(maybe);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(maybe);
    ro?.observe(el);
    maybe();
    return () => {
      mo.disconnect();
      ro?.disconnect();
    };
    // список сообщений и роликов меняется в children - следим за DOM, не за конкретным шагом
  }, [variant, state?.step, busy, state?.results, error]);

  const finish = (s: OnbState) => {
    if (doneRef.current && variant !== "tab") return;
    doneRef.current = true;
    const b = onbBrief(s);
    onDone({
      niche: s.direction?.niche ?? "",
      nicheSubtype: s.direction?.subtype ?? "",
      about: b.about,
      product: b.product,
      audience: b.audience,
      tone: b.tone,
      notes: b.notes,
    });
  };

  // Экспресс: загружено три подложки - сразу к хукам (меньше - человек сам жмёт «Показать хуки»).
  const backingsAuto = useRef(false);
  useEffect(() => {
    if (!state || busy || state.step !== "backings" || backingsAuto.current) return;
    if ((backings?.items.length ?? 0) < ONB_BACKINGS_MAX) return;
    if (backings?.uploads?.some((u) => u.status === "uploading")) return;
    backingsAuto.current = true;
    void act({ type: "backings_done" }, t.onboardingChat.q.hooksPicking);
  }, [state, busy, backings?.items.length, backings?.uploads]);

  // Новая карточка загрузки или «подбираю хуки» - сразу показываем внизу ленты.
  const uploadsCount = backings?.uploads?.length ?? 0;
  const generatingLabel = busy && !busy.echo ? busy.label : "";
  useEffect(() => {
    if (!uploadsCount && !generatingLabel) return;
    if (variant === "tab") scrollToBottom(true);
    else endRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadsCount, generatingLabel]);
  // Во вкладке «Чат» кнопки «Готово» нет: когда хуки готовы, сохраняем результат сами.
  useEffect(() => {
    if (
      variant !== "tab" ||
      !state ||
      busy ||
      !state.results ||
      !state.direction?.confirmed ||
      state.step !== "results" ||
      state.completedAt
    )
      return;
    void act({ type: "complete" }, C.typing).then((next) => {
      if (next?.completedAt) finish(next);
    });
  }, [variant, state, busy, act, C.typing]);

  useEffect(() => {
    if (!composeRequest || !state) return;
    const req = composeRequest;
    onComposeConsumed?.();
    if (req.autoSend && req.text.trim()) {
      sendRef.current(req.text, {
        ...(req.section ? { section: req.section } : {}),
        ...(req.context ? { context: req.context } : {}),
      });
    } else {
      if (req.text) setText(req.text);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [composeRequest, state, onComposeConsumed]);

  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const apply = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setComposerH(h);
    };
    apply();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [variant, afterHelp, composerPin, away, composerLead, composerBelow, state, loadFailed]);

  // Пока человек не написал ни одного сообщения, поле стоит по центру экрана; с первым сообщением
  // оно уезжает вниз - плавно (FLIP: запоминаем место поля и возвращаем его transform-ом).
  const emptyRef = useRef(false);
  const wasEmptyRef = useRef<boolean | null>(null);
  const composerTopRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    const empty = emptyRef.current;
    const was = wasEmptyRef.current;
    const prevTop = composerTopRef.current;
    wasEmptyRef.current = empty;
    const top = el.getBoundingClientRect().top;
    composerTopRef.current = top;
    if (variant !== "tab" || was !== true || empty || prevTop === null) return;
    const dy = prevTop - top;
    if (Math.abs(dy) < 4) return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    void el.offsetHeight;
    el.style.transition = "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)";
    el.style.transform = "";
    const done = () => {
      el.style.transition = "";
    };
    el.addEventListener("transitionend", done, { once: true });
    const timer = window.setTimeout(done, 600);
    return () => window.clearTimeout(timer);
  });

  // Поле растёт вместе с текстом, но не выше 160px.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, state]);

  if (loadFailed) {
    return (
      <div
        className={cn(
          "rounded-lg border border-border bg-card p-5",
          variant === "tab" && "mx-4 mt-6 sm:mx-auto sm:max-w-[640px]",
        )}
        role="alert"
      >
        <p className="font-semibold">{C.loadError}</p>
        <Button variant="outline" size="lg" className="mt-4" onClick={() => void load()}>
          {C.retry}
        </Button>
      </div>
    );
  }
  if (!state) {
    return (
      <div
        className={cn(
          "flex items-center gap-3 py-16 text-muted-foreground",
          variant === "tab" && "mx-auto max-w-[640px] px-4",
        )}
        role="status"
      >
        <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> {C.typing}
      </div>
    );
  }

  const step = state.step;
  const history = onbHistory(state);
  const progress = Math.round(onbProgress(state) * 100);
  const back = prevStep(state);
  const branch: NicheId = guessDirection(
    `${state.answers.who ?? ""} ${state.answers.what ?? ""}`,
  ).niche;
  const textStep = (
    ["who", "what", "whom", "goal", "combined", "topics", "focus"] as const
  ).includes(step as OnbTextStep)
    ? (step as OnbTextStep)
    : null;
  // На итогах поле тоже есть: написанное уходит как уточнение, тексты переписываются.
  const resultsInput =
    step === "results" && Boolean(state.results) && Boolean(state.direction?.confirmed);
  const disabled = Boolean(busy) || unavailable;

  const question = (s: OnbStep): string => {
    switch (s) {
      case "direction":
        if (!state.direction) return variant === "tab" ? C.q.directionAsk : C.q.directionThinking;
        if (variant === "tab" && !state.direction.confirmed && state.direction.source !== "user")
          return C.q.directionAsk;
        return state.direction.source === "user"
          ? C.q.directionManual(chatDirectionLabel(t, state.direction))
          : C.q.direction(chatDirectionLabel(t, state.direction));
      case "direction_pick":
        return variant === "tab" ? C.q.directionAsk : C.q.directionPick;
      case "refine":
        return verdictText();
      case "backings":
        return C.q.backings(state.direction?.label ?? "");
      case "results":
        if (!state.results) return C.q.generating;
        if (state.tier === "free" && state.backingsAt) return C.q.resultsBackings;
        // Перед хуками - понятное направление словами человека, если оно определено.
        return state.direction?.label ? C.q.resultsDirection(state.direction.label) : C.q.results;
      default:
        return C.q[s];
    }
  };

  const verdictText = (): string => {
    const v = onbVerdict(state);
    const V = C.verdict;
    const d = state.direction;
    return [
      C.q.refine,
      `${V.who}: ${v.who || V.unknown}`,
      `${V.what}: ${v.what || V.unknown}`,
      `${V.whom}: ${v.whom || V.unknown}`,
      `${V.goal}: ${v.goal || V.unknown}`,
      `${V.direction}: ${d ? chatDirectionLabel(t, d) : V.unknown}`,
      "",
      C.q.refineAsk,
    ].join("\n");
  };

  const answerOf = (s: OnbStep): string => {
    if (state.skipped.includes(s)) return C.skipped;
    switch (s) {
      case "links":
        return state.links.length
          ? state.links
              .map((l) => l.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))
              .join("\n")
          : C.links.none;
      case "tone":
        return state.answers.tone ? C.toneAnswer[state.answers.tone] : "";
      case "direction":
        return state.direction?.source === "user" ? C.chips.no : C.chips.yes;
      case "direction_pick":
        return state.direction ? chatDirectionLabel(t, state.direction) : "";
      case "refine":
        return state.refineDone ? C.chips.allRight : "";
      case "results":
        return "";
      default:
        return state.answers[s as OnbTextStep] ?? "";
    }
  };

  // Ходы помощника, отправленные раньше ответа на шаг, показываем перед этим ответом (1.166).
  const { before: turnsBefore, rest: laterTurns } = placeTurnsBeforeAnswers(
    helpTurns,
    history.flatMap((s) => {
      const at = state.answeredAt?.[s as OnbTextStep];
      return at && answerOf(s) ? [{ key: s as string, at: Date.parse(at) }] : [];
    }),
  );

  // Ни ответа человека, ни вопроса в работе, ни разговора с помощником: чат ещё не начался.
  const chatEmpty =
    variant === "tab" &&
    !busy?.echo &&
    helpTurns.length === 0 &&
    !state.completedAt &&
    history.every((s) => !answerOf(s));
  emptyRef.current = chatEmpty;

  const sendAsHooks = (v: string, restore: (s: OnbState | null) => void) => {
    if (resultsInput && state.tier === "free") {
      void act(
        { type: "answer", step: "focus", text: v.slice(0, ONB_ANSWER_MAX) },
        C.q.generatingFree,
        v,
      ).then(restore);
      return;
    }
    if (step === "refine" || resultsInput) {
      void act({ type: "refine", text: v.slice(0, ONB_REFINE_MAX) }, C.q.refining, v).then(restore);
      return;
    }
  };

  const send = (value?: string, meta?: { section?: HelpSection; context?: HelpContext }) => {
    const v = (value ?? text).trim();
    if (!v) return;
    // Пока я печатаю, новое сообщение не теряем и не обгоняем: ставим в очередь, отправим после ответа.
    if (busy && !unavailable && value === undefined) {
      if (queued) return;
      setText("");
      setQueued({ value: v, ...(meta ? { meta } : {}) });
      return;
    }
    if (disabled) return;
    setText("");
    const restore = (_s: OnbState | null) => {
      // Поле очищаем в момент отправки и не возвращаем текст, даже если запрос не прошёл.
    };
    const submitAnswer = () => {
      if (step === "links") {
        void act({ type: "links", text: v }, C.typing, v).then(restore);
        return;
      }
      if (step === "tone") {
        const tone = /^(на ты|на «ты»|на "ты"|ты|ty|informal)$/i.test(v)
          ? "ty"
          : /^(на вы|на «вы»|на "вы"|вы|vy|formal)$/i.test(v)
            ? "vy"
            : /вы/i.test(v)
              ? "vy"
              : "ty";
        void act({ type: "tone", tone }, C.typing, v).then(restore);
        return;
      }
      if (step === "direction" || step === "direction_pick") {
        autoRef.current = "";
        const yes = /^(да|ок|хорошо|верно|подтверждаю|ага|yes|ok|y)$/i.test(v);
        const no = /^(нет|не то|другое|изменить|no)$/i.test(v);
        if (step === "direction" && state.direction?.confirmed && yes) {
          void act({ type: "confirm" }, C.typing, v).then(restore);
          return;
        }
        if (variant !== "tab" && step === "direction" && state.direction && yes) {
          void act({ type: "confirm" }, C.typing, v).then(restore);
          return;
        }
        if (variant !== "tab" && step === "direction" && state.direction && no) {
          void act({ type: "change" }, C.typing, v).then(restore);
          return;
        }
        const g = guessDirection(v);
        const knownMatch =
          Boolean(g.subtype) &&
          v.trim().length <= 24 &&
          (g.niche === "realty" || g.niche === "mlm");
        const niche = knownMatch ? g.niche : "blog";
        const subtype = knownMatch ? g.subtype : v.slice(0, NICHE_SUBTYPE_MAX);
        void act({ type: "pick", niche, subtype }, C.typing, v).then(restore);
        return;
      }
      if (step === "refine" && /^(всё верно|все верно|верно|ок|хорошо|да)$/i.test(v)) {
        void act({ type: "refine_ok" }, C.typing, v).then(restore);
        return;
      }
      // После итогов сюда не попадаем: такие сообщения идут в ленту внизу (помощник или «переписать хуки»).
      if (step === "refine") {
        sendAsHooks(v, restore);
        return;
      }
      if (!textStep) return;
      // Плашка Telegram - сразу после отправки первого ответа, не дожидаясь хуков.
      setChatAnswered(true);
      void act(
        { type: "answer", step: textStep, text: v.slice(0, ONB_ANSWER_MAX) },
        C.typing,
        v,
      ).then(restore);
    };

    const helpSection = meta?.section && isHelpSection(meta.section) ? meta.section : undefined;
    const notAnAnswer = isOffTopicStepMessage(v);
    // После итогов любое сообщение - обычный разговор внизу ленты, шаг «Уточнить» сам не открывается.
    const afterResults = resultsInput;
    const shouldHelp =
      Boolean(helpSection && helpSection !== "chat") || notAnAnswer || afterResults;
    // На шаге онбординга после ответа не по теме снова задаём вопрос шага.
    const followUp =
      notAnAnswer && !afterResults ? (step === "refine" ? C.q.refineAsk : question(step)) : "";
    if (shouldHelp) {
      pinnedToBottom.current = true;
      scrollToBottom(false);
      const turnId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const at = Date.now();
      const base: ChatHelpTurn = {
        id: turnId,
        at,
        user: v,
        ...(helpSection ? { section: helpSection } : {}),
      };
      const pendingTurn: ChatHelpTurn = { ...base, pending: true };
      // Каждое сообщение и ответ сохраняем на сервере, чтобы после перезагрузки лента была та же.
      const persist = (turn: ChatHelpTurn) => {
        try {
          void Promise.resolve(saveChatHelpTurn({ data: { turn } })).catch(() => {});
        } catch {
          // сохранение не должно ломать ответ в ленте
        }
      };
      const answerWith = (answer: HelpAnswer) => {
        const finished: HelpAnswer =
          followUp && answer.kind === "text" && !answer.text.includes(followUp)
            ? { kind: "text", text: `${answer.text}\n\n${followUp}` }
            : answer;
        setHelpTurns((cur) =>
          cur.map((turn) => (turn.id === turnId ? { ...base, answer: finished } : turn)),
        );
        persist({ ...base, answer: finished });
      };
      setHelpTurns((cur) => [...cur, pendingTurn]);
      // Разговор, вопрос и сообщение после итогов точно останутся в ленте - сохраняем сразу, до ответа.
      const keep = notAnAnswer || afterResults;
      if (keep) persist(base);
      setBusy({ label: C.typing });
      setError(null);
      void (async () => {
        try {
          const ctx = {
            section: (helpSection ?? "chat") as HelpSection,
            ...(meta?.context ?? {}),
          };
          const res = await askCabinetHelp({
            data: {
              question: v.slice(0, 500),
              context: ctx,
              turn: { id: turnId, at, keep, ...(helpSection ? { section: helpSection } : {}) },
            },
          });
          if (!res.ok) {
            answerWith({ kind: "text", text: C.casualReply });
            return;
          }
          if (res.intent === "hooks" && !notAnAnswer && afterResults) {
            // Переписать хуки: итоги обновляются, а просьба и ответ остаются внизу ленты.
            try {
              const r = await onboardingChatAct({
                data: {
                  action: {
                    type: "rewrite",
                    text: v.slice(0, ONB_REFINE_MAX),
                    turn: { id: turnId, at, ...(helpSection ? { section: helpSection } : {}) },
                  },
                  lang,
                },
              });
              if (r.ok) {
                setState(r.state);
                answerWith({
                  kind: "text",
                  text: r.reply ?? rewriteReplyText(r.state.results, lang),
                });
              } else {
                if (r.state) setState(r.state);
                answerWith({ kind: "text", text: r.error });
              }
            } catch {
              answerWith({ kind: "text", text: rewriteReplyText(null, lang) });
            }
            return;
          }
          if (res.intent === "hooks" && !notAnAnswer) {
            setHelpTurns((cur) => cur.filter((turn) => turn.id !== turnId));
            setBusy(null);
            submitAnswer();
            return;
          }
          const answer =
            res.intent === "hooks" && notAnAnswer
              ? { kind: "text" as const, text: C.casualReply }
              : res.answer;
          answerWith(answer);
        } catch {
          answerWith({ kind: "text", text: C.casualReply });
        } finally {
          setBusy(null);
        }
      })();
      return;
    }
    pinnedToBottom.current = true;
    scrollToBottom(false);
    submitAnswer();
  };
  sendRef.current = send;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const chipsFor = (s: OnbStep): string[] => {
    switch (s) {
      case "who":
        return variant === "tab" ? [] : C.chips.who;
      case "focus":
        return variant === "tab" ? [] : C.chips.focus;
      case "what":
        return C.chips.what[branch];
      case "whom":
        return C.chips.whom[branch];
      case "goal":
        return C.chips.goal;
      default:
        return [];
    }
  };

  const goto = (s: OnbStep) => {
    setPickNiche(null);
    setText("");
    void act({ type: "goto", step: s }, C.typing);
  };

  const pickedNiche = pickNiche ? NICHES.find((n) => n.id === pickNiche)! : null;

  // В экспрессе вступление само просит написать, чем занимаешься: отдельного вопроса нет.
  const leadAsks = (s: OnbStep) => state.tier === "free" && s === "focus";
  const currentQuestion = question(step);
  const backingCount = backings?.items.length ?? 0;
  const uploads = backings?.uploads ?? [];
  const uploading = (() => {
    const cur = uploads.find((u) => u.status === "uploading");
    if (!cur) return null;
    const batch = uploads.filter((u) => u.batch === cur.batch);
    return { index: batch.indexOf(cur) + 1, total: batch.length };
  })();
  const questionKey = `${step}|${currentQuestion}`;
  if (firstQuestionRef.current === null) firstQuestionRef.current = questionKey;
  const animateQuestion = firstQuestionRef.current !== questionKey;
  const directionLabel = state.direction
    ? directionPhrase(t, state.direction.niche, state.direction.subtype)
    : "";
  const S = t.onboardingShell;
  const iconBtn = cn(
    "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted",
    sheetCloseFocusClass,
  );

  const column = (
    <section
      style={composerH ? ({ "--onb-composer-h": `${composerH}px` } as CSSProperties) : undefined}
      className={cn(
        "onb-chat mx-auto flex w-full max-w-[640px] flex-col",
        variant === "overlay"
          ? "min-h-[var(--vvh,100dvh)] px-4 pb-3 [box-shadow:0_0_0_100vmax_var(--background)]"
          : variant === "tab"
            ? // Чат занимает высоту окна: лента сообщений прокручивается, поле ввода всегда внизу и ничего не перекрывает.
              "h-full min-h-0 overflow-hidden px-4 sm:px-5"
            : "min-h-[70dvh] rounded-3xl border border-border px-4 pb-3 sm:px-5",
      )}
      data-onb-theme={theme.theme}
      data-variant={variant}
      data-empty={chatEmpty ? "true" : undefined}
      aria-label={C.title}
      data-onboarding-step={step}
    >
      {variant !== "tab" && (
        <header
          className={cn(
            "-mx-4 px-2 pb-2 sm:-mx-5 sm:px-3",
            variant === "overlay"
              ? "sticky top-0 z-20 bg-background/95 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur"
              : "rounded-t-3xl pt-2",
          )}
        >
          <div className="grid grid-cols-[40px_1fr_40px] items-center gap-2">
            <button
              type="button"
              onClick={() => setPanel("bots")}
              aria-label={S.menu}
              aria-haspopup="dialog"
              className={iconBtn}
            >
              <Menu className="size-5" aria-hidden="true" />
            </button>
            <div className="min-w-0 text-center leading-tight">
              {eyebrow && (
                <div className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {eyebrow}
                </div>
              )}
              <h2 className="truncate text-[16px] font-semibold">{C.title}</h2>
            </div>
            {onClose ? (
              <button type="button" onClick={onClose} aria-label={C.close} className={iconBtn}>
                <X className="size-5" aria-hidden="true" />
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
          </div>
          <div className="mt-2 flex items-center gap-3 px-2">
            <div
              className="h-1 flex-1 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label={C.progress(progress)}
            >
              <div
                className="h-full rounded-full bg-foreground transition-[width] duration-300"
                style={{ width: `${Math.max(4, progress)}%` }}
              />
            </div>
            <span className="shrink-0 text-[12px] text-muted-foreground">
              {C.progress(progress)}
            </span>
          </div>
          {back && !state.completedAt && (
            <button
              type="button"
              onClick={() => goto(back)}
              disabled={disabled}
              className="ml-2 mt-1 inline-flex min-h-[32px] cursor-pointer items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              {C.back}
            </button>
          )}
        </header>
      )}

      <div
        ref={variant === "tab" ? scrollerRef : undefined}
        data-testid={variant === "tab" ? "onb-scroller" : undefined}
        onScroll={variant === "tab" ? onFeedScroll : undefined}
        className={cn(
          "mt-3 space-y-4",
          // Чат ещё не начался: вступление и пустой ряд под полем делят остаток поровну - поле по центру;
          // длинное вступление не сжимается (min-content), тогда поле просто ниже.
          chatEmpty ? "flex min-h-min flex-[1_1_0px] flex-col [&>:first-child]:mt-auto" : "flex-1",
          variant === "tab" && "overflow-y-auto overscroll-contain",
          // В пустом чате вступление не сжимается (min-h-min выше) - иначе его верх уходит под шапку.
          variant === "tab" && !chatEmpty && "min-h-0",
        )}
        aria-live="polite"
      >
        {/* Бесплатному вступление «сделаю экспресс-распаковку» остаётся первым сообщением и после ответа. */}
        {(history.length === 0 || state.tier === "free") && (
          <BotBubble>{state.tier === "free" ? C.leadFree : C.lead}</BotBubble>
        )}
        {history.map((s) => (
          <div key={s} className="space-y-2">
            {!leadAsks(s) && <BotBubble>{question(s)}</BotBubble>}
            {/* Разговор с помощником до ответа на этот шаг - перед ответом, по времени отправки. */}
            {answerOf(s) &&
              turnsBefore.get(s)?.map((turn) => (
                <HelpTurnView
                  key={turn.id}
                  turn={turn}
                  editLabel={C.edit}
                  typingLabel={busy?.label ?? C.typing}
                  lang={lang === "en" ? "en" : "ru"}
                  sectionChip={t.chatFlow.sectionChip}
                  onOpenCalendarDay={onOpenCalendarDay}
                  onOpenSection={nav?.onOpenSection}
                />
              ))}
            {answerOf(s) && (
              <UserBubble
                editLabel={C.edit}
                onEdit={disabled || s === "results" ? undefined : () => goto(s)}
              >
                {answerOf(s)}
              </UserBubble>
            )}
            {s === "links" && state.linkReport && <LinkReport report={state.linkReport} t={t} />}
          </div>
        ))}

        {/* «Уточнить»: прошлые уточнения этого круга */}
        {step === "refine" &&
          state.refinements.map((r, i) => (
            <div key={`${i}-${r}`} className="space-y-2">
              <UserBubble editLabel={C.edit}>{r}</UserBubble>
              <BotBubble>{C.q.refineUpdated}</BotBubble>
            </div>
          ))}
        {/* Текущий вопрос */}
        {!(step === "direction" && !state.direction && busy) &&
          !(step === "results" && !state.results && busy) &&
          !leadAsks(step) && (
            <BotBubble>
              <Typewriter key={questionKey} text={currentQuestion} animate={animateQuestion} />
            </BotBubble>
          )}
        {error && (
          <div className="flex justify-start" role="alert">
            <div
              className={cn(
                bubbleBase,
                "rounded-bl-md border border-destructive/50 bg-card text-foreground",
              )}
            >
              {error}
              {(step === "results" || step === "direction" || step === "backings") && (
                <div className="mt-2">
                  <Chip
                    onClick={() => {
                      autoRef.current = "";
                      setError(null);
                      if (step === "backings") void act({ type: "backings_done" }, C.q.hooksPicking);
                    }}
                  >
                    <RotateCcw className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
                    {C.retry}
                  </Chip>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Ответы чипами */}
        {!busy && textStep && (
          <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={question(step)}>
            {chipsFor(step).map((c) => (
              <Chip key={c} onClick={() => send(c)} disabled={disabled}>
                {c}
              </Chip>
            ))}
            {step !== "focus" && (
              <Chip
                muted
                onClick={() => void act({ type: "skip", step }, C.typing, C.skipped)}
                disabled={disabled}
              >
                {C.skip}
              </Chip>
            )}
          </div>
        )}
        {step === "backings" && backings && uploads.length > 0 && (
          <div className="space-y-2" data-testid="onb-uploads">
            {uploads.map((u) => (
              <UploadCard
                key={u.id}
                item={u}
                onRetry={backings.onRetry}
                labels={{
                  uploading: C.q.backingStatusUploading,
                  done: C.q.backingStatusDone,
                  retry: C.q.backingRetry,
                }}
              />
            ))}
          </div>
        )}
        {(!busy || !busy.echo) && step === "backings" && backings && (
          <div className="space-y-2 pt-1" data-testid="onb-backings">
            {backingCount > 0 && !uploading && (
              <p className="text-[14px] text-muted-foreground" data-testid="onb-backings-count">
                {C.q.backingsCount(backingCount)}
              </p>
            )}
            <div className="flex flex-wrap gap-2" role="group" aria-label={C.q.backingsUpload}>
              {(backingCount < ONB_BACKINGS_MAX || uploading) &&
                (backings.onFiles ? (
                  <UploadChip
                    accept={backings.accept ?? "video/*"}
                    disabled={disabled || Boolean(uploading)}
                    onFiles={backings.onFiles}
                  >
                    {uploading ? (
                      <>
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        {C.q.backingsUploading(uploading.index, uploading.total)}
                      </>
                    ) : backingCount ? (
                      C.q.backingsMore
                    ) : (
                      C.q.backingsUpload
                    )}
                  </UploadChip>
                ) : (
                  <Chip onClick={backings.onUpload} disabled={disabled}>
                    {backingCount ? C.q.backingsMore : C.q.backingsUpload}
                  </Chip>
                ))}
              {backingCount > 0 && (
                <Chip
                  onClick={() => void act({ type: "backings_done" }, C.q.hooksPicking)}
                  disabled={disabled || Boolean(uploading)}
                >
                  {busy ? C.q.hooksPickingShort : C.q.backingsContinue}
                </Chip>
              )}
            </div>
          </div>
        )}
        {!busy && step === "links" && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Chip
              muted
              onClick={() => void act({ type: "skip", step: "links" }, C.typing, C.links.none)}
              disabled={disabled}
            >
              {C.chips.noLinks}
            </Chip>
          </div>
        )}
        {!busy && step === "refine" && (
          <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={C.chips.allRight}>
            <Chip
              onClick={() => void act({ type: "refine_ok" }, C.typing, C.chips.allRight)}
              disabled={disabled}
            >
              <Check className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
              {C.chips.allRight}
            </Chip>
            {state.results && state.refinements.length > 0 && (
              <span className="self-center text-[13px] text-muted-foreground">
                {C.q.refineUpdatedTexts}
              </span>
            )}
          </div>
        )}
        {!busy && step === "tone" && (
          <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={C.q.tone}>
            <Chip onClick={() => void act({ type: "tone", tone: "ty" }, C.typing, C.toneAnswer.ty)}>
              {C.chips.ty}
            </Chip>
            <Chip onClick={() => void act({ type: "tone", tone: "vy" }, C.typing, C.toneAnswer.vy)}>
              {C.chips.vy}
            </Chip>
          </div>
        )}
        {!busy && variant !== "tab" && step === "direction" && state.direction && (
          <div className="flex flex-wrap gap-2 pt-1" role="group">
            <Chip onClick={() => void act({ type: "confirm" }, C.typing, C.chips.yes)}>
              {C.chips.yes}
            </Chip>
            <Chip muted onClick={() => void act({ type: "change" }, C.typing, C.chips.no)}>
              {C.chips.no}
            </Chip>
          </div>
        )}
        {!busy && step === "direction_pick" && variant !== "tab" && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-2" role="group" aria-label={C.q.directionPick}>
              {NICHES.map((n) => (
                <Chip
                  key={n.id}
                  muted={pickNiche !== null && pickNiche !== n.id}
                  onClick={() => {
                    setOther("");
                    if (!n.subtypes.length && !n.allowCustom) {
                      void act(
                        { type: "pick", niche: n.id, subtype: "" },
                        C.typing,
                        t.niches[n.id].label,
                      );
                      return;
                    }
                    setPickNiche(n.id);
                  }}
                >
                  {t.niches[n.id].label}
                </Chip>
              ))}
            </div>
            {pickedNiche && (
              <>
                <BotBubble>{C.q.subtypePick}</BotBubble>
                <div className="flex flex-wrap gap-2" role="group" aria-label={C.q.subtypePick}>
                  {pickedNiche.subtypes.map((s) => (
                    <Chip
                      key={s.id}
                      onClick={() =>
                        void act(
                          { type: "pick", niche: pickedNiche.id, subtype: s.id },
                          C.typing,
                          directionPhrase(t, pickedNiche.id, s.id),
                        )
                      }
                    >
                      {t.nicheSubtypes[s.id] ?? s.id}
                    </Chip>
                  ))}
                  <Chip
                    muted
                    onClick={() =>
                      void act(
                        { type: "pick", niche: pickedNiche.id, subtype: "" },
                        C.typing,
                        t.niches[pickedNiche.id].label,
                      )
                    }
                  >
                    {C.q.subtypeAny}
                  </Chip>
                </div>
                {pickedNiche.allowCustom && (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = other.trim().slice(0, NICHE_SUBTYPE_MAX);
                      if (v)
                        void act(
                          { type: "pick", niche: pickedNiche.id, subtype: v },
                          C.typing,
                          directionPhrase(t, pickedNiche.id, v),
                        );
                    }}
                  >
                    <input
                      value={other}
                      maxLength={NICHE_SUBTYPE_MAX}
                      onChange={(e) => setOther(e.target.value)}
                      placeholder={C.q.subtypeOtherPlaceholder}
                      aria-label={C.q.subtypeOtherPlaceholder}
                      className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-card px-3 text-[15px] outline-none focus:border-peach"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      className="h-11 shrink-0"
                      disabled={!other.trim()}
                    >
                      {C.send}
                    </Button>
                  </form>
                )}
              </>
            )}
          </div>
        )}

        {step === "results" && state.results && (
          <>
            <Results
              results={state.results}
              t={t}
              assumptions={state.tier === "paid" && onbAssumptions(state).length > 0}
              upsell={variant !== "tab" && state.tier === "free"}
              onOpenPlan={onOpenPlan}
              extend={state.tier === "paid" && !state.full && Boolean(state.completedAt)}
              onExtend={() => void act({ type: "extend" }, C.q.extend)}
              onCreate={variant === "tab" ? onCreateVideo : undefined}
              tied={
                state.tier === "free" && state.backingsAt && backings?.items.length
                  ? backings.items
                      .slice(0, ONB_BACKINGS_MAX)
                      .map((b, i) => ({ label: C.q.backingFor(i + 1, b.name), path: b.path }))
                  : undefined
              }
            />
            {variant === "tab" && state.completedAt && !busy && (
              <NextTaskBubble
                refreshKey={`${state.results.generatedAt}|${state.completedAt}`}
                onOpenSection={nav?.onOpenSection}
              />
            )}
            {!busy && variant !== "tab" && (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap">
                <Button
                  variant="hero"
                  size="xl"
                  className={cn(cabinetCtaClass, "sm:w-auto")}
                  onClick={() => {
                    if (state.completedAt) {
                      finish(state);
                      return;
                    }
                    void act({ type: "complete" }, C.typing).then((s) => {
                      if (s?.completedAt) finish(s);
                    });
                  }}
                >
                  {variant === "funnel" ? C.results.next : C.results.done}
                  {variant === "funnel" && <ArrowRight aria-hidden="true" />}
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="min-h-12"
                  onClick={() => void act({ type: "generate" }, C.q.generating)}
                >
                  <RotateCcw aria-hidden="true" />
                  {C.results.again}
                </Button>
              </div>
            )}
          </>
        )}
        {/* «Подбираю хуки…» - внизу ленты, под карточками загрузок и кнопками. */}
        {busy && !busy.echo && busy.label !== C.typing && <GeneratingBubble label={busy.label} />}
        <ChatTimelineExtras
          helpTurns={laterTurns}
          fallbackVideos={isTimelineHost(children) ? null : children}
          editLabel={C.edit}
          typingLabel={busy?.label ?? C.typing}
          lang={lang === "en" ? "en" : "ru"}
          sectionChip={t.chatFlow.sectionChip}
          onOpenCalendarDay={onOpenCalendarDay}
          onOpenSection={nav?.onOpenSection}
          upsellReels={{
            free: state.tier === "free" && !unavailable,
            at: state.upsellReelsAt ? Date.parse(state.upsellReelsAt) || null : null,
            text: C.results.upsellAfterReels,
            button: C.results.upsellButton,
            onShown: markUpsellReels,
          }}
        />
        {/* Ответ на шаг, который ещё в пути, - всегда последним в ленте, под всем отправленным раньше. */}
        {busy?.echo && <UserBubble editLabel={C.edit}>{busy.echo}</UserBubble>}
        {busy && busy.echo && <TypingDots label={busy.label} />}
        {/* Сообщение, отправленное, пока я печатаю: уйдёт сразу после ответа, порядок сохранится. */}
        {queued && (
          <div className="opacity-70" data-testid="chat-queued">
            <UserBubble editLabel={C.edit}>{queued.value}</UserBubble>
          </div>
        )}
        <div ref={endRef} className="h-2" />
      </div>

      <div
        ref={composerRef}
        data-testid="onb-composer"
        className={cn(
          "relative z-20 -mx-4 bg-background px-3 pt-2 sm:-mx-5 sm:px-4",
          chatEmpty ? "mt-2" : "mt-auto",
          "before:pointer-events-none before:absolute before:inset-x-0 before:-top-4 before:h-4 before:bg-gradient-to-t before:from-background before:to-transparent",
          chatEmpty
            ? "pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
            : "pb-[calc(1.25rem+env(safe-area-inset-bottom))]",
          variant === "tab" ? "shrink-0" : "sticky bottom-[var(--kbh,0px)]",
        )}
      >
        {variant === "tab" && away && (
          <div className="mb-1.5 flex justify-end">
            <button
              type="button"
              data-testid="chat-to-latest"
              onClick={() => scrollToBottom(true)}
              aria-label={t.chatFlow.toLatest}
              className="inline-flex h-9 items-center rounded-full border border-border bg-background px-3 text-[13px] font-medium shadow-md hover:bg-muted"
            >
              {t.chatFlow.toLatest}
            </button>
          </div>
        )}
        {afterHelp ? (
          <div
            data-testid="chat-composer-pay"
            className="mb-2 max-h-[40vh] overflow-y-auto overscroll-contain"
          >
            {afterHelp}
          </div>
        ) : null}
        {composerPin ? (
          <div data-testid="chat-composer-pin" className="mb-1.5 flex justify-center">
            {composerPin}
          </div>
        ) : null}
        <form
          data-testid="chat-composer-box"
          className={cn(
            "flex min-w-0 flex-col rounded-3xl border border-border bg-card shadow-sm transition-[border-color,box-shadow]",
            "focus-within:border-foreground/30 focus-within:shadow-md",
          )}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={inputRef}
            data-testid="chat-composer"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            rows={1}
            maxLength={
              step === "links"
                ? 1200
                : step === "refine" || resultsInput
                  ? ONB_REFINE_MAX
                  : ONB_ANSWER_MAX
            }
            placeholder={
              step === "links"
                ? C.linksPlaceholder
                : step === "refine"
                  ? C.refinePlaceholder
                  : C.placeholder
            }
            aria-label={currentQuestion}
            className={cn(
              "block max-h-40 w-full min-w-0 resize-none bg-transparent px-4 pb-1 pt-4 text-[16px] leading-snug text-foreground outline-none placeholder:text-muted-foreground placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap",
              chatEmpty ? "min-h-[72px]" : "min-h-[52px]",
            )}
          />
          <div className="flex items-center justify-between gap-2 px-2 pb-2">
            <div className="flex items-center gap-1">
              {composerLead !== undefined ? (
                composerLead
              ) : (
                <button
                  type="button"
                  onClick={() => setPanel("settings")}
                  aria-label={S.settings}
                  aria-haspopup="dialog"
                  className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Settings className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1">
              <VoiceDictationButton value={text} onChange={setText} compact />
              <button
                type="submit"
                data-testid="chat-composer-send"
                aria-label={C.send}
                disabled={disabled || !text.trim()}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ArrowUp className="size-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </form>
        {composerBelow}
      </div>
      {chatEmpty && <div aria-hidden="true" data-testid="onb-empty-spacer" className="min-h-0 flex-[1_1_0px]" />}
      {unavailable && <p className="mt-3 text-sm text-muted-foreground">{C.unavailable}</p>}
      {variant !== "tab" && (
        <BotsPanel open={panel === "bots"} onClose={closePanel} nav={nav ?? {}} />
      )}
      <SettingsSheet
        open={panel === "settings"}
        onClose={closePanel}
        nav={nav ?? {}}
        choice={theme.choice}
        onChoice={theme.setChoice}
        directionLabel={directionLabel}
        onOpenPlan={onOpenPlan}
      />
    </section>
  );
  if (isTimelineHost(children)) return cloneElement(children, { wrap: column });
  return column;
}

/** Один ход разговора с помощником: сообщение человека и ответ (или «Печатает…», пока ответа нет). */
function HelpTurnView({
  turn,
  editLabel,
  typingLabel,
  lang,
  sectionChip,
  onOpenCalendarDay,
  onOpenSection,
}: {
  turn: ChatHelpTurn;
  editLabel: string;
  typingLabel: string;
  lang: "ru" | "en";
  sectionChip: string;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
}) {
  return (
    <div
      className="space-y-2"
      data-testid={turn.answer ? "chat-help-turn" : "chat-pending-turn"}
    >
      <div className="flex flex-col items-end gap-1">
        {turn.section && turn.section !== "chat" && (
          <span
            data-testid="help-section-chip"
            className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground"
          >
            {sectionChip.replace("{section}", HELP_SECTION_LABEL[turn.section][lang])}
          </span>
        )}
        <UserBubble editLabel={editLabel}>{turn.user}</UserBubble>
      </div>
      {turn.answer ? (
        <>
          <BotBubble>
            <ChatSectionText
              text={turn.answer.kind === "cards" ? turn.answer.summary : turn.answer.text}
              onOpen={onOpenSection}
            />
          </BotBubble>
          {turn.answer.kind === "cards" && (
            <ChatHelpCard
              answer={turn.answer}
              {...(onOpenCalendarDay ? { onOpenCalendar: onOpenCalendarDay } : {})}
            />
          )}
        </>
      ) : turn.pending ? (
        <TypingDots label={typingLabel} />
      ) : null}
    </div>
  );
}

function ChatTimelineExtras({
  helpTurns,
  fallbackVideos,
  editLabel,
  typingLabel,
  lang,
  sectionChip,
  onOpenCalendarDay,
  onOpenSection,
  upsellReels,
}: {
  helpTurns: ChatHelpTurn[];
  fallbackVideos: ReactNode;
  editLabel: string;
  typingLabel: string;
  lang: "ru" | "en";
  sectionChip: string;
  onOpenCalendarDay?: ((day: string | null) => void) | undefined;
  onOpenSection?: ((id: ChatSectionId) => void) | undefined;
  upsellReels?:
    | { free: boolean; at: number | null; text: string; button: string; onShown: () => void }
    | undefined;
}) {
  const video = useContext(ChatVideoTimelineCtx);
  // Три готовых ролика экспресс-распаковки - один раз зовём на полную распаковку с подпиской.
  const wantsReels = Boolean(
    upsellReels?.free && video && !video.paid && (video.readyReels ?? 0) >= EXPRESS_REELS,
  );
  const onReelsShown = upsellReels?.onShown;
  useEffect(() => {
    if (wantsReels && upsellReels?.at === null) onReelsShown?.();
  }, [wantsReels, upsellReels?.at, onReelsShown]);
  const showReels = Boolean(upsellReels?.free && upsellReels.at !== null && !video?.paid);
  const ordered = orderChatTimeline([
    { id: "history", kind: "history" as const, at: CHAT_HISTORY_AT },
    ...(video
      ? video.jobs.map((job) => ({ id: job.key, kind: "job" as const, at: jobCreatedAt(job) }))
      : fallbackVideos
        ? [{ id: "videos", kind: "videos" as const, at: CHAT_VIDEOS_AT }]
        : []),
    ...helpTurns.map((turn) => ({ id: turn.id, kind: "turn" as const, at: turn.at })),
    ...(showReels && upsellReels?.at
      ? [{ id: "upsell-reels", kind: "upsell" as const, at: upsellReels.at }]
      : []),
  ]);
  // Оплата не повторяется подряд: из двух соседних сообщений об оплате остаётся последнее.
  const { items, quiet } = dedupePaywall(ordered, (id) => {
    const job = video?.jobs.find((entry) => entry.key === id);
    return Boolean(job && !job.batchId && job.stage === "payment");
  });
  return (
    <>
      {items.map((item) => {
        if (item.kind === "upsell" && upsellReels) {
          return (
            <div key={item.id} data-testid="chat-upsell-reels">
              {/* Только текст: кнопка оплаты одна - закреплена над полем ввода. */}
              <BotBubble>
                <p>{upsellReels.text}</p>
              </BotBubble>
            </div>
          );
        }
        if (item.kind === "videos") {
          return fallbackVideos ? <div key={item.id}>{fallbackVideos}</div> : null;
        }
        if (item.kind === "job") {
          if (!video) return null;
          const job = video.jobs.find((entry) => entry.key === item.id);
          if (!job) return null;
          return <video.JobBlock key={job.key} job={job} quietPay={quiet.has(job.key)} />;
        }
        if (item.kind === "turn") {
          const turn = helpTurns.find((entry) => entry.id === item.id);
          if (!turn) return null;
          return (
            <HelpTurnView
              key={turn.id}
              turn={turn}
              editLabel={editLabel}
              typingLabel={typingLabel}
              lang={lang}
              sectionChip={sectionChip}
              onOpenCalendarDay={onOpenCalendarDay}
              onOpenSection={onOpenSection}
            />
          );
        }
        return null;
      })}
      {video?.afterJobs}
    </>
  );
}
