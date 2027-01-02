import { CreditTopupButton } from "./CreditTopupDialog";
import { InChatSubscriptionChoice } from "./InChatSubscriptionChoice";
import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  YappingAspectRatio,
  YappingGeneratedScenario,
  YappingScenarioCount,
  YappingTopicMode,
} from "@/lib/yapping-drafts";
import {
  generateOkiYappingScenarios,
  saveYappingDrafts,
} from "@/lib/yapping-drafts.functions";
import { TeleprompterRecorderDialog } from "./ScenarioReaderButton";

const copy = {
  ru: {
    setupTitle: "Яппинг - подготовка сценария",
    setupSubtitle: "Выбери объём, формат и тему - я напишу живой разговорный текст под телесуфлёр.",
    volumeLabel: "ОБЪЁМ",
    oneTitle: "1 сценарий",
    oneHint: "Быстро записать один ролик",
    threeTitle: "3 сценария на день",
    threeHint: "Утро, день, вечер",
    formatLabel: "ФОРМАТ ВИДЕО",
    verticalTitle: "Вертикально 9:16",
    verticalHint: "Reels, Shorts, клипы",
    horizontalTitle: "Горизонтально 16:9",
    horizontalHint: "Длинные видео, YouTube",
    topicLabel: "ТЕМА",
    topicNiche: "По твоей нише (авто)",
    topicCustom: "Своя мысль или тема",
    customPlaceholder: "Напиши тему или мысль, которую хочешь раскрыть...",
    generateOne: "Сгенерировать сценарий",
    generateThree: "Сгенерировать 3 сценария",
    generating: "Пишу сценарий...",
    generatingThree: "Пишу 3 сценария...",
    readyOne: (aspect: YappingAspectRatio) => `Готов сценарий · Формат ${aspect}`,
    readyThree: (aspect: YappingAspectRatio) => `Готовы 3 сценария на сегодня · Формат ${aspect}`,
    readySubtitle: "Можно записать сразу или отложить в черновики",
    scenarioNum: (n: number, sec: number) => `Сценарий ${n} · ~${sec} сек`,
    expand: "Показать полностью",
    collapse: "Свернуть",
    recordNow: "Записать сейчас",
    toDrafts: "В черновики",
    inDrafts: "В черновиках",
    saveAllThree: "Сохранить все 3 в черновики",
    allSaved: "Все 3 в черновиках",
    saving: "Сохраняю...",
    changeSetup: "Изменить параметры",
    errorFallback: "Не удалось собрать сценарий. Попробуй ещё раз.",
    customEmptyError: "Напиши свою тему или переключись на «По твоей нише (авто)».",
  },
  en: {
    setupTitle: "Yapping - script setup",
    setupSubtitle: "Pick volume, format, and topic - I'll write natural talking-head copy for the teleprompter.",
    volumeLabel: "VOLUME",
    oneTitle: "1 script",
    oneHint: "Record one quick video",
    threeTitle: "3 scripts for today",
    threeHint: "Morning, afternoon, evening",
    formatLabel: "VIDEO FORMAT",
    verticalTitle: "Vertical 9:16",
    verticalHint: "Reels, Shorts, clips",
    horizontalTitle: "Horizontal 16:9",
    horizontalHint: "Long-form, YouTube",
    topicLabel: "TOPIC",
    topicNiche: "By your niche (auto)",
    topicCustom: "Your own thought or topic",
    customPlaceholder: "Write the topic or thought you want to cover...",
    generateOne: "Generate script",
    generateThree: "Generate 3 scripts",
    generating: "Writing script...",
    generatingThree: "Writing 3 scripts...",
    readyOne: (aspect: YappingAspectRatio) => `Script ready · Format ${aspect}`,
    readyThree: (aspect: YappingAspectRatio) => `3 scripts ready for today · Format ${aspect}`,
    readySubtitle: "Record right away or save to drafts for later",
    scenarioNum: (n: number, sec: number) => `Script ${n} · ~${sec} sec`,
    expand: "Show full text",
    collapse: "Collapse",
    recordNow: "Record now",
    toDrafts: "To drafts",
    inDrafts: "In drafts",
    saveAllThree: "Save all 3 to drafts",
    allSaved: "All 3 in drafts",
    saving: "Saving...",
    changeSetup: "Change settings",
    errorFallback: "Could not generate scripts. Try again.",
    customEmptyError: "Write your topic or switch to 'By your niche (auto)'.",
  },
} as const;

function formatScenarioHeadline(item: YappingGeneratedScenario): string {
  const hook = item.hook.trim();
  const slot = item.slotLabel?.trim();
  if (!slot) return hook;
  if (hook.toLowerCase().startsWith(slot.toLowerCase())) return hook;
  return `${slot}: ${hook}`;
}

export function OkiYappingFlow({
  lang = "ru",
  onOpenSubscription,
}: {
  lang?: "ru" | "en";
  onOpenSubscription?: () => void;
}) {
  const t = copy[lang];
  const [count, setCount] = useState<YappingScenarioCount>(3);
  const [aspectRatio, setAspectRatio] = useState<YappingAspectRatio>("9:16");
  const [topicMode, setTopicMode] = useState<YappingTopicMode>("niche");
  const [customTopic, setCustomTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsCredits, setNeedsCredits] = useState(false);

  const [scenarios, setScenarios] = useState<YappingGeneratedScenario[] | null>(null);
  const [resultAspect, setResultAspect] = useState<YappingAspectRatio>("9:16");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [savedDraftIds, setSavedDraftIds] = useState<Record<string, string>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [savingAll, setSavingAll] = useState(false);

  const [activeRecorder, setActiveRecorder] = useState<{
    script: string;
    aspectRatio: YappingAspectRatio;
    draftId: string | null;
  } | null>(null);

  const handleGenerate = async () => {
    if (busy) return;
    if (topicMode === "custom" && !customTopic.trim()) {
      setError(t.customEmptyError);
      setNeedsCredits(false);
      return;
    }
    setBusy(true);
    setError(null);
    setNeedsCredits(false);
    try {
      const res = await generateOkiYappingScenarios({
        data: {
          count,
          aspectRatio,
          topicMode,
          ...(topicMode === "custom" ? { customTopic: customTopic.trim() } : {}),
          lang,
        },
      });
      if (!res.ok) {
        setError(res.message || t.errorFallback);
        setNeedsCredits(res.code === "no_credits");
        return;
      }
      setScenarios(res.scenarios);
      setResultAspect(res.aspectRatio);
      setSavedDraftIds({});
      setExpandedIds({});
    } catch {
      setError(t.errorFallback);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOne = async (item: YappingGeneratedScenario) => {
    if (savedDraftIds[item.id] || savingIds[item.id]) return;
    setSavingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const saved = await saveYappingDrafts({
        data: {
          items: [
            {
              title: formatScenarioHeadline(item),
              scriptText: item.scriptText,
              durationSec: item.durationSec,
              aspectRatio: item.aspectRatio,
            },
          ],
        },
      });
      const created = saved[0];
      if (created) {
        setSavedDraftIds((prev) => ({ ...prev, [item.id]: created.id }));
      }
    } catch {
      setError(lang === "en" ? "Could not save draft. Try again." : "Не удалось сохранить черновик. Попробуй ещё раз.");
    } finally {
      setSavingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleSaveAll = async () => {
    if (!scenarios || savingAll) return;
    const unsaved = scenarios.filter((item) => !savedDraftIds[item.id]);
    if (!unsaved.length) return;
    setSavingAll(true);
    try {
      const saved = await saveYappingDrafts({
        data: {
          items: unsaved.map((item) => ({
            title: formatScenarioHeadline(item),
            scriptText: item.scriptText,
            durationSec: item.durationSec,
            aspectRatio: item.aspectRatio,
          })),
        },
      });
      setSavedDraftIds((prev) => {
        const next = { ...prev };
        unsaved.forEach((item, idx) => {
          const created = saved[idx];
          if (created) next[item.id] = created.id;
        });
        return next;
      });
    } catch {
      setError(lang === "en" ? "Could not save drafts. Try again." : "Не удалось сохранить черновики. Попробуй ещё раз.");
    } finally {
      setSavingAll(false);
    }
  };

  if (scenarios && scenarios.length > 0) {
    const allSaved = scenarios.every((item) => Boolean(savedDraftIds[item.id]));
    const isMulti = scenarios.length > 1;

    return (
      <div
        className="mt-2 grid min-w-0 gap-3.5 rounded-2xl border border-border bg-card p-4 sm:p-5"
        data-testid="oki-yapping-results-card"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="grid gap-1">
            <div className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-foreground sm:text-base">
                {isMulti ? t.readyThree(resultAspect) : t.readyOne(resultAspect)}
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">{t.readySubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setScenarios(null)}
            className="cursor-pointer whitespace-nowrap text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {t.changeSetup}
          </button>
        </div>

        <div className={cn("grid min-w-0 gap-3", isMulti ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1")}>
          {scenarios.map((item, idx) => {
            const expanded = Boolean(expandedIds[item.id]);
            const savedId = savedDraftIds[item.id] ?? null;
            const isSaving = Boolean(savingIds[item.id]);
            const headline = formatScenarioHeadline(item);

            return (
              <article
                key={item.id}
                data-testid={`yapping-scenario-card-${idx + 1}`}
                className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5"
              >
                <div className="grid min-w-0 gap-2">
                  <p className="text-[11px] font-medium tabular-nums text-muted-foreground">
                    {t.scenarioNum(idx + 1, item.durationSec)}
                  </p>
                  <h4 className="text-sm font-semibold leading-snug text-foreground">{headline}</h4>
                  <p
                    className={cn(
                      "whitespace-pre-line text-xs leading-relaxed text-muted-foreground",
                      !expanded && "line-clamp-3",
                    )}
                  >
                    {item.scriptText}
                  </p>
                  <button
                    type="button"
                    data-testid={`yapping-expand-${idx + 1}`}
                    onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                    className="inline-flex w-fit cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {expanded ? (
                      <>
                        {t.collapse}
                        <ChevronUp className="size-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        {t.expand}
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>

                <div className={cn("grid gap-1.5 pt-1", !isMulti && "sm:flex sm:items-center sm:gap-2")}>
                  <button
                    type="button"
                    data-testid={`yapping-record-now-${idx + 1}`}
                    onClick={() =>
                      setActiveRecorder({
                        script: item.scriptText,
                        aspectRatio: item.aspectRatio,
                        draftId: savedId,
                      })
                    }
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-xl bg-foreground px-3 text-xs font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:flex-1"
                  >
                    {t.recordNow}
                  </button>
                  <button
                    type="button"
                    data-testid={`yapping-save-draft-${idx + 1}`}
                    disabled={Boolean(savedId) || isSaving}
                    onClick={() => void handleSaveOne(item)}
                    className={cn(
                      "inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:flex-1",
                      savedId
                        ? "border-foreground/40 bg-[var(--pill)] text-foreground"
                        : "border-border bg-transparent text-foreground hover:border-foreground/35",
                    )}
                  >
                    {savedId ? (
                      <>
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.inDrafts}</span>
                      </>
                    ) : isSaving ? (
                      t.saving
                    ) : (
                      t.toDrafts
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        {isMulti && (
          <div className="flex justify-end">
            <button
              type="button"
              data-testid="yapping-save-all-drafts"
              disabled={allSaved || savingAll}
              onClick={() => void handleSaveAll()}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-4 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                allSaved
                  ? "border-foreground/40 bg-[var(--pill)] text-foreground"
                  : "border-border bg-transparent text-foreground hover:border-foreground/35",
              )}
            >
              {allSaved ? (
                <>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>{t.allSaved}</span>
                </>
              ) : savingAll ? (
                t.saving
              ) : (
                t.saveAllThree
              )}
            </button>
          </div>
        )}

        <TeleprompterRecorderDialog
          open={Boolean(activeRecorder)}
          onOpenChange={(open) => {
            if (!open) setActiveRecorder(null);
          }}
          script={activeRecorder?.script ?? ""}
          aspectRatio={activeRecorder?.aspectRatio ?? resultAspect}
          draftId={activeRecorder?.draftId ?? null}
        />
      </div>
    );
  }

  return (
    <div
      className="mt-2 grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
      data-testid="oki-yapping-setup-card"
    >
      <div className="grid gap-1">
        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full bg-red-500" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground sm:text-base">{t.setupTitle}</h3>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{t.setupSubtitle}</p>
      </div>

      {/* ОБЪЁМ */}
      <div className="grid gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t.volumeLabel}</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="yapping-count-1"
            aria-pressed={count === 1}
            onClick={() => setCount(1)}
            className={cn(
              "grid cursor-pointer gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              count === 1
                ? "border-foreground bg-[var(--pill)]"
                : "border-border bg-background/50 hover:border-foreground/30",
            )}
          >
            <span className="text-sm font-semibold text-foreground">{t.oneTitle}</span>
            <span className="text-xs text-muted-foreground">{t.oneHint}</span>
          </button>
          <button
            type="button"
            data-testid="yapping-count-3"
            aria-pressed={count === 3}
            onClick={() => setCount(3)}
            className={cn(
              "grid cursor-pointer gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              count === 3
                ? "border-foreground bg-[var(--pill)]"
                : "border-border bg-background/50 hover:border-foreground/30",
            )}
          >
            <span className="text-sm font-semibold text-foreground">{t.threeTitle}</span>
            <span className="text-xs text-muted-foreground">{t.threeHint}</span>
          </button>
        </div>
      </div>

      {/* ФОРМАТ ВИДЕО */}
      <div className="grid gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t.formatLabel}</span>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="yapping-aspect-9-16"
            aria-pressed={aspectRatio === "9:16"}
            onClick={() => setAspectRatio("9:16")}
            className={cn(
              "grid cursor-pointer gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              aspectRatio === "9:16"
                ? "border-foreground bg-[var(--pill)]"
                : "border-border bg-background/50 hover:border-foreground/30",
            )}
          >
            <span className="text-sm font-semibold text-foreground">{t.verticalTitle}</span>
            <span className="text-xs text-muted-foreground">{t.verticalHint}</span>
          </button>
          <button
            type="button"
            data-testid="yapping-aspect-16-9"
            aria-pressed={aspectRatio === "16:9"}
            onClick={() => setAspectRatio("16:9")}
            className={cn(
              "grid cursor-pointer gap-0.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              aspectRatio === "16:9"
                ? "border-foreground bg-[var(--pill)]"
                : "border-border bg-background/50 hover:border-foreground/30",
            )}
          >
            <span className="text-sm font-semibold text-foreground">{t.horizontalTitle}</span>
            <span className="text-xs text-muted-foreground">{t.horizontalHint}</span>
          </button>
        </div>
      </div>

      {/* ТЕМА */}
      <div className="grid gap-2">
        <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t.topicLabel}</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="yapping-topic-niche"
            aria-pressed={topicMode === "niche"}
            onClick={() => {
              setTopicMode("niche");
              setError(null);
            }}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              topicMode === "niche"
                ? "border-foreground/60 bg-[var(--pill)] text-foreground"
                : "border-border bg-transparent text-muted-foreground hover:border-foreground/30 hover:text-foreground",
            )}
          >
            {t.topicNiche}
          </button>
          <button
            type="button"
            data-testid="yapping-topic-custom"
            aria-pressed={topicMode === "custom"}
            onClick={() => {
              setTopicMode("custom");
              setError(null);
            }}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              topicMode === "custom"
                ? "border-foreground/60 bg-[var(--pill)] text-foreground"
                : "border-border bg-transparent text-muted-foreground hover:border-foreground/30 hover:text-foreground",
            )}
          >
            {t.topicCustom}
          </button>
        </div>
        {topicMode === "custom" && (
          <textarea
            data-testid="yapping-custom-topic-input"
            rows={2}
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            placeholder={t.customPlaceholder}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        )}
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
          <span>{error}</span>
          {needsCredits ? <CreditTopupButton primary className="min-h-8 px-3 py-1 text-[12px]" /> : null}
          {needsCredits ? <InChatSubscriptionChoice /> : null}
        </div>
      )}

      <div>
        <button
          type="button"
          data-testid="yapping-generate-btn"
          disabled={busy}
          onClick={() => void handleGenerate()}
          className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        >
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>
            {busy
              ? count === 3
                ? t.generatingThree
                : t.generating
              : count === 3
                ? t.generateThree
                : t.generateOne}
          </span>
          {!busy ? (
            <span data-testid="yapping-generate-cost" className="font-medium opacity-80">
              · {count === 3 ? 3 : 1} {lang === "en" ? "cr." : "кр."}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}
