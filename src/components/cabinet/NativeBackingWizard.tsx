import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatAccount } from "@/lib/chat-account";
import type { ReachBacking } from "@/lib/reach-section.functions";
import { useLang } from "@/lib/i18n";
import { selectBackingHooks, replaceBackingHook, backingHooksFromReviewedPatterns, type ClipHookState, type HookAngle, type HookContext, type HookTopic } from "@/lib/offline-backing-hooks";
import { preparedWorkshopStoryBrief } from "@/lib/production-text-brief";
import { WORKSHOP_STORY_IDEAS, workshopStoryIdea, type WorkshopStoryIdea } from "@/lib/workshop-story-ideas";
import { makeScenarioDrafts } from "@/lib/scenario-samples.functions";
import { generateHookPreview } from "@/lib/hook-preview.functions";
import { addWorkshopDrafts, buildWorkshopDrafts, updateWorkshopDraft } from "@/lib/workshop-drafts.functions";
import { WORKSHOP_ADD_MAX, type WorkshopDraft } from "@/lib/workshop-drafts";
import { reviewedWorkshopHeadline, workshopHeadlineText, type ReviewedWorkshopHeadline } from "@/lib/workshop-headline-review";
import { reviewedWorkshopScenario, type ReviewedWorkshopScenario } from "@/lib/workshop-scenario-review";
import { SCENARIO_CAPTION_MAX } from "@/lib/scenario-reels";
import { SCENARIO_TEXT_MAX } from "@/lib/scenario-samples";
import { HOOK_TEXT_MAX } from "@/lib/hook-text";
import { cn } from "@/lib/utils";
import { BackingThumb } from "./BackingThumb";
import { HookModeSwitch } from "./HookModeSwitch";
import { PodlozhkaPreview } from "./PodlozhkaPreview";
import { ProductionAuthorPicker } from "./ProductionAuthorPicker";

type Copy = { hook: string; caption: string };
type WizardClip = { backing: ReachBacking; hooks: ClipHookState; selected: string };
type ReviewRow = { backing: ReachBacking; draft: WorkshopDraft; copy: Copy };
type Mode = "simple" | "scenario";
type Lang = "ru" | "en";
type ReviewedBank = { topic: HookTopic; angles: HookAngle[] };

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
          className={cn("flex h-10 max-w-44 shrink-0 items-center gap-1.5 rounded-full border bg-background px-2 text-xs",
            current === i ? "border-foreground font-semibold" : "border-border")}>
          <span className="relative size-6 shrink-0 overflow-hidden rounded-full bg-muted"><BackingThumb backing={clip} save={false} /></span>
          <span className="truncate">{clip.name}</span>
        </button>
      ))}
    </div>
  );
}

export function NativeBackingWizard({
  slot, selected, accounts, ownerId, demoRemaining, active, onSaved, onMade, onQueued, onOpenPlan, onBusy, onStepChange,
}: {
  slot?: ReactNode; selected: readonly ReachBacking[]; accounts: readonly ChatAccount[]; ownerId: string;
  demoRemaining?: number | undefined; active: boolean; onSaved: (drafts: WorkshopDraft[]) => void;
  onMade?: ((paths: string[]) => void) | undefined; onQueued: () => void; onOpenPlan?: (() => void) | undefined;
  onBusy?: ((busy: boolean) => void) | undefined; onStepChange?: ((step: 1 | 2 | 3) => void) | undefined;
}) {
  const { lang } = useLang();
  const t = (ru: string, en: string) => lang === "en" ? en : ru;
  const make = useServerFn(makeScenarioDrafts);
  const reviewSource = useServerFn(generateHookPreview);
  const add = useServerFn(addWorkshopDrafts);
  const build = useServerFn(buildWorkshopDrafts);
  const update = useServerFn(updateWorkshopDraft);
  const group = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const task = useRef<string | null>(null);
  const creating = useRef(false);
  const building = useRef(false);
  const choosing = useRef(false);
  const [reviewedBank, setReviewedBank] = useState<ReviewedBank | null>(null);
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [clipIndex, setClipIndex] = useState(0);
  const [clips, setClips] = useState<WizardClip[]>([]);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [mode, setMode] = useState<Mode>("simple");
  const [account, setAccount] = useState("");
  const [idea, setIdea] = useState<WorkshopStoryIdea>("one-clip");
  const [prepared, setPrepared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retrySave, setRetrySave] = useState(false);
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [plan, setPlan] = useState(false);
  const clipContext = (index: number): HookContext => ({
    now: 0, lang, topic: reviewedBank?.topic ?? "general", ownerId, clipSeed: `clip-${index}`,
  });
  const count = Math.min(selected.length, WORKSHOP_ADD_MAX, demoRemaining === undefined ? WORKSHOP_ADD_MAX : Math.max(1, demoRemaining));
  const readyAccount = accounts.some((item) => item.id === account && item.platform === "instagram") ? account : "";
  useEffect(() => {
    if (active && focusNext.current) {
      focusNext.current = false;
      titleRef.current?.focus({ preventScroll: true });
      titleRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [active, stage]);
  useEffect(() => { onBusy?.(busy); return () => onBusy?.(false); }, [busy, onBusy]);
  useEffect(() => onStepChange?.(stage), [onStepChange, stage]);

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
    setRows([]);
    setMode("simple");
    setPrepared(false);
    setReviewedBank(null);
    setPlan(false);
    go(1);
  };

  const begin = async () => {
    if (!count || busy || choosing.current || !active) return;
    if (account && !readyAccount) {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи без аккаунта.", "This Instagram account is unavailable. Choose another or continue without an account."));
      return;
    }
    const chosen = selected.slice(0, count);
    choosing.current = true;
    setBusy(true);
    setMessage("");
    try {
      let bank: ReviewedBank | null = null;
      if (readyAccount) {
        try {
          const result = await reviewSource({ data: {
            accountId: readyAccount, niche: null, codeWord: "", count: 7, lang, workshopPatterns: true,
          } });
          bank = "workshopHookBank" in result ? result.workshopHookBank ?? null : null;
        } catch { /* Exact same offline fallback on network failure. */ }
      }
      const batch: WizardClip[] = [];
      for (const [index, backing] of chosen.entries()) {
        const offline = selectBackingHooks(clipContext(index));
        if (!offline.ok || batch.some((entry) => entry.backing.path === backing.path)) {
          setMessage(t("Не удалось подготовить варианты для выбранных подложек.", "Could not prepare options for the selected clips."));
          return;
        }
        const suggestions = bank ? backingHooksFromReviewedPatterns(lang, bank.topic, bank.angles, index, true) : offline.hooks;
        batch.push({ backing, selected: "slot-0", hooks: {
          id: backing.path, scope: "native", revision: 0,
          hooks: suggestions.map((suggestion, i) => ({ id: `slot-${i}`, suggestion })),
        } });
      }
      setReviewedBank(bank);
      setClips(batch);
      task.current = null;
      setRetrySave(false);
      go(2);
    } finally {
      choosing.current = false;
      setBusy(false);
    }
  };

  const clip = clips[clipIndex];
  const slotChoice = clip?.hooks.hooks.find(({ id }) => id === clip.selected);

  function replaceActive() {
    if (!clip || !slotChoice || busy || retrySave) return;
    const result = replaceBackingHook(clips.map((entry) => entry.hooks), {
      clipId: clip.backing.path, slotId: slotChoice.id, expectedScope: "native", expectedRevision: clip.hooks.revision,
    }, "native", clipContext(clipIndex));
    if (!result.replaced) {
      setFeedback(t("Новых вариантов больше нет. Оставили выбранный текст.", "No new options are available. The current text was kept."));
      return;
    }
    setFeedback(t("Вариант заменён только у этой подложки.", "Replaced the option for this clip only."));
    setClips((previous) => previous.map((entry, i) => entry === clip ? { ...entry, hooks: result.clips[i]! } : entry));
  }

  async function prepare() {
    if (!clips.length || creating.current || !active) return;
    if (account && !readyAccount && mode === "scenario") {
      setMessage(t("Этот Instagram больше недоступен. Выбери другой или продолжи без аккаунта.", "This Instagram account is unavailable. Choose another or continue without an account."));
      return;
    }
    creating.current = true;
    task.current ??= crypto.randomUUID();
    const requestId = task.current;
    setBusy(true);
    setMessage("");
    try {
      const res = mode === "scenario"
        ? await make({ data: { requestId, items: clips.map(({ backing }) => toInput(backing)),
          brief: preparedWorkshopStoryBrief(readyAccount || null, idea, lang, "ty") } })
        : await add({ data: { requestId, skipAutofill: true,
          items: clips.map(({ backing, hooks, selected }) => {
            const option = hooks.hooks.find(({ id }) => id === selected)!;
            return { ...toInput(backing), hookText: workshopHeadlineText(option.editedText ?? option.suggestion.text),
              caption: captionFor(option.suggestion.angle, lang) };
          }) } });
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      onSaved(res.drafts);
      const ids = new Set(res.createdIds ?? []);
      const next = clips.flatMap(({ backing }) => {
        const found = res.drafts.filter((draft) => ids.has(draft.id) && draft.path === backing.path &&
          draft.status === "draft" && (draft.style ?? "simple") === mode);
        const draft = found.length === 1 ? found[0] : undefined;
        return draft ? [{ backing, draft, copy: { hook: draft.hookText, caption: draft.caption } }] : [];
      });
      if (next.length !== clips.length) {
        setRetrySave(true);
        setMessage(t("Не удалось подтвердить весь список черновиков. Повтори проверку.", "Could not verify all the drafts. Check again."));
        return;
      }
      setRows(next);
      setPrepared("usedPreparedStory" in res && res.usedPreparedStory === true);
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

  function setCopy(id: string, patch: Partial<Copy>) {
    setRows((current) => current.map((entry) => entry.draft.id === id ? { ...entry, copy: { ...entry.copy, ...patch } } : entry));
  }
  const draftSaveQueue = useRef(new Map<string, Promise<unknown>>());
  function saveOnBlur(entry: ReviewRow, copy: Copy) {
    const { id } = entry.draft;
    const prev = draftSaveQueue.current.get(id) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => update({
      data: { id, hookText: copy.hook, caption: copy.caption },
    }));
    draftSaveQueue.current.set(id, next);
    void next.then((res) => {
      if (res.ok) onSaved([res.draft]);
    }).catch(() => undefined);
  }

  const current = rows[clipIndex];
  const asApproval = (row: ReviewRow) => mode === "simple"
    ? reviewedWorkshopHeadline.safeParse({ hookText: workshopHeadlineText(row.copy.hook), caption: row.copy.caption.trim() })
    : reviewedWorkshopScenario.safeParse({ hookText: row.copy.hook, caption: row.copy.caption.trim() });
  const complete = rows.filter((row) => asApproval(row).success).length;
  const edited = rows.filter(({ copy, draft }) => copy.hook !== draft.hookText || copy.caption !== draft.caption).length;
  const scenarioBlocks = current ? [...current.copy.hook.split("\n\n"), "", "", ""].slice(0, 3) : [];

  async function renderBatch() {
    if (!active || building.current || !rows.length || complete !== rows.length) return;
    building.current = true;
    setBusy(true);
    setMessage("");
    setPlan(false);
    const known = rows.map(({ draft }) => draft.id);
    const exact = Object.fromEntries(rows.map((row) => [row.draft.id, asApproval(row).data!]));
    try {
      const res = await build({ data: { ids: known, niche: null, lang,
        ...(mode === "scenario"
          ? { approvedScenarios: exact as Record<string, ReviewedWorkshopScenario> }
          : { approvedHeadlines: exact as Record<string, ReviewedWorkshopHeadline> }),
      } });
      if (res.drafts) onSaved(res.drafts);
      if (res.built) onQueued();
      if (res.ok || res.built) {
        const notBuilt = new Set(res.skipped?.map(({ id }) => id) ?? []);
        const queued = new Set(res.drafts?.filter((d) => d.status !== "draft").map((d) => d.id));
        const remaining = res.ok ? rows.filter((row) => notBuilt.has(row.draft.id))
          : rows.filter((row) => !queued.has(row.draft.id));
        if (!remaining.length) {
          restart();
          setFeedback(t(`В сборке: ${res.built}. Публикация не запускается.`, `Sent to render: ${res.built}. Nothing was published.`));
          return;
        }
        setRows(remaining);
        setClipIndex(0);
      }
      setMessage(res.ok ? t("Не все ролики ушли в сборку. Остальные по-прежнему здесь.", "Some clips weren't queued. The rest are still here.") : res.error);
      if (!res.ok) setPlan(Boolean(res.paymentRequired));
    } catch {
      setMessage(t("Не удалось проверить сборку. Черновики сохранены.", "Could not confirm rendering. Drafts are saved."));
    } finally {
      building.current = false;
      setBusy(false);
    }
  }

  const footer = (label: string, action: () => void, disabled: boolean, n?: number) => (
    <Button type="button" onClick={action} disabled={disabled} size="lg" data-testid="native-backing-next"
      className="mt-5 min-h-12 w-full rounded-xl bg-foreground font-semibold text-background hover:bg-foreground/90">
      {label}{n ? <span className="rounded-full bg-background/15 px-1.5 text-[11px]">{n}</span> : null}
    </Button>
  );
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
        text={text} mode={style} className={review ? "w-[82px] shrink-0 sm:w-full" : "mx-auto max-w-48"} />
      <p className="py-1 text-xs font-medium text-muted-foreground">{t("Предпросмотр текста на видео", "Video text preview")}</p>
    </div>
  );

  const first = (
    <div hidden={stage !== 1}>
    <Card step={1} title={t("Загрузи видео", "Upload your clips")} lead={t("Добавь одну или несколько подложек, затем отметь нужные.", "Add one or more clips, then select the ones to use.")} headingRef={stage === 1 ? titleRef : null}>
      <div className="mt-3">{slot}</div>
      {stage === 1 && <>
      {selected.length > count && <p className="mt-2 text-xs text-muted-foreground">{t(`В этой партии можно взять ${count} подложек.`, `You can use ${count} clips in this batch.`)}</p>}
      <details className="mt-3 space-y-2 rounded-xl border bg-background p-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("Источник текста (необязательно)", "Text source (optional)")}</summary>
        <ProductionAuthorPicker accounts={accounts} value={account} onChange={setAccount} disabled={busy}
          noneLabel={t("Без Instagram-аккаунта", "No Instagram account")} />
        <p className="text-xs text-muted-foreground">{t("Если выбран свежий разбор аккаунта, используем его тему и приёмы. Без него будут готовые варианты.", "Use topics and techniques from the selected account's recent analysis, or pick from ready-made options.")}</p>
      </details>
      {footer(busy ? t("Готовим варианты…", "Preparing options…") : t("Выбрать хуки", "Choose hooks"), () => void begin(), !count || busy, count)}
      <p className="mt-2 text-center text-xs text-muted-foreground">{t("Instagram подключать не нужно.", "You don't need to connect Instagram.")}</p>
      {notice}
      </>}
    </Card>
    </div>
  );

  const second = stage === 2 && clip && slotChoice ? (
    <Card step={2} title={t("Выбери хуки", "Choose hooks")} lead={t("Хук — короткий текст на видео. Первый из трёх уже выбран.", "A hook is a short line on the video. The first of three is already selected.")} headingRef={titleRef}>
      <div className="mt-3 sm:max-w-lg">
        <HookModeSwitch value={mode} onChange={setMode} disabled={busy || retrySave}
          labels={{ simple: t("Хуки", "Hooks"), scenario: t("Сценарий", "Story"), aria: t("Формат текста", "Text format") }}
          testId="native-backing-mode" />
      </div>
      <Strip clips={clips.map(({ backing }) => backing)} current={clipIndex} onPick={(i) => { setClipIndex(i); setFeedback(""); }}
        label={t("Подложки", "Backing clips")} />
      <p className="mt-1 text-xs text-muted-foreground">{t(`Подложка ${clipIndex + 1} из ${clips.length}`, `Clip ${clipIndex + 1} of ${clips.length}`)}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(145px,0.55fr)]">
        <div className="min-w-0 space-y-2">
          <div className="rounded-xl border bg-background p-3">
            <p className="truncate text-sm font-semibold">{clip.backing.name}</p>
            <p className="text-xs text-muted-foreground">{reviewedBank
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
                      onChange={() => setClips((previous) => previous.map((entry) => entry === clip ? { ...entry, selected: h.id } : entry))} />
                    <span>{h.editedText ?? h.suggestion.text}
                      {reviewedBank && <small className="block text-xs font-normal text-muted-foreground">{h.suggestion.label}</small>}
                    </span>
                  </label>
                ))}
              </fieldset>
              <Button type="button" variant="ghost" size="sm" onClick={replaceActive} disabled={busy || retrySave}>
                <RefreshCw className="size-3.5" /> {t("Другой вариант для этого видео", "Another option for this clip")}
              </Button>
            </>
          ) : (
            <div className="space-y-2 rounded-xl border bg-background p-3">
              <ProductionAuthorPicker accounts={accounts} value={account} onChange={setAccount} disabled={busy || retrySave}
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
      <Button type="button" variant="ghost" size="sm" onClick={restart} disabled={busy || retrySave}><ChevronLeft />
        {t("К выбору видео", "Back to clips")}</Button>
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
              {t("Хук на видео", "Hook on the video")}
              <Textarea value={current.copy.hook} rows={2} maxLength={HOOK_TEXT_MAX} disabled={busy}
                onChange={(e) => setCopy(current.draft.id, { hook: e.target.value })}
                onBlur={(e) => {
                  const hook = workshopHeadlineText(e.target.value);
                  setCopy(current.draft.id, { hook });
                  saveOnBlur(current, { ...current.copy, hook });
                }} />
            </label>
          ) : scenarioBlocks.map((block, i) => (
            <label key={i} className="grid min-w-0 gap-1 text-sm font-semibold">
              {t(`Часть сценария ${i + 1}`, `Story part ${i + 1}`)}
              <Textarea value={block} rows={2} maxLength={SCENARIO_TEXT_MAX} disabled={busy}
                onChange={(e) => setCopy(current.draft.id, { hook: scenarioBlocks.map((value, j) =>
                  i === j ? e.target.value.replace(/[\r\n]+/g, " ") : value).join("\n\n") })}
                onBlur={() => { if (asApproval(current).success) saveOnBlur(current, current.copy); }} />
            </label>
          ))}
          <label className="grid min-w-0 gap-1 text-sm font-semibold">
            {t("Описание под роликом", "Caption under the video")}
            <span className="text-xs font-normal text-muted-foreground">{t("Этот текст не накладывается на видео.", "This text is not overlaid on the clip.")}</span>
            <Textarea value={current.copy.caption} rows={3} maxLength={SCENARIO_CAPTION_MAX} disabled={busy}
              onChange={(e) => setCopy(current.draft.id, { caption: e.target.value })}
              onBlur={(e) => saveOnBlur(current, { ...current.copy, caption: e.target.value })} />
          </label>
        </div>
      </div>
      {footer(busy ? t("Отправляем в сборку…", "Sending to render…") : t("Собрать Reels", "Render Reels"),
        () => void renderBatch(), busy || complete !== rows.length, rows.length)}
      <p className="mt-2 text-center text-xs text-muted-foreground">{t("Ролики попадут в «Мой контент» без автопубликации.", "Find the Reels in My content. Nothing is published automatically.")}</p>
      <Button type="button" size="sm" variant="ghost" onClick={restart} disabled={busy}>{t("К подложкам (черновики сохранятся)", "Back to clips (keep drafts)")}</Button>
      {notice}
      {plan && onOpenPlan && <Button type="button" variant="outline" onClick={onOpenPlan}>{t("Посмотреть тариф", "View plan")}</Button>}
    </Card>
  ) : null;
  return <>{first}{second}{third}</>;
}
