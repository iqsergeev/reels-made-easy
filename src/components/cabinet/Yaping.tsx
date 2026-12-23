import { useEffect, useRef, useState } from "react";
import { CalendarDays, FileText, RotateCcw, ScanText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { speechSeconds } from "@/lib/teleprompter";
import { prepareYapingScript } from "@/lib/yaping.functions";
import { YAPING_PRESETS, YAPING_PRESET_LABELS, type YapingPreset } from "@/lib/yaping-presets";
import {
  buildContinuousTeleprompterScript,
  DAILY_PLAN_BATCH_CARDS,
  DAILY_PLAN_TARGET_REELS,
  readLocalDailyPlan,
  todayPlanDateKey,
  writeLocalDailyPlan,
  type YapingDailyCard,
} from "@/lib/yaping-daily";
import {
  createYapingDailyPlan,
  loadYapingDailyPlan,
  replaceYapingDailyCard,
  reviseYapingDailyCard,
  saveYapingDailyPlan,
} from "@/lib/yaping-daily.functions";
import { PlanLimitCard } from "./PlanLimitCard";
import { YapingDailyPlan } from "./YapingDailyPlan";
import { DEFAULT_YAPPING_ASPECT, type YappingAspectRatio } from "@/lib/yapping-recording";
import { YappingRecorder } from "./YappingRecorder";

/** Последний сценарий живёт только в памяти вкладки: если экран пересоберётся, суфлёр откроется снова. */
let lastScript: { text: string; id: number; cardId?: string | null } | null = null;
export function resetYapingMemory() {
  lastScript = null;
}

export const DEFAULT_YAPING_TIMEOUT_MS = 45_000;

class YapingTimeoutError extends Error {
  constructor() {
    super("Yaping script request timed out");
    this.name = "YapingTimeoutError";
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new YapingTimeoutError()), timeoutMs);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

type ErrorBanner = { text: string; retryable: boolean; action: "single" | "daily" | null };

const copy = {
  ru: {
    title: "Яппинг",
    label: "Сценарий, телесуфлёр и запись",
    headline: "Говори в кадре. Текст на экране.",
    lead: "xReels напишет сценарий по твоей нише или соберёт план на день из 3-5 роликов. Читай с экрана и записывай на фронтальную камеру.",
    start: "Подготовить сценарий",
    dailyStart: "Сценарий на день",
    dailyPending: "Собираю план на день…",
    hint: "Без брифа. Видео сохраняется в «Мой контент».",
    another: "Новый сценарий",
    ready: "Сценарий готов",
    seconds: "сек. чтения",
    allText: "Весь текст",
    pending: "Пишу сценарий…",
    retry: "Попробовать снова",
    timeout: "Сервер не ответил вовремя. Попробуй ещё раз.",
    locked: "Яппинг пока недоступен для этого аккаунта.",
    "demo-limit": "Бесплатные 5 сценариев Яппинга в демо-доступе закончились.",
    "missing-niche": "В базе знаний о тебе пока нет ниши. Если у тебя есть разбор аккаунта, сначала добавь его в базу знаний о тебе.",
    busy: "Сценарий уже готовится. Подожди пару секунд и нажми ещё раз.",
    failed: "Не получилось написать сценарий. Попробуй ещё раз.",
  },
  en: {
    title: "Yapping",
    label: "Script, teleprompter, and recording",
    headline: "Speak to camera. The script is on screen.",
    lead: "xReels writes a script for your niche or builds a daily plan of 3-5 reels. Read on screen and record with your front camera.",
    start: "Write a script",
    dailyStart: "Daily script plan",
    dailyPending: "Building daily plan…",
    hint: "No brief. Your video saves to My Content.",
    another: "New script",
    ready: "Your script is ready",
    seconds: "sec reading time",
    allText: "Full script",
    pending: "Writing the script…",
    retry: "Try again",
    timeout: "The server didn't respond in time. Try again.",
    locked: "Yapping is not available for this account yet.",
    "missing-niche": "No saved niche yet. If you have an account analysis, add it to your saved context first.",
    busy: "A script is already being prepared. Wait a few seconds and try again.",
    failed: "Couldn't write the script. Try again.",
  },
} as const;

/** Optional initialScript / initialDailyPlan are used in isolated local UI fixtures, never from the URL. */
export function Yaping({
  initialScript,
  initialDailyPlan,
  onOpenContent,
  timeoutMs = DEFAULT_YAPING_TIMEOUT_MS,
}: {
  timeoutMs?: number | undefined;
  initialScript?: string | undefined;
  initialDailyPlan?: YapingDailyCard[] | undefined;
  onOpenContent?: (() => void) | undefined;
} = {}) {
  const { lang } = useLang();
  const t = copy[lang];
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const dailyInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const recorderAnchorRef = useRef<HTMLDivElement | null>(null);
  const dateKey = todayPlanDateKey();

  const [script, setScript] = useState<{ text: string; id: number; cardId?: string | null; continuous?: boolean; continuousCount?: number; topic?: string } | null>(
    () => (initialScript ? { text: initialScript, id: 0, cardId: null } : lastScript),
  );
  const [autoPublish, setAutoPublish] = useState(true);
  const [dailyCards, setDailyCards] = useState<YapingDailyCard[] | null>(() => {
    if (initialDailyPlan) return initialDailyPlan;
    if (initialScript) return null;
    return readLocalDailyPlan(dateKey);
  });
  const [preset, setPreset] = useState<YapingPreset>("default");
  const [pending, setPending] = useState(false);
  const [dailyPending, setDailyPending] = useState(false);
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [error, setError] = useState<ErrorBanner | null>(null);
  const [demoLimitReached, setDemoLimitReached] = useState(false);
  const setMessage = (text: string, action: ErrorBanner["action"] = null, retryable = false) =>
    setError(text ? { text, action, retryable } : null);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [aspect, setAspect] = useState<YappingAspectRatio>(DEFAULT_YAPPING_ASPECT);

  useEffect(() => {
    if (initialDailyPlan || initialScript) return;
    let cancelled = false;
    void Promise.resolve(loadYapingDailyPlan({ data: { lang } }))
      .then((stored) => {
        if (cancelled || !stored?.cards?.length) return;
        setDailyCards((prev) => {
          if (prev && prev.length > 0) return prev;
          writeLocalDailyPlan(stored.dateKey, stored.cards);
          return stored.cards;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialDailyPlan, initialScript, lang]);

  function persistCards(next: YapingDailyCard[]) {
    setDailyCards(next);
    writeLocalDailyPlan(dateKey, next);
    if (!initialDailyPlan) {
      void Promise.resolve(saveYapingDailyPlan({ data: { dateKey, cards: next } })).catch(() => {});
    }
  }

  async function generate() {
    if (inFlight.current || recordingBusy) return;
    inFlight.current = true;
    setPending(true);
    setMessage("");
    setDemoLimitReached(false);
    try {
      const result = await withTimeout(prepareYapingScript({ data: { lang, preset } }), timeoutMs);
      if (!mounted.current) return;
      if (result.ok) {
        const next = { text: result.script, id: Date.now() + ++sequence.current, cardId: null };
        lastScript = next;
        setScript(next);
      } else if (result.code === "demo-limit") {
        setDemoLimitReached(true);
      } else {
        setMessage(t[result.code], "single", result.code === "failed" || result.code === "busy");
      }
    } catch (err) {
      if (!mounted.current) return;
      setMessage(err instanceof YapingTimeoutError ? t.timeout : t.failed, "single", true);
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function generateDaily(count?: number) {
    if (dailyInFlight.current || recordingBusy) return;
    dailyInFlight.current = true;
    setDailyPending(true);
    setMessage("");
    setDemoLimitReached(false);
    try {
      const result = await withTimeout(createYapingDailyPlan({ data: { lang, preset, ...(count ? { count } : {}) } }), count && count > 10 ? Math.max(timeoutMs, 90_000) : timeoutMs);
      if (!mounted.current) return;
      if (result.ok) {
        setDailyCards(result.plan.cards);
        writeLocalDailyPlan(result.plan.dateKey, result.plan.cards);
      } else if (result.code === "demo-limit") {
        setDemoLimitReached(true);
      } else {
        setMessage(t[result.code], "daily", result.code === "failed" || result.code === "busy");
      }
    } catch (err) {
      if (!mounted.current) return;
      setMessage(err instanceof YapingTimeoutError ? t.timeout : t.failed, "daily", true);
    } finally {
      dailyInFlight.current = false;
      if (mounted.current) setDailyPending(false);
    }
  }

  function sendCardToPrompter(card: YapingDailyCard) {
    const next = { text: card.script, id: Date.now() + ++sequence.current, cardId: card.id };
    lastScript = next;
    setScript(next);
    setMessage("");
    if (typeof window !== "undefined") {
      window.requestAnimationFrame(() => {
        recorderAnchorRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      });
    }
  }

  function toggleCardDone(cardId: string) {
    if (!dailyCards) return;
    persistCards(dailyCards.map((c) => (c.id === cardId ? { ...c, done: !c.done } : c)));
  }

  function saveEditedCard(updated: YapingDailyCard) {
    if (!dailyCards) return;
    persistCards(dailyCards.map((c) => (c.id === updated.id ? updated : c)));
    if (script?.cardId === updated.id) {
      const next = { text: updated.script, id: Date.now() + ++sequence.current, cardId: updated.id };
      lastScript = next;
      setScript(next);
    }
  }

  async function replaceCard(cardId: string) {
    if (!dailyCards || busyCardId || recordingBusy) return;
    setBusyCardId(cardId);
    setMessage("");
    try {
      const excludeTopics = dailyCards.map((c) => c.topic);
      const result = await replaceYapingDailyCard({ data: { lang, excludeTopics, preset } });
      if (result.ok) {
        const replaced = { ...result.card, id: cardId, done: false };
        persistCards(dailyCards.map((c) => (c.id === cardId ? replaced : c)));
      } else if (result.code === "demo-limit") {
        setDemoLimitReached(true);
      } else {
        setMessage(t[result.code]);
      }
    } catch {
      setMessage(t.failed);
    } finally {
      setBusyCardId(null);
    }
  }

  async function aiReviseCard(card: YapingDailyCard, instruction: string): Promise<boolean> {
    if (!dailyCards || recordingBusy) return false;
    setMessage("");
    try {
      const result = await reviseYapingDailyCard({ data: { lang, card, instruction } });
      if (result.ok) {
        saveEditedCard(result.card);
        return true;
      }
      if (result.code === "demo-limit") {
        setDemoLimitReached(true);
        return false;
      }
      setMessage(t[result.code]);
      return false;
    } catch {
      setMessage(t.failed);
      return false;
    }
  }


  function startContinuousMode() {
    if (!dailyCards || dailyCards.length === 0 || recordingBusy) return;
    const text = buildContinuousTeleprompterScript(dailyCards, lang);
    if (!text) return;
    const activeCount = dailyCards.filter((c) => !c.done).length || dailyCards.length;
    const nextScript = {
      text,
      id: Date.now() + ++sequence.current,
      cardId: null,
      continuous: true,
      continuousCount: activeCount,
      topic: lang === "en" ? `Continuous session (${activeCount} reels)` : `Непрерывная запись (${activeCount} роликов)`,
    };
    lastScript = nextScript;
    setScript(nextScript);
    recorderAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleReelSaved() {
    if (!dailyCards || !script?.cardId) return;
    const updated = dailyCards.map((c) => (c.id === script.cardId ? { ...c, done: true } : c));
    persistCards(updated);
  }

  const nextUndoneCard = dailyCards?.find((c) => !c.done && c.id !== script?.cardId) ?? null;
  const doneTodayCount = dailyCards ? dailyCards.filter((c) => c.done).length : 0;
  const nextReelLabel = nextUndoneCard
    ? lang === "en"
      ? `Next reel (${Math.min(doneTodayCount + 1, DAILY_PLAN_TARGET_REELS)}/${DAILY_PLAN_TARGET_REELS})`
      : `Следующий ролик (${Math.min(doneTodayCount + 1, DAILY_PLAN_TARGET_REELS)}/${DAILY_PLAN_TARGET_REELS})`
    : null;

  return (
    <section className="mx-auto grid w-full max-w-[740px] min-w-0 gap-4" aria-label={t.title}>
      <div ref={recorderAnchorRef} />
      {script ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="font-semibold">{t.ready}</p>
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground tabular-nums">≈ {speechSeconds(script.text)} {t.seconds}</span>
          </div>
          <YappingRecorder
            key={script.id}
            script={script.text}
            lang={lang}
            aspect={aspect}
            onAspectChange={setAspect}
            disabled={pending}
            onBusyChange={setRecordingBusy}
            onOpenContent={onOpenContent}
            autoPublish={autoPublish}
            caption={script.topic}
            continuousMode={Boolean(script.continuous)}
            continuousCount={script.continuousCount}
            onSaved={handleReelSaved}
            nextReelLabel={nextReelLabel}
            onNextReel={nextUndoneCard ? () => sendCardToPrompter(nextUndoneCard) : undefined}
          />
          <details className="rounded-2xl border border-border bg-card">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              <FileText className="mr-2 inline size-4" aria-hidden="true" />{t.allText}
            </summary>
            <p className="whitespace-pre-wrap break-words px-4 pb-4 text-sm leading-relaxed">{script.text}</p>
          </details>
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" onClick={() => void generate()} disabled={pending || recordingBusy} variant="outline" className="h-11 flex-1 rounded-full">
              {pending ? t.pending : t.another}
            </Button>
            {!dailyCards && (
              <Button
                type="button"
                onClick={() => void generateDaily()}
                disabled={dailyPending || recordingBusy}
                variant="outline"
                className="h-11 flex-1 rounded-full border-border bg-[var(--pill)] text-foreground hover:bg-muted"
              >
                <CalendarDays className="size-4" aria-hidden="true" />
                {dailyPending ? t.dailyPending : t.dailyStart}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-[22px] border border-border bg-card p-5 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <ScanText className="size-4" aria-hidden="true" />{t.label}
          </div>
          <h2 className="mt-4 max-w-[19ch] text-[28px] font-bold leading-[1.07] tracking-tight sm:text-[38px]">{t.headline}</h2>
          <p className="mt-3 max-w-[43ch] text-sm leading-relaxed text-muted-foreground sm:text-base">{t.lead}</p>
          <div role="radiogroup" aria-label={lang === "en" ? "Script style" : "Подача сценария"} className="mt-5 flex flex-wrap gap-2">
            {YAPING_PRESETS.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={preset === id}
                title={YAPING_PRESET_LABELS[lang][id].hint}
                onClick={() => setPreset(id)}
                className={preset === id
                  ? "rounded-full border border-foreground bg-foreground px-4 py-2 text-sm font-medium text-background"
                  : "rounded-full border border-border bg-[var(--pill)] px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"}
              >
                {YAPING_PRESET_LABELS[lang][id].label}
              </button>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            <Button
              type="button"
              onClick={() => void generate()}
              disabled={pending || dailyPending}
              className="h-12 w-full rounded-full bg-peach text-base font-semibold text-peach-foreground hover:bg-peach hover:brightness-105 sm:w-auto sm:px-6"
            >
              <Sparkles className="size-4" aria-hidden="true" />{pending ? t.pending : t.start}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void generateDaily()}
              disabled={dailyPending || pending}
              className="h-12 w-full rounded-full border-border bg-[var(--pill)] text-base font-semibold text-foreground hover:bg-muted sm:w-auto sm:px-6"
            >
              <CalendarDays className="size-4" aria-hidden="true" />{dailyPending ? t.dailyPending : t.dailyStart}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void generateDaily(DAILY_PLAN_BATCH_CARDS)}
              disabled={dailyPending || pending}
              data-testid="yaping-start-30"
              className="h-12 w-full rounded-full border-border bg-card text-base font-semibold text-foreground hover:bg-muted sm:w-auto sm:px-6"
            >
              {dailyPending ? t.dailyPending : lang === "en" ? "30 scripts at once" : "30 сценариев на день"}
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{t.hint}</p>
        </div>
      )}

      {demoLimitReached && (
        <div data-testid="yaping-demo-limit-upsell">
          <PlanLimitCard reason="yapping" defaultPlan="basic" />
        </div>
      )}

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          <p>{error.text}</p>
          {error.retryable && error.action && (
            <Button type="button" variant="outline" size="sm" onClick={() => void (error.action === "daily" ? generateDaily() : generate())} disabled={pending || dailyPending || recordingBusy} className="rounded-full">
              <RotateCcw className="size-3.5" aria-hidden="true" />{t.retry}
            </Button>
          )}
        </div>
      )}

      {dailyCards && dailyCards.length > 0 && (
        <YapingDailyPlan
          lang={lang}
          cards={dailyCards}
          activeCardId={script?.cardId ?? null}
          busyPlan={dailyPending}
          busyCardId={busyCardId}
          disabled={recordingBusy}
          onRefreshPlan={() => void generateDaily()}
          onGenerate30={() => void generateDaily(DAILY_PLAN_BATCH_CARDS)}
          onStartContinuous={startContinuousMode}
          autoPublish={autoPublish}
          onToggleAutoPublish={setAutoPublish}
          onSendToPrompter={sendCardToPrompter}
          onToggleDone={toggleCardDone}
          onSaveCard={saveEditedCard}
          onReplaceCard={(id) => void replaceCard(id)}
          onAiReviseCard={aiReviseCard}
        />
      )}
    </section>
  );
}
