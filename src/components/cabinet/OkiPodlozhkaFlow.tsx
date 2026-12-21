import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Check, Film, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { formatSlotStamp, moscowDateKey } from "@/lib/calendar-slots";
import { STORAGE_REF_PREFIX, resolveAttachmentUrl } from "@/lib/chat-attachments";
import { buildReadyReelSuggestions, formatReadyReelPlanError } from "@/lib/oki-ready-reel-suggestions";
import { isVideoAnalysisOnlyRequest } from "@/lib/oki-video-analysis";
import {
  detectHookMode,
  hookTopic,
  stubHookSuggestions,
  type HookMode,
  type WorkshopDraftFocus,
} from "@/lib/podlozhka-project";
import { generatePodlozhkaCaption, setPodlozhkaMode, startPodlozhkaFromChat, type PodlozhkaResult } from "@/lib/podlozhka-project.functions";
import { generatePodlozhkaHooks } from "@/lib/oki-overlay-hooks.functions";
import { composeOverlayHookText, OVERLAY_EXTRA_TEXT_MAX, sanitizeOverlayExtraText, sanitizeOverlayHeadline } from "@/lib/oki-overlay-hooks";
import { fallbackPodlozhkaCaption } from "@/lib/podlozhka-caption";
import { beginChatTask, finishChatTask } from "@/lib/oki-chat-activity";
import { approveReel, planReels } from "@/lib/reel-approval.functions";
import { buildWorkshopDrafts, getWorkshopPlayback, updateWorkshopDraft, type WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { cleanScenarioText } from "@/lib/scenario-samples";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";

type OpenDraft = (draft: Omit<WorkshopDraftFocus, "accountId">) => void;

export type PodlozhkaVideo = { name: string; url: string | null };

/** Сеть флоу: по умолчанию серверные функции, в тестах и на макете - подмена. */
export type PodlozhkaApi = {
  start: (d: { chatPath: string; name: string; hookText: string; extraText?: string | null; style: HookMode }) => Promise<PodlozhkaResult>;
  setMode: (d: { id: string; style: HookMode; hookText: string; extraText?: string | null; caption?: string }) => Promise<PodlozhkaResult>;
  generateHooks?: (d: { request: string; feedback?: string; exclude?: string[]; lang: "ru" | "en" }) => Promise<{ ok: boolean; hooks?: string[] }>;
  setHook: (d: { id: string; hookText: string }) => Promise<{ ok: boolean }>;
  setCaption?: (d: { id: string; caption: string }) => Promise<PodlozhkaResult>;
  build: (d: {
    id: string; lang: "ru" | "en"; approvedScenario?: { hookText: string; caption: string };
  }) => Promise<{ ok: boolean; error?: string }>;
  playback?: (id: string) => Promise<WorkshopPlayback>;
  /** Автоописание к ролику (работает и в демо). Сервер сам сохраняет его в заготовку. */
  /** Подтверждает готовый ролик, чтобы он сразу лёг в «Мой контент». */
  approveOutput?: (outputId: string) => Promise<{ ok: boolean; error?: string }>;
  generateCaption?: (d: { id: string; hookText: string; style: HookMode; lang: "ru" | "en"; topic: string }) => Promise<{ ok: boolean; caption?: string }>;
  planToMediaPlan?: (outputId: string) => Promise<{ ok: true; scheduledFor: string } | { ok: false; error?: string }>;
  saveTurn?: (data: import("@/lib/oki-conversations.server").OkiWorkshopTurn) => Promise<{ ok: boolean }>;
  resolveUrl: (ref: string | null) => Promise<string | null>;
};

function useDefaultApi(): PodlozhkaApi {
  const start = useServerFn(startPodlozhkaFromChat);
  const setMode = useServerFn(setPodlozhkaMode);
  const update = useServerFn(updateWorkshopDraft);
  const build = useServerFn(buildWorkshopDrafts);
  const playback = useServerFn(getWorkshopPlayback);
  const approve = useServerFn(approveReel);
  const plan = useServerFn(planReels);
  const genCaption = useServerFn(generatePodlozhkaCaption);
  const genHooks = useServerFn(generatePodlozhkaHooks);
  return {
    start: (d) => start({ data: { ...d, contentType: "video/mp4" } }),
    setMode: (d) => setMode({ data: d }),
    generateHooks: (d) => genHooks({ data: d }),
    setHook: (d) => update({ data: d }),
    setCaption: (d) => update({ data: d }),
    generateCaption: (d) => genCaption({ data: d }),
    approveOutput: (outputId) => approve({ data: { outputId } }),
    build: async (d) => {
      const res = await build({ data: {
        ids: [d.id], niche: null, lang: d.lang,
        ...(d.approvedScenario ? { approvedScenarios: { [d.id]: d.approvedScenario } } : {}),
      } });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    playback: (id) => playback({ data: { id } }),
    planToMediaPlan: async (outputId) => {
      const approved = await approve({ data: { outputId } });
      if (!approved.ok) return { ok: false, error: approved.error };
      const planned = await plan({ data: { outputIds: [outputId], mode: "nearest" } });
      if (!planned.ok) return { ok: false, error: planned.error };
      const scheduledFor =
        planned.placements.find((p) => p.outputId === outputId)?.scheduledFor ??
        planned.placements[0]?.scheduledFor;
      if (!scheduledFor) return { ok: false, error: "save" };
      return { ok: true, scheduledFor };
    },
    resolveUrl: resolveAttachmentUrl,
  };
}

type Stage = "draft" | "building" | "queued" | "ready" | "checking-ended" | "error";

function OkiLine({ children, testId }: { children: React.ReactNode; testId?: string }) {
  return (
    <p className="min-w-0 text-[15px] leading-relaxed text-foreground" data-testid={testId}>
      {children}
    </p>
  );
}

const PROGRESS_STEPS: { at: number; ru: string; en: string }[] = [
  { at: 0, ru: "Подготавливаю видео", en: "Preparing the video" },
  { at: 22, ru: "Накладываю текст на кадр", en: "Placing the text on the frame" },
  { at: 40, ru: "Генерирую описание к ролику", en: "Writing the caption" },
  { at: 62, ru: "Финальная сборка", en: "Final render" },
];

export function PodlozhkaProgress({ lang, progress }: { lang: string; progress: number }) {
  const pct = Math.round(Math.max(0, Math.min(100, progress)));
  let current = 0;
  PROGRESS_STEPS.forEach((s, i) => { if (pct >= s.at) current = i; });
  return (
    <div className="w-full min-w-0 max-w-sm space-y-2.5 rounded-2xl bg-muted p-3" data-testid="oki-podlozhka-progress" aria-live="polite">
      <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
        <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{lang === "en" ? "Building your reel" : "Собираю ролик"}</span>
        <span className="shrink-0 tabular-nums text-muted-foreground" data-testid="oki-podlozhka-progress-pct">{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <div className="h-full rounded-full bg-foreground transition-[width] duration-700 ease-out" style={{ width: pct + "%" }} />
      </div>
      <ol className="min-w-0 space-y-1.5">
        {PROGRESS_STEPS.map((s, i) => {
          const done = i < current || pct >= 100;
          const active = i === current && pct < 100;
          return (
            <li key={s.ru} className={cn("flex min-w-0 items-center gap-2 text-sm", done || active ? "text-foreground" : "text-muted-foreground")} data-testid={"oki-podlozhka-step-" + i} data-state={done ? "done" : active ? "active" : "todo"}>
              <span className="flex size-4 shrink-0 items-center justify-center">
                {done ? <Check className="size-4" aria-hidden="true" /> : active ? <span className="size-2 animate-pulse rounded-full bg-foreground" /> : <span className="size-1.5 rounded-full bg-muted-foreground/50" />}
              </span>
              <span className="min-w-0 truncate">{lang === "en" ? s.en : s.ru}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ReadyPlayback({ url, lang }: { url: string; lang: string }) {
  return (
    <>
      <OkiLine>{lang === "en" ? "Your reel is ready." : "Ролик готов. Посмотри, как читается хук."}</OkiLine>
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={lang === "en" ? "Finished reel" : "Готовый ролик"}
        className="aspect-[9/16] w-full max-w-[240px] rounded-2xl bg-black object-contain"
        data-testid="oki-podlozhka-playback"
      />
    </>
  );
}

const readyPrimaryBtn =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

const readySecondaryBtn =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border px-4 py-2 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50";

const readySuggestionChip =
  "inline-flex min-h-10 max-w-full min-w-0 cursor-pointer items-center rounded-full border border-[var(--chat-capsule-border)] px-3.5 py-2 text-left text-[15px] font-medium text-muted-foreground transition-colors hover:bg-[var(--chat-btn)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

function ReadyReelNextSteps({
  lang,
  outputId,
  initialScheduledFor,
  hookText,
  planToMediaPlan,
  onOpenMediaPlan,
  onOpenWorkshop,
  onSuggestPrompt,
  chatBusy,
}: {
  lang: string;
  outputId?: string | undefined;
  initialScheduledFor?: string | null | undefined;
  hookText?: string | undefined;
  planToMediaPlan?: PodlozhkaApi["planToMediaPlan"] | undefined;
  onOpenMediaPlan?: ((day: string | null) => void) | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  onSuggestPrompt?: ((prompt: string) => void) | undefined;
  chatBusy?: boolean | undefined;
}) {
  const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
  const [scheduledFor, setScheduledFor] = useState<string | null>(initialScheduledFor ?? null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState("");
  const busyRef = useRef(false);

  useEffect(() => {
    if (initialScheduledFor) setScheduledFor(initialScheduledFor);
  }, [initialScheduledFor]);

  const handlePlan = async () => {
    if (!outputId || !planToMediaPlan || busyRef.current) return;
    busyRef.current = true;
    setPlanning(true);
    setPlanError("");
    try {
      const res = await planToMediaPlan(outputId);
      if (res.ok) {
        setScheduledFor(res.scheduledFor);
      } else {
        setPlanError(formatReadyReelPlanError(res.error, uiLang));
      }
    } catch {
      setPlanError(formatReadyReelPlanError("save", uiLang));
    } finally {
      busyRef.current = false;
      setPlanning(false);
    }
  };

  const canPlanNow = Boolean(outputId && planToMediaPlan);
  const plannedDay = scheduledFor ? moscowDateKey(new Date(scheduledFor)) : null;
  const stamp = scheduledFor
    ? formatSlotStamp(scheduledFor, uiLang === "en" ? "en-US" : "ru-RU")
    : null;
  const suggestions = buildReadyReelSuggestions({
    lang: uiLang,
    planned: Boolean(scheduledFor),
    hookText,
    canOpenMediaPlan: Boolean(onOpenMediaPlan),
  }).filter((item) => (item.kind === "prompt" ? Boolean(onSuggestPrompt) : Boolean(onOpenMediaPlan)));

  return (
    <div className="min-w-0 space-y-2.5 pt-1" data-testid="oki-podlozhka-next-steps">
      {scheduledFor && stamp ? (
        <OkiLine testId="oki-podlozhka-mediaplan-status">
          {uiLang === "en"
            ? `Added to your media plan - ${stamp} MSK. It won't auto-publish.`
            : `Ролик в медиаплане - ${stamp} МСК. В соцсети сам не уйдёт.`}
        </OkiLine>
      ) : (canPlanNow || onOpenMediaPlan) ? (
        <OkiLine testId="oki-podlozhka-mediaplan-offer">
          {uiLang === "en"
            ? "We can place this reel in your media plan - it will take the nearest free slot without auto-publishing."
            : "Можем сразу разместить ролик в медиаплане - он встанет на ближайший свободный слот без автопубликации."}
        </OkiLine>
      ) : null}

      <div className="flex min-w-0 flex-wrap gap-2">
        {scheduledFor ? (
          onOpenMediaPlan ? (
            <button
              type="button"
              onClick={() => onOpenMediaPlan(plannedDay)}
              className={readyPrimaryBtn}
              data-testid="oki-podlozhka-open-mediaplan"
            >
              <Check className="size-4 shrink-0" aria-hidden="true" />
              {uiLang === "en" ? "Open media plan" : "Открыть медиаплан"}
            </button>
          ) : null
        ) : canPlanNow ? (
          <button
            type="button"
            disabled={planning}
            aria-busy={planning}
            onClick={() => void handlePlan()}
            className={readyPrimaryBtn}
            data-testid="oki-podlozhka-add-mediaplan"
          >
            {planning ? (
              <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
            )}
            {planning
              ? uiLang === "en" ? "Adding to media plan…" : "Добавляю в медиаплан…"
              : uiLang === "en" ? "Add to media plan" : "Разместить в медиаплане"}
          </button>
        ) : onOpenMediaPlan ? (
          <button
            type="button"
            onClick={() => onOpenMediaPlan(null)}
            className={readyPrimaryBtn}
            data-testid="oki-podlozhka-open-mediaplan"
          >
            <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
            {uiLang === "en" ? "Open media plan" : "Открыть медиаплан"}
          </button>
        ) : null}

        {onOpenWorkshop && (
          <button
            type="button"
            onClick={onOpenWorkshop}
            className={readySecondaryBtn}
            data-testid="oki-podlozhka-open-workshop"
          >
            {uiLang === "en" ? "Open in Production" : "Открыть в «Контент-заводе»"}
          </button>
        )}
      </div>

      {planError && (
        <p role="alert" className="text-[15px] text-destructive" data-testid="oki-podlozhka-mediaplan-error">
          {planError}
        </p>
      )}

      {suggestions.length > 0 && (
        <div className="min-w-0 space-y-1.5 pt-0.5">
          <p className="text-[12px] text-muted-foreground">
            {uiLang === "en" ? "Next steps:" : "Дальше можно:"}
          </p>
          <div
            className="flex min-w-0 flex-wrap gap-2"
            role="group"
            aria-label={uiLang === "en" ? "Suggested next actions" : "Подсказки следующих действий"}
            data-testid="oki-podlozhka-suggestions"
          >
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={item.kind === "prompt" ? Boolean(chatBusy) : false}
                onClick={() => {
                  if (item.kind === "prompt") onSuggestPrompt?.(item.prompt);
                  else onOpenMediaPlan?.(plannedDay);
                }}
                className={readySuggestionChip}
                data-testid={`oki-podlozhka-suggestion-${item.id}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** История читает результат из того же проекта. Нет загрузки подложки, создания проекта или повторной сборки. */
export function OkiRestoredPodlozhka({
  draftId,
  topic,
  onOpenWorkshop,
  onOpenDraft,
  onOpenMediaPlan,
  onSuggestPrompt,
  chatBusy,
  api: injected,
}: {
  draftId: string;
  topic?: string | undefined;
  onOpenDraft?: OpenDraft | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  onOpenMediaPlan?: ((day: string | null) => void) | undefined;
  onSuggestPrompt?: ((prompt: string) => void) | undefined;
  chatBusy?: boolean | undefined;
  api?: PodlozhkaApi | undefined;
}) {
  const { lang } = useLang();
  const fallback = useDefaultApi();
  const apiRef = useRef(injected ?? fallback);
  apiRef.current = injected ?? fallback;
  const [result, setResult] = useState<WorkshopPlayback>({ state: "pending" });
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      const playback = apiRef.current.playback;
      let next: WorkshopPlayback | undefined;
      try {
        next = await playback?.(draftId);
      } catch {
        // Недоступное соединение не считаем потерей проекта.
      }
      if (stopped) return;
      if (next?.state === "ready" || next?.state === "failed" || next?.state === "draft") {
        setResult(next);
      } else if (!playback || ++attempts >= 45 || (next?.state === "unavailable" && attempts >= 2)) {
        setResult({ state: "unavailable" });
      } else {
        timer = setTimeout(poll, 4000);
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [draftId]);
  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-podlozhka-restored" data-project={draftId}>
      <div className="min-w-0 space-y-2" data-testid="oki-podlozhka-done" aria-live="polite">
        {result.state === "ready" ? (
          <>
            <ReadyPlayback url={result.url} lang={lang} />
            <ReadyReelNextSteps
              lang={lang}
              outputId={result.outputId}
              initialScheduledFor={result.scheduledFor}
              hookText={topic}
              planToMediaPlan={apiRef.current.planToMediaPlan}
              onOpenMediaPlan={onOpenMediaPlan}
              onOpenWorkshop={onOpenWorkshop}
              onSuggestPrompt={onSuggestPrompt}
              chatBusy={chatBusy}
            />
          </>
        ) : (
          <>
            <OkiLine>
              {result.state === "pending"
                ? lang === "en" ? "Checking your reel…" : "Проверяю ролик…"
                : result.state === "draft"
                  ? lang === "en" ? "The draft is saved in Production. It hasn’t been rendered yet." : "Черновик сохранён в «Контент-заводе». Ролик ещё не собран."
                  : lang === "en" ? "I couldn’t open the reel here. Check it in Production." : "Не удалось открыть ролик в чате. Проверь его в «Контент-заводе»."}
            </OkiLine>
            {((result.state === "draft" || result.state === "failed") ? onOpenDraft : onOpenWorkshop) && (
              <button
                type="button"
                onClick={() => {
                  if ((result.state === "draft" || result.state === "failed") && onOpenDraft) {
                    onOpenDraft({ id: draftId, topic: "" });
                  } else onOpenWorkshop?.();
                }}
                className="min-h-11 rounded-full border border-border px-4 text-sm font-medium"
                data-testid="oki-podlozhka-open-workshop"
              >
                {lang === "en" ? "Open in Production" : "Открыть в «Контент-заводе»"}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Чат с OKI (этап 1 «Подложки»): видео из «+» - карточки «Подложка», «Хуки», «Превью», «Прогресс», «Готово».
 * OKI сам создаёт заготовку «Цеха» (одна запись на чат и раздел) и запускает ту же сборку.
 * Хуки здесь - заглушка без генерации: платные генерации на этом этапе не подключаем.
 */
export function OkiPodlozhkaFlow({
  video,
  videos,
  request,
  allowBuild,
  externalHooks,
  externalHeadline,
  externalExtraText,
  buildSignal,
  onHooksReady,
  onSelectionChange,
  onRenderStateChange,
  onOpenWorkshop,
  onOpenDraft,
  onOpenMediaPlan,
  onSuggestPrompt,
  chatBusy,
  onPersist,
  conversationId,
  api: injected,
}: {
  video: PodlozhkaVideo;
  /** Все загруженные видео (если их несколько): переключение режима «Простой / Сценарный» сохраняет выбранный ролик. */
  videos?: readonly PodlozhkaVideo[] | undefined;
  request: string;
  /** Можно ли показывать кнопку «Собрать». По умолчанию скрыта при запросе «только анализ / не собирай». */
  allowBuild?: boolean | undefined;
  /** Синхронизация из текстового диалога OKI: варианты хуков, выбранный заголовок, короткий доп. текст и команда сборки. */
  externalHooks?: readonly string[] | null | undefined;
  externalHeadline?: string | null | undefined;
  externalExtraText?: string | null | undefined;
  buildSignal?: number | undefined;
  onHooksReady?: ((hooks: string[]) => void) | undefined;
  onSelectionChange?: ((sel: { headline: string; extraText: string | null }) => void) | undefined;
  onRenderStateChange?: ((status: "idle" | "building" | "queued" | "ready" | "error", resultUrl?: string | null) => void) | undefined;
  conversationId?: string | null | undefined;
  onOpenDraft?: OpenDraft | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  onOpenMediaPlan?: ((day: string | null) => void) | undefined;
  onSuggestPrompt?: ((prompt: string) => void) | undefined;
  chatBusy?: boolean | undefined;
  onPersist?: ((draftId: string) => Promise<boolean>) | undefined;
  api?: PodlozhkaApi | undefined;
}) {
  const { lang } = useLang();
  const fallback = useDefaultApi();
  const api = injected ?? fallback;
  const apiRef = useRef(api);
  apiRef.current = api;
  const [mode, setMode] = useState<HookMode>(() => detectHookMode(request));
  const topic = hookTopic(request);
  const [aiSimpleHooks, setAiSimpleHooks] = useState<string[] | null>(null);
  const [customHeadline, setCustomHeadline] = useState<string | null>(() =>
    externalHeadline ? sanitizeOverlayHeadline(externalHeadline) : null,
  );
  const [extraText, setExtraText] = useState<string>(() =>
    externalExtraText ? sanitizeOverlayExtraText(externalExtraText) : "",
  );
  const baseExamples =
    mode === "simple" && externalHooks && externalHooks.length > 0
      ? [...externalHooks]
      : mode === "simple" && aiSimpleHooks && aiSimpleHooks.length > 0
        ? aiSimpleHooks
        : stubHookSuggestions(topic, mode);
  const hooks = mode === "scenario" ? baseExamples.map(cleanScenarioText) : baseExamples;
  const userTouchedRef = useRef(Boolean(externalHeadline));
  const hooksRequestedRef = useRef(false);
  const [caption, setCaption] = useState("");
  const [copied, setCopied] = useState(false);
  const [progress, setProgress] = useState(0);
  const editTail = useRef<Promise<void>>(Promise.resolve());
  const submitting = useRef(false);
  const [openingDraft, setOpeningDraft] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const videoList: readonly PodlozhkaVideo[] = videos && videos.length > 0 ? videos : [video];
  const [selectedVideoIdx, setSelectedVideoIdx] = useState(0);
  const activeVideo = videoList[selectedVideoIdx] ?? videoList[0] ?? video;
  const activeVideoKey = activeVideo.url ?? `name:${activeVideo.name}:${selectedVideoIdx}`;
  const [picked, setPicked] = useState(0);
  const [draft, setDraft] = useState<WorkshopDraft | null>(null);
  const storedDraft = useRef<WorkshopDraft | null>(null);
  const draftsByVideo = useRef<Record<string, WorkshopDraft>>({});
  const startedKeys = useRef<Set<string>>(new Set());
  const resolvedUrlsByVideo = useRef<Record<string, string | null>>({});
  const activeVideoKeyRef = useRef(activeVideoKey);
  activeVideoKeyRef.current = activeVideoKey;
  const keepDraft = (next: WorkshopDraft, forKey: string = activeVideoKeyRef.current) => {
    draftsByVideo.current[forKey] = next;
    if (forKey === activeVideoKeyRef.current) {
      storedDraft.current = next;
      setDraft(next);
    }
  };
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const canBuild = allowBuild ?? !isVideoAnalysisOnlyRequest(request);
  const [finishedUrl, setFinishedUrl] = useState<string | null>(null);
  const [readyOutputId, setReadyOutputId] = useState<string | undefined>(undefined);
  const [readyScheduledFor, setReadyScheduledFor] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("draft");
  const [error, setError] = useState("");
  const assemblyTaskIdRef = useRef(`assembly-${Math.random().toString(36).slice(2, 8)}`);
  const assemblyActiveRef = useRef(false);
  useEffect(() => {
    if (!conversationId) return;
    const taskId = assemblyTaskIdRef.current;
    if (stage === "building" || stage === "queued") {
      assemblyActiveRef.current = true;
      beginChatTask(conversationId, taskId, "assembly");
    } else if (assemblyActiveRef.current) {
      assemblyActiveRef.current = false;
      finishChatTask(conversationId, taskId, { markUnreadIfInactive: stage === "ready" });
    }
  }, [conversationId, stage]);
  useEffect(() => {
    return () => {
      if (conversationId && assemblyActiveRef.current) {
        assemblyActiveRef.current = false;
        finishChatTask(conversationId, assemblyTaskIdRef.current, { markUnreadIfInactive: false });
      }
    };
  }, [conversationId]);
  const modeRef = useRef<HookMode>(mode);
  modeRef.current = mode;
  const activeHeadline = customHeadline ?? hooks[picked] ?? hooks[0]!;
  const activeExtraText = mode === "simple" ? sanitizeOverlayExtraText(extraText) : "";
  const text = mode === "simple" && activeExtraText ? composeOverlayHookText(activeHeadline, activeExtraText) : activeHeadline;

  // Загружаем адаптацию из библиотеки успешных хуков через сервер (если пользователь ещё не задал свой текст вручную)
  useEffect(() => {
    if (mode !== "simple" || hooksRequestedRef.current || (externalHooks && externalHooks.length > 0)) return;
    const gen = apiRef.current.generateHooks;
    if (!gen) return;
    hooksRequestedRef.current = true;
    const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
    void gen({ request, lang: uiLang })
      .then((res) => {
        if (!alive.current || !res.ok || !res.hooks?.length) return;
        setAiSimpleHooks(res.hooks);
        onHooksReady?.(res.hooks);
        if (!userTouchedRef.current && storedDraft.current) {
          const first = res.hooks[0]!;
          enqueueEdit(async () => {
            await apiRef.current.setHook({ id: storedDraft.current!.id, hookText: first });
          });
        }
      })
      .catch(() => undefined);
  }, [mode, request, lang, externalHooks]);

  // Синхронизация выбранного заголовка из текстового чата OKI (например «2» / «Беру второй вариант» / свой текст)
  useEffect(() => {
    if (!externalHeadline) return;
    const clean = sanitizeOverlayHeadline(externalHeadline);
    if (!clean) return;
    userTouchedRef.current = true;
    const idx = hooks.findIndex((h) => sanitizeOverlayHeadline(h) === clean);
    if (idx !== -1) {
      setPicked(idx);
      setCustomHeadline(null);
    } else {
      setCustomHeadline(clean);
    }
    const currentDraft = storedDraft.current;
    if (currentDraft) {
      const nextFull = modeRef.current === "simple" && activeExtraText ? composeOverlayHookText(clean, activeExtraText) : clean;
      enqueueEdit(async () => {
        await apiRef.current.setHook({ id: currentDraft.id, hookText: nextFull });
      });
    }
  }, [externalHeadline]);

  // Синхронизация короткого дополнительного текста из текстового чата OKI
  useEffect(() => {
    if (externalExtraText === undefined) return;
    const clean = externalExtraText ? sanitizeOverlayExtraText(externalExtraText) : "";
    setExtraText(clean);
    const currentDraft = storedDraft.current;
    if (currentDraft && modeRef.current === "simple") {
      const nextFull = clean ? composeOverlayHookText(activeHeadline, clean) : activeHeadline;
      enqueueEdit(async () => {
        await apiRef.current.setHook({ id: currentDraft.id, hookText: nextFull });
      });
    }
  }, [externalExtraText]);

  // Уведомляем AssistantChat о статусе рендера, чтобы state machine не сбрасывалась
  useEffect(() => {
    const mapped =
      stage === "building" ? "building" : stage === "queued" ? "queued" : stage === "ready" ? "ready" : stage === "error" ? "error" : "idle";
    onRenderStateChange?.(mapped, stage === "ready" ? finishedUrl : null);
  }, [stage, finishedUrl]);

  // Инициализация выбранного видео: привязываем к activeVideoKey, НЕ к mode/picked,
  // чтобы переключение «Простой / Сценарный» никогда не меняло выбранный видеоряд.
  useEffect(() => {
    const key = activeVideoKey;
    const target = activeVideo;
    setError("");
    if (key in resolvedUrlsByVideo.current) {
      setVideoUrl(resolvedUrlsByVideo.current[key] ?? null);
    } else {
      setVideoUrl(null);
      void apiRef.current
        .resolveUrl(target.url)
        .then((resolved) => {
          resolvedUrlsByVideo.current[key] = resolved;
          if (activeVideoKeyRef.current === key) setVideoUrl(resolved);
        })
        .catch(() => {
          resolvedUrlsByVideo.current[key] = null;
          if (activeVideoKeyRef.current === key) setVideoUrl(null);
        });
    }
    const existingDraft = draftsByVideo.current[key];
    if (existingDraft) {
      storedDraft.current = existingDraft;
      setDraft(existingDraft);
      return;
    }
    storedDraft.current = null;
    setDraft(null);
    if (startedKeys.current.has(key)) return;
    const chatPath = target.url?.startsWith(STORAGE_REF_PREFIX)
      ? target.url.slice(STORAGE_REF_PREFIX.length)
      : "";
    if (!chatPath) {
      setError("Не получилось взять видео. Загрузи его ещё раз через «+».");
      return;
    }
    startedKeys.current.add(key);
    const currentMode = modeRef.current;
    const first = stubHookSuggestions(hookTopic(request), currentMode)[0]!;
    void apiRef.current
      .start({ chatPath, name: target.name, hookText: first, style: currentMode })
      .then((res) => {
        if (res.ok) {
          draftsByVideo.current[key] = res.draft;
          if (activeVideoKeyRef.current === key) {
            storedDraft.current = res.draft;
            setDraft(res.draft);
          }
        } else if (activeVideoKeyRef.current === key) {
          setError(res.error);
        }
      })
      .catch(() => {
        if (activeVideoKeyRef.current === key) setError("Не удалось создать проект. Попробуй ещё раз.");
      });
  }, [activeVideoKey, activeVideo.url, activeVideo.name, request]);

  const editError = lang === "en" ? "Couldn’t save the hook. Try again." : "Не удалось сохранить хук. Попробуй ещё раз.";
  const enqueueEdit = (work: () => Promise<void>) => {
    // Быстрые смены режима и хука не должны перезаписывать выбор из более позднего клика.
    const next = editTail.current.then(work);
    editTail.current = next.catch(() => setError(editError));
  };
  const switchMode = (next: HookMode) => {
    if (submitting.current) return;
    setMode(next);
    setPicked(0);
    const nextText = stubHookSuggestions(topic, next)[0]!;
    const currentDraft = storedDraft.current ?? draft;
    const keyAtCall = activeVideoKeyRef.current;
    if (currentDraft) enqueueEdit(async () => {
      const result = await apiRef.current.setMode({ id: currentDraft.id, style: next, hookText: nextText });
      if (!result.ok) throw new Error(editError);
      keepDraft(result.draft, keyAtCall);
    });
  };
  const pick = (i: number) => {
    if (submitting.current) return;
    userTouchedRef.current = true;
    setCustomHeadline(null);
    setPicked(i);
    const chosen = hooks[i] ?? "";
    const composed = mode === "simple" && activeExtraText ? composeOverlayHookText(chosen, activeExtraText) : chosen;
    onSelectionChange?.({ headline: chosen, extraText: activeExtraText || null });
    if (draft) enqueueEdit(async () => {
      const result = await apiRef.current.setHook({ id: draft.id, hookText: composed });
      if (!result.ok) throw new Error(editError);
    });
  };
  const updateExtraText = (val: string) => {
    if (submitting.current) return;
    setExtraText(val);
    const clean = sanitizeOverlayExtraText(val);
    const composed = clean ? composeOverlayHookText(activeHeadline, clean) : activeHeadline;
    onSelectionChange?.({ headline: activeHeadline, extraText: clean || null });
    if (draft && mode === "simple") enqueueEdit(async () => {
      const result = await apiRef.current.setHook({ id: draft.id, hookText: composed });
      if (!result.ok) throw new Error(editError);
    });
  };
  const openDraft = async () => {
    if (!draft || !onOpenDraft || submitting.current || mode !== "scenario" || (stage !== "draft" && stage !== "error")) return;
    submitting.current = true;
    setOpeningDraft(true);
    setError("");
    try {
      await editTail.current;
      if (!alive.current) return;
      if (storedDraft.current?.style !== "scenario") {
        setError(editError);
        return;
      }
      if (caption.trim()) {
        // The owner wrote something new in this chat. Save only that field, never
        // overwrite scenario text that may already have been edited in Production.
        const saved = await apiRef.current.setCaption?.({ id: draft.id, caption });
        if (!alive.current) return;
        if (!saved?.ok) {
          setError(saved?.error || editError);
          return;
        }
        keepDraft(saved.draft);
      }
      setError("");
      if (onPersist && !(await onPersist(draft.id))) {
        if (alive.current) setError(lang === "en" ? "Couldn’t link the draft to this chat. Try again." : "Не получилось связать черновик с этим чатом. Попробуй ещё раз.");
        return;
      }
      if (alive.current) onOpenDraft({ id: draft.id, topic, previewUrl: videoUrl });
    } catch {
      if (alive.current) setError(editError);
    } finally {
      submitting.current = false;
      if (alive.current) setOpeningDraft(false);
    }
  };
  const assemble = async () => {
    if (!draft || submitting.current || (stage !== "draft" && stage !== "error")) return;
    // This is the exact manual text displayed at the moment of confirmation, not
    // a new AI completion or a caption regenerated after the user clicked Build.
    submitting.current = true;
    setStage("building");
    setProgress(4);
    setError("");
    try {
      await editTail.current;
      // Описание к ролику генерируется само - человеку ничего писать не нужно.
      const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
      let auto = "";
      try {
        const gen = await apiRef.current.generateCaption?.({ id: draft.id, hookText: text, style: mode, lang: uiLang, topic });
        auto = gen?.ok ? (gen.caption ?? "").trim() : "";
      } catch {
        auto = "";
      }
      if (!auto) auto = fallbackPodlozhkaCaption(text, topic, uiLang);
      if (!alive.current) return;
      setCaption(auto);
      setProgress((p) => Math.max(p, 50));
      const approvedScenario = mode === "scenario" ? { hookText: text, caption: auto } : undefined;
      // Один серверный апдейт подтверждает именно показанные хук, режим и описание до очереди.
      // Важно и для простого режима: выбор мог измениться до ответа о создании заготовки.
      const saved = await apiRef.current.setMode({
        id: draft.id, style: mode, hookText: activeHeadline, ...(mode === "simple" ? { extraText: activeExtraText || null } : {}), caption: auto,
      });
      if (!saved.ok) {
        setStage("error");
        setError(saved.error || editError);
        return;
      }
      keepDraft(saved.draft);
      setError("");
      if (onPersist && !(await onPersist(draft.id))) {
        setStage("error");
        setError(lang === "en" ? "I couldn’t save the project in this chat. Try again." : "Не получилось сохранить проект в этом чате. Попробуй ещё раз.");
        return;
      }
      const res = await apiRef.current.build({
        id: draft.id, lang: lang === "en" ? "en" : "ru",
        ...(approvedScenario ? { approvedScenario } : {}),
      });
      if (res.ok) {
        setProgress((p) => Math.max(p, 60));
        setStage("queued");
      }
      else {
        setStage("error");
        setError(res.error || (lang === "en" ? "Couldn’t start the render. Try again." : "Не удалось собрать. Попробуй ещё раз."));
      }
    } catch {
      setStage("error");
      setError(lang === "en" ? "Couldn’t start the render. Try again." : "Не удалось собрать. Попробуй ещё раз.");
    } finally {
      submitting.current = false;
    }
  };
  const lastBuildSignalRef = useRef(buildSignal ?? 0);
  useEffect(() => {
    const sig = buildSignal ?? 0;
    if (sig > lastBuildSignalRef.current && draft && (stage === "draft" || stage === "error") && !submitting.current) {
      lastBuildSignalRef.current = sig;
      void assemble();
    }
  }, [buildSignal, draft, stage]);
  const draftId = draft?.id;
  useEffect(() => {
    if (stage !== "queued" || !draftId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const poll = async () => {
      const playback = apiRef.current.playback;
      let result: WorkshopPlayback | undefined;
      try {
        result = await playback?.(draftId);
      } catch {
        // A temporary connection failure does not mean the build failed.
      }
      if (stopped) return;
      if (result?.state === "ready") {
        setFinishedUrl(result.url);
        setReadyOutputId(result.outputId);
        setReadyScheduledFor(result.scheduledFor ?? null);
        setStage("ready");
        // Готовый ролик из чата сразу попадает в «Мой контент» - без отдельного подтверждения.
        if (result.outputId) {
          void apiRef.current.approveOutput?.(result.outputId).then(() => {
            if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("xreels:content-changed"));
          }).catch(() => undefined);
        }
      } else if (result?.state === "failed") {
        setError(lang === "en" ? "The render failed. Try again." : "Ролик не собрался. Попробуй ещё раз.");
        setStage("error");
      } else if (!playback || ++attempts >= 45) {
        setStage("checking-ended");
      } else {
        timer = setTimeout(poll, 4000);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [stage, draftId, lang]);

  useEffect(() => {
    if (stage === "ready") { setProgress(100); return; }
    if (stage !== "building" && stage !== "queued") return;
    const id = setInterval(() => {
      setProgress((p) => (p >= 92 ? 92 : Math.min(92, p + Math.max(0.4, (92 - p) / 30))));
    }, 700);
    return () => clearInterval(id);
  }, [stage]);

  const locked = openingDraft || (stage !== "draft" && stage !== "error");

  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-podlozhka" data-stage={stage} data-project={draft?.id ?? ""}>
      <div
        className="flex min-w-0 items-center gap-3 rounded-2xl bg-muted p-2.5"
        data-testid="oki-podlozhka-video"
        data-video-name={activeVideo.name}
      >
        <span className="flex aspect-[9/16] w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#1f1f1f]">
          <Film className="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{activeVideo.name}</span>
          <span className="block text-xs text-muted-foreground">
            {draft ? "Подложка в проекте - он уже есть в «Контент-заводе»" : error ? "Видео не взято" : "Сохраняю подложку…"}
          </span>
        </span>
        {draft && <Check className="size-4 shrink-0" aria-hidden="true" />}
      </div>

      {videoList.length > 1 && (
        <div
          className="flex min-w-0 flex-wrap gap-1.5"
          role="radiogroup"
          aria-label={lang === "en" ? "Choose video" : "Выбор видео"}
          data-testid="oki-podlozhka-video-picker"
        >
          {videoList.map((item, idx) => {
            const active = idx === selectedVideoIdx;
            return (
              <button
                key={item.url ?? `${item.name}-${idx}`}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={locked}
                onClick={() => setSelectedVideoIdx(idx)}
                data-testid={`oki-podlozhka-video-pick-${idx}`}
                className={cn(
                  "min-h-9 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-50",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-muted text-foreground hover:bg-muted/80",
                )}
              >
                {lang === "en" ? `Video ${idx + 1}` : `Видео ${idx + 1}`}
              </button>
            );
          })}
        </div>
      )}

      {mode === "scenario" && onOpenDraft && (stage === "draft" || stage === "error") && (
        <div className="min-w-0 space-y-2 rounded-2xl bg-muted p-3">
          <OkiLine>
            {lang === "en"
              ? "Write a scenario and caption in Production. You can review or edit both before building the Reel."
              : "В «Контент-заводе» можно написать сценарий и описание. Перед сборкой проверь и поправь оба текста."}
          </OkiLine>
          <button type="button" onClick={() => void openDraft()} disabled={!draft || locked}
            className="min-h-11 rounded-full bg-foreground px-4 text-sm font-semibold text-background disabled:opacity-50"
            data-testid="oki-podlozhka-prepare" aria-busy={openingDraft}>
            {openingDraft
              ? lang === "en" ? "Opening Production…" : "Открываю «Контент-завод»…"
              : lang === "en" ? "Prepare a scenario and caption" : "Подготовить сценарий и описание"}
          </button>
        </div>
      )}
      <OkiLine testId="oki-podlozhka-hooks-lead">
        {mode === "scenario"
          ? lang === "en" ? "Example text for the manual option:" : "Примеры текста для ручного варианта:"
          : lang === "en" ? "Three simple hook options:" : "Беру простой хук. Вот три варианта:"}
      </OkiLine>
      <div role="radiogroup" aria-label="Варианты хука" className="min-w-0 space-y-2" data-testid="oki-podlozhka-hooks">
        {hooks.map((h, i) => (
          <button
            key={`${mode}-${i}`}
            type="button"
            role="radio"
            aria-checked={picked === i}
            disabled={locked}
            onClick={() => pick(i)}
            className={cn(
              "block w-full min-w-0 whitespace-pre-line rounded-xl border px-3 py-2 text-left text-sm [overflow-wrap:anywhere] disabled:opacity-60",
              picked === i ? "border-foreground bg-foreground/5 font-medium" : "border-border",
            )}
            data-testid={`oki-podlozhka-hook-${i}`}
          >
            {h}
          </button>
        ))}
      </div>

      {mode === "simple" && (stage === "draft" || stage === "error") && (
        <div className="min-w-0 space-y-1.5" data-testid="oki-podlozhka-extra-wrap">
          <label htmlFor={`extra-${draft?.id ?? "draft"}`} className="block text-xs font-medium text-muted-foreground">
            {lang === "en" ? "Short extra text (optional)" : "Короткий дополнительный текст (опционально)"}
          </label>
          <input
            id={`extra-${draft?.id ?? "draft"}`}
            type="text"
            value={extraText}
            maxLength={OVERLAY_EXTRA_TEXT_MAX}
            disabled={locked}
            onChange={(e) => updateExtraText(e.target.value)}
            placeholder={lang === "en" ? "Optional 2-4 words below the headline" : "Например: 2-4 слова ниже заголовка (можно оставить пустым)"}
            data-testid="oki-podlozhka-extra-text"
            className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none disabled:opacity-60"
          />
        </div>
      )}

      <OkiLine>Так будет выглядеть:</OkiLine>
      <div className="w-full max-w-[240px] min-w-0 space-y-2">
        <PodlozhkaPreview videoUrl={videoUrl} text={activeHeadline} extraText={activeExtraText || null} mode={mode} testId="oki-podlozhka-preview" />
        <HookModeSwitch value={mode} onChange={switchMode} disabled={locked || !draft} testId="oki-podlozhka-mode" />
      </div>

      {stage === "building" ? (
        <PodlozhkaProgress lang={lang} progress={progress} />
      ) : stage === "queued" || stage === "ready" || stage === "checking-ended" ? (
        <div className="min-w-0 space-y-2" data-testid="oki-podlozhka-done" aria-live="polite">
          {stage === "ready" && finishedUrl ? (
            <>
              <ReadyPlayback url={finishedUrl} lang={lang} />
              {caption && (
                <div className="min-w-0 max-w-md space-y-2 rounded-2xl bg-muted p-3" data-testid="oki-podlozhka-caption">
                  <p className="text-xs font-medium text-muted-foreground">{lang === "en" ? "Caption" : "Описание к ролику"}</p>
                  <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{caption}</p>
                  <button
                    type="button"
                    data-testid="oki-podlozhka-caption-copy"
                    onClick={() => {
                      void navigator.clipboard?.writeText(caption).then(() => setCopied(true)).catch(() => undefined);
                    }}
                    className="min-h-9 rounded-full border border-border px-3 text-sm font-medium hover:bg-background"
                  >
                    {copied ? (lang === "en" ? "Copied" : "Скопировано") : (lang === "en" ? "Copy" : "Скопировать")}
                  </button>
                </div>
              )}
              <ReadyReelNextSteps
                lang={lang}
                outputId={readyOutputId}
                initialScheduledFor={readyScheduledFor}
                hookText={text}
                planToMediaPlan={apiRef.current.planToMediaPlan}
                onOpenMediaPlan={onOpenMediaPlan}
                onOpenWorkshop={onOpenWorkshop}
                onSuggestPrompt={onSuggestPrompt}
                chatBusy={chatBusy}
              />
            </>
          ) : (
            <>
              {stage === "queued" ? (
                <PodlozhkaProgress lang={lang} progress={progress} />
              ) : (
                <OkiLine>
                  {lang === "en" ? "I couldn’t confirm the result here. Check your reel in Content Factory." : "Не удалось подтвердить результат в чате. Проверь ролик в «Контент-заводе»."}
                </OkiLine>
              )}
              {stage !== "queued" && onOpenWorkshop && (
                <button
                  type="button"
                  onClick={onOpenWorkshop}
                  className="min-h-11 rounded-full border border-border px-4 text-sm font-medium"
                  data-testid="oki-podlozhka-open-workshop"
                >
                  {lang === "en" ? "Open in Production" : "Открыть в «Контент-заводе»"}
                </button>
              )}
            </>
          )}
        </div>
      ) : canBuild ? (
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            disabled={!draft || openingDraft}
            onClick={() => void assemble()}
            className="min-h-11 rounded-full bg-foreground px-5 text-sm font-semibold text-background disabled:opacity-50"
            data-testid="oki-podlozhka-build"
          >
            {lang === "en" ? "Build" : "Собрать"}
          </button>
          {/* Pre-build: stay in OKI chat, never jump out to the empty Production screen. */}
        </div>
      ) : null}
      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="oki-podlozhka-error">
          {error}
        </p>
      )}
    </div>
  );
}
