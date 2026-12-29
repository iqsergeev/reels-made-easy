import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Check, Download, Film, Link2, LoaderCircle, RefreshCw } from "lucide-react";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { readableReelName } from "@/lib/saved-video";
import { absoluteUrl, copyTextToClipboard } from "@/lib/copy-link";
import { SaveVideoLink } from "./SaveVideoLink";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { formatSlotStamp } from "@/lib/calendar-slots";
import { STORAGE_REF_PREFIX, resolveAttachmentUrl } from "@/lib/chat-attachments";
import { formatReadyReelPlanError } from "@/lib/oki-ready-reel-suggestions";
import { isVideoAnalysisOnlyRequest } from "@/lib/oki-video-analysis";
import {
  detectHookMode,
  hookTopic,
  stubHookSuggestions,
  type HookMode,
  type WorkshopDraftFocus,
} from "@/lib/podlozhka-project";
import { generatePodlozhkaCaption, setPodlozhkaMode, startPodlozhkaFromChat, startPodlozhkaFromOverlay, type PodlozhkaResult } from "@/lib/podlozhka-project.functions";
import { generatePodlozhkaHooks } from "@/lib/oki-overlay-hooks.functions";
import { composeOverlayHookText, OVERLAY_EXTRA_TEXT_MAX, sanitizeOverlayExtraText, sanitizeOverlayHeadline } from "@/lib/oki-overlay-hooks";
import { fallbackPodlozhkaCaption } from "@/lib/podlozhka-caption";
import { beginChatTask, finishChatTask } from "@/lib/oki-chat-activity";
import { approveReel, planReels } from "@/lib/reel-approval.functions";
import { buildWorkshopDrafts, getWorkshopPlayback, updateWorkshopDraft, type WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { SCENARIO_TEXT_MAX, cleanScenarioText, scenarioScreenParagraphs } from "@/lib/scenario-samples";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { OverlaySourceCard } from "./OverlaySourceCard";
import { overlaySourceText, type OverlaySourceState } from "@/lib/overlay-source-copy";
import type { OverlaySourceCopyInput } from "@/lib/overlay-source-copy.functions";
import { defaultTextLength, normalizeLongText, renderStyleForLength, type OverlaySourceCopy, type OverlayTextLength } from "@/lib/overlay-source-copy";
import {
  buildFallbackScenarioScript,
  validateScenarioScript,
  type ScenarioValidationResult,
} from "@/lib/scenario-script-template";
import { generateOverlayPackage, getOverlayUpsellStatus, setOverlayAutopilot } from "@/lib/overlays.functions";
import type { OverlayUpsellStatus } from "@/lib/overlays.server";

/** Сбой сети/сервера (сайт обновлялся, обрыв связи) - повторяем запрос один раз через паузу. */
export async function withNetRetry<T>(work: () => Promise<T>, delayMs = 2500): Promise<T> {
  try {
    return await work();
  } catch (err) {
    console.warn("[OkiPodlozhkaFlow] request failed, retrying once:", err);
    await new Promise((r) => setTimeout(r, delayMs));
    return work();
  }
}

/** Понятная причина вместо общей фразы: обрыв связи и ошибка проверки данных различаются. */
export function assembleErrorText(err: unknown, lang: "ru" | "en"): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const network = /fetch|network|load failed|failed to|50[234]|timeout|aborted/i.test(msg);
  if (lang === "en") return network ? "Lost connection to the server. Press «Create video» again." : "Couldn't start the render. Try again.";
  return network
    ? "Связь с сервером прервалась - возможно, сайт обновлялся. Нажми «Создать видео» ещё раз."
    : "Не удалось собрать. Попробуй ещё раз или нажми «Переписать».";
}

type OpenDraft = (draft: Omit<WorkshopDraftFocus, "accountId">) => void;

/** Подача для «Простых»: по нише, анекдот или простая мысль. */
export type SimpleDelivery = "niche" | "anecdote" | "thought";

export type PodlozhkaVideo = { name: string; url: string | null; directVideoUrl?: string | null | undefined; posterUrl?: string | null | undefined; duration?: number | null | undefined };

function sourceRef(url: string | null): string {
  if (!url) return "";
  if (url.startsWith(STORAGE_REF_PREFIX)) return url.slice(STORAGE_REF_PREFIX.length);
  return url.startsWith("overlay://") ? url : "";
}

/** Сеть флоу: по умолчанию серверные функции, в тестах и на макете - подмена. */
export type PodlozhkaApi = {
  start: (d: { chatPath: string; name: string; hookText: string; extraText?: string | null; style: HookMode }) => Promise<PodlozhkaResult>;
  setMode: (d: { id: string; style: HookMode; hookText: string; extraText?: string | null; caption?: string }) => Promise<PodlozhkaResult>;
  generateHooks?: (d: { request: string; feedback?: string; exclude?: string[]; lang: "ru" | "en"; delivery?: SimpleDelivery }) => Promise<{ ok: boolean; hooks?: string[] }>;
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
  generateScenarioPackage?: (d: { topic: string; variationSeed: number; lang: "ru" | "en" }) => Promise<{
    ok: boolean;
    script?: { hook: string; onScreen: string; caption: string };
    validation?: ScenarioValidationResult;
  }>;
  getUpsellStatus?: () => Promise<{ ok: boolean; status?: OverlayUpsellStatus }>;
  toggleAutopilot?: (enabled: boolean) => Promise<{ ok: boolean }>;
  /** Тексты по фактическим кадрам конкретного исходника. */
  generateSourceCopy?: (d: OverlaySourceCopyInput) => Promise<{ ok: true; copy: OverlaySourceCopy } | { ok: false; error: string }>;
  saveDraft?: (d: { id: string; style: HookMode; hookText: string; caption: string }) => Promise<{ ok: boolean; error?: string }>;
  resolveUrl: (ref: string | null) => Promise<string | null>;
};

function useDefaultApi(): PodlozhkaApi {
  const start = useServerFn(startPodlozhkaFromChat);
  const startFromOverlay = useServerFn(startPodlozhkaFromOverlay);
  const setMode = useServerFn(setPodlozhkaMode);
  const update = useServerFn(updateWorkshopDraft);
  const build = useServerFn(buildWorkshopDrafts);
  const playback = useServerFn(getWorkshopPlayback);
  const approve = useServerFn(approveReel);
  const plan = useServerFn(planReels);
  const genCaption = useServerFn(generatePodlozhkaCaption);
  const genScenarioPkg = useServerFn(generateOverlayPackage);
  const upsellStatusFn = useServerFn(getOverlayUpsellStatus);
  const setAutopilotFn = useServerFn(setOverlayAutopilot);
  const genHooks = useServerFn(generatePodlozhkaHooks);
  return {
    generateSourceCopy: async (d) => (await import("@/lib/overlay-source-copy.functions")).generateOverlaySourceCopy({ data: d }),
    saveDraft: async (d) => (await import("@/lib/overlay-source-copy.functions")).saveOverlayDraft({ data: d }),
    start: (d) => {
      // Уже загруженная подложка (overlay://<uuid>) - берём её из библиотеки подложек,
      // а не как файл из чата (иначе сервер отказывает и шаг висит на «Сохраняю подложку...»).
      if (d.chatPath.startsWith("overlay://")) {
        const overlayId = d.chatPath.slice("overlay://".length).split(/[/?#]/)[0] ?? "";
        return startFromOverlay({ data: { overlayId, hookText: d.hookText, extraText: d.extraText ?? null, style: d.style } });
      }
      return start({ data: { ...d, contentType: "video/mp4" } });
    },
    setMode: (d) => setMode({ data: d }),
    generateHooks: (d) => genHooks({ data: d }),
    setHook: (d) => update({ data: d }),
    setCaption: (d) => update({ data: d }),
    generateCaption: (d) => genCaption({ data: d }),
    generateScenarioPackage: (d) => genScenarioPkg({ data: { topic: d.topic.slice(0, 300), mode: "scenario", variationSeed: Math.min(1000, Math.max(0, Math.floor(d.variationSeed))), lang: d.lang } }),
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

export type PodlozhkaReadyResult = { url: string; outputId?: string | undefined; scheduledFor: string | null; caption: string };
export type PodlozhkaScenarioState = { hook: string; onScreen: string; caption: string; seed: number; edited: boolean };
/** Снимок шага «Видео с подложкой» для сохранённого чата: черновики, тексты, готовые ролики по каждой подложке. */
export type PodlozhkaFlowSnapshot = {
  v: 1;
  mode: HookMode;
  selectedVideoIdx: number;
  drafts: Record<string, WorkshopDraft>;
  scenarios: Record<string, PodlozhkaScenarioState>;
  ready: Record<string, PodlozhkaReadyResult>;
  customHeadline: string | null;
  extraText: string;
  caption: string;
  stage: "draft" | "queued" | "ready";
  readyKey: string | null;
  sources?: Record<string, OverlaySourceState>;
};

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

function ReadyPlayback({ url, lang, hookText, caption, captionCopied, onCopyCaption, onCreateNext }: {
  url: string; lang: string; hookText?: string | null | undefined;
  caption?: string; captionCopied?: boolean; onCopyCaption?: () => void;
  onCreateNext?: (() => void) | undefined;
}) {
  const hasCaption = !!caption?.trim();
  const [linkCopied, setLinkCopied] = useState(false);
  useEffect(() => {
    if (!linkCopied) return;
    const t = setTimeout(() => setLinkCopied(false), 2000);
    return () => clearTimeout(t);
  }, [linkCopied]);
  const copyLink = async () => {
    const ok = await copyTextToClipboard(absoluteUrl(resolveBrowserStorageUrl(url)));
    if (ok) setLinkCopied(true);
  };
  return (
    <>
      <OkiLine>{lang === "en" ? "Your reel is ready." : "Ролик готов. Посмотри, как читается хук."}</OkiLine>
      <div
        className={"flex min-w-0 max-w-full flex-col gap-3 overflow-hidden rounded-2xl border border-border bg-[#141414] p-3 md:flex-row " + (hasCaption ? "md:max-w-3xl" : "w-fit")}
        data-testid="oki-podlozhka-ready-card"
      >
      <div className="flex min-w-0 shrink-0 flex-col gap-2 md:w-[240px]">
      <video
        key={url}
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={lang === "en" ? "Finished reel" : "Готовый ролик"}
        className="mx-auto aspect-[9/16] w-full max-w-[240px] rounded-xl bg-black object-contain"
        data-testid="oki-podlozhka-playback"
      />
      <div className="flex min-w-0 max-w-full flex-wrap gap-2">
        <SaveVideoLink
          url={url}
          name={readableReelName(hookText)}
          className={readySecondaryBtn + " gap-1.5"}
          data-testid="oki-podlozhka-download"
        >
          <Download className="size-4 shrink-0" aria-hidden="true" />
          {lang === "en" ? "Download" : "Скачать"}
        </SaveVideoLink>
        <button
          type="button"
          onClick={() => void copyLink()}
          className={readySecondaryBtn + " gap-1.5"}
          data-testid="oki-podlozhka-copy-link"
          data-copied={linkCopied ? "true" : "false"}
        >
          {linkCopied ? <Check className="size-4 shrink-0" aria-hidden="true" /> : <Link2 className="size-4 shrink-0" aria-hidden="true" />}
          {linkCopied ? (lang === "en" ? "Copied" : "Скопировано") : (lang === "en" ? "Copy link" : "Копировать ссылку")}
        </button>
        {onCreateNext && (
          <button
            type="button"
            onClick={onCreateNext}
            className={readySecondaryBtn + " gap-1.5"}
            data-testid="oki-podlozhka-create-next"
          >
            <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
            {lang === "en" ? "Create next reels" : "Создать следующие ролики"}
          </button>
        )}
      </div>
      </div>
      {hasCaption && (
        <div className="flex min-w-0 flex-1 flex-col gap-2 border-t border-border pt-3 md:border-l md:border-t-0 md:pl-3 md:pt-0" data-testid="oki-podlozhka-caption">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">{lang === "en" ? "Caption" : "Описание к ролику"}</p>
            <button
              type="button"
              data-testid="oki-podlozhka-caption-copy"
              onClick={onCopyCaption}
              className="min-h-9 shrink-0 cursor-pointer rounded-full border border-border px-3 text-sm font-medium hover:bg-muted"
            >
              {captionCopied ? (lang === "en" ? "Copied" : "Скопировано") : (lang === "en" ? "Copy" : "Копировать")}
            </button>
          </div>
          <p className="max-h-64 min-w-0 overflow-y-auto whitespace-pre-line pr-1 text-sm [overflow-wrap:anywhere] md:max-h-[427px]">{caption}</p>
        </div>
      )}
      </div>
    </>
  );
}

const readyPrimaryBtn =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-left text-[15px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50";

const readySecondaryBtn =
  "inline-flex min-h-10 max-w-full cursor-pointer items-center rounded-full border border-border px-4 py-2 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50";

function ReadyReelNextSteps({
  lang,
  outputId,
  initialScheduledFor,
  hookText: _hookText,
  planToMediaPlan,
  onOpenMediaPlan: _onOpenMediaPlan,
  onOpenWorkshop: _onOpenWorkshop,
  onSuggestPrompt: _onSuggestPrompt,
  chatBusy: _chatBusy,
  onCreateNext,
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
  onCreateNext?: (() => void) | undefined;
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
  const stamp = scheduledFor
    ? formatSlotStamp(scheduledFor, uiLang === "en" ? "en-US" : "ru-RU")
    : null;

  if (!scheduledFor && !canPlanNow && !onCreateNext) return null;

  return (
    <div className="min-w-0 space-y-2.5 pt-1" data-testid="oki-podlozhka-next-steps">
      {!scheduledFor && canPlanNow ? (
        <OkiLine testId="oki-podlozhka-mediaplan-offer">
          {uiLang === "en"
            ? "We can place this reel in your media plan - it will take the nearest free slot."
            : "Можем сразу разместить ролик в медиаплане - он встанет на ближайший свободный слот."}
        </OkiLine>
      ) : null}

      <div className="flex min-w-0 flex-wrap gap-2">
        {scheduledFor ? (
          <div
            role="status"
            className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border border-border bg-transparent px-4 py-2 text-left text-[15px] font-medium text-foreground"
            data-testid="oki-podlozhka-mediaplan-status"
          >
            <span className="size-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" data-testid="oki-podlozhka-mediaplan-dot" />
            <span>
              {stamp
                ? uiLang === "en"
                  ? `In media plan - ${stamp} MSK`
                  : `В медиаплане - ${stamp} МСК`
                : uiLang === "en"
                  ? "In media plan"
                  : "В медиаплане"}
            </span>
          </div>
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
        ) : null}
      </div>

      {onCreateNext && (
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={onCreateNext}
            className={readySecondaryBtn + " gap-1.5"}
            data-testid="oki-podlozhka-create-next"
          >
            <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
            {uiLang === "en" ? "Create next reels" : "Создать следующие ролики"}
          </button>
        </div>
      )}

      {planError && (
        <p role="alert" className="text-[15px] text-destructive" data-testid="oki-podlozhka-mediaplan-error">
          {planError}
        </p>
      )}
    </div>
  );
}

type RestoredState =
  | { phase: "checking" }
  | { phase: "building"; timedOut: boolean }
  | { phase: "ready"; url: string; outputId?: string; scheduledFor?: string | null; hookText?: string | null | undefined }
  | { phase: "draft" }
  | { phase: "failed" }
  | { phase: "unavailable" };

/** История читает результат из того же проекта прямо в чате OKI без увода на другие вкладки. */
export function OkiRestoredPodlozhka({
  draftId,
  topic,
  onOpenWorkshop: _onOpenWorkshop,
  onOpenDraft: _onOpenDraft,
  onOpenMediaPlan,
  onOpenSubscription: _onOpenSubscription,
  onSuggestPrompt,
  chatBusy,
  pollIntervalMs = 4000,
  api: injected,
}: {
  draftId: string;
  topic?: string | undefined;
  onOpenDraft?: OpenDraft | undefined;
  onOpenWorkshop?: (() => void) | undefined;
  onOpenMediaPlan?: ((day: string | null) => void) | undefined;
  onOpenSubscription?: (() => void) | undefined;
  onSuggestPrompt?: ((prompt: string) => void) | undefined;
  chatBusy?: boolean | undefined;
  pollIntervalMs?: number | undefined;
  api?: PodlozhkaApi | undefined;
}) {
  const { lang } = useLang();
  const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
  const fallback = useDefaultApi();
  const apiRef = useRef(injected ?? fallback);
  apiRef.current = injected ?? fallback;
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const [state, setState] = useState<RestoredState>({ phase: "checking" });
  const [pollRun, setPollRun] = useState(0);
  const [progress, setProgress] = useState(25);
  const [startingBuild, setStartingBuild] = useState(false);
  const [buildError, setBuildError] = useState("");
  const buildLockRef = useRef(false);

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
        // Временный сбой сети не считаем потерей проекта.
      }
      if (stopped) return;
      if (next?.state === "ready") {
        setState({
          phase: "ready",
          url: next.url,
          ...(next.outputId ? { outputId: next.outputId } : {}),
          scheduledFor: next.scheduledFor ?? null,
          ...(next.hookText ? { hookText: next.hookText } : {}),
        });
        if (next.outputId) {
          void apiRef.current.approveOutput?.(next.outputId).then(() => {
            if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("xreels:content-changed"));
          }).catch(() => undefined);
        }
      } else if (next?.state === "draft") {
        setState({ phase: "draft" });
      } else if (next?.state === "failed") {
        setState({ phase: "failed" });
      } else if (next?.state === "pending") {
        if (++attempts >= 45) {
          setState({ phase: "building", timedOut: true });
        } else {
          setState({ phase: "building", timedOut: false });
          timer = setTimeout(poll, pollIntervalMs);
        }
      } else if (!playback || ++attempts >= 2) {
        setState({ phase: "unavailable" });
      } else {
        timer = setTimeout(poll, pollIntervalMs);
      }
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [draftId, pollRun, pollIntervalMs]);

  useEffect(() => {
    if (state.phase === "ready") { setProgress(100); return; }
    if (state.phase !== "building" || state.timedOut) return;
    const id = setInterval(() => {
      setProgress((p) => (p >= 92 ? 92 : Math.min(92, p + Math.max(0.5, (92 - p) / 28))));
    }, 700);
    return () => clearInterval(id);
  }, [state]);

  const refreshStatus = () => {
    setBuildError("");
    setState({ phase: "checking" });
    setPollRun((n) => n + 1);
  };

  const startOrRetryBuild = async () => {
    if (buildLockRef.current) return;
    buildLockRef.current = true;
    setStartingBuild(true);
    setBuildError("");
    try {
      const res = await apiRef.current.build({ id: draftId, lang: uiLang });
      if (!alive.current) return;
      if (res.ok) {
        setProgress(25);
        setState({ phase: "building", timedOut: false });
        setPollRun((n) => n + 1);
      } else if ((res as { reason?: string }).reason === "nothing_to_build") {
        // Черновик уже ушёл в сборку или изменился: просто перепроверяем статус, без красной ошибки.
        setState({ phase: "checking" });
        setPollRun((n) => n + 1);
      } else {
        setBuildError(
          res.error ||
            (uiLang === "en" ? "Couldn't start rendering. Try again." : "Не удалось запустить сборку. Попробуй ещё раз."),
        );
      }
    } catch {
      if (alive.current) {
        setBuildError(
          uiLang === "en" ? "Couldn't start rendering. Try again." : "Не удалось запустить сборку. Попробуй ещё раз.",
        );
      }
    } finally {
      buildLockRef.current = false;
      if (alive.current) setStartingBuild(false);
    }
  };

  return (
    <div
      className="min-w-0 space-y-3 pl-10"
      data-testid="oki-podlozhka-restored"
      data-project={draftId}
      data-phase={state.phase}
    >
      <div className="min-w-0 space-y-2.5" data-testid="oki-podlozhka-done" aria-live="polite">
        {state.phase === "ready" ? (
          <>
            <ReadyPlayback url={state.url} lang={lang} hookText={state.hookText || topic} />
            <ReadyReelNextSteps
              lang={lang}
              outputId={state.outputId}
              initialScheduledFor={state.scheduledFor}
              hookText={state.hookText || topic}
              planToMediaPlan={apiRef.current.planToMediaPlan}
              onOpenMediaPlan={onOpenMediaPlan}
              onSuggestPrompt={onSuggestPrompt}
              chatBusy={chatBusy}
            />
          </>
        ) : state.phase === "checking" ? (
          <div className="flex items-center gap-2 text-[15px] text-foreground" data-testid="oki-podlozhka-checking">
            <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            <span>{uiLang === "en" ? "Checking your reel..." : "Проверяю ролик..."}</span>
          </div>
        ) : state.phase === "building" ? (
          <>
            {!state.timedOut && <PodlozhkaProgress lang={lang} progress={progress} />}
            <OkiLine testId="oki-podlozhka-restored-status">
              {state.timedOut
                ? uiLang === "en"
                  ? "Rendering is taking longer than usual. Tap Refresh status to check again right here."
                  : "Сборка занимает больше обычного. Нажми «Обновить статус», чтобы проверить готовность прямо здесь."
                : uiLang === "en"
                  ? "Rendering your reel - it will appear right here as soon as it's ready."
                  : "Собираю ролик - как только он будет готов, сразу появится прямо здесь."}
            </OkiLine>
            <div className="flex min-w-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={refreshStatus}
                className={readySecondaryBtn}
                data-testid="oki-podlozhka-refresh"
              >
                <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                {uiLang === "en" ? "Refresh status" : "Обновить статус"}
              </button>
            </div>
          </>
        ) : state.phase === "draft" ? (
          <>
            <OkiLine testId="oki-podlozhka-restored-status">
              {uiLang === "en"
                ? "The draft is saved, but rendering hasn't started yet."
                : "Черновик сохранён, но сборка ролика ещё не запущена."}
            </OkiLine>
            <div className="flex min-w-0 flex-wrap gap-2">
              <button
                type="button"
                disabled={startingBuild}
                aria-busy={startingBuild}
                onClick={() => void startOrRetryBuild()}
                className={readyPrimaryBtn}
                data-testid="oki-podlozhka-build-restored"
              >
                {startingBuild && <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />}
                {startingBuild
                  ? uiLang === "en" ? "Starting..." : "Запускаю..."
                  : uiLang === "en" ? "Build reel" : "Собрать ролик"}
              </button>
            </div>
          </>
        ) : state.phase === "failed" ? (
          <>
            <OkiLine testId="oki-podlozhka-restored-status">
              {uiLang === "en"
                ? "The reel didn't finish rendering. You can try again right here."
                : "Ролик не собрался. Можно запустить сборку снова прямо здесь."}
            </OkiLine>
            <div className="flex min-w-0 flex-wrap gap-2">
              <button
                type="button"
                disabled={startingBuild}
                aria-busy={startingBuild}
                onClick={() => void startOrRetryBuild()}
                className={readyPrimaryBtn}
                data-testid="oki-podlozhka-retry"
              >
                {startingBuild && <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />}
                {startingBuild
                  ? uiLang === "en" ? "Starting..." : "Запускаю..."
                  : uiLang === "en" ? "Try again" : "Попробовать снова"}
              </button>
              <button
                type="button"
                disabled={startingBuild}
                onClick={refreshStatus}
                className={readySecondaryBtn}
                data-testid="oki-podlozhka-refresh"
              >
                <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                {uiLang === "en" ? "Refresh status" : "Обновить статус"}
              </button>
            </div>
          </>
        ) : (
          <>
            <OkiLine testId="oki-podlozhka-restored-status">
              {uiLang === "en"
                ? "Couldn't load the reel status right now. Try refreshing right here."
                : "Не удалось загрузить статус ролика. Попробуй обновить прямо здесь."}
            </OkiLine>
            <div className="flex min-w-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={refreshStatus}
                className={readySecondaryBtn}
                data-testid="oki-podlozhka-refresh"
              >
                <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                {uiLang === "en" ? "Refresh status" : "Обновить статус"}
              </button>
            </div>
          </>
        )}
        {buildError && (
          <p role="alert" className="text-sm text-destructive" data-testid="oki-podlozhka-error">
            {buildError}
          </p>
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
  initialMode,
  initialLength,
  delivery,
  externalHooks,
  externalHeadline,
  externalExtraText,
  buildSignal,
  onHooksReady,
  onSelectionChange,
  onRenderStateChange,
  onOpenWorkshop: _onOpenWorkshop,
  onOpenDraft,
  onOpenMediaPlan,
  onOpenSubscription: _onOpenSubscription,
  onSuggestPrompt,
  chatBusy,
  onPersist,
  conversationId,
  initialSnapshot,
  onSnapshot,
  api: injected,
}: {
  /** Снимок шага из сохранённого чата: при возврате поток встаёт ровно туда же. */
  initialSnapshot?: PodlozhkaFlowSnapshot | null | undefined;
  /** Каждое изменение шага - снимок для сохранения в чате «Мои чаты». */
  onSnapshot?: ((snap: PodlozhkaFlowSnapshot) => void) | undefined;
  video: PodlozhkaVideo;
  /** Все загруженные видео (если их несколько): переключение режима «Простой / Сценарный» сохраняет выбранный ролик. */
  videos?: readonly PodlozhkaVideo[] | undefined;
  request: string;
  /** Можно ли показывать кнопку «Собрать». По умолчанию скрыта при запросе «только анализ / не собирай». */
  allowBuild?: boolean | undefined;
  /** Синхронизация из текстового диалога OKI: варианты хуков, выбранный заголовок, короткий доп. текст и команда сборки. */
  externalHooks?: readonly string[] | null | undefined;
  initialMode?: HookMode | undefined;
  initialLength?: OverlayTextLength | undefined;
  delivery?: SimpleDelivery | undefined;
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
  onOpenSubscription?: (() => void) | undefined;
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
  const snap0 = useRef(initialSnapshot ?? null).current;
  const [mode, setMode] = useState<HookMode>(snap0?.mode ?? initialMode ?? "scenario");
  const topic = hookTopic(request);
  const [aiSimpleHooks, setAiSimpleHooks] = useState<string[] | null>(null);
  const [simpleHooksBusy, setSimpleHooksBusy] = useState(false);
  const [customHeadline, setCustomHeadline] = useState<string | null>(() =>
    snap0 ? snap0.customHeadline : externalHeadline ? sanitizeOverlayHeadline(externalHeadline) : null,
  );
  const [extraText, setExtraText] = useState<string>(() =>
    snap0 ? snap0.extraText : externalExtraText ? sanitizeOverlayExtraText(externalExtraText) : "",
  );
  const baseExamples =
    mode === "simple" && externalHooks && externalHooks.length > 0
      ? [...externalHooks]
      : mode === "simple" && aiSimpleHooks && aiSimpleHooks.length > 0
        ? aiSimpleHooks
        : stubHookSuggestions(topic, mode);
  const hooks = mode === "scenario" ? baseExamples.map(cleanScenarioText) : baseExamples;
  const userTouchedRef = useRef(Boolean(externalHeadline) || Boolean(snap0?.customHeadline));
  const hooksRequestedRef = useRef(false);
  const [caption, setCaption] = useState(snap0?.caption ?? "");
  const captionRef = useRef("");
  captionRef.current = caption;
  const videoList0: readonly PodlozhkaVideo[] = videos && videos.length > 0 ? videos : [video];
  const initIdx0 = snap0 && snap0.selectedVideoIdx >= 0 && snap0.selectedVideoIdx < videoList0.length ? snap0.selectedVideoIdx : 0;
  const initVideo0 = videoList0[initIdx0] ?? videoList0[0] ?? video;
  const initKey0 = initVideo0.url ?? `name:${initVideo0.name}:${initIdx0}`;
  const initScenario0 = snap0?.scenarios?.[initKey0];
  const [scenarioHookTitle, setScenarioHookTitle] = useState(initScenario0?.hook ?? "");
  const [scenarioOnScreen, setScenarioOnScreen] = useState(initScenario0?.onScreen ?? "");
  const [scenarioCaption, setScenarioCaption] = useState(initScenario0?.caption ?? "");
  const [scenarioEdited, setScenarioEdited] = useState(initScenario0?.edited ?? false);
  const [scenarioEditing, setScenarioEditing] = useState(false);
  const [scenarioSeed, setScenarioSeed] = useState(initScenario0?.seed ?? 0);
  const [scenarioBusy, setScenarioBusy] = useState(false);
  const scenarioValidation = scenarioOnScreen && scenarioCaption
    ? validateScenarioScript({ hook: scenarioHookTitle, onScreen: scenarioOnScreen, caption: scenarioCaption })
    : null;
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
  const [selectedVideoIdx, setSelectedVideoIdx] = useState(() =>
    snap0 && snap0.selectedVideoIdx >= 0 && snap0.selectedVideoIdx < videoList.length ? snap0.selectedVideoIdx : 0,
  );
  const [startNonce, setStartNonce] = useState(0);
  const activeVideo = videoList[selectedVideoIdx] ?? videoList[0] ?? video;
  const activeVideoKey = activeVideo.url ?? `name:${activeVideo.name}:${selectedVideoIdx}`;
  const [picked, setPicked] = useState(0);
  const [draft, setDraft] = useState<WorkshopDraft | null>(() => snap0?.drafts[activeVideoKey] ?? null);
  const storedDraft = useRef<WorkshopDraft | null>(snap0?.drafts[activeVideoKey] ?? null);
  const draftsByVideo = useRef<Record<string, WorkshopDraft>>({ ...(snap0?.drafts ?? {}) });
  const startedKeys = useRef<Set<string>>(new Set(Object.keys(snap0?.drafts ?? {})));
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
  const ready0 = snap0?.ready[activeVideoKey];
  const [finishedUrl, setFinishedUrl] = useState<string | null>(ready0?.url ?? null);
  const [readyOutputId, setReadyOutputId] = useState<string | undefined>(ready0?.outputId);
  const [readyScheduledFor, setReadyScheduledFor] = useState<string | null>(ready0?.scheduledFor ?? null);
  const [stage, setStage] = useState<Stage>(() =>
    snap0?.stage === "queued" && snap0.drafts[activeVideoKey] ? "queued" : ready0 ? "ready" : "draft",
  );
  // Готовые ролики хранятся по каждой подложке отдельно - переключатель «Видео 1 / Видео 2» показывает свой ролик.
  const readyByVideo = useRef<Record<string, PodlozhkaReadyResult>>({ ...(snap0?.ready ?? {}) });
  const readyKeyRef = useRef<string | null>(snap0?.readyKey ?? null);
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
  // В сценарном режиме пользователь видит и правит scenarioOnScreen (превью 9:16 рендерит именно его).
  // Именно этот текст обязан уйти в сборку - никогда не заглушка stubHookSuggestions.
  const scenarioScreenText = scenarioOnScreen.trim();
  // Хук в шапке = первая плашка текста, который реально уйдёт в рендер.
  const scenarioShownHook = scenarioScreenParagraphs(scenarioScreenText, 3)[0] ?? "";
  const sourceMode = Boolean(api.generateSourceCopy) && Boolean(sourceRef(activeVideo.url));
  const [sources, setSources] = useState<Record<string, OverlaySourceState>>(() => ({ ...(snap0?.sources ?? {}) }));
  const sourcesRef = useRef(sources);
  sourcesRef.current = sources;
  const [sourceBusy, setSourceBusy] = useState<Record<string, boolean>>({});
  const [sourceFailed, setSourceFailed] = useState<Record<string, string>>({});
  const sourceRequested = useRef<Set<string>>(new Set(Object.keys(snap0?.sources ?? {})));
  const [savingDraft, setSavingDraft] = useState(false);
  const sourceState = sources[activeVideoKey] ?? null;
  const renderMode: HookMode = sourceMode && sourceState ? renderStyleForLength(sourceState.length) : mode;

  const activeHeadline = sourceMode
    ? sourceState ? overlaySourceText(sourceState) : ""
    : mode === "scenario"
    ? scenarioScreenText
    : customHeadline ?? hooks[picked] ?? hooks[0]!;
  const activeExtraText = sourceMode
    ? sourceState?.length === "short" ? sanitizeOverlayExtraText(sourceState.extra) : ""
    : mode === "simple" ? sanitizeOverlayExtraText(extraText) : "";
  const text = renderMode === "simple" && activeExtraText ? composeOverlayHookText(activeHeadline, activeExtraText) : activeHeadline;

  const loadSimpleHooks = async (exclude?: string[]) => {
    const gen = apiRef.current.generateHooks;
    if (!gen) return;
    setSimpleHooksBusy(true);
    const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
    try {
      const res = await gen({ request, lang: uiLang, ...(delivery ? { delivery } : {}), ...(exclude?.length ? { exclude } : {}) });
      if (!alive.current || !res.ok || !res.hooks?.length) return;
      setAiSimpleHooks(res.hooks);
      setPicked(0);
      if (exclude?.length) {
        setCustomHeadline(null);
        userTouchedRef.current = false;
      }
      onHooksReady?.(res.hooks);
      if (!userTouchedRef.current && storedDraft.current) {
        const first = res.hooks[0]!;
        enqueueEdit(async () => {
          await apiRef.current.setHook({ id: storedDraft.current!.id, hookText: first });
        });
      }
    } catch {
      // keep fallback stub hooks
    } finally {
      if (alive.current) setSimpleHooksBusy(false);
    }
  };

  // Загружаем адаптацию из библиотеки успешных хуков через сервер (если пользователь ещё не задал свой текст вручную)
  useEffect(() => {
    if (sourceMode || mode !== "simple" || hooksRequestedRef.current || (externalHooks && externalHooks.length > 0)) return;
    if (!apiRef.current.generateHooks) return;
    hooksRequestedRef.current = true;
    void loadSimpleHooks();
  }, [mode, request, lang, externalHooks, delivery]);

  // Синхронизация выбранного заголовка из текстового чата OKI (например «2» / «Беру второй вариант» / свой текст)
  useEffect(() => {
    if (!externalHeadline) return;
    const clean = sanitizeOverlayHeadline(externalHeadline);
    if (!clean) return;
    userTouchedRef.current = true;
    if (sourceMode) {
      const key = activeVideoKeyRef.current;
      setSources((m) => (m[key] ? { ...m, [key]: { ...m[key]!, short: clean, length: "short", saved: false } } : m));
      return;
    }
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
    if (sourceMode) {
      const key = activeVideoKeyRef.current;
      setSources((m) => (m[key] ? { ...m, [key]: { ...m[key]!, extra: clean, saved: false } } : m));
      return;
    }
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
      const resolvePromise = target.directVideoUrl
        ? Promise.resolve(target.directVideoUrl)
        : apiRef.current.resolveUrl(target.url);
      void resolvePromise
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
      : target.url?.startsWith("overlay://")
        ? target.url
        : "";
    if (!chatPath) {
      setError((lang === "en" ? "Couldn't get the video. Upload it again with «+»." : "Не получилось взять видео. Загрузи его ещё раз через «+»."));
      return;
    }
    startedKeys.current.add(key);
    const currentMode = modeRef.current;
    const first = stubHookSuggestions(hookTopic(request), currentMode)[0]!;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      startedKeys.current.delete(key);
      if (activeVideoKeyRef.current === key) setError((lang === "en" ? "Saving the backing takes too long. Press «Retry»." : "Подложка сохраняется слишком долго. Нажми «Повторить»."));
    }, 45000);
    void apiRef.current
      .start({ chatPath, name: target.name, hookText: first, style: currentMode })
      .finally(() => clearTimeout(timer))
      .then((res) => {
        if (settled && !res.ok) return;
        settled = true;
        if (res.ok) {
          draftsByVideo.current[key] = res.draft;
          if (activeVideoKeyRef.current === key) {
            storedDraft.current = res.draft;
            setDraft(res.draft);
          }
        } else {
          startedKeys.current.delete(key);
          if (activeVideoKeyRef.current === key) setError(res.error || (lang === "en" ? "Couldn't save the backing. Press «Retry»." : "Не удалось сохранить подложку. Нажми «Повторить»."));
        }
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        startedKeys.current.delete(key);
        if (activeVideoKeyRef.current === key) setError((lang === "en" ? "Couldn't save the backing. Press «Retry»." : "Не удалось сохранить подложку. Нажми «Повторить»."));
      });
  }, [activeVideoKey, activeVideo.url, activeVideo.name, request, startNonce]);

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
    if (sourceMode ? !sourceState || !text.trim() : mode === "scenario" && !scenarioScreenText) return;
    // This is the exact manual text displayed at the moment of confirmation, not
    // a new AI completion or a caption regenerated after the user clicked Build.
    // Захватываем параметры до async-шагов: если пользователь переключится в другой чат
    // (unmount компонента), серверная постановка в сборку всё равно дойдёт до конца.
    const targetDraftId = draft.id;
    const targetMode = renderMode;
    const sourceCaption = sourceMode && sourceState ? sourceState.caption.trim() || activeHeadline : "";
    const targetText = text;
    const targetHeadline = activeHeadline;
    const targetExtraText = activeExtraText;
    const targetTopic = topic;
    const targetPersist = onPersist;
    const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";

    submitting.current = true;
    readyKeyRef.current = activeVideoKeyRef.current;
    setStage("building");
    setProgress(4);
    setError("");
    try {
      await editTail.current;
      // Описание к ролику генерируется само - человеку ничего писать не нужно.
      let auto = sourceCaption || (targetMode === "scenario" && scenarioEdited && scenarioCaption.trim() ? scenarioCaption.trim() : "");
      if (!auto) try {
        const gen = await apiRef.current.generateCaption?.({
          id: targetDraftId,
          hookText: targetText,
          style: targetMode,
          lang: uiLang,
          topic: targetTopic,
        });
        auto = gen?.ok ? (gen.caption ?? "").trim() : "";
      } catch {
        auto = "";
      }
      if (!auto) auto = fallbackPodlozhkaCaption(targetText, targetTopic, uiLang);
      if (alive.current) {
        setCaption(auto);
        setProgress((p) => Math.max(p, 50));
      }
      const safeCaption = auto.trim().slice(0, SCENARIO_CAPTION_MAX);
      const normalizedScenarioHook =
        targetMode === "scenario"
          ? scenarioScreenParagraphs(targetText, 3).join("\n\n").slice(0, SCENARIO_TEXT_MAX)
          : targetHeadline;
      const approvedScenario =
        targetMode === "scenario"
          ? { hookText: normalizedScenarioHook, caption: safeCaption }
          : undefined;
      // Один серверный апдейт подтверждает именно показанные хук, режим и описание до очереди.
      // Важно и для простого режима: выбор мог измениться до ответа о создании заготовки.
      const saved = await withNetRetry(() => apiRef.current.setMode({
        id: targetDraftId,
        style: targetMode,
        hookText: normalizedScenarioHook,
        ...(targetMode === "simple" ? { extraText: targetExtraText || null } : {}),
        caption: safeCaption,
      }));
      if (!saved.ok) {
        if (alive.current) {
          setStage("error");
          setError(saved.error || editError);
        }
        return;
      }
      if (alive.current) {
        keepDraft(saved.draft);
        setError("");
      }
      if (targetPersist && !(await targetPersist(targetDraftId))) {
        if (alive.current) {
          setStage("error");
          setError(uiLang === "en" ? "I couldn't save the project in this chat. Try again." : "Не получилось сохранить проект в этом чате. Попробуй ещё раз.");
        }
        return;
      }
      const res = await withNetRetry(() => apiRef.current.build({
        id: targetDraftId,
        lang: uiLang,
        ...(approvedScenario ? { approvedScenario } : {}),
      }));
      if (alive.current) {
        if (res.ok) {
          setProgress((p) => Math.max(p, 60));
          setStage("queued");
        } else {
          setStage("error");
          setError(res.error || (uiLang === "en" ? "Couldn't start the render. Try again." : "Не удалось собрать. Попробуй ещё раз."));
        }
      }
    } catch (err) {
      console.error("[OkiPodlozhkaFlow] assemble failed:", err);
      if (alive.current) {
        setStage("error");
        setError(assembleErrorText(err, uiLang));
      }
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
        readyByVideo.current[readyKeyRef.current ?? activeVideoKeyRef.current] = {
          url: result.url, outputId: result.outputId, scheduledFor: result.scheduledFor ?? null, caption: captionRef.current,
        };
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

  type ScenarioState = PodlozhkaScenarioState;
  const scenarioByVideo = useRef<Record<string, ScenarioState>>({ ...(snap0?.scenarios ?? {}) });
  const scenarioBusyKeys = useRef<Set<string>>(new Set());
  const scenarioRequested = useRef<Set<string>>(
    new Set(
      Object.entries(snap0?.scenarios ?? {})
        .filter(([, st]) => Boolean(st?.onScreen?.trim()))
        .map(([k]) => k),
    ),
  );
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;
  useEffect(() => {
    const emit = onSnapshotRef.current;
    if (!emit) return;
    emit({
      v: 1,
      mode,
      selectedVideoIdx,
      drafts: { ...draftsByVideo.current },
      scenarios: { ...scenarioByVideo.current },
      ready: { ...readyByVideo.current },
      customHeadline,
      extraText,
      caption,
      stage: stage === "building" || stage === "queued" ? "queued" : stage === "ready" ? "ready" : "draft",
      readyKey: readyKeyRef.current,
      ...(Object.keys(sources).length ? { sources } : {}),
    });
  }, [mode, selectedVideoIdx, draft, scenarioHookTitle, scenarioOnScreen, scenarioCaption, scenarioEdited, customHeadline, extraText, caption, stage, finishedUrl, sources]);
  const applyScenario = (key: string, st: ScenarioState) => {
    scenarioByVideo.current[key] = st;
    if (activeVideoKeyRef.current !== key) return;
    setScenarioHookTitle(st.hook);
    setScenarioOnScreen(st.onScreen);
    setScenarioCaption(st.caption);
    setScenarioEdited(st.edited);
    setScenarioSeed(st.seed);
  };
  // Сохраняем ручные правки текущей подложки в её собственный слот (не затираем сохранённый текст пустым стартовым state).
  useEffect(() => {
    const key = activeVideoKeyRef.current;
    const prev = scenarioByVideo.current[key];
    if (!prev) return;
    if (!scenarioOnScreen.trim() && !scenarioCaption.trim() && prev.onScreen.trim()) return;
    scenarioByVideo.current[key] = { ...prev, hook: scenarioHookTitle, onScreen: scenarioOnScreen, caption: scenarioCaption, edited: scenarioEdited };
  }, [scenarioHookTitle, scenarioOnScreen, scenarioCaption, scenarioEdited]);

  const loadScenarioPackage = async (nextSeed: number, key: string = activeVideoKeyRef.current) => {
    if (scenarioBusyKeys.current.has(key)) return;
    scenarioBusyKeys.current.add(key);
    scenarioRequested.current.add(key);
    if (activeVideoKeyRef.current === key) setScenarioBusy(true);
    try {
      const gen = apiRef.current.generateScenarioPackage;
      if (gen) {
        const res = await gen({ topic, variationSeed: nextSeed, lang: lang === "en" ? "en" : "ru" }).catch(() => null);
        if (!alive.current) return;
        if (res?.ok && res.script && res.script.onScreen?.trim()) {
          applyScenario(key, { hook: res.script.hook, onScreen: res.script.onScreen, caption: res.script.caption, seed: nextSeed, edited: true });
          return;
        }
      }
      const fb = buildFallbackScenarioScript({ topic, variationSeed: nextSeed });
      if (alive.current) applyScenario(key, { hook: fb.hook, onScreen: fb.onScreen, caption: fb.caption, seed: nextSeed, edited: false });
    } finally {
      scenarioBusyKeys.current.delete(key);
      if (alive.current && activeVideoKeyRef.current === key) setScenarioBusy(false);
    }
  };

  // На каждую подложку - свой текст от нейросети: сразу при открытии и при переключении.
  useEffect(() => {
    if (sourceMode || mode !== "scenario") return;
    const key = activeVideoKey;
    const stored = scenarioByVideo.current[key];
    setScenarioBusy(scenarioBusyKeys.current.has(key));
    if (stored && stored.onScreen.trim()) {
      applyScenario(key, stored);
      return;
    }
    setScenarioHookTitle("");
    setScenarioOnScreen("");
    setScenarioCaption("");
    setScenarioEdited(false);
    setScenarioSeed(selectedVideoIdx * 100 + 1);
    if (!scenarioRequested.current.has(key)) void loadScenarioPackage(selectedVideoIdx * 100 + 1, key);
  }, [mode, activeVideoKey]);

  const locked = openingDraft || (stage !== "draft" && stage !== "error");
  // Переключать видео нельзя только пока идёт сборка; после готовности можно открыть другой ролик.
  const pickerLocked = openingDraft || stage === "building" || stage === "queued";
  const firstPickRef = useRef(true);
  useEffect(() => {
    if (firstPickRef.current) { firstPickRef.current = false; return; }
    if (stage === "building" || stage === "queued") return;
    const done = readyByVideo.current[activeVideoKey];
    if (done) {
      setFinishedUrl(done.url);
      setReadyOutputId(done.outputId);
      setReadyScheduledFor(done.scheduledFor);
      setCaption(done.caption);
      setCopied(false);
      setStage("ready");
    } else if (stage !== "draft") {
      setFinishedUrl(null);
      setReadyOutputId(undefined);
      setCaption("");
      setError("");
      setStage("draft");
    }
  }, [activeVideoKey]);
  const createNext = () => {
    // Новый цикл прямо в чате: следующая ещё не собранная подложка, иначе свежая заготовка на текущей.
    const nextIdx = videoList.findIndex((item, idx) => {
      const key = item.url ?? ("name:" + item.name + ":" + idx);
      return !readyByVideo.current[key];
    });
    if (nextIdx >= 0 && nextIdx !== selectedVideoIdx) {
      setSelectedVideoIdx(nextIdx);
      return;
    }
    const key = activeVideoKeyRef.current;
    if (nextIdx < 0) for (const k of Object.keys(readyByVideo.current)) delete readyByVideo.current[k];
    delete readyByVideo.current[key];
    delete draftsByVideo.current[key];
    startedKeys.current.delete(key);
    setFinishedUrl(null);
    setReadyOutputId(undefined);
    setCaption("");
    setCopied(false);
    setError("");
    setStage("draft");
    setStartNonce((n) => n + 1);
    if (sourceMode) void loadSource(selectedVideoIdx, true);
    else if (mode === "scenario") void loadScenarioPackage(scenarioSeed + 1, key);
  };

  function emptySource(duration: number | null): OverlaySourceState {
    return { scene: "", duration, hooks: [], short: "", long: "", extra: "", caption: "", length: initialLength ?? defaultTextLength(modeRef.current) };
  }

  async function loadSource(idx: number, rewrite = false) {
    const gen = apiRef.current.generateSourceCopy;
    const item = videoList[idx];
    if (!gen || !item) return;
    const key = item.url ?? `name:${item.name}:${idx}`;
    const source = sourceRef(item.url);
    if (!source) return;
    sourceRequested.current.add(key);
    setSourceBusy((m) => ({ ...m, [key]: true }));
    setSourceFailed((m) => ({ ...m, [key]: "" }));
    const prev = sourcesRef.current[key];
    const others = Object.entries(sourcesRef.current)
      .filter(([k]) => k !== key || rewrite)
      .flatMap(([, s]) => s.hooks)
      .slice(-12)
      .map((h) => h.slice(0, 300));
    const uiLang: "ru" | "en" = lang === "en" ? "en" : "ru";
    try {
      const res = await gen({
        source,
        request: request.slice(0, 1200),
        mode: modeRef.current,
        lang: uiLang,
        ...(delivery ? { delivery } : {}),
        ...(others.length ? { exclude: others } : {}),
        hasTopic: Boolean(topic) || (Boolean(request.trim()) && !/^(простой|сценарный) ролик/u.test(request.trim())),
      });
      if (!alive.current) return;
      if (!res.ok) {
        setSourceFailed((m) => ({ ...m, [key]: res.error }));
        if (!prev) setSources((m) => ({ ...m, [key]: emptySource(item.duration ?? null) }));
        return;
      }
      const c = res.copy;
      const next: OverlaySourceState = {
        scene: c.scene,
        duration: c.duration ?? item.duration ?? null,
        hooks: c.hooks,
        short: !rewrite && externalHeadline && idx === 0 ? sanitizeOverlayHeadline(externalHeadline) : c.hooks[0] ?? "",
        long: c.longText,
        extra: prev?.extra ?? "",
        caption: c.caption,
        length: prev?.length ?? (externalHeadline ? "short" : initialLength ?? defaultTextLength(modeRef.current)),
      };
      sourcesRef.current = { ...sourcesRef.current, [key]: next };
      setSources((m) => ({ ...m, [key]: next }));
      if (activeVideoKeyRef.current === key) onHooksReady?.(c.hooks);
      const d = draftsByVideo.current[key];
      if (d && d.status === "draft") {
        enqueueEdit(async () => {
          const saved = await apiRef.current.setMode({
            id: d.id,
            style: renderStyleForLength(next.length),
            hookText: overlaySourceText(next),
            caption: next.caption.slice(0, SCENARIO_CAPTION_MAX),
          });
          if (saved.ok) keepDraft(saved.draft, key);
        });
      }
    } catch {
      if (alive.current) {
        setSourceFailed((m) => ({ ...m, [key]: uiLang === "en" ? "Couldn't write the text. Try again." : "Не получилось написать текст. Попробуй ещё раз." }));
        if (!prev) setSources((m) => ({ ...m, [key]: emptySource(item.duration ?? null) }));
      }
    } finally {
      if (alive.current) setSourceBusy((m) => ({ ...m, [key]: false }));
    }
  }

  // Свой текст на каждый исходник: текущий сразу, остальные следом.
  useEffect(() => {
    if (!sourceMode) return;
    const order = [selectedVideoIdx, ...videoList.map((_, i) => i).filter((i) => i !== selectedVideoIdx)].slice(0, 10);
    const todo = order.filter((idx) => {
      const item = videoList[idx]!;
      const key = item.url ?? `name:${item.name}:${idx}`;
      if (sourceRequested.current.has(key)) return false;
      sourceRequested.current.add(key);
      setSourceBusy((m) => ({ ...m, [key]: true }));
      return true;
    });
    if (!todo.length) return;
    void (async () => {
      for (const idx of todo) {
        if (!alive.current) return;
        await loadSource(idx);
      }
    })();
  }, [sourceMode, activeVideoKey, videoList.length]);

  const externalKey = externalHooks?.join("\n") ?? "";
  const lastExternalKey = useRef(externalKey);
  useEffect(() => {
    if (!sourceMode || !externalHooks?.length || externalKey === lastExternalKey.current) return;
    lastExternalKey.current = externalKey;
    const key = activeVideoKeyRef.current;
    const list = [...externalHooks];
    setSources((m) => (m[key] ? { ...m, [key]: { ...m[key]!, hooks: list, short: list[0]!, saved: false } } : m));
  }, [externalKey, sourceMode]);

  const patchSource = (patch: Partial<OverlaySourceState>) => {
    const key = activeVideoKeyRef.current;
    setSources((m) => (m[key] ? { ...m, [key]: { ...m[key]!, ...patch, saved: false } } : m));
    if (patch.short !== undefined) onSelectionChange?.({ headline: patch.short, extraText: activeExtraText || null });
  };

  const saveSourceDraft = async () => {
    const st = sourcesRef.current[activeVideoKeyRef.current];
    const key = activeVideoKeyRef.current;
    const d = storedDraft.current;
    const save = apiRef.current.saveDraft;
    if (!st || !d || !save || savingDraft) return;
    setSavingDraft(true);
    setError("");
    try {
      await editTail.current;
      const style = renderStyleForLength(st.length);
      const body = overlaySourceText(st);
      const hookText = style === "scenario" ? normalizeLongText(body) : st.extra.trim() ? composeOverlayHookText(body, st.extra) : body;
      const res = await save({ id: d.id, style, hookText, caption: (st.caption.trim() || body).slice(0, SCENARIO_CAPTION_MAX) });
      if (!alive.current) return;
      if (!res.ok) {
        setError(res.error || editError);
        return;
      }
      setSources((m) => (m[key] ? { ...m, [key]: { ...m[key]!, saved: true } } : m));
    } catch {
      if (alive.current) setError(editError);
    } finally {
      if (alive.current) setSavingDraft(false);
    }
  };

  return (
    <div className="min-w-0 space-y-3 pl-10" data-testid="oki-podlozhka" data-stage={stage} data-project={draft?.id ?? ""}>
      {!draft && (
      <div
        className="flex w-full min-w-0 max-w-sm items-center gap-3 rounded-2xl bg-muted p-2.5"
        data-testid="oki-podlozhka-video"
        data-video-name={activeVideo.name}
      >
        <span className="flex aspect-[9/16] w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[#1f1f1f]">
          {activeVideo.posterUrl ? (
            <img src={activeVideo.posterUrl} alt="" className="size-full object-cover" />
          ) : (
            <Film className="size-4 text-muted-foreground" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{activeVideo.name}</span>
          <span className="block text-xs text-muted-foreground">
            {error ? (lang === "en" ? "The backing wasn't saved" : "Подложка не сохранилась") : (lang === "en" ? "Saving the backing..." : "Сохраняю подложку...")}
          </span>
        </span>
        {error && (
          <button
            type="button"
            onClick={() => { setError(""); setStartNonce((n) => n + 1); }}
            data-testid="oki-podlozhka-retry"
            className="min-h-8 shrink-0 cursor-pointer rounded-full border border-border px-3 text-xs font-medium text-foreground hover:border-foreground/40"
          >
            Повторить
          </button>
        )}
      </div>
      )}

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
                disabled={pickerLocked}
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

      {sourceMode && (stage === "draft" || stage === "error") && (
        <OverlaySourceCard
          lang={lang}
          mode={mode}
          state={sourceState}
          busy={Boolean(sourceBusy[activeVideoKey])}
          failed={sourceFailed[activeVideoKey] ?? ""}
          locked={locked}
          canAct={Boolean(draft)}
          canBuild={canBuild}
          saving={savingDraft}
          videoUrl={videoUrl}
          posterUrl={activeVideo.posterUrl}
          onChange={patchSource}
          onRewrite={() => void loadSource(selectedVideoIdx, true)}
          onBuild={() => void assemble()}
          onSave={() => void saveSourceDraft()}
        />
      )}

      {!sourceMode && mode === "scenario" && (stage === "draft" || stage === "error") && (
        <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3.5" data-testid="oki-scenario-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">{(lang === "en" ? "Scenario set right in the chat" : "Сценарный комплект прямо в чате")}</p>
              {scenarioBusy && !scenarioScreenText ? (
                <p className="mt-0.5 text-xs text-muted-foreground" data-testid="oki-scenario-writing">{(lang === "en" ? "Writing the text..." : "Пишу текст...")}</p>
              ) : scenarioShownHook ? (
                <p className="mt-0.5 truncate text-xs text-muted-foreground" data-testid="oki-scenario-hook-title">
                  {lang === "en" ? "Hook: " : "Хук: "}{scenarioShownHook}
                </p>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={locked}
                onClick={() => setScenarioEditing((v) => !v)}
                data-testid="oki-scenario-edit-toggle"
                className="inline-flex h-8 cursor-pointer items-center rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40 disabled:opacity-50"
              >
                {scenarioEditing ? (lang === "en" ? "Done" : "Готово") : (lang === "en" ? "Edit text" : "Изменить текст")}
              </button>
              <button
                type="button"
                disabled={locked || scenarioBusy}
                onClick={() => void loadScenarioPackage(scenarioSeed + 1, activeVideoKey)}
                data-testid="oki-scenario-rewrite"
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40 disabled:opacity-50"
              >
                <RefreshCw className={cn("size-3", scenarioBusy && "animate-spin")} aria-hidden="true" />
                {scenarioBusy ? (lang === "en" ? "Writing..." : "Пишу...") : (lang === "en" ? "Rewrite" : "Переписать")}
              </button>
            </div>
          </div>

          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_196px] sm:items-start">
            <div className="min-w-0 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{(lang === "en" ? "On-screen text (200-300 characters, ending on «...» or «:»)" : "Текст на видео (200-300 знаков, обрыв на «...» или «:»)")}</span>
                  <span data-testid="oki-scenario-onscreen-count">{scenarioOnScreen.length} {lang === "en" ? "ch." : "зн."}</span>
                </div>
                <textarea
                  value={scenarioOnScreen}
                  disabled={locked || scenarioBusy}
                  placeholder={scenarioBusy ? (lang === "en" ? "Writing the text..." : "Пишу текст...") : undefined}
                  rows={4}
                  onChange={(e) => setScenarioOnScreen(e.target.value)}
                  data-testid="oki-scenario-onscreen"
                  className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-foreground focus:border-foreground focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{(lang === "en" ? "Caption (1,400 - 1,950 characters, 5 acts, CTA, no hashtags)" : "Описание (1 400 - 1 950 знаков, 5 актов, CTA, без хэштегов)")}</span>
                  <span data-testid="oki-scenario-caption-count">{scenarioCaption.length} {lang === "en" ? "ch." : "зн."}</span>
                </div>
                <textarea
                  value={scenarioCaption}
                  disabled={locked || scenarioBusy}
                  placeholder={scenarioBusy ? (lang === "en" ? "Writing the text..." : "Пишу текст...") : undefined}
                  rows={6}
                  onChange={(e) => {
                    setScenarioCaption(e.target.value);
                    setScenarioEdited(true);
                  }}
                  data-testid="oki-scenario-description"
                  className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-foreground focus:border-foreground focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div
              className="order-first mx-auto w-full max-w-[200px] min-w-0 space-y-1.5 sm:order-last sm:mx-0 sm:max-w-[196px]"
              data-testid="oki-podlozhka-preview-wrap"
            >
              <PodlozhkaPreview
                videoUrl={videoUrl}
                posterUrl={activeVideo.posterUrl}
                text={scenarioOnScreen}
                mode="scenario"
                emptyLabel={(lang === "en" ? "9:16 frame preview" : "Превью кадра 9:16")}
                testId="oki-podlozhka-preview"
              />
              <p className="text-center text-[11px] leading-snug text-muted-foreground">
                {(lang === "en" ? "9:16 preview - this is how the text sits on the frame" : "Превью 9:16 - так текст ляжет на кадр")}
              </p>
            </div>
          </div>

          {scenarioValidation && !scenarioValidation.ok && (
            <p className="text-[11px] text-muted-foreground" data-testid="oki-scenario-validation-hint">
              {lang === "en" ? `Check the length and structure of the scenario format before rendering (${scenarioValidation.errors.length} notes).` : `Проверь длину и структуру сценарного формата перед сборкой (${scenarioValidation.errors.length} замечан.).`}
            </p>
          )}

          {canBuild && (
            <button
              type="button"
              disabled={!draft || locked || scenarioBusy || !scenarioOnScreen.trim()}
              onClick={() => void assemble()}
              data-testid="oki-scenario-create-video"
              className="min-h-10 cursor-pointer rounded-full bg-foreground px-4 text-xs font-semibold text-background disabled:opacity-50"
            >
              {(lang === "en" ? "Create video" : "Создать видео")}
            </button>
          )}
        </div>
      )}

      {!sourceMode && mode === "simple" && (stage === "draft" || stage === "error") && (
        <div className="min-w-0 space-y-3 rounded-2xl border border-border bg-card p-3.5" data-testid="oki-simple-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">{(lang === "en" ? "Simple reel right in the chat" : "Простой ролик прямо в чате")}</p>
              {simpleHooksBusy ? (
                <p className="mt-0.5 text-xs text-muted-foreground" data-testid="oki-simple-writing">{(lang === "en" ? "Writing hook options..." : "Пишу варианты хуков...")}</p>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {(lang === "en" ? "Pick a hook or edit the text right here" : "Выбери готовый хук или поправь текст прямо здесь")}
                </p>
              )}
            </div>
            {apiRef.current.generateHooks && (
              <button
                type="button"
                disabled={locked || simpleHooksBusy}
                onClick={() => void loadSimpleHooks(hooks)}
                data-testid="oki-simple-rewrite"
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-3 text-xs font-medium text-foreground hover:border-foreground/40 disabled:opacity-50"
              >
                <RefreshCw className={cn("size-3", simpleHooksBusy && "animate-spin")} aria-hidden="true" />
                {simpleHooksBusy ? (lang === "en" ? "Writing..." : "Пишу...") : (lang === "en" ? "Other options" : "Другие варианты")}
              </button>
            )}
          </div>

          <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_196px] sm:items-start">
            <div className="min-w-0 space-y-3">
              {hooks.length > 0 && (
                <div className="space-y-1.5" role="radiogroup" aria-label={(lang === "en" ? "Hook options" : "Варианты хуков")}>
                  <span className="text-[11px] text-muted-foreground">{(lang === "en" ? "Hook options" : "Варианты хука")}</span>
                  <div className="flex flex-col gap-1.5">
                    {hooks.map((h, idx) => {
                      const active = customHeadline === null && idx === picked;
                      return (
                        <button
                          key={`${idx}-${h.slice(0, 24)}`}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={locked}
                          onClick={() => {
                            userTouchedRef.current = true;
                            setPicked(idx);
                            setCustomHeadline(null);
                            const currentDraft = storedDraft.current;
                            if (currentDraft) {
                              const nextFull = activeExtraText ? composeOverlayHookText(h, activeExtraText) : h;
                              enqueueEdit(async () => {
                                await apiRef.current.setHook({ id: currentDraft.id, hookText: nextFull });
                              });
                            }
                          }}
                          data-testid={`oki-simple-hook-option-${idx}`}
                          className={cn(
                            "w-full cursor-pointer rounded-xl border px-3 py-2 text-left text-xs leading-snug transition-colors disabled:opacity-50",
                            active
                              ? "border-foreground bg-foreground text-background font-medium"
                              : "border-border bg-muted text-foreground hover:border-foreground/40",
                          )}
                        >
                          {h}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] text-muted-foreground" htmlFor={`oki-simple-headline-${activeVideoKey}`}>
                  {(lang === "en" ? "On-screen text" : "Текст на видео")}
                </label>
                <textarea
                  id={`oki-simple-headline-${activeVideoKey}`}
                  value={activeHeadline}
                  disabled={locked}
                  rows={3}
                  onChange={(e) => {
                    userTouchedRef.current = true;
                    setCustomHeadline(e.target.value);
                  }}
                  data-testid="oki-simple-headline"
                  className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs leading-relaxed text-foreground focus:border-foreground focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-muted-foreground" htmlFor={`oki-simple-extra-${activeVideoKey}`}>
                  {(lang === "en" ? "Subtitle (optional)" : "Подзаголовок (опционально)")}
                </label>
                <input
                  id={`oki-simple-extra-${activeVideoKey}`}
                  type="text"
                  value={extraText}
                  disabled={locked}
                  placeholder={(lang === "en" ? "A short note under the hook" : "Короткое пояснение под хуком")}
                  onChange={(e) => setExtraText(e.target.value)}
                  data-testid="oki-simple-extra"
                  className="w-full min-w-0 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-foreground focus:outline-none disabled:opacity-60"
                />
              </div>
            </div>

            <div
              className="order-first mx-auto w-full max-w-[200px] min-w-0 space-y-1.5 sm:order-last sm:mx-0 sm:max-w-[196px]"
              data-testid="oki-podlozhka-preview-wrap"
            >
              <PodlozhkaPreview
                videoUrl={videoUrl}
                posterUrl={activeVideo.posterUrl}
                text={text}
                mode="simple"
                emptyLabel={(lang === "en" ? "9:16 frame preview" : "Превью кадра 9:16")}
                testId="oki-podlozhka-preview"
              />
              <p className="text-center text-[11px] leading-snug text-muted-foreground">
                {(lang === "en" ? "9:16 preview - this is how the text sits on the frame" : "Превью 9:16 - так текст ляжет на кадр")}
              </p>
            </div>
          </div>

          {canBuild && (
            <button
              type="button"
              disabled={!draft || locked || !text.trim()}
              onClick={() => void assemble()}
              data-testid="oki-simple-create-video"
              className="min-h-10 cursor-pointer rounded-full bg-foreground px-4 text-xs font-semibold text-background disabled:opacity-50"
            >
              {(lang === "en" ? "Create video" : "Создать видео")}
            </button>
          )}
        </div>
      )}

      {stage === "building" ? (
        <PodlozhkaProgress lang={lang} progress={progress} />
      ) : stage === "queued" || stage === "ready" || stage === "checking-ended" ? (
        <div className="min-w-0 space-y-2" data-testid="oki-podlozhka-done" aria-live="polite">
          {stage === "ready" && finishedUrl ? (
            <>
              <ReadyPlayback
                url={finishedUrl}
                lang={lang}
                hookText={text}
                caption={caption}
                captionCopied={copied}
                onCopyCaption={() => {
                  void navigator.clipboard?.writeText(caption).then(() => setCopied(true)).catch(() => undefined);
                }}
              />
              <ReadyReelNextSteps
                lang={lang}
                outputId={readyOutputId}
                initialScheduledFor={readyScheduledFor}
                hookText={text}
                planToMediaPlan={apiRef.current.planToMediaPlan}
                onOpenMediaPlan={onOpenMediaPlan}
                onSuggestPrompt={onSuggestPrompt}
                chatBusy={chatBusy}
                onCreateNext={createNext}
              />
            </>
          ) : (
            <>
              {stage === "queued" ? (
                <PodlozhkaProgress lang={lang} progress={progress} />
              ) : (
                <>
                  <OkiLine>
                    {lang === "en"
                      ? "Rendering is taking longer than usual. Tap Refresh status to check again right here."
                      : "Сборка занимает больше обычного. Нажми «Обновить статус», чтобы проверить готовность прямо здесь."}
                  </OkiLine>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setStage("queued")}
                      className={readySecondaryBtn}
                      data-testid="oki-podlozhka-refresh"
                    >
                      <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                      {lang === "en" ? "Refresh status" : "Обновить статус"}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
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
