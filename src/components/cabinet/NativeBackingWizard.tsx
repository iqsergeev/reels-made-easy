import { NativeCaptionAction } from "./NativeCaptionAction";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MOBILE_PRODUCTION_ACTION_DOCK_ID } from "./MobileProductionActionDock";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, ChevronLeft, FolderOpen, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatAccount } from "@/lib/chat-account";
import type { ReachBacking } from "@/lib/reach-section.functions";
import { useLang } from "@/lib/i18n";
import {
  selectBackingHooks,
  replaceBackingHook,
  type ClipHookState,
  type HookAngle,
  type HookContext,
} from "@/lib/offline-backing-hooks";
import { preparedWorkshopStoryBrief } from "@/lib/production-text-brief";
import { WORKSHOP_STORY_IDEAS, workshopStoryIdea, type WorkshopStoryIdea } from "@/lib/workshop-story-ideas";
import { makeScenarioDrafts } from "@/lib/scenario-samples.functions";
import { generateHookPreview } from "@/lib/hook-preview.functions";
import { addWorkshopDrafts, buildWorkshopDrafts, saveNativeWorkshopReview } from "@/lib/workshop-drafts.functions";
import { WORKSHOP_ADD_MAX, type WorkshopDraft } from "@/lib/workshop-drafts";
import { reviewedWorkshopHeadline, workshopHeadlineText } from "@/lib/workshop-headline-review";
import { reviewedWorkshopScenario } from "@/lib/workshop-scenario-review";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { SCENARIO_TEXT_MAX } from "@/lib/scenario-samples";
import { HOOK_TEXT_MAX } from "@/lib/hook-text";
import { type TextBackground, type TextStyle } from "@/lib/text-style";
import { cn } from "@/lib/utils";
import { restoreOrphanUiLocks } from "@/lib/file-picker-ui";
import {
  readNativeReviewJournal,
  writeNativeReviewJournal,
  type NativeReviewJournal,
} from "@/lib/native-backing-review-journal";
import { BackingThumb } from "./BackingThumb";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { ProductionAuthorPicker } from "./ProductionAuthorPicker";

type Copy = { hook: string; caption: string };
type Position = "auto" | "top" | "center" | "bottom";
type WizardClip = {
  position?: Position;
  background?: TextBackground;
  backing: ReachBacking;
  hooks: ClipHookState;
  selected: string;
};
type ReviewRow = {
  backing: ReachBacking;
  draft: WorkshopDraft;
  copy: Copy;
  expectedVersion: string | null;
  versionConflict?: boolean;
};
type Mode = "simple" | "scenario";
type Lang = "ru" | "en";
type HookBankMeta = {
  hooks: string[];
  source: "ai" | "templates";
  hasMemory: boolean;
  hasAccountAnalysis: boolean;
};
type ScopeGeneration = { key: string; epoch: number };
type PreparedJob = {
  requestId: string;
  mode: Mode;
  lang: Lang;
  accountId: string;
  idea: WorkshopStoryIdea;
  scope: ScopeGeneration;
  clips: WizardClip[];
};

const DEFAULT_WIZARD_BG: TextBackground = "dark";

const captionFor = (angle: HookAngle, lang: Lang): string => {
  const bank: Record<Lang, Record<HookAngle, string>> = {
    ru: {
      "quick-check": "Начни с короткой проверки: назови одну вещь, от которой зависит следующий шаг.",
      tradeoff: "Сравни два подхода по одному критерию. Что важнее прямо сейчас: скорость или возможность спокойно всё поправить?",
      "small-detail": "Покажи деталь, которую действительно видно. Объясни в одном предложении, почему она важна.",
      "first-step": "Сделай первый шаг небольшим и понятным. Его легче повторить, чем сразу пытаться решить всё.",
      myth: "Попробуй более простой вариант, прежде чем усложнять. Сравни оба подхода по важному для тебя критерию.",
      "missed-step": "Остановись на минуту перед следующим шагом. Проверь, что понадобится сразу после него.",
      "specific-question": "Один точный вопрос делает выбор понятнее. Напиши короткий ответ и начни с него.",
    },
    en: {
      "quick-check": "Start with a quick check: pick the one thing that matters for the next step.",
      tradeoff: "Compare two approaches by one thing: speed or the freedom to make changes later.",
      "small-detail": "Point out a detail people can actually see. Then explain why it matters in one sentence.",
      "first-step": "Make the first step small and clear. That's easier to repeat than trying to solve everything at once.",
      myth: "Try the simpler approach before adding more steps. Compare the two on what matters to you.",
      "missed-step": "Pause for a minute before going ahead. Check what you'll need on the next step.",
      "specific-question": "One precise question can make a choice clearer. Write a short answer and start there.",
    },
  };
  return bank[lang][angle];
};

const toInput = ({ path, name, size, contentType }: ReachBacking) => ({ path, name, size, contentType });

function clipTextStyle(clip: Pick<WizardClip, "position" | "background">): TextStyle {
  const background: TextBackground = clip.background ?? DEFAULT_WIZARD_BG;
  return {
    background,
    align: "center",
    ...(clip.position && clip.position !== "auto" ? { position: clip.position } : {}),
  };
}

function sameTextStyle(a?: Partial<TextStyle> | null, b?: Partial<TextStyle> | null): boolean {
  return (
    (a?.background ?? DEFAULT_WIZARD_BG) === (b?.background ?? DEFAULT_WIZARD_BG) &&
    (a?.align ?? "center") === (b?.align ?? "center") &&
    (a?.position ?? undefined) === (b?.position ?? undefined)
  );
}

function Card({ step, title, lead, headingRef, children }: {
  step: number; title: string; lead: string; headingRef: React.Ref<HTMLHeadingElement>; children: ReactNode;
}) {
  return (
    <section
      className="min-w-0 rounded-2xl border border-border bg-muted/35 p-3.5 sm:p-5"
      aria-labelledby={`native-backing-step-title-${step}`}
      data-testid={`native-backing-step-${step}`}
    >
      <h2
        id={`native-backing-step-title-${step}`}
        ref={headingRef}
        tabIndex={-1}
        className="flex items-center gap-2 text-lg font-bold focus:outline-none"
      >
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-sm text-background">
          {step}
        </span>
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{lead}</p>
      {children}
    </section>
  );
}

function Strip({ clips, current, onPick, label }: {
  clips: readonly ReachBacking[]; current: number; onPick: (index: number) => void; label: string;
}) {
  return (
    <div className="mt-4 flex min-w-0 gap-2 overflow-x-auto py-1" aria-label={label} data-testid="native-backing-clip-strip">
      {clips.map((clip, i) => (
        <button
          type="button"
          key={clip.path}
          aria-pressed={current === i}
          onClick={() => onPick(i)}
          data-testid={`native-backing-clip-${i}`}
          className={cn(
            "flex h-10 max-w-[46%] shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 text-xs",
            current === i ? "border-foreground font-semibold" : "border-border",
          )}
        >
          <span className="relative size-6 shrink-0 overflow-hidden rounded-full bg-muted">
            <BackingThumb backing={clip} save={false} />
          </span>
          <span className="truncate" title={clip.name}>
            {clip.name.length > 22 ? (i + 1) + " · " + clip.name.slice(-13) : clip.name}
          </span>
        </button>
      ))}
    </div>
  );
}

export function NativeBackingWizard({
  slot,
  selected,
  backings = selected,
  savedDrafts,
  accounts,
  ownerId,
  demoRemaining,
  active,
  onSaved,
  onMade,
  onQueued,
  onOpenPlan,
  onOpenMediaplan,
  onOpenLibrary,
  onBusy,
  onStepChange,
  onReviewIds,
}: {
  slot?: ReactNode;
  selected: readonly ReachBacking[];
  backings?: readonly ReachBacking[];
  savedDrafts?: readonly WorkshopDraft[] | null | undefined;
  accounts: readonly ChatAccount[];
  ownerId: string;
  demoRemaining?: number | undefined;
  active: boolean;
  onSaved: (drafts: WorkshopDraft[]) => void;
  onMade?: ((paths: string[]) => void) | undefined;
  onQueued: () => void;
  onOpenPlan?: (() => void) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
  onOpenLibrary?: (() => void) | undefined;
  onBusy?: ((busy: boolean) => void) | undefined;
  onStepChange?: ((step: 1 | 2 | 3) => void) | undefined;
  onReviewIds?: ((ids: string[]) => void) | undefined;
}) {
  const { lang } = useLang();
  const t = (ru: string, en: string) => (lang === "en" ? en : ru);
  const make = useServerFn(makeScenarioDrafts);
  const reviewSource = useServerFn(generateHookPreview);
  const add = useServerFn(addWorkshopDrafts);
  const build = useServerFn(buildWorkshopDrafts);
  const saveReview = useServerFn(saveNativeWorkshopReview);
  const group = useId();
  const [actionDock, setActionDock] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!active || typeof window.matchMedia !== "function") {
      setActionDock(null);
      return;
    }
    const desktop = window.matchMedia("(min-width: 64rem)");
    const sync = () => setActionDock(desktop.matches ? null : document.getElementById(MOBILE_PRODUCTION_ACTION_DOCK_ID));
    sync();
    desktop.addEventListener?.("change", sync);
    return () => desktop.removeEventListener?.("change", sync);
  }, [active]);

  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const task = useRef<PreparedJob | null>(null);
  const creating = useRef(false);
  const saving = useRef(false);
  const building = useRef(false);
  const choosing = useRef(false);
  const beginAbort = useRef<AbortController | null>(null);

  const [bankState, setBankState] = useState<{ scope: ScopeGeneration; bank: HookBankMeta | null } | null>(null);
  const [bankError, setBankError] = useState("");
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [clipIndex, setClipIndex] = useState(0);
  const [clips, setClips] = useState<WizardClip[]>([]);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const rowRef = useRef<ReviewRow[]>([]);
  const [journal, setJournal] = useState<NativeReviewJournal | null>(null);
  const [journalAvailable, setJournalAvailable] = useState(true);
  const [reviewLang, setReviewLang] = useState<Lang>(lang);
  const [mode, setMode] = useState<Mode>("simple");
  const [account, setAccount] = useState("");
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const instagram = accounts.filter((item) => item.platform === "instagram");
  const [sourceChosen, setSourceChosen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [idea, setIdea] = useState<WorkshopStoryIdea>("one-clip");
  const [prepared, setPrepared] = useState(false);
  const [retrySave, setRetrySave] = useState(false);
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [plan, setPlan] = useState(false);
  const [lastBuiltCount, setLastBuiltCount] = useState(0);

  useEffect(() => {
    if (!sourceChosen && stage === 1 && !busy && instagram.length === 1) {
      setAccount(instagram[0]!.id);
      setSourceChosen(true);
    }
  }, [sourceChosen, stage, busy, instagram]);

  const count = Math.min(
    selected.length,
    WORKSHOP_ADD_MAX,
    demoRemaining === undefined ? WORKSHOP_ADD_MAX : Math.max(1, demoRemaining),
  );
  const readyAccount = accounts.some((item) => item.id === account && item.platform === "instagram") ? account : "";
  const key = JSON.stringify([ownerId, lang, readyAccount, active]);
  const source = useRef<ScopeGeneration>({ key, epoch: 0 });
  if (source.current.key !== key) source.current = { key, epoch: source.current.epoch + 1 };
  const effectiveBank = bankState?.scope === source.current ? bankState.bank : null;
  const selectionKey = JSON.stringify(selected.slice(0, count).map(({ path }) => path));
  const selectedNow = useRef(selectionKey);
  selectedNow.current = selectionKey;

  const clipContext = (index: number): HookContext => ({
    now: 0,
    lang,
    topic: "general",
    ownerId,
    clipSeed: `clip-${index}`,
  });
  const sourceId = (scope: ScopeGeneration) => `native:${scope.epoch}:${scope.key}`;

  function hookSourceLabel(bank: HookBankMeta | null): string {
    if (bank?.hasMemory && bank?.hasAccountAnalysis) return t("Из «Базы знаний о тебе» и Instagram", "From Knowledge base about you & Instagram");
    if (bank?.hasMemory) return t("Из «Базы знаний о тебе»", "From Knowledge base about you");
    if (bank?.hasAccountAnalysis) return t("Из разбора Instagram", "From Instagram analysis");
    if (bank?.source === "ai") return t("Подобрано ИИ", "AI generated");
    return t("Базовый пример", "Starter example");
  }

  function materialize(
    list: readonly ReachBacking[],
    bank: HookBankMeta | null,
    scope: ScopeGeneration,
    preserve?: ReadonlyMap<string, WizardClip>,
  ): WizardClip[] {
    const batch: WizardClip[] = [];
    const aiPool = bank && (bank.source === "ai" || bank.hasMemory || bank.hasAccountAnalysis)
      ? [...new Set(bank.hooks.map(workshopHeadlineText).filter(Boolean))]
      : [];
    const label = hookSourceLabel(bank);
    for (const [index, backing] of list.entries()) {
      const kept = preserve?.get(backing.path);
      if (kept && kept.hooks.scope === sourceId(scope)) {
        batch.push(kept);
        continue;
      }
      const offline = selectBackingHooks({ ...clipContext(index), topic: "general" });
      if (!offline.ok || batch.some((entry) => entry.backing.path === backing.path)) return [];
      const suggestions = offline.hooks.map((fallback, slotIdx) => {
        if (aiPool.length >= 3) {
          const pickedText = aiPool[(index * 3 + slotIdx) % aiPool.length]!;
          return {
            angle: fallback.angle,
            text: pickedText,
            origin: "evergreen" as const,
            label,
          };
        }
        return fallback;
      });
      batch.push({
        backing,
        position: kept?.position ?? "auto",
        background: kept?.background ?? DEFAULT_WIZARD_BG,
        selected: "slot-0",
        hooks: {
          id: backing.path,
          scope: sourceId(scope),
          revision: 0,
          hooks: suggestions.map((suggestion, i) => ({ id: `slot-${i}`, suggestion })),
        },
      });
    }
    return batch;
  }

  function changeAccount(next: string) {
    if (next === account || retrySave) return;
    source.current = { key: "", epoch: source.current.epoch + 1 };
    setBankState(null);
    setBankError("");
    setSourceChosen(true);
    setSubjects({});
    setAccount(next);
    setFeedback("");
    setMessage("");
  }

  useEffect(() => {
    if (active && focusNext.current) {
      focusNext.current = false;
      titleRef.current?.focus({ preventScroll: true });
      titleRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [active, stage]);
  useEffect(() => { onBusy?.(busy); return () => onBusy?.(false); }, [busy, onBusy]);
  useEffect(() => {
    if (active) return;
    beginAbort.current?.abort();
    beginAbort.current = null;
    choosing.current = false;
    setBusy(false);
  }, [active]);
  useEffect(() => onStepChange?.(stage), [onStepChange, stage]);
  useEffect(() => {
    setJournal(readNativeReviewJournal(ownerId));
  }, [ownerId]);
  useEffect(() => {
    onReviewIds?.(journal?.entries.map(({ id }) => id) ?? []);
  }, [journal, onReviewIds]);

  function go(next: 1 | 2 | 3, preserveIndex = false) {
    focusNext.current = true;
    if (!preserveIndex) setClipIndex(0);
    setStage(next);
    setFeedback("");
    setMessage("");
  }

  const resetBatchAfterBuild = () => {
    task.current = null;
    setRetrySave(false);
    rowRef.current = [];
    setRows([]);
    setClips([]);
    setPrepared(false);
    setBankState(null);
    setBankError("");
    setPlan(false);
    go(1);
  };

  async function requestHookBank(accountId: string, clipCount: number): Promise<{ bank: HookBankMeta | null; error?: string }> {
    const requestedCount = Math.min(10, Math.max(3, clipCount * 3));
    try {
      const result = await reviewSource({
        data: {
          accountId: accountId || null,
          niche: null,
          codeWord: "",
          count: requestedCount,
          lang,
        },
      });
      if (!result) return { bank: null };
      if ("error" in result && result.error) {
        return { bank: null, error: result.error };
      }
      const hooks = Array.isArray(result.hooks) ? result.hooks : [];
      const hasMemory = "hasMemory" in result ? Boolean(result.hasMemory) : false;
      const hasAccountAnalysis = "hasAccountAnalysis" in result ? Boolean(result.hasAccountAnalysis) : false;
      const src = result.source === "ai" ? "ai" : "templates";
      return { bank: { hooks, source: src, hasMemory, hasAccountAnalysis } };
    } catch {
      return {
        bank: null,
        error: t(
          "Не удалось сгенерировать хуки. Попробуй повторить генерацию или отредактируй базовый вариант.",
          "Could not generate hooks right now. Retry generation or edit a starter option.",
        ),
      };
    }
  }

  const hasDirtyJournal = Boolean(journal?.entries.some(({ dirty }) => dirty));

  const begin = async () => {
    if (!count || busy || choosing.current || !active || hasDirtyJournal) return;
    if (account && !readyAccount) {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи с «Базой знаний о тебе».", "This Instagram account is unavailable. Choose another or continue with Knowledge base about you."));
      return;
    }
    const chosen = selected.slice(0, count);
    const started = source.current;
    const paths = selectedNow.current;

    // Fast path: returning 2 -> 1 -> 2 with the exact same clips and source preserves everything without refetching.
    if (
      clips.length === chosen.length &&
      clips.every((entry, i) => entry.backing.path === chosen[i]!.path && entry.hooks.scope === sourceId(started))
    ) {
      setLastBuiltCount(0);
      go(2);
      return;
    }

    const preserved = new Map(clips.map((entry) => [entry.backing.path, entry]));
    choosing.current = true;
    setBusy(true);
    setMessage("");
    setBankError("");
    setLastBuiltCount(0);
    beginAbort.current?.abort();
    const abort = new AbortController();
    beginAbort.current = abort;
    const timeout = window.setTimeout(() => abort.abort(), 90_000);
    try {
      const bankResult = await Promise.race([
        requestHookBank(readyAccount, chosen.length),
        new Promise<never>((_, reject) => {
          abort.signal.addEventListener("abort", () => reject(abort.signal.reason ?? new DOMException("Aborted", "AbortError")), { once: true });
        }),
      ]);
      const { bank, error } = bankResult;
      if (abort.signal.aborted || source.current !== started || selectedNow.current !== paths) return;
      const batch = materialize(chosen, bank, started, preserved);
      if (batch.length !== chosen.length) {
        setMessage(t("Не удалось подготовить варианты для выбранных подложек.", "Could not prepare options for the selected clips."));
        return;
      }
      setBankState({ scope: started, bank });
      if (error) setBankError(error);
      setClips(batch);
      task.current = null;
      setRetrySave(false);
      go(2);
    } catch {
      if (abort.signal.aborted && !active) return;
      if (source.current !== started || selectedNow.current !== paths) return;
      setMessage(
        t(
          "Не удалось подобрать хуки. Нажми «Выбрать хуки» ещё раз.",
          "Could not prepare hooks. Tap Choose hooks again.",
        ),
      );
    } finally {
      window.clearTimeout(timeout);
      if (beginAbort.current === abort) beginAbort.current = null;
      choosing.current = false;
      setBusy(false);
    }
  };

  // Render-time scoping avoids even a transient display of the previous
  // account's text while the new account/theme is being drawn.
  const activeClips = clips.every(({ hooks }) => hooks.scope === sourceId(source.current))
    ? clips
    : materialize(clips.map(({ backing }) => backing), effectiveBank, source.current);
  const clip = activeClips[clipIndex];
  const slotChoice = clip?.hooks.hooks.find(({ id }) => id === clip.selected);

  async function retryHooksGeneration() {
    if (busy || choosing.current || retrySave || !activeClips.length) return;
    const started = source.current;
    const batch = activeClips.map(({ backing }) => backing);
    choosing.current = true;
    setBusy(true);
    setBankError("");
    setFeedback("");
    try {
      const { bank, error } = await requestHookBank(readyAccount, batch.length);
      if (source.current !== started) return;
      setBankState({ scope: started, bank });
      if (error) {
        setBankError(error);
      } else {
        setClips(materialize(batch, bank, started));
        setFeedback(t("Хуки обновлены.", "Hooks updated."));
      }
    } finally {
      choosing.current = false;
      setBusy(false);
    }
  }

  async function adaptClip() {
    if (!clip || busy || retrySave || !active) return;
    const topic = subjects[clip.backing.path]?.trim();
    if (!topic) return;
    const started = source.current;
    setBusy(true);
    setFeedback("");
    try {
      const result = await reviewSource({
        data: {
          accountId: readyAccount || null,
          product: topic,
          audience: t("Зрители этого ролика", "Viewers of this clip"),
          codeWord: "",
          lang,
          niche: null,
          count: 3,
        },
      });
      if (started !== source.current) return;
      const texts = [...new Set((result?.hooks ?? []).map(workshopHeadlineText).filter(Boolean))];
      if (texts.length !== 3 || (result && "error" in result && result.error)) {
        setFeedback(t("Не получилось подобрать три варианта. Уточни тему.", "Try a more specific topic."));
        return;
      }
      setClips(
        activeClips.map((entry) =>
          entry !== clip
            ? entry
            : {
                ...entry,
                selected: "slot-0",
                hooks: {
                  ...entry.hooks,
                  revision: entry.hooks.revision + 1,
                  hooks: entry.hooks.hooks.map((slot, i) => ({
                    id: slot.id,
                    suggestion: {
                      angle: slot.suggestion.angle,
                      text: texts[i]!,
                      origin: "evergreen" as const,
                      label: t("По твоему описанию кадра и базы знаний о тебе", "From your clip note and the knowledge base about you"),
                    },
                  })),
                },
              },
        ),
      );
    } catch {
      if (started === source.current) {
        setFeedback(t("Не удалось обновить хуки. Сохранили прежние.", "Could not update hooks. Kept the previous ones."));
      }
    } finally {
      setBusy(false);
    }
  }

  function replaceActive() {
    if (!clip || !slotChoice || busy || retrySave) return;
    const scope = sourceId(source.current);
    const result = replaceBackingHook(
      activeClips.map((entry) => entry.hooks),
      {
        clipId: clip.backing.path,
        slotId: slotChoice.id,
        expectedScope: scope,
        expectedRevision: clip.hooks.revision,
      },
      scope,
      clipContext(clipIndex),
    );
    if (!result.replaced) {
      setFeedback(t("Новых вариантов больше нет. Оставили выбранный текст.", "No new options are available. The current text was kept."));
      return;
    }
    setFeedback(t("Вариант заменён только у этой подложки.", "Replaced the option for this clip only."));
    setClips(activeClips.map((entry, i) => (entry === clip ? { ...entry, hooks: result.clips[i]! } : entry)));
  }

  async function prepare() {
    if (!activeClips.length || creating.current || !active) return;
    if (account && !readyAccount && mode === "scenario") {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи с «Базой знаний о тебе».", "This Instagram account is unavailable. Choose another or continue with Knowledge base about you."));
      return;
    }

    // Reuse existing drafts when returning 3 -> 2 -> 3 for the same mode and clip list,
    // updating hook/style in place instead of creating duplicate drafts!
    const canReuseRows =
      rows.length === activeClips.length &&
      rows.every(
        (row, i) =>
          row.backing.path === activeClips[i]!.backing.path &&
          (row.draft.style ?? "simple") === mode &&
          !row.versionConflict,
      );

    if (canReuseRows) {
      creating.current = true;
      setBusy(true);
      setMessage("");
      try {
        const updated: ReviewRow[] = [];
        for (const [i, row] of rows.entries()) {
          const entry = activeClips[i]!;
          if (mode === "simple") {
            const option = entry.hooks.hooks.find(({ id }) => id === entry.selected)!;
            const nextHook = workshopHeadlineText(option.editedText ?? option.suggestion.text);
            const nextStyle = clipTextStyle(entry);
            const hookChanged = nextHook !== row.draft.hookText;
            const styleChanged = !sameTextStyle(nextStyle, row.draft.textStyle);
            if (hookChanged || styleChanged) {
              const res = await saveReview({
                data: {
                  id: row.draft.id,
                  style: "simple",
                  expectedUpdatedAt: row.expectedVersion,
                  hookText: nextHook,
                  caption: row.copy.caption,
                  textStyle: nextStyle,
                },
              });
              if (!res.ok) {
                setMessage(
                  res.reason === "changed"
                    ? t("Черновик изменился в другом окне. Обнови страницу и проверь тексты.", "Draft changed in another window.")
                    : t("Не удалось обновить черновик. Попробуй ещё раз.", "Could not update the draft. Try again."),
                );
                return;
              }
              onSaved([res.draft]);
              updated.push({
                ...row,
                draft: res.draft,
                expectedVersion: res.draft.updatedAt ?? null,
                copy: { hook: res.draft.hookText, caption: res.draft.caption },
              });
              continue;
            }
          }
          updated.push(row);
        }
        writeRows(updated, { mode, lang: reviewLang, prepared });
        go(3);
      } catch {
        setMessage(t("Не удалось обновить черновики. Попробуй ещё раз.", "Could not update drafts. Try again."));
      } finally {
        creating.current = false;
        setBusy(false);
      }
      return;
    }

    // Fresh batch or mode/clip list changed -> prepare new request
    if (
      !task.current ||
      task.current.mode !== mode ||
      task.current.scope !== source.current ||
      task.current.clips.map((c) => c.backing.path).join("|") !== activeClips.map((c) => c.backing.path).join("|")
    ) {
      task.current = {
        requestId: crypto.randomUUID(),
        mode,
        lang,
        accountId: readyAccount,
        idea,
        scope: source.current,
        clips: activeClips,
      };
    }
    const intent = task.current;
    creating.current = true;
    setRetrySave(true);
    const { requestId } = intent;
    setBusy(true);
    setMessage("");
    try {
      const res =
        intent.mode === "scenario"
          ? await make({
              data: {
                requestId,
                nativeReview: true,
                items: intent.clips.map(({ backing }) => toInput(backing)),
                brief: preparedWorkshopStoryBrief(intent.accountId || null, intent.idea, intent.lang, "ty"),
              },
            })
          : await add({
              data: {
                requestId,
                nativeReview: true,
                skipAutofill: true,
                captionBrief: { accountId: intent.accountId || null, lang: intent.lang, niche: null },
                items: intent.clips.map((entry) => {
                  const option = entry.hooks.hooks.find(({ id }) => id === entry.selected)!;
                  return {
                    ...toInput(entry.backing),
                    textStyle: clipTextStyle(entry),
                    hookText: workshopHeadlineText(option.editedText ?? option.suggestion.text),
                    caption: captionFor(option.suggestion.angle, intent.lang),
                  };
                }),
              },
            });
      if (source.current !== intent.scope) return;
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      onSaved(res.drafts);
      const ids = new Set(res.createdIds ?? []);
      const next = intent.clips.flatMap(({ backing }) => {
        const found = res.drafts.filter(
          (draft) =>
            ids.has(draft.id) &&
            draft.path === backing.path &&
            draft.status === "draft" &&
            draft.nativeReview &&
            (draft.style ?? "simple") === intent.mode,
        );
        const draft = found.length === 1 ? found[0] : undefined;
        return draft
          ? [{ backing, draft, expectedVersion: draft.updatedAt ?? null, copy: { hook: draft.hookText, caption: draft.caption } }]
          : [];
      });
      if (next.length !== intent.clips.length) {
        setRetrySave(true);
        setMessage(t("Не удалось подтвердить весь список черновиков. Повтори проверку.", "Could not verify all the drafts. Check again."));
        return;
      }
      const readyExample = "usedPreparedStory" in res && res.usedPreparedStory === true;
      setPrepared(readyExample);
      setReviewLang(intent.lang);
      writeRows(next, { mode: intent.mode, lang: intent.lang, prepared: readyExample });
      setRetrySave(false);
      onMade?.(next.map(({ backing }) => backing.path));
      go(3);
    } catch {
      setRetrySave(true);
      setMessage(t("Нет ответа о сохранении. Повтори проверку: второй черновик не создастся.", "No save confirmation yet. Check again without creating another draft."));
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }

  const isDirty = ({ copy, draft }: ReviewRow) => copy.hook !== draft.hookText || copy.caption !== draft.caption;

  function writeRows(next: ReviewRow[], details = { mode, lang: reviewLang, prepared }) {
    rowRef.current = next;
    setRows(next);
    const value: NativeReviewJournal | null = next.length
      ? {
          ...details,
          version: 1,
          savedAt: Date.now(),
          entries: next.map((row) => ({
            id: row.draft.id,
            expectedUpdatedAt: row.expectedVersion,
            ...row.copy,
            dirty: isDirty(row) || Boolean(row.versionConflict),
          })),
        }
      : null;
    setJournal(value);
    setJournalAvailable(writeNativeReviewJournal(ownerId, value));
  }

  function setCopy(id: string, patch: Partial<Copy>) {
    if (saving.current || building.current) return;
    writeRows(rowRef.current.map((row) => (row.draft.id === id ? { ...row, copy: { ...row.copy, ...patch } } : row)));
  }

  const backingFor = (draft: WorkshopDraft): ReachBacking =>
    backings.find((item) => item.path === draft.path) ?? {
      path: draft.path,
      name: draft.name,
      size: draft.size,
      contentType: draft.contentType,
      url: "",
    };

  function resumeReview() {
    if (!journal || !savedDrafts || busy) return;
    const restored: ReviewRow[] = [];
    for (const entry of journal.entries) {
      const draft = savedDrafts.find((item) => item.id === entry.id && item.status === "draft" && item.nativeReview);
      if (!draft) continue;
      const version = draft.updatedAt ?? null;
      restored.push({
        backing: backingFor(draft),
        draft,
        expectedVersion: entry.expectedUpdatedAt,
        copy: { hook: entry.hook, caption: entry.caption },
        versionConflict: entry.dirty && version !== entry.expectedUpdatedAt,
      });
    }
    if (!restored.length) {
      writeRows([]);
      setMessage(t("Эти черновики уже собраны или удалены.", "Those drafts were already rendered or deleted."));
      return;
    }
    setMode(journal.mode);
    setReviewLang(journal.lang);
    setPrepared(journal.prepared);
    writeRows(restored, { mode: journal.mode, lang: journal.lang, prepared: journal.prepared });
    go(3);
  }

  function openServerReview(draft: WorkshopDraft) {
    if (busy || hasDirtyJournal) return;
    const style: Mode = draft.style === "scenario" ? "scenario" : "simple";
    setMode(style);
    setReviewLang(lang);
    setPrepared(false);
    writeRows(
      [{ backing: backingFor(draft), draft, expectedVersion: draft.updatedAt ?? null, copy: { hook: draft.hookText, caption: draft.caption } }],
      { mode: style, lang, prepared: false },
    );
    go(3);
  }

  const journalIds = new Set(journal?.entries.map(({ id }) => id) ?? []);
  const otherNativeDrafts = (savedDrafts ?? []).filter(
    (draft) => draft.status === "draft" && draft.nativeReview && !journalIds.has(draft.id),
  );

  async function saveReviewedRows(): Promise<boolean> {
    if (saving.current || building.current || rows.some(({ versionConflict }) => versionConflict)) return false;
    const dirty = rows.filter(isDirty);
    if (!dirty.length) return true;
    saving.current = true;
    setBusy(true);
    setMessage("");
    try {
      let failed = false;
      let next = rowRef.current;
      for (const row of dirty) {
        const res = await saveReview({
          data: {
            id: row.draft.id,
            style: mode,
            expectedUpdatedAt: row.expectedVersion,
            hookText: row.copy.hook,
            caption: row.copy.caption,
          },
        }).catch(() => ({ ok: false as const, reason: "failure" as const }));
        if (res.ok) {
          onSaved([res.draft]);
          next = next.map((item) =>
            item.draft.id === row.draft.id
              ? {
                  ...item,
                  draft: res.draft,
                  expectedVersion: res.draft.updatedAt ?? null,
                  versionConflict: false,
                  copy: { hook: res.draft.hookText, caption: res.draft.caption },
                }
              : item,
          );
        } else if (res.reason === "changed") {
          next = next.map((item) => (item.draft.id === row.draft.id ? { ...item, versionConflict: true } : item));
        } else {
          failed = true;
        }
      }
      writeRows(next);
      if (next.some(({ versionConflict }) => versionConflict)) return false;
      if (failed) {
        setMessage(t("Не удалось сохранить на сервере. Правки остались здесь, попробуй ещё раз.", "Could not save to the server. Your edits were kept. Try again."));
        return false;
      }
      setFeedback(t("Правки сохранены в черновиках.", "Edits saved to your drafts."));
      return true;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function backToStep2() {
    if (busy || saving.current || building.current) return;
    const ok = await saveReviewedRows();
    if (!ok) return;
    const latestRows = rowRef.current;
    // Sync edited hooks & styles back into step 2 clips (even if step 3 was resumed from saved drafts!)
    const byPath = new Map(activeClips.map((entry) => [entry.backing.path, entry]));
    const syncedClips: WizardClip[] = latestRows.map((row, index) => {
      const existing = byPath.get(row.backing.path);
      const styleBg = row.draft.textStyle?.background ?? existing?.background ?? DEFAULT_WIZARD_BG;
      const stylePos: Position = row.draft.textStyle?.position ?? existing?.position ?? "auto";
      if (existing) {
        if (mode === "simple") {
          return {
            ...existing,
            background: styleBg,
            position: stylePos,
            hooks: {
              ...existing.hooks,
              hooks: existing.hooks.hooks.map((h) =>
                h.id === existing.selected ? { ...h, editedText: row.copy.hook } : h,
              ),
            },
          };
        }
        return { ...existing, background: styleBg, position: stylePos };
      }
      const fallback = materialize([row.backing], effectiveBank, source.current)[0]!;
      return {
        ...fallback,
        background: styleBg,
        position: stylePos,
        hooks: {
          ...fallback.hooks,
          hooks: fallback.hooks.hooks.map((h, idx) =>
            idx === 0 && mode === "simple" ? { ...h, editedText: row.copy.hook } : h,
          ),
        },
      };
    });
    if (syncedClips.length) setClips(syncedClips);
    go(2, true);
  }

  const current = rows[clipIndex];
  const asApproval = (row: ReviewRow) =>
    mode === "simple"
      ? reviewedWorkshopHeadline.safeParse({ hookText: workshopHeadlineText(row.copy.hook), caption: row.copy.caption.trim() })
      : reviewedWorkshopScenario.safeParse({ hookText: row.copy.hook, caption: row.copy.caption.trim() });
  const conflict = rows.some(({ versionConflict }) => versionConflict);
  const complete = rows.filter((row) => !row.versionConflict && asApproval(row).success).length;
  const edited = rows.filter(isDirty).length;

  useEffect(() => {
    if (!active || stage !== 3 || !edited || journalAvailable) return;
    const prompt = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prompt);
    return () => window.removeEventListener("beforeunload", prompt);
  }, [active, edited, journalAvailable, stage]);

  const scenarioBlocks = current ? [...current.copy.hook.split("\n\n"), "", "", ""].slice(0, 3) : [];

  async function renderBatch() {
    if (!active || building.current || saving.current || !rows.length || complete !== rows.length) return;
    building.current = true;
    setBusy(true);
    setMessage("");
    setPlan(false);
    const known = rows.map(({ draft }) => draft.id);
    const exact = Object.fromEntries(rows.map((row) => [row.draft.id, asApproval(row).data!]));
    try {
      const nativeDraftVersions = Object.fromEntries(rows.map(({ draft, expectedVersion }) => [draft.id, expectedVersion]));
      const res = await build({
        data: {
          ids: known,
          niche: null,
          lang: reviewLang,
          nativeDraftVersions,
          ...(mode === "scenario" ? { approvedScenarios: exact } : { approvedHeadlines: exact }),
        },
      });
      if (res.drafts) onSaved(res.drafts);
      if (res.ok || res.built) onQueued();
      const remaining = rows.flatMap((row) => {
        const latest = res.drafts?.find((draft) => draft.id === row.draft.id);
        if (latest && latest.status !== "draft") return [];
        if (!latest) return res.ok ? [] : [row];
        const version = latest.updatedAt ?? null;
        if (version === row.expectedVersion) return [{ ...row, draft: latest }];
        const approved = exact[row.draft.id];
        if (approved && latest.hookText === approved.hookText && latest.caption === approved.caption) {
          return [{ ...row, draft: latest, expectedVersion: version }];
        }
        return [{ ...row, versionConflict: true }];
      });
      if (!remaining.length) {
        const builtCount = res.ok || res.built ? res.built ?? rows.length : 0;
        writeRows([]);
        resetBatchAfterBuild();
        if (res.ok || res.built) {
          setLastBuiltCount(builtCount);
          setFeedback(t(`В сборке: ${builtCount}. Готовые ролики появятся в «Моём контенте» и «Медиаплане».`, `Sent to render: ${builtCount}. Ready Reels will appear in My content and Mediaplan.`));
        } else {
          setMessage(res.error);
        }
        return;
      }
      writeRows(remaining);
      if (remaining.length !== rows.length) setClipIndex(0);
      setMessage(res.ok ? t("Не все ролики ушли в сборку. Остальные по-прежнему здесь.", "Some clips weren't queued. The rest are still here.") : res.error);
      if (!res.ok) setPlan(Boolean(res.paymentRequired));
    } catch {
      setMessage(t("Не удалось проверить сборку. Черновики сохранены.", "Could not confirm rendering. Drafts are saved."));
    } finally {
      building.current = false;
      setBusy(false);
    }
  }

  const footer = (label: string, action: () => void, disabled: boolean, n?: number) => {
    const dock = active ? actionDock : null;
    const button = (
      <Button
        type="button"
        onClick={() => {
          restoreOrphanUiLocks();
          action();
        }}
        disabled={disabled}
        size="lg"
        data-testid="native-backing-next"
        className={cn(
          "min-h-12 w-full rounded-xl bg-foreground font-semibold text-background hover:bg-foreground/90",
          !dock && "mt-5",
        )}
      >
        {label}
        {n ? <span className="rounded-full bg-background/15 px-1.5 text-[11px]">{n}</span> : null}
      </Button>
    );
    return dock ? createPortal(button, dock) : button;
  };

  const notice = (
    <>
      {message && <p role="alert" className="mt-2 text-sm text-destructive">{message}</p>}
      {feedback && <p role="status" className="mt-2 text-xs text-muted-foreground">{feedback}</p>}
    </>
  );

  const preview = (backing: ReachBacking, text: string, style: Mode, review = false) => {
    const resolvedStyle: Partial<TextStyle> | undefined =
      style === "scenario"
        ? undefined
        : review
          ? current?.draft.textStyle ?? { background: DEFAULT_WIZARD_BG, align: "center" }
          : clip
            ? clipTextStyle(clip)
            : { background: DEFAULT_WIZARD_BG, align: "center" };
    return (
      <div
        className={cn("min-w-0 rounded-2xl border border-border bg-background p-2", review ? "flex items-center gap-3 sm:flex-col" : "flex flex-col items-center")}
        data-testid="native-backing-preview"
      >
        <PodlozhkaPreview
          videoUrl={backing.url}
          posterUrl={backing.posterUrl ?? backing.fallbackPosterUrl}
          textStyle={resolvedStyle}
          text={text}
          mode={style}
          className={review ? "w-24 min-w-24 shrink-0 sm:w-full" : "mx-auto w-full max-w-[200px] sm:max-w-48"}
        />
        <p className="py-1 text-xs font-medium text-muted-foreground">{t("Предпросмотр текста на видео", "Video text preview")}</p>
      </div>
    );
  };

  const hasSavedBlock = Boolean(journal || otherNativeDrafts.length > 0);

  const first = (
    <div hidden={stage !== 1}>
      <Card
        step={1}
        title={t("Загрузи видео", "Upload your clips")}
        lead={t("Добавь одну или несколько подложек, затем отметь нужные.", "Add one or more clips, then select the ones to use.")}
        headingRef={stage === 1 ? titleRef : null}
      >
        <div className="mt-3">{slot}</div>
        {stage === 1 && (
          <>
            {lastBuiltCount > 0 && (onOpenMediaplan || onOpenLibrary) && (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3"
                data-testid="native-backing-built-actions"
              >
                <p className="text-xs text-muted-foreground">
                  {t(
                    "После сборки ролик можно сразу поставить в слот и сделать для него обложку.",
                    "Once rendered, schedule the Reel and add a cover.",
                  )}
                </p>
                <div className="flex flex-wrap gap-2">
                  {onOpenMediaplan && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenMediaplan} data-testid="native-open-mediaplan">
                      <CalendarDays className="size-3.5" aria-hidden="true" /> {t("В медиаплан и обложку", "Mediaplan & cover")}
                    </Button>
                  )}
                  {onOpenLibrary && (
                    <Button type="button" variant="ghost" size="sm" onClick={onOpenLibrary} data-testid="native-open-library">
                      <FolderOpen className="size-3.5" aria-hidden="true" /> {t("Мой контент", "My content")}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {hasSavedBlock && (
              <div
                className="mt-3 space-y-2 rounded-xl border border-border bg-background p-3 text-sm"
                data-testid="native-saved-drafts-block"
              >
                <p className="font-semibold">
                  {t("Сохранённые черновики", "Saved drafts")}
                </p>
                {journal && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resumeReview}
                    disabled={busy || !savedDrafts}
                    className="w-full"
                    data-testid="native-review-resume"
                  >
                    {t("Продолжить проверку черновиков", "Resume reviewing saved drafts")}
                  </Button>
                )}
                {otherNativeDrafts.length > 0 && (
                  <ul className="space-y-1">
                    {otherNativeDrafts.map((draft) => (
                      <li key={draft.id}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openServerReview(draft)}
                          disabled={busy || hasDirtyJournal}
                          className="w-full justify-start truncate"
                        >
                          {draft.name}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {selected.length > count && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t(`В этой партии можно взять ${count} подложек.`, `You can use ${count} clips in this batch.`)}
              </p>
            )}

            <details className="mt-3 space-y-2 rounded-xl border border-border bg-background p-3">
              <summary className="cursor-pointer text-sm font-semibold">
                {t("Источник текста: База знаний о тебе", "Text source: Knowledge base about you")}
              </summary>
              <ProductionAuthorPicker
                accounts={accounts}
                value={account}
                onChange={changeAccount}
                disabled={busy}
                noneLabel={t("База знаний о тебе (по умолчанию)", "Knowledge base about you (default)")}
              />
              <p className="text-xs text-muted-foreground">
                {readyAccount
                  ? t(
                      "Комбинируем «Базу знаний о тебе» со свежим разбором выбранного Instagram.",
                      "Combining Knowledge base about you with the selected Instagram account's recent analysis.",
                    )
                  : t(
                      "По умолчанию используем «Базу знаний о тебе» (нишу, аудиторию, стиль). Если выбрать Instagram со свежим разбором - объединим оба источника.",
                      "Uses Knowledge base about you by default. Selecting an Instagram account with a fresh analysis combines both.",
                    )}
              </p>
            </details>

            {hasDirtyJournal && (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs text-muted-foreground"
                data-testid="native-backing-blocked-hint"
              >
                <span>
                  {t(
                    "Есть несохранённые правки в черновике - сначала вернись к проверке и сохрани их.",
                    "You have unsaved draft edits - return to review and save them first.",
                  )}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={resumeReview} disabled={busy || !savedDrafts}>
                  {t("Вернуться к проверке", "Return to review")}
                </Button>
              </div>
            )}

            {!count && !hasDirtyJournal && (
              <p className="mt-3 text-xs text-muted-foreground" data-testid="native-backing-select-hint">
                {t("Отметь хотя бы одну подложку выше, чтобы перейти к текстам.", "Select at least one clip above to continue.")}
              </p>
            )}

            {footer(
              busy
                ? t("Готовим варианты…", "Preparing options…")
                : mode === "scenario"
                  ? t("Выбрать сценарий", "Choose story")
                  : t("Выбрать хуки", "Choose hooks"),
              () => void begin(),
              !count || busy || hasDirtyJournal,
              count,
            )}
            <p className="mt-2 text-center text-xs text-muted-foreground">
              {t("Используем «Базу знаний о тебе» - Instagram подключать необязательно.", "Uses Knowledge base about you - connecting Instagram is optional.")}
            </p>
            {notice}
          </>
        )}
      </Card>
    </div>
  );

  const memoryFallbackHint =
    effectiveBank && !effectiveBank.hasMemory && !effectiveBank.hasAccountAnalysis && effectiveBank.source !== "ai"
      ? t(
          "«База знаний о тебе» пока не заполнена и Instagram не выбран - показали базовые примеры. Заполни «Базу знаний о тебе», чтобы тексты подстраивались под твою нишу.",
          "Knowledge base about you is empty and no Instagram is selected - showing starter examples. Fill in Knowledge base about you for tailored hooks.",
        )
      : "";

  const second = stage === 2 && clip && slotChoice ? (
    <Card
      step={2}
      title={mode === "scenario" ? t("Выбери сценарий", "Choose story") : t("Выбери хуки", "Choose hooks")}
      lead={
        mode === "scenario"
          ? t(
              "Сценарий - 3 коротких абзаца поверх видео и готовое описание. Подбери основу и проверь перед сборкой.",
              "A story has 3 short paragraphs over the clip plus a caption. Pick a base and review before rendering.",
            )
          : t("Хук - короткий текст на видео. Первый из трёх уже выбран.", "A hook is a short line on the video. The first of three is already selected.")
      }
      headingRef={titleRef}
    >
      <div className="mt-3 sm:max-w-lg">
        <HookModeSwitch
          value={mode}
          onChange={setMode}
          disabled={busy || retrySave}
          labels={{ simple: t("Хуки", "Hooks"), scenario: t("Сценарий", "Story"), aria: t("Формат текста", "Text format") }}
          testId="native-backing-mode"
        />
      </div>
      <Strip
        clips={activeClips.map(({ backing }) => backing)}
        current={clipIndex}
        onPick={(i) => {
          setClipIndex(i);
          setFeedback("");
        }}
        label={t("Подложки", "Backing clips")}
      />
      <p className="mt-1 text-xs text-muted-foreground">
        {t(`Подложка ${clipIndex + 1} из ${activeClips.length}`, `Clip ${clipIndex + 1} of ${activeClips.length}`)}
      </p>

      {bankError && (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3 text-xs"
          data-testid="native-backing-bank-error"
        >
          <span className="text-foreground">{bankError}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => void retryHooksGeneration()} disabled={busy || retrySave}>
            <RefreshCw className="size-3.5" aria-hidden="true" /> {t("Повторить генерацию", "Retry generation")}
          </Button>
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(145px,0.55fr)]">
        <div className="min-w-0 space-y-2">
          <div className="rounded-xl border border-border bg-background p-3">
            <p className="truncate text-sm font-semibold">{clip.backing.name}</p>
            <p className="text-xs text-muted-foreground">
              {memoryFallbackHint ||
                (effectiveBank?.hasMemory && effectiveBank?.hasAccountAnalysis
                  ? t("Варианты сгенерированы с учётом «Базы знаний о тебе» и свежего разбора Instagram.", "Options combine Knowledge base about you and the selected Instagram analysis.")
                  : effectiveBank?.hasMemory
                    ? t("Варианты сгенерированы с учётом «Базы знаний о тебе» (ниша, аудитория, стиль).", "Options are tailored using Knowledge base about you.")
                    : effectiveBank?.hasAccountAnalysis
                      ? t("Варианты учитывают тему и приёмы из свежего разбора Instagram.", "Options use themes from the selected Instagram analysis.")
                      : t("Редакционные примеры. Содержание видео не анализировали.", "Starter examples. We did not analyze the clip."))}
            </p>
          </div>
          {mode === "simple" ? (
            <>
              <fieldset className="space-y-2" disabled={busy || retrySave} aria-label={t("Варианты хука", "Hook options")}>
                {clip.hooks.hooks.map((h) => (
                  <label
                    key={h.id}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-3 text-sm font-semibold",
                      h.id === clip.selected && "border-foreground bg-muted",
                    )}
                  >
                    <input
                      type="radio"
                      className="accent-foreground"
                      name={group + "-hook"}
                      checked={h.id === clip.selected}
                      onChange={() =>
                        setClips(activeClips.map((entry) => (entry === clip ? { ...entry, selected: h.id } : entry)))
                      }
                    />
                    <span>
                      <span data-testid="hook-copy">{h.editedText ?? h.suggestion.text}</span>
                      <small className="block text-xs font-normal text-muted-foreground">{h.suggestion.label}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <details className="rounded-xl border border-border p-3 text-sm" key={clip.backing.path}>
                <summary className="cursor-pointer font-medium">{t("Подобрать по кадру", "Adapt to this clip")}</summary>
                <label className="mt-2 grid gap-1">
                  {t("Что в кадре и для кого ролик?", "What is shown and who is it for?")}
                  <Textarea
                    rows={2}
                    maxLength={200}
                    disabled={busy || retrySave}
                    value={subjects[clip.backing.path] ?? ""}
                    onChange={(event) => {
                      const value = event.target.value;
                      setSubjects((prev) => ({ ...prev, [clip.backing.path]: value }));
                    }}
                  />
                </label>
                <Button
                  type="button"
                  className="mt-2"
                  disabled={!subjects[clip.backing.path]?.trim() || busy || retrySave}
                  onClick={() => void adaptClip()}
                >
                  {t("Обновить три хука", "Update three hooks")}
                </Button>
              </details>
              <details className="rounded-xl border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium">{t("Плашка и положение текста", "Plate style & placement")}</summary>
                <div className="mt-2 space-y-2.5">
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">{t("Стиль плашки (как в готовом ролике)", "Plate style (matches render)")}</p>
                    <div className="flex flex-wrap gap-1" data-testid="native-backing-bg-picker">
                      {(["dark", "solid", "semi", "none"] as const).map((bg, i) => (
                        <Button
                          key={bg}
                          size="sm"
                          type="button"
                          disabled={busy || retrySave}
                          aria-pressed={(clip.background ?? DEFAULT_WIZARD_BG) === bg}
                          variant={(clip.background ?? DEFAULT_WIZARD_BG) === bg ? "default" : "outline"}
                          onClick={() =>
                            setClips(activeClips.map((entry) => (entry === clip ? { ...entry, background: bg } : entry)))
                          }
                        >
                          {(lang === "en" ? ["Dark", "Light", "Translucent", "No plate"] : ["Тёмная", "Светлая", "Полупрозрачная", "Без плашки"])[i]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="mb-1 text-xs text-muted-foreground">{t("Положение текста", "Text placement")}</p>
                    <div className="flex flex-wrap gap-1">
                      {(["auto", "top", "center", "bottom"] as const).map((position, i) => (
                        <Button
                          key={position}
                          size="sm"
                          type="button"
                          disabled={busy || retrySave}
                          aria-pressed={(clip.position ?? "auto") === position}
                          variant={(clip.position ?? "auto") === position ? "default" : "outline"}
                          onClick={() =>
                            setClips(activeClips.map((entry) => (entry === clip ? { ...entry, position } : entry)))
                          }
                        >
                          {(lang === "en" ? ["Auto", "Top", "Center", "Bottom"] : ["Авто", "Сверху", "По центру", "Снизу"])[i]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      "В режиме «Авто» при сборке текст может сдвинуться, чтобы оставить лицо открытым.",
                      "Auto may move the text during rendering to keep faces visible.",
                    )}
                  </p>
                </div>
              </details>
              <Button type="button" variant="ghost" size="sm" onClick={replaceActive} disabled={busy || retrySave}>
                <RefreshCw className="size-3.5" aria-hidden="true" /> {t("Другой вариант для этого видео", "Another option for this clip")}
              </Button>
            </>
          ) : (
            <fieldset className="space-y-2" disabled={busy || retrySave} aria-label={t("Сюжет сценария", "Story basis")}>
              {WORKSHOP_STORY_IDEAS.map((id) => {
                const example = workshopStoryIdea(id, lang);
                return (
                  <label
                    key={id}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-border bg-background p-3 text-sm font-semibold",
                      idea === id && "border-foreground bg-muted",
                    )}
                  >
                    <input type="radio" className="accent-foreground" name={group + "-idea"} checked={idea === id} onChange={() => setIdea(id)} />
                    <span>
                      {example.label}
                      <small className="block text-xs font-normal text-muted-foreground">{example.paragraphs[0]}</small>
                    </span>
                  </label>
                );
              })}
              <p className="text-xs text-muted-foreground">
                {t(
                  "Используем «Базу знаний о тебе» и свежий разбор выбранного аккаунта, если он есть. Без них - готовый сценарий, ничего писать не нужно.",
                  "Uses Knowledge base about you and the selected account's recent analysis when available, or a ready example.",
                )}
              </p>
            </fieldset>
          )}
        </div>
        {preview(
          clip.backing,
          mode === "scenario"
            ? workshopStoryIdea(idea, lang).paragraphs.join("\n\n")
            : slotChoice.editedText ?? slotChoice.suggestion.text,
          mode,
        )}
      </div>
      {footer(
        busy
          ? t("Готовим тексты…", "Preparing texts…")
          : retrySave
            ? t("Повторить проверку черновиков", "Check drafts again")
            : t("Проверить перед сборкой", "Review before rendering"),
        () => void prepare(),
        busy,
        activeClips.length,
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => go(1)} disabled={busy} data-testid="native-backing-back-to-step-1">
          <ChevronLeft className="size-4" aria-hidden="true" /> {t("К выбору видео", "Back to clips")}
        </Button>
      </div>
      {notice}
    </Card>
  ) : null;

  const third = stage === 3 && current ? (
    <Card
      step={3}
      title={t("Проверь перед сборкой", "Review before rendering")}
      lead={t(
        "Отредактируй текст на видео и описание. Сборка запустится только после нажатия кнопки ниже.",
        "Edit the on-screen text and caption. Rendering starts only after you press the button below.",
      )}
      headingRef={titleRef}
    >
      {prepared && (
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Готовый пример сценария. Отредактируй перед сборкой.", "Ready example story. Edit before rendering.")}
        </p>
      )}
      <Strip
        clips={rows.map(({ backing }) => backing)}
        current={clipIndex}
        onPick={(i) => {
          setClipIndex(i);
          setFeedback("");
        }}
        label={t("Готовые черновики", "Prepared drafts")}
      />
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(145px,0.48fr)_minmax(0,1fr)]">
        {preview(current.backing, current.copy.hook, mode, true)}
        <div className="min-w-0 space-y-3">
          {mode === "scenario" ? (
            <div className="space-y-2">
              {scenarioBlocks.map((part, i) => (
                <label key={i} className="grid gap-1 text-xs font-semibold">
                  <span className="flex items-center gap-2">
                    {t(`Абзац ${i + 1}`, `Paragraph ${i + 1}`)}
                    {i === 0 && current.copy.hook !== current.draft.hookText && (
                      <span aria-hidden="true" className="rounded-full bg-muted px-2 text-xs">
                        {t("Изменено", "Edited")}
                      </span>
                    )}
                  </span>
                  <Textarea
                    value={part}
                    rows={2}
                    maxLength={SCENARIO_TEXT_MAX}
                    disabled={busy}
                    onChange={(e) => {
                      const nextBlocks = [...scenarioBlocks];
                      nextBlocks[i] = e.target.value;
                      setCopy(current.draft.id, { hook: nextBlocks.join("\n\n") });
                    }}
                  />
                </label>
              ))}
            </div>
          ) : (
            <label className="grid gap-1 text-xs font-semibold">
              <span className="flex items-center gap-2">
                {t("Текст на видео", "Text on video")}
                {current.copy.hook !== current.draft.hookText && (
                  <span aria-hidden="true" className="rounded-full bg-muted px-2 text-xs">
                    {t("Изменено", "Edited")}
                  </span>
                )}
              </span>
              <Textarea
                value={current.copy.hook}
                rows={3}
                maxLength={HOOK_TEXT_MAX}
                disabled={busy}
                onChange={(e) => setCopy(current.draft.id, { hook: e.target.value })}
              />
            </label>
          )}
          <label className="grid gap-1 text-xs font-semibold">
            <span className="flex items-center gap-2">
              {t("Описание под роликом", "Post caption")}
              {current.copy.caption !== current.draft.caption && (
                <span aria-hidden="true" className="rounded-full bg-muted px-2 text-xs">
                  {t("Изменено", "Edited")}
                </span>
              )}
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              {t("Этот текст не накладывается на видео.", "This text is not overlaid on the clip.")}
            </span>
            <Textarea
              value={current.copy.caption}
              rows={6}
              maxLength={SCENARIO_CAPTION_MAX}
              disabled={busy}
              onChange={(e) => setCopy(current.draft.id, { caption: e.target.value })}
            />
          </label>
          <NativeCaptionAction
            key={current.draft.id + ":" + readyAccount}
            accountId={readyAccount}
            caption={current.copy.caption}
            lang={lang}
            disabled={busy}
            username={accounts.find((a) => a.id === readyAccount)?.username ?? ""}
            onChange={(caption) => setCopy(current.draft.id, { caption })}
          />
        </div>
      </div>
      {footer(
        busy ? t("Отправляем в сборку…", "Sending to render…") : t("Собрать Reels", "Render Reels"),
        () => void renderBatch(),
        busy || complete !== rows.length,
        rows.length,
      )}
      <p className="mt-2 text-center text-xs text-muted-foreground">
        {t("Готовые ролики появятся в «Моём контенте» и «Медиаплане». Публикация не запустится.", "Find the Reels in My content and Mediaplan. Nothing is published automatically.")}
      </p>
      {conflict && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {t(
            "Этот черновик изменился в другом окне. Правки остаются здесь, сборка не запустится.",
            "This draft changed in another window. Your edits remain here, and rendering will not start.",
          )}
        </p>
      )}
      {edited > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {journalAvailable
            ? t(
                "Правки сохраняются автоматически в этой вкладке. Нажми «Сохранить правки», чтобы зафиксировать их на сервере.",
                "Edits auto-save in this tab. Choose Save edits to save them to your drafts.",
              )
            : t("Хранилище вкладки недоступно. Сохрани правки перед выходом.", "Tab storage is unavailable. Save your edits before leaving.")}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void backToStep2()}
          disabled={busy || conflict}
          data-testid="native-backing-back-to-step-2"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {mode === "scenario"
            ? t("Назад к сценарию и настройкам", "Back to story and settings")
            : t("Назад к хукам и настройкам", "Back to hooks and settings")}
        </Button>
        {edited > 0 && (
          <Button type="button" size="sm" variant="outline" disabled={busy || conflict} onClick={() => void saveReviewedRows()}>
            {t("Сохранить правки", "Save edits")}
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={async () => {
            const ok = await saveReviewedRows();
            if (ok) go(1);
          }}
          disabled={busy || conflict}
        >
          {t("К подложкам (черновики сохранятся)", "Back to clips (keep drafts)")}
        </Button>
      </div>
      {notice}
      {plan && onOpenPlan && (
        <Button type="button" variant="outline" onClick={onOpenPlan}>
          {t("Посмотреть тариф", "View plan")}
        </Button>
      )}
    </Card>
  ) : null;

  return (
    <>
      {first}
      {second}
      {third}
    </>
  );
}
