import { NativeCaptionAction } from "./NativeCaptionAction";
import { rankedHooks } from "@/lib/backing-performance";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MOBILE_PRODUCTION_ACTION_DOCK_ID } from "./CabinetMobilePrimaryNav";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatAccount } from "@/lib/chat-account";
import type { ReachBacking } from "@/lib/reach-section.functions";
import { useLang } from "@/lib/i18n";
import { selectBackingHooks, replaceBackingHook, type ClipHookState, type HookAngle, type HookContext, type HookTopic } from "@/lib/offline-backing-hooks";
import { preparedWorkshopStoryBrief } from "@/lib/production-text-brief";
import { WORKSHOP_STORY_IDEAS, workshopStoryIdea, type WorkshopStoryIdea } from "@/lib/workshop-story-ideas";
import { makeScenarioDrafts } from "@/lib/scenario-samples.functions";
import { generateHookPreview } from "@/lib/hook-preview.functions";
import { addWorkshopDrafts, buildWorkshopDrafts, saveNativeWorkshopReview } from "@/lib/workshop-drafts.functions";
import { WORKSHOP_ADD_MAX, type WorkshopDraft } from "@/lib/workshop-drafts";
import { reviewedWorkshopHeadline, workshopHeadlineText, type ReviewedWorkshopHeadline } from "@/lib/workshop-headline-review";
import { reviewedWorkshopScenario, type ReviewedWorkshopScenario } from "@/lib/workshop-scenario-review";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { SCENARIO_TEXT_MAX } from "@/lib/scenario-samples";
import { HOOK_TEXT_MAX } from "@/lib/hook-text";
import { cn } from "@/lib/utils";
import { parkNativeReview, readNativeReviewJournal, readParkedNativeReviews, writeNativeReviewJournal, type NativeReviewJournal } from "@/lib/native-backing-review-journal";
import { BackingThumb } from "./BackingThumb";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { ProductionAuthorPicker } from "./ProductionAuthorPicker";

type Copy = { hook: string; caption: string };
type Position = "auto" | "top" | "center" | "bottom";
type WizardClip = { position?: Position; backing: ReachBacking; hooks: ClipHookState; selected: string };
type ReviewRow = { backing: ReachBacking; draft: WorkshopDraft; copy: Copy; expectedVersion: string | null; versionConflict?: boolean };
type Mode = "simple" | "scenario";
type Lang = "ru" | "en";
type ReviewedBank = { winners?: HookAngle[]; topic: HookTopic; angles: HookAngle[] };
type ScopeGeneration = { key: string; epoch: number };
type PreparedJob = {
  requestId: string; mode: Mode; lang: Lang; accountId: string; idea: WorkshopStoryIdea;
  scope: ScopeGeneration; clips: WizardClip[];
};

const captionFor = (angle: HookAngle, lang: Lang): string => {
  const bank: Record<Lang, Record<HookAngle, string>> = {
    ru: {
      "quick-check": "Начни с короткой проверки: назови одну вещь, от которой зависит следующий шаг.",
      tradeoff: "Сравни два подхода по одному критерию. Что важнее прямо сейчас: скорость или возможность спокойно всё поправить?",
      "small-detail": "Покажи деталь, которую действительно видно. Объясни в одном предложении, почему она важна.",
      "first-step": "Сделай первый шаг небольшим и понятным. Его легче повторить, чем сразу пытаться решить всё.",
      myth: "Попробуй самый простой способ, прежде чем усложнять. Сравни по тому, что важно для твоей задачи.",
      "missed-step": "Прежде чем идти дальше, остановись на минуту. Проверь, что понадобится на следующем шаге.",
      "specific-question": "Один точный вопрос помогает выбрать. Запиши короткий ответ и начни с него.",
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

function Card({ step, title, lead, headingRef, children }: {
  step: number; title: string; lead: string; headingRef: React.Ref<HTMLHeadingElement>; children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border border-border bg-muted/35 p-3.5 sm:p-5"
      aria-labelledby={`native-backing-step-title-${step}`} data-testid={`native-backing-step-${step}`}>
      <h2 id={`native-backing-step-title-${step}`} ref={headingRef} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold focus:outline-none">
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-foreground text-sm text-background">{step}</span>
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
        <button type="button" key={clip.path} aria-pressed={current === i} onClick={() => onPick(i)}
          data-testid={`native-backing-clip-${i}`}
          className={cn("flex h-10 max-w-[46%] shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 text-xs",
            current === i ? "border-foreground font-semibold" : "border-border")}>
          <span className="relative size-6 shrink-0 overflow-hidden rounded-full bg-muted"><BackingThumb backing={clip} save={false} /></span>
          <span className="truncate" title={clip.name}>{clip.name.length > 22 ? (i + 1) + " · " + clip.name.slice(-13) : clip.name}</span>
        </button>
      ))}
    </div>
  );
}

export function NativeBackingWizard({
  slot, selected, backings = selected, savedDrafts, accounts, ownerId, demoRemaining, active, onSaved, onMade, onQueued, onOpenPlan, onBusy, onStepChange, onReviewIds,
}: {
  slot?: ReactNode; selected: readonly ReachBacking[]; backings?: readonly ReachBacking[];
  savedDrafts?: readonly WorkshopDraft[] | null | undefined; accounts: readonly ChatAccount[]; ownerId: string;
  demoRemaining?: number | undefined; active: boolean; onSaved: (drafts: WorkshopDraft[]) => void;
  onMade?: ((paths: string[]) => void) | undefined; onQueued: () => void; onOpenPlan?: (() => void) | undefined;
  onBusy?: ((busy: boolean) => void) | undefined; onStepChange?: ((step: 1 | 2 | 3) => void) | undefined;
  onReviewIds?: ((ids: string[]) => void) | undefined;
}) {
  const { lang } = useLang();
  const t = (ru: string, en: string) => lang === "en" ? en : ru;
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
  const [bankState, setBankState] = useState<{ scope: ScopeGeneration; bank: ReviewedBank | null } | null>(null);
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [clipIndex, setClipIndex] = useState(0);
  const [clips, setClips] = useState<WizardClip[]>([]);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const rowRef = useRef<ReviewRow[]>([]);
  const [journal, setJournal] = useState<NativeReviewJournal | null>(null);
  const [parked, setParked] = useState<NativeReviewJournal[]>([]);
  const [journalAvailable, setJournalAvailable] = useState(true);
  const [reviewLang, setReviewLang] = useState<Lang>(lang);
  const [mode, setMode] = useState<Mode>("simple");
  const [account, setAccount] = useState("");
  const [subjects, setSubjects] = useState<Record<string, string>>({});
  const instagram = accounts.filter(item => item.platform === "instagram");
  const [sourceChosen, setSourceChosen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!sourceChosen && stage === 1 && !busy && instagram.length === 1) {
      setAccount(instagram[0]!.id);
      setSourceChosen(true);
    }
  }, [sourceChosen, stage, busy, instagram]);
  const [idea, setIdea] = useState<WorkshopStoryIdea>("one-clip");
  const [prepared, setPrepared] = useState(false);
  const [retrySave, setRetrySave] = useState(false);
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [plan, setPlan] = useState(false);
  const count = Math.min(selected.length, WORKSHOP_ADD_MAX, demoRemaining === undefined ? WORKSHOP_ADD_MAX : Math.max(1, demoRemaining));
  const readyAccount = accounts.some((item) => item.id === account && item.platform === "instagram") ? account : "";
  const key = JSON.stringify([ownerId, lang, readyAccount, active]);
  const source = useRef<ScopeGeneration>({ key, epoch: 0 });
  if (source.current.key !== key) source.current = { key, epoch: source.current.epoch + 1 };
  const effectiveBank = bankState?.scope === source.current ? bankState.bank : null;
  const selectionKey = JSON.stringify(selected.slice(0, count).map(({ path }) => path));
  const selectedNow = useRef(selectionKey);
  selectedNow.current = selectionKey;
  const clipContext = (index: number): HookContext => ({
    now: 0, lang, topic: effectiveBank?.topic ?? "general", ownerId, clipSeed: `clip-${index}`,
  });
  const sourceId = (scope: ScopeGeneration) => `native:${scope.epoch}:${scope.key}`;

  function materialize(backings: readonly ReachBacking[], bank: ReviewedBank | null, scope: ScopeGeneration): WizardClip[] {
    const batch: WizardClip[] = [];
    for (const [index, backing] of backings.entries()) {
      const offline = selectBackingHooks({ ...clipContext(index), topic: "general" });
      if (!offline.ok || batch.some((entry) => entry.backing.path === backing.path)) return [];
      const suggestions = bank ? rankedHooks(lang, bank.topic, bank.angles, bank.winners ?? [], index, Date.now()) : offline.hooks;
      batch.push({ backing, selected: "slot-0", hooks: {
        id: backing.path, scope: sourceId(scope), revision: 0,
        hooks: suggestions.map((suggestion, i) => ({ id: `slot-${i}`, suggestion })),
      } });
    }
    return batch;
  }

  function changeAccount(next: string) {
    if (next === account || retrySave) return;
    source.current = { key: "", epoch: source.current.epoch + 1 };
    setBankState(null);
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
  useEffect(() => onStepChange?.(stage), [onStepChange, stage]);
  useEffect(() => {
    setJournal(readNativeReviewJournal(ownerId));
    setParked(readParkedNativeReviews(ownerId));
  }, [ownerId]);
  useEffect(() => {
    onReviewIds?.(journal?.entries.map(({ id }) => id) ?? []);
  }, [journal, onReviewIds]);

  function go(next: 1 | 2 | 3) {
    focusNext.current = true;
    setClipIndex(0);
    setStage(next);
    setFeedback("");
    setMessage("");
  }

  const restart = () => {
    task.current = null;
    setRetrySave(false);
    rowRef.current = [];
    setRows([]);
    setMode("simple");
    setPrepared(false);
    setBankState(null);
    setPlan(false);
    go(1);
  };

  async function requestBank(accountId: string): Promise<ReviewedBank | null> {
    if (!accountId) return null;
    try {
      const result = await reviewSource({ data: {
        accountId, niche: null, codeWord: "", count: 7, lang, workshopPatterns: true,
      } });
      return "workshopHookBank" in result ? result.workshopHookBank ?? null : null;
    } catch { return null; }
  }

  const begin = async () => {
    if (!count || busy || choosing.current || !active || journal?.entries.some(({ dirty }) => dirty)) return;
    if (account && !readyAccount) {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи без аккаунта.", "This Instagram account is unavailable. Choose another or continue without an account."));
      return;
    }
    const chosen = selected.slice(0, count);
    const started = source.current;
    const paths = selectedNow.current;
    choosing.current = true;
    setBusy(true);
    setMessage("");
    try {
      const bank = readyAccount ? await requestBank(readyAccount) : null;
      if (source.current !== started || selectedNow.current !== paths) return;
      const batch = materialize(chosen, bank, started);
      if (batch.length !== chosen.length) {
        setMessage(t("Не удалось подготовить варианты для выбранных подложек.", "Could not prepare options for the selected clips."));
        return;
      }
      setBankState({ scope: started, bank });
      setClips(batch);
      task.current = null;
      setRetrySave(false);
      go(2);
    } finally {
      choosing.current = false;
      setBusy(false);
    }
  };

  // Render-time scoping avoids even a transient display of the previous
  // account's text while the new account/theme is being drawn.
  const activeClips = clips.every(({ hooks }) => hooks.scope === sourceId(source.current))
    ? clips : materialize(clips.map(({ backing }) => backing), null, source.current);
  const clip = activeClips[clipIndex];
  const slotChoice = clip?.hooks.hooks.find(({ id }) => id === clip.selected);

  async function refreshScopedHooks() {
    if (!readyAccount || busy || choosing.current || retrySave || !activeClips.length) return;
    const started = source.current;
    const batch = activeClips.map(({ backing }) => backing);
    choosing.current = true;
    setBusy(true);
    try {
      const bank = await requestBank(readyAccount);
      if (source.current !== started) return;
      setBankState({ scope: started, bank });
      setClips(materialize(batch, bank, started));
      if (!bank) setFeedback(t("Свежего разбора нет. Оставили редакционные варианты.", "No recent analysis. Editorial options are still available."));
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
      const result = await reviewSource({ data: {
        accountId: readyAccount || null, ...(!readyAccount ? { manualScenario: true as const } : {}),
        product: topic, audience: t("Зрители этого ролика", "Viewers of this clip"),
        codeWord: "", lang, niche: null, count: 3,
      } });
      if (started !== source.current) return;
      const texts = [...new Set(result.hooks.map(workshopHeadlineText).filter(Boolean))];
      if (texts.length !== 3 || "error" in result && result.error) {
        setFeedback(t("Не получилось подобрать три варианта. Уточни тему.", "Try a more specific topic."));
        return;
      }
      setClips(activeClips.map(entry => entry !== clip ? entry : {
        ...entry, selected: "slot-0", hooks: {...entry.hooks, revision: entry.hooks.revision + 1,
          hooks: entry.hooks.hooks.map((slot, i) => ({id: slot.id,
            suggestion: {angle: slot.suggestion.angle, text: texts[i]!, origin:"evergreen" as const,
              label: t("По твоему описанию кадра", "From your clip description")}}))}
      }));
    } catch {
      if (started === source.current) setFeedback(t("Не удалось обновить хуки. Сохранили прежние.", "Could not update hooks. Kept the previous ones."));
    } finally { setBusy(false); }
  }

  function replaceActive() {
    if (!clip || !slotChoice || busy || retrySave) return;
    const scope = sourceId(source.current);
    const result = replaceBackingHook(activeClips.map((entry) => entry.hooks), {
      clipId: clip.backing.path, slotId: slotChoice.id, expectedScope: scope, expectedRevision: clip.hooks.revision,
    }, scope, clipContext(clipIndex));
    if (!result.replaced) {
      setFeedback(t("Новых вариантов больше нет. Оставили выбранный текст.", "No new options are available. The current text was kept."));
      return;
    }
    setFeedback(t("Вариант заменён только у этой подложки.", "Replaced the option for this clip only."));
    setClips(activeClips.map((entry, i) => entry === clip ? { ...entry, hooks: result.clips[i]! } : entry));
  }

  async function prepare() {
    if (!activeClips.length || creating.current || !active) return;
    if (account && !readyAccount && mode === "scenario") {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи без аккаунта.", "This Instagram account is unavailable. Choose another or continue without an account."));
      return;
    }
    task.current ??= { requestId: crypto.randomUUID(), mode, lang, accountId: readyAccount, idea,
      scope: source.current, clips: activeClips };
    const intent = task.current;
    if (intent.scope !== source.current) {
      setMessage(t("Источник изменился. Начни новую партию; прежние черновики останутся сохранены.",
        "The source changed. Start a new batch; previous drafts will be kept."));
      return;
    }
    creating.current = true;
    setRetrySave(true);
    const { requestId } = intent;
    setBusy(true);
    setMessage("");
    try {
      const res = intent.mode === "scenario"
        ? await make({ data: { requestId, nativeReview: true, items: intent.clips.map(({ backing }) => toInput(backing)),
          brief: preparedWorkshopStoryBrief(intent.accountId || null, intent.idea, intent.lang, "ty") } })
        : await add({ data: { requestId, nativeReview: true, skipAutofill: true,
          ...(intent.accountId && effectiveBank ? {
            captionBrief: { accountId: intent.accountId, lang: intent.lang, niche: null }
          } : {}),
          items: intent.clips.map(({ backing, hooks, selected, position }) => {
            const option = hooks.hooks.find(({ id }) => id === selected)!;
            return { ...toInput(backing),
              ...(position && position !== "auto" ? { textStyle: { position, background: "solid" as const, align: "center" as const } } : {}),
              hookText: workshopHeadlineText(option.editedText ?? option.suggestion.text),
              caption: captionFor(option.suggestion.angle, intent.lang) };
          }) } });
      if (source.current !== intent.scope) return;
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      onSaved(res.drafts);
      const ids = new Set(res.createdIds ?? []);
      const next = intent.clips.flatMap(({ backing }) => {
        const found = res.drafts.filter((draft) => ids.has(draft.id) && draft.path === backing.path &&
          draft.status === "draft" && draft.nativeReview && (draft.style ?? "simple") === intent.mode);
        const draft = found.length === 1 ? found[0] : undefined;
        return draft ? [{ backing, draft, expectedVersion: draft.updatedAt ?? null,
          copy: { hook: draft.hookText, caption: draft.caption } }] : [];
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
    const value: NativeReviewJournal | null = next.length ? {
      ...details, version: 1, savedAt: Date.now(),
      entries: next.map((row) => ({
        id: row.draft.id, expectedUpdatedAt: row.expectedVersion,
        ...row.copy, dirty: isDirty(row) || Boolean(row.versionConflict),
      })),
    } : null;
    setJournal(value);
    setJournalAvailable(writeNativeReviewJournal(ownerId, value));
  }

  function setCopy(id: string, patch: Partial<Copy>) {
    if (saving.current || building.current) return;
    writeRows(rowRef.current.map((entry) => entry.draft.id === id ? { ...entry, copy: { ...entry.copy, ...patch } } : entry));
  }

  function parkReview() {
    if (busy || !journal) return;
    const kept = parkNativeReview(ownerId, journal);
    if (!kept) {
      setMessage(t("Не удалось отложить правки. Они не сброшены; скопируй нужный текст перед выходом.",
        "Could not set the edits aside. They weren't deleted; copy the text before leaving."));
      return;
    }
    setParked(kept);
    setJournal(null);
    restart();
    setFeedback(t("Правки отложены в этой вкладке. Серверные черновики не менялись.",
      "Edits set aside in this tab. Server drafts were not changed."));
  }

  function resumeReview() {
    if (!journal || !savedDrafts) return;
    const next = journal.entries.flatMap((entry): ReviewRow[] => {
      const draft = savedDrafts.find((item) => item.id === entry.id && item.status === "draft" && item.nativeReview && !item.buildRequested &&
        (item.style ?? "simple") === journal.mode);
      const backing = draft ? backings.find((item) => item.path === draft.path) : undefined;
      if (!draft || !backing) return [];
      const sameVersion = (draft.updatedAt ?? null) === entry.expectedUpdatedAt;
      const alreadySaved = draft.hookText === entry.hook && draft.caption === entry.caption;
      const versionConflict = entry.dirty && !sameVersion && !alreadySaved;
      return [{ backing, draft, versionConflict, expectedVersion: versionConflict ? entry.expectedUpdatedAt : draft.updatedAt ?? null,
        copy: entry.dirty ? { hook: entry.hook, caption: entry.caption } : { hook: draft.hookText, caption: draft.caption } }];
    });
    if (next.length !== journal.entries.length) {
      setMessage(t("Часть сохранённых подложек недоступна. Правки пока остаются в этой вкладке.",
        "Some saved clips are unavailable. Your edits are still in this tab."));
      return;
    }
    setMode(journal.mode);
    setReviewLang(journal.lang);
    setPrepared(journal.prepared);
    // Never replace the expected version of an unsaved conflict with the
    // newer server version. Keep recovery available, but do not overwrite it.
    rowRef.current = next;
    setRows(next);
    go(3);
  }

  const otherNativeDrafts = (savedDrafts ?? []).filter((draft) =>
    draft.nativeReview && draft.status === "draft" && !draft.buildRequested &&
    !journal?.entries.some(({ id }) => id === draft.id));

  function openServerReview(draft: WorkshopDraft) {
    if (!draft.nativeReview || draft.status !== "draft" || journal?.entries.some(({ dirty }) => dirty)) return;
    const backing = backings.find((item) => item.path === draft.path);
    if (!backing) {
      setMessage(t("Исходная подложка недоступна. Черновик остаётся сохранённым.",
        "The original clip is unavailable. The draft is still saved."));
      return;
    }
    const style = draft.style ?? "simple";
    setMode(style);
    setReviewLang(lang);
    setPrepared(false);
    writeRows([{ backing, draft, expectedVersion: draft.updatedAt ?? null, copy: { hook: draft.hookText, caption: draft.caption } }],
      { mode: style, lang, prepared: false });
    go(3);
  }

  async function saveReviewedRows(goBack: boolean) {
    if (saving.current || building.current) return;
    if (rowRef.current.some(({ versionConflict }) => versionConflict)) return;
    const dirty = rowRef.current.filter(isDirty);
    if (!dirty.length) { if (goBack) restart(); return; }
    saving.current = true;
    setBusy(true);
    setMessage("");
    const saved = new Map<string, WorkshopDraft>();
    const conflicts = new Set<string>();
    let failed = false;
    try {
      await Promise.all(dirty.map(async ({ draft, copy, expectedVersion }) => {
        if (copy.hook.length > SCENARIO_TEXT_MAX) { failed = true; return; }
        try {
          const res = await saveReview({ data: {
            id: draft.id, expectedUpdatedAt: expectedVersion, style: mode, hookText: copy.hook, caption: copy.caption,
          } });
          if (res.ok) saved.set(draft.id, res.draft);
          else if (res.reason === "changed") conflicts.add(draft.id);
          else failed = true;
        } catch { failed = true; }
      }));
      const next = rowRef.current.map((entry) => {
        const draft = saved.get(entry.draft.id);
        return draft ? { ...entry, draft, expectedVersion: draft.updatedAt ?? null } : { ...entry, versionConflict: conflicts.has(entry.draft.id) || Boolean(entry.versionConflict) };
      });
      if (saved.size) onSaved([...saved.values()]);
      if (conflicts.size) {
        // Keep all local bytes, including the old expected version, for recovery.
        writeRows(next);
        setMessage(t("Черновик изменился в другом окне. Твои правки здесь сохранены, чужую версию не перезаписываем.",
          "A draft changed in another window. Your edits remain here; the other version was not overwritten."));
      } else {
        writeRows(next);
        if (failed) setMessage(t("Не удалось сохранить на сервере. Правки не сброшены. Попробуй ещё раз.",
          "Could not save to the server. Your edits were kept. Try again."));
        else if (goBack) restart();
        else setFeedback(t("Правки сохранены в черновиках.", "Edits saved to your drafts."));
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const current = rows[clipIndex];
  const asApproval = (row: ReviewRow) => mode === "simple"
    ? reviewedWorkshopHeadline.safeParse({ hookText: workshopHeadlineText(row.copy.hook), caption: row.copy.caption.trim() })
    : reviewedWorkshopScenario.safeParse({ hookText: row.copy.hook, caption: row.copy.caption.trim() });
  const conflict = rows.some(({ versionConflict }) => versionConflict);
  const complete = rows.filter((row) => !row.versionConflict && asApproval(row).success).length;
  const edited = rows.filter(isDirty).length;
  useEffect(() => {
    if (!active || stage !== 3 || !edited || journalAvailable) return;
    const prompt = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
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
      const res = await build({ data: { ids: known, niche: null, lang: reviewLang, nativeDraftVersions,
        ...(mode === "scenario"
          ? { approvedScenarios: exact as Record<string, ReviewedWorkshopScenario> }
          : { approvedHeadlines: exact as Record<string, ReviewedWorkshopHeadline> }),
      } });
      if (res.drafts) onSaved(res.drafts);
      if (res.built) onQueued();
      const notBuilt = new Set(res.skipped?.map(({ id }) => id) ?? []);
      const queued = new Set(res.drafts?.filter((d) => d.status !== "draft").map((d) => d.id));
      const remaining = (res.ok ? rows.filter((row) => notBuilt.has(row.draft.id))
        : rows.filter((row) => !queued.has(row.draft.id))).map((row) => {
        const latest = res.drafts?.find((d) => d.id === row.draft.id && d.path === row.backing.path && d.nativeReview && d.status === "draft");
        const version = latest?.updatedAt ?? null;
        if (!latest || version === row.expectedVersion) return row;
        // A failed queue claim may leave the exact approved values in the draft
        // under a new revision. Only then is retrying against that revision safe.
        const approved = exact[row.draft.id];
        if (approved && latest.hookText === approved.hookText && latest.caption === approved.caption)
          return { ...row, draft: latest, expectedVersion: version };
        return { ...row, versionConflict: true };
      });
      if (!remaining.length) {
        writeRows([]);
        restart();
        if (res.ok || res.built) {
          setFeedback(t(`В сборке: ${res.built}. Публикация не запускается.`, `Sent to render: ${res.built}. Nothing was published.`));
        } else setMessage(res.error);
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
      <Button type="button" onClick={action} disabled={disabled} size="lg" data-testid="native-backing-next"
        className={cn("min-h-12 w-full rounded-xl bg-foreground font-semibold text-background hover:bg-foreground/90", !dock && "mt-5")}>
        {label}{n ? <span className="rounded-full bg-background/15 px-1.5 text-[11px]">{n}</span> : null}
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
  const preview = (backing: ReachBacking, text: string, style: Mode, review = false) => (
    <div className={cn("min-w-0 rounded-2xl border bg-background p-2", review ? "flex items-center gap-3 sm:flex-col" : "hidden sm:block")}
      data-testid="native-backing-preview">
      <PodlozhkaPreview videoUrl={backing.url} posterUrl={backing.posterUrl ?? backing.fallbackPosterUrl}
        textStyle={style === "scenario" ? undefined : review ? current?.draft.textStyle :
          clip?.position && clip.position !== "auto" ? { position: clip.position } : undefined}
        text={text} mode={style} className={review ? "w-24 min-w-24 shrink-0 sm:w-full" : "mx-auto max-w-48"} />
      <p className="py-1 text-xs font-medium text-muted-foreground">{t("Предпросмотр текста на видео", "Video text preview")}</p>
    </div>
  );

  const first = (
    <div hidden={stage !== 1}>
    <Card step={1} title={t("Загрузи видео", "Upload your clips")} lead={t("Добавь одну или несколько подложек, затем отметь нужные.", "Add one or more clips, then select the ones to use.")} headingRef={stage === 1 ? titleRef : null}>
      <div className="mt-3">{slot}</div>
      {stage === 1 && <>
      {journal && <Button type="button" variant="outline" onClick={resumeReview} disabled={busy || !savedDrafts}
        className="mt-3 w-full" data-testid="native-review-resume">
        {t("Вернуться к проверке сохранённых черновиков", "Resume reviewing saved drafts")}
      </Button>}
      {journal?.entries.some(({ dirty }) => dirty) && (
        <Button type="button" variant="ghost" size="sm" onClick={parkReview} disabled={busy}>
          {t("Отложить правки в этой вкладке", "Set edits aside in this tab")}
        </Button>
      )}
      {parked.length > 0 && (
        <details className="mt-3 rounded-xl border bg-background p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{t("Отложенные правки этой вкладки", "Edits set aside in this tab")}</summary>
          {parked.flatMap((item, group) => item.entries.map((entry, i) => (
            <label key={`${group}-${entry.id}`} className="mt-2 grid gap-1 text-xs">
              {t(`Текст ${group + 1}.${i + 1} для копирования`, `Text ${group + 1}.${i + 1} to copy`)}
              <Textarea readOnly rows={3} value={entry.hook + "\n\n" + entry.caption} />
            </label>
          )))}
        </details>
      )}
      {otherNativeDrafts.length > 0 && (
        <details className="mt-3 rounded-xl border bg-background p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{t("Другие сохранённые черновики", "Other saved backing drafts")}</summary>
          <ul className="mt-2 space-y-1">
            {otherNativeDrafts.map((draft) => (
              <li key={draft.id}>
                <Button type="button" variant="outline" size="sm" onClick={() => openServerReview(draft)}
                  disabled={busy || Boolean(journal?.entries.some(({ dirty }) => dirty))} className="w-full justify-start truncate">
                  {draft.name}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {selected.length > count && <p className="mt-2 text-xs text-muted-foreground">{t(`В этой партии можно взять ${count} подложек.`, `You can use ${count} clips in this batch.`)}</p>}
      <details className="mt-3 space-y-2 rounded-xl border bg-background p-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("Источник текста (необязательно)", "Text source (optional)")}</summary>
        <ProductionAuthorPicker accounts={accounts} value={account} onChange={changeAccount} disabled={busy}
          noneLabel={t("Без Instagram-аккаунта", "No Instagram account")} />
        <p className="text-xs text-muted-foreground">{t("Если выбран свежий разбор аккаунта, используем его тему и приёмы. Без него будут готовые варианты.", "Use topics and techniques from the selected account's recent analysis, or pick from ready-made options.")}</p>
      </details>
      {footer(busy ? t("Готовим варианты…", "Preparing options…") : t("Выбрать хуки", "Choose hooks"), () => void begin(), !count || busy || Boolean(journal?.entries.some(({ dirty }) => dirty)), count)}
      <p className="mt-2 text-center text-xs text-muted-foreground">{t("Instagram подключать не нужно.", "You don't need to connect Instagram.")}</p>
      {notice}
      </>}
    </Card>
    </div>
  );

  const second = stage === 2 && clip && slotChoice ? (
    <Card step={2} title={t("Выбери хуки", "Choose hooks")} lead={t("Хук - короткий текст на видео. Первый из трёх уже выбран.", "A hook is a short line on the video. The first of three is already selected.")} headingRef={titleRef}>
      <div className="mt-3 sm:max-w-lg">
        <HookModeSwitch value={mode} onChange={setMode} disabled={busy || retrySave}
          labels={{ simple: t("Хуки", "Hooks"), scenario: t("Сценарий", "Story"), aria: t("Формат текста", "Text format") }}
          testId="native-backing-mode" />
      </div>
      <Strip clips={activeClips.map(({ backing }) => backing)} current={clipIndex} onPick={(i) => { setClipIndex(i); setFeedback(""); }}
        label={t("Подложки", "Backing clips")} />
      <p className="mt-1 text-xs text-muted-foreground">{t(`Подложка ${clipIndex + 1} из ${activeClips.length}`, `Clip ${clipIndex + 1} of ${activeClips.length}`)}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(145px,0.55fr)]">
        <div className="min-w-0 space-y-2">
          <div className="rounded-xl border bg-background p-3">
            <p className="truncate text-sm font-semibold">{clip.backing.name}</p>
            <p className="text-xs text-muted-foreground">{effectiveBank
              ? t("Варианты учитывают тему и приёмы из свежего разбора, если они подходят. Видео не анализировали.",
                "Options use relevant themes and techniques from the account analysis. We did not analyze the clip.")
              : t("Редакционные примеры. Содержание видео не анализировали.", "Editorial examples. We did not analyze the clip.")}</p>
          </div>
          {mode === "simple" ? (
            <>
              <fieldset className="space-y-2" disabled={busy || retrySave} aria-label={t("Варианты хука", "Hook options")}>
                {clip.hooks.hooks.map((h) => (
                  <label key={h.id} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border bg-background p-3 text-sm font-semibold",
                    h.id === clip.selected && "border-foreground bg-muted")}>
                    <input type="radio" name={group + "-hook"} checked={h.id === clip.selected}
                      onChange={() => setClips(activeClips.map((entry) => entry === clip ? { ...entry, selected: h.id } : entry))} />
                    <span><span data-testid="hook-copy">{h.editedText ?? h.suggestion.text}</span>
                      <small className="block text-xs font-normal text-muted-foreground">{h.suggestion.label}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <details className="rounded-xl border p-3 text-sm" key={clip.backing.path}>
                <summary className="cursor-pointer font-medium">{t("Подобрать по кадру", "Adapt to this clip")}</summary>
                <label className="mt-2 grid gap-1">{t("Что в кадре и для кого ролик?", "What is shown and who is it for?")}
                  <Textarea rows={2} maxLength={200} disabled={busy || retrySave}
                    value={subjects[clip.backing.path] ?? ""} onChange={event => {
                      const value = event.target.value;
                      setSubjects(prev => ({...prev, [clip.backing.path]: value}));
                    }}/>
                </label>
                <Button type="button" className="mt-2" disabled={!subjects[clip.backing.path]?.trim() || busy || retrySave}
                  onClick={() => void adaptClip()}>{t("Обновить три хука", "Update three hooks")}</Button>
              </details>
              <details className="rounded-xl border p-3 text-sm">
                <summary className="cursor-pointer font-medium">{t("Положение текста", "Text placement")}</summary>
                <div className="mt-2 flex flex-wrap gap-1">
                  {(["auto", "top", "center", "bottom"] as const).map((position, i) => (
                    <Button key={position} size="sm" type="button" disabled={busy || retrySave}
                      aria-pressed={(clip.position ?? "auto") === position}
                      variant={(clip.position ?? "auto") === position ? "default" : "outline"}
                      onClick={() => setClips(activeClips.map(entry => entry === clip ? { ...entry, position } : entry))}>
                      {(lang === "en" ? ["Auto", "Top", "Center", "Bottom"] : ["Авто", "Сверху", "По центру", "Снизу"])[i]}
                    </Button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">{t("В режиме «Авто» при сборке текст может сдвинуться, чтобы оставить лицо открытым.", "Auto may move the text during rendering to keep faces visible.")}</p>
              </details>
              <Button type="button" variant="ghost" size="sm" onClick={replaceActive} disabled={busy || retrySave}>
                <RefreshCw className="size-3.5" /> {t("Другой вариант для этого видео", "Another option for this clip")}
              </Button>
              {readyAccount && bankState?.scope !== source.current && (
                <Button type="button" variant="outline" size="sm" onClick={() => void refreshScopedHooks()} disabled={busy || retrySave}>
                  {t("Обновить хуки по этому аккаунту", "Refresh hooks for this account")}
                </Button>
              )}
            </>
          ) : (
            <div className="space-y-2 rounded-xl border bg-background p-3">
              <ProductionAuthorPicker accounts={accounts} value={account} onChange={changeAccount} disabled={busy || retrySave}
                noneLabel={t("Без Instagram-аккаунта", "No Instagram account")} />
              <p className="text-xs text-muted-foreground">{t("Свежий разбор выбранного аккаунта, если он есть. Без него — готовый сценарий, ничего писать не нужно.", "Use the selected account's recent analysis or a ready example. No brief needed.")}</p>
              <fieldset className="flex flex-wrap gap-2" disabled={busy || retrySave} aria-label={t("Готовые сценарии", "Ready story examples")}>
                {WORKSHOP_STORY_IDEAS.map((item) => (
                  <label key={item} className="flex min-h-9 items-center gap-1 rounded-lg border px-2 text-xs">
                    <input type="radio" name={group + "-story"} checked={item === idea} onChange={() => setIdea(item)} />
                    {workshopStoryIdea(item, lang).label}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </div>
        {preview(clip.backing, mode === "scenario" ? workshopStoryIdea(idea, lang).paragraphs.join("\n\n") :
          workshopHeadlineText(slotChoice.editedText ?? slotChoice.suggestion.text), mode)}
      </div>
      {footer(busy ? t("Сохраняем черновики…", "Saving drafts…") : retrySave ? t("Проверить сохранение", "Check saved drafts") :
        t("Проверить перед сборкой", "Review before rendering"), () => void prepare(), busy, clips.length)}
      <Button type="button" variant="ghost" size="sm" onClick={restart} disabled={busy}><ChevronLeft />
        {retrySave ? t("Начать новую партию (сохранённые черновики останутся)", "Start a new batch (keep saved drafts)")
          : t("К выбору видео", "Back to clips")}</Button>
      {notice}
    </Card>
  ) : null;

  const third = stage === 3 && current ? (
    <Card step={3} title={t("Проверь перед сборкой", "Review before rendering")} lead={t("Посмотри текст на видео и описание под роликом. Если всё нравится, ничего менять не нужно.", "Check the text on the video and the caption. If you're happy with both, leave them as they are.")} headingRef={titleRef}>
      <p className="mt-3 inline-flex rounded-full bg-muted px-2 py-1 text-xs font-semibold">
        {t(`Готово к сборке: ${complete} из ${rows.length} · С правками: ${edited}`, `Ready: ${complete} of ${rows.length} · Edited: ${edited}`)}
      </p>
      {prepared && <p className="mt-2 text-xs text-muted-foreground">{t("Готовый пример, не разбор аккаунта или видео.", "A ready example, not an account or video analysis.")}</p>}
      <Strip clips={rows.map(({ backing }) => backing)} current={clipIndex} onPick={setClipIndex} label={t("Проверяемые подложки", "Clips under review")} />
      <p className="mt-1 text-xs text-muted-foreground">{t(`Подложка ${clipIndex + 1} из ${rows.length}`, `Clip ${clipIndex + 1} of ${rows.length}`)}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(145px,0.55fr)_minmax(0,1fr)]">
        {preview(current.backing, mode === "scenario" ? current.copy.hook : workshopHeadlineText(current.copy.hook), mode, true)}
        <div className="min-w-0 space-y-3">
          {mode === "simple" ? (
            <label className="grid min-w-0 gap-1 text-sm font-semibold">
              <span className="flex justify-between gap-1">{t("Хук на видео", "Hook on the video")}
                {current.copy.hook !== current.draft.hookText && <span aria-hidden="true" className="rounded-full bg-muted px-2 text-xs">{t("Изменено", "Edited")}</span>}
              </span>
              <Textarea aria-label={t("Хук на видео", "Hook on the video")} value={current.copy.hook} rows={2} maxLength={HOOK_TEXT_MAX} disabled={busy}
                onChange={(e) => setCopy(current.draft.id, { hook: e.target.value })} />
            </label>
          ) : scenarioBlocks.map((block, i) => (
            <label key={i} className="grid min-w-0 gap-1 text-sm font-semibold">
              {t(`Часть сценария ${i + 1}`, `Story part ${i + 1}`)}
              <Textarea value={block} rows={2} maxLength={SCENARIO_TEXT_MAX} disabled={busy}
                onChange={(e) => setCopy(current.draft.id, { hook: scenarioBlocks.map((value, j) =>
                  i === j ? e.target.value.replace(/[\r\n]+/g, " ") : value).join("\n\n") })} />
            </label>
          ))}
          <label className="grid min-w-0 gap-1 text-sm font-semibold">
            <span className="flex justify-between gap-1">{t("Описание под роликом", "Caption under the video")}
              {current.copy.caption !== current.draft.caption && <span aria-hidden="true" className="rounded-full bg-muted px-2 text-xs">{t("Изменено", "Edited")}</span>}
            </span>
            <span className="text-xs font-normal text-muted-foreground">{t("Этот текст не накладывается на видео.", "This text is not overlaid on the clip.")}</span>
            <Textarea value={current.copy.caption} rows={6} maxLength={SCENARIO_CAPTION_MAX} disabled={busy}
              onChange={(e) => setCopy(current.draft.id, { caption: e.target.value })} />
          </label>
          <NativeCaptionAction key={current.draft.id + ":" + readyAccount} accountId={readyAccount} caption={current.copy.caption} lang={lang} disabled={busy}
            username={accounts.find(a => a.id === readyAccount)?.username ?? ""}
            onChange={caption => setCopy(current.draft.id, {caption})}/>
        </div>
      </div>
      {footer(busy ? t("Отправляем в сборку…", "Sending to render…") : t("Собрать Reels", "Render Reels"),
        () => void renderBatch(), busy || complete !== rows.length, rows.length)}
      <p className="mt-2 text-center text-xs text-muted-foreground">{t("Готовые ролики можно скачать. Публикация не запустится.", "Find the Reels in My content. Nothing is published automatically.")}</p>
      {conflict && <>
        <p role="alert" className="mt-2 text-xs text-destructive">
          {t("Этот черновик изменился в другом окне. Правки остаются здесь, сборка не запустится.",
            "This draft changed in another window. Your edits remain here, and rendering will not start.")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={parkReview} disabled={busy}>
          {t("Отложить правки и вернуться к подложкам", "Set edits aside and return to clips")}
        </Button>
      </>}
      {edited > 0 && <p className="mt-2 text-xs text-muted-foreground">
        {journalAvailable ? t("Правки записаны в этой вкладке. Чтобы сохранить их в черновиках, нажми «Сохранить правки».",
          "Edits are stored in this tab. Choose Save edits to save them to your drafts.")
          : t("Хранилище вкладки недоступно. Сохрани правки перед выходом.", "Tab storage is unavailable. Save your edits before leaving.")}
      </p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {edited > 0 && <Button type="button" size="sm" variant="outline" disabled={busy || conflict}
          onClick={() => void saveReviewedRows(false)}>{t("Сохранить правки", "Save edits")}</Button>}
        <Button type="button" size="sm" variant="ghost" onClick={() => void saveReviewedRows(true)} disabled={busy || conflict}>
          {t("К подложкам (черновики сохранятся)", "Back to clips (keep drafts)")}
        </Button>
      </div>
      {notice}
      {plan && onOpenPlan && <Button type="button" variant="outline" onClick={onOpenPlan}>{t("Посмотреть тариф", "View plan")}</Button>}
    </Card>
  ) : null;
  return <>{first}{second}{third}</>;
}
