import { useState } from "react";
import {
  Check,
  Clock,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTimingRange, type YapingDailyCard, type YapingDailyLang } from "@/lib/yaping-daily";

const copy = {
  ru: {
    heading: "Сценарий на день",
    subtitle: "Выбери ролик, поправь под себя и сразу открой в суфлёре.",
    doneCount: (done: number, total: number) => `${done} из ${total} снято`,
    refreshPlan: "Обновить план",
    refreshing: "Обновляю…",
    hookLabel: "Хук",
    scriptLabel: "Текст для суфлёра",
    toPrompter: "В суфлёр",
    activeInPrompter: "В суфлёре",
    edit: "Править",
    replace: "Заменить тему",
    replacing: "Меняю…",
    done: "Снято",
    markDone: "Отметить снятым",
    save: "Сохранить",
    cancel: "Отмена",
    topicField: "Тема",
    hookField: "Хук",
    scriptField: "Текст сценария",
    aiPromptLabel: "Быстрая правка через ИИ",
    aiPromptPlaceholder: "Например: сделай короче и жёстче хук",
    aiApply: "Поправить ИИ",
    aiApplying: "Правлю…",
  },
  en: {
    heading: "Daily scripts",
    subtitle: "Pick a card, tweak it to fit your voice, and send it straight to the teleprompter.",
    doneCount: (done: number, total: number) => `${done} of ${total} filmed`,
    refreshPlan: "Refresh plan",
    refreshing: "Refreshing…",
    hookLabel: "Hook",
    scriptLabel: "Teleprompter script",
    toPrompter: "To teleprompter",
    activeInPrompter: "In teleprompter",
    edit: "Edit",
    replace: "Replace topic",
    replacing: "Replacing…",
    done: "Filmed",
    markDone: "Mark as filmed",
    save: "Save",
    cancel: "Cancel",
    topicField: "Topic",
    hookField: "Hook",
    scriptField: "Script text",
    aiPromptLabel: "Quick AI edit",
    aiPromptPlaceholder: "For example: make the hook shorter and sharper",
    aiApply: "Apply AI edit",
    aiApplying: "Editing…",
  },
} as const;

export interface YapingDailyPlanProps {
  lang: YapingDailyLang;
  cards: readonly YapingDailyCard[];
  activeCardId: string | null;
  busyPlan: boolean;
  busyCardId: string | null;
  disabled: boolean;
  onRefreshPlan: () => void;
  onGenerate30?: (() => void) | undefined;
  onStartContinuous?: (() => void) | undefined;
  autoPublish?: boolean | undefined;
  onToggleAutoPublish?: ((next: boolean) => void) | undefined;
  onSendToPrompter: (card: YapingDailyCard) => void;
  onToggleDone: (cardId: string) => void;
  onSaveCard: (card: YapingDailyCard) => void;
  onReplaceCard: (cardId: string) => void;
  onAiReviseCard: (card: YapingDailyCard, instruction: string) => Promise<boolean>;
}

export function YapingDailyPlan({
  lang,
  cards,
  activeCardId,
  busyPlan,
  busyCardId,
  disabled,
  onRefreshPlan,
  onGenerate30,
  onStartContinuous,
  autoPublish = true,
  onToggleAutoPublish,
  onSendToPrompter,
  onToggleDone,
  onSaveCard,
  onReplaceCard,
  onAiReviseCard,
}: YapingDailyPlanProps) {
  const t = copy[lang];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTopic, setDraftTopic] = useState("");
  const [draftHook, setDraftHook] = useState("");
  const [draftScript, setDraftScript] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);

  const doneCount = cards.filter((c) => c.done).length;
  const progressPct = cards.length > 0 ? Math.round((doneCount / cards.length) * 100) : 0;

  function openEditor(card: YapingDailyCard) {
    setEditingId(card.id);
    setDraftTopic(card.topic);
    setDraftHook(card.hook);
    setDraftScript(card.script);
    setAiPrompt("");
  }

  function closeEditor() {
    setEditingId(null);
    setAiPrompt("");
  }

  function commitManualEdit(card: YapingDailyCard) {
    const topic = draftTopic.trim() || card.topic;
    const hook = draftHook.trim() || card.hook;
    const script = draftScript.trim() || card.script;
    onSaveCard({
      ...card,
      topic,
      hook,
      script,
      timing: formatTimingRange(script, lang),
    });
    closeEditor();
  }

  async function runAiRevise(card: YapingDailyCard) {
    const instruction = aiPrompt.trim();
    if (!instruction || aiBusy) return;
    setAiBusy(true);
    try {
      const ok = await onAiReviseCard(
        {
          ...card,
          topic: draftTopic.trim() || card.topic,
          hook: draftHook.trim() || card.hook,
          script: draftScript.trim() || card.script,
        },
        instruction,
      );
      if (ok) closeEditor();
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3" data-testid="yaping-daily-plan">
      <div className="rounded-[22px] border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold tracking-tight text-foreground">{t.heading}</h3>
              <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-xs font-medium text-foreground tabular-nums">
                {t.doneCount(doneCount, cards.length)}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {t.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onGenerate30 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busyPlan || disabled}
                onClick={onGenerate30}
                data-testid="yaping-generate-30"
                className="h-9 rounded-full border-border bg-[var(--pill)] px-3.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                {busyPlan
                  ? t.refreshing
                  : lang === "en"
                    ? "30 scripts"
                    : "30 сценариев"}
              </Button>
            )}
            {onStartContinuous && cards.length > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={busyPlan || disabled}
                onClick={onStartContinuous}
                data-testid="yaping-continuous-mode"
                className="h-9 rounded-full bg-foreground px-3.5 text-xs font-semibold text-background hover:opacity-90"
              >
                {lang === "en" ? "Record all in one take" : "Записать подряд одним дублем"}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyPlan || disabled}
              onClick={onRefreshPlan}
              className="h-9 rounded-full border-border bg-[var(--pill)] px-3.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {busyPlan ? t.refreshing : t.refreshPlan}
            </Button>
          </div>
        </div>

        <div
          className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-foreground transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs">
          <span className="text-muted-foreground" data-testid="yaping-daily-goal">
            {lang === "en"
              ? `Daily goal: ${Math.min(doneCount, 3)} of 3 reels in a row`
              : `Цель дня: ${Math.min(doneCount, 3)} из 3 роликов подряд`}
          </span>
          {onToggleAutoPublish && (
            <button
              type="button"
              role="switch"
              aria-checked={autoPublish}
              onClick={() => onToggleAutoPublish(!autoPublish)}
              data-testid="yaping-autopublish-toggle"
              className={
                autoPublish
                  ? "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-foreground bg-foreground px-3 text-[11px] font-semibold text-background"
                  : "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {lang === "en"
                ? autoPublish ? "Auto-publish: ON" : "Auto-publish: OFF"
                : autoPublish ? "Автопубликация: ВКЛ" : "Автопубликация: ВЫКЛ"}
            </button>
          )}
        </div>
      </div>

      <div className="grid min-w-0 gap-3">
        {cards.map((card, index) => {
          const isEditing = editingId === card.id;
          const isReplacing = busyCardId === card.id;
          const isActive = activeCardId === card.id;

          return (
            <article
              key={card.id}
              data-testid={`daily-card-${index + 1}`}
              className={`min-w-0 rounded-[20px] border bg-card p-4 transition-opacity sm:p-5 ${
                isActive ? "border-foreground/50" : "border-border"
              } ${card.done && !isEditing ? "opacity-70" : ""}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--pill)] px-2 text-xs font-semibold text-foreground tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pill)] px-2.5 py-1 text-xs text-muted-foreground tabular-nums">
                    <Clock className="size-3" aria-hidden="true" />
                    {card.timing}
                  </span>
                  {isActive && (
                    <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                      {t.activeInPrompter}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  role="checkbox"
                  aria-checked={card.done}
                  disabled={disabled || isReplacing}
                  onClick={() => onToggleDone(card.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                    card.done
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                  }`}
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  {card.done ? t.done : t.markDone}
                </button>
              </div>

              {isEditing ? (
                <div className="mt-3.5 grid min-w-0 gap-3">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>{t.topicField}</span>
                    <input
                      type="text"
                      value={draftTopic}
                      onChange={(e) => setDraftTopic(e.target.value)}
                      className="w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-foreground/50"
                    />
                  </label>

                  <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>{t.hookField}</span>
                    <input
                      type="text"
                      value={draftHook}
                      onChange={(e) => setDraftHook(e.target.value)}
                      className="w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-foreground/50"
                    />
                  </label>

                  <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>{t.scriptField}</span>
                    <textarea
                      rows={5}
                      value={draftScript}
                      onChange={(e) => setDraftScript(e.target.value)}
                      className="w-full min-w-0 resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground outline-none focus:border-foreground/50"
                    />
                  </label>

                  <div className="rounded-xl border border-border bg-background/70 p-3">
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      {t.aiPromptLabel}
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={aiPrompt}
                        onChange={(e) => setAiPrompt(e.target.value)}
                        placeholder={t.aiPromptPlaceholder}
                        className="min-w-0 flex-1 rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground outline-none focus:border-foreground/50"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!aiPrompt.trim() || aiBusy || disabled}
                        onClick={() => void runAiRevise(card)}
                        className="h-9 rounded-full border-border bg-[var(--pill)] px-3.5 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {aiBusy ? t.aiApplying : t.aiApply}
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => commitManualEdit(card)}
                      className="h-9 rounded-full bg-peach px-4 text-xs font-semibold text-peach-foreground hover:bg-peach hover:brightness-105"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      {t.save}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={closeEditor}
                      className="h-9 rounded-full border-border bg-transparent px-3.5 text-xs text-muted-foreground hover:bg-[var(--pill)] hover:text-foreground"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      {t.cancel}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <h4 className="mt-3 break-words text-base font-semibold leading-snug text-foreground">
                    {card.topic}
                  </h4>

                  <div className="mt-2.5 rounded-xl border border-border bg-background/80 px-3.5 py-2.5">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t.hookLabel}
                    </span>
                    <p className="mt-1 break-words text-sm font-medium leading-snug text-foreground">
                      {card.hook}
                    </p>
                  </div>

                  <details className="mt-2.5 rounded-xl border border-border/80 bg-background/40">
                    <summary className="cursor-pointer select-none px-3.5 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                      {t.scriptLabel}
                    </summary>
                    <p className="whitespace-pre-wrap break-words px-3.5 pb-3 text-sm leading-relaxed text-foreground/90">
                      {card.script}
                    </p>
                  </details>

                  <div className="mt-3.5 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={disabled || isReplacing}
                      onClick={() => onSendToPrompter(card)}
                      className="h-9 rounded-full bg-peach px-4 text-xs font-semibold text-peach-foreground hover:bg-peach hover:brightness-105"
                    >
                      <Play className="size-3.5" aria-hidden="true" />
                      {t.toPrompter}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={disabled || isReplacing}
                      onClick={() => openEditor(card)}
                      className="h-9 rounded-full border-border bg-[var(--pill)] px-3.5 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      {t.edit}
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={disabled || isReplacing || busyPlan}
                      onClick={() => onReplaceCard(card.id)}
                      className="h-9 rounded-full border-border bg-transparent px-3.5 text-xs font-medium text-muted-foreground hover:bg-[var(--pill)] hover:text-foreground"
                    >
                      <RefreshCw className={`size-3.5 ${isReplacing ? "animate-spin" : ""}`} aria-hidden="true" />
                      {isReplacing ? t.replacing : t.replace}
                    </Button>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
