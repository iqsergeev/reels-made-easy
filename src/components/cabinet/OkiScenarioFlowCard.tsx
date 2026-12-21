import { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatScenarioAnswersBrief, type OkiScenarioCard } from "@/lib/oki-scenario-cards";

/**
 * Компактная пошаговая карточка вопросов OKI над полем ввода.
 * Токены темы из styles.css, все утверждённые вопросы и варианты ответов сохранены.
 */
export function OkiScenarioFlowCard({
  scenario,
  onSubmit,
  onClose,
}: {
  scenario: OkiScenarioCard;
  onSubmit: (summaryText: string, answers: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const totalSteps = scenario.steps.length;
  const isReview = stepIndex >= totalSteps;
  const currentStep = isReview ? null : scenario.steps[stepIndex];

  const selectAnswer = (value: string) => {
    if (!currentStep) return;
    setAnswers((prev) => ({ ...prev, [currentStep.id]: value }));
    setCustomOpen(false);
    setCustomDraft("");
    setStepIndex((idx) => Math.min(totalSteps, idx + 1));
  };

  const skipStep = () => {
    if (!currentStep) return;
    setCustomOpen(false);
    setCustomDraft("");
    setStepIndex((idx) => Math.min(totalSteps, idx + 1));
  };

  const goBack = () => {
    setCustomOpen(false);
    setCustomDraft("");
    setStepIndex((idx) => Math.max(0, idx - 1));
  };

  const handleConfirm = () => {
    const brief = formatScenarioAnswersBrief(scenario, answers, reviewNote);
    onSubmit(brief, answers);
  };

  return (
    <div
      className="mb-2 w-full overflow-hidden rounded-[14px] border border-border bg-card px-3 py-2.5 text-left"
      data-testid="oki-scenario-flow"
      role="region"
      aria-label={`Пошаговый сценарий: ${scenario.title}`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            {scenario.title}
          </span>
          <div className="flex items-center gap-1">
            {scenario.steps.map((st, idx) => {
              const active = idx === stepIndex;
              const done = Boolean(answers[st.id]);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setCustomOpen(false);
                    setStepIndex(idx);
                  }}
                  className={cn(
                    "inline-flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-full px-1.5 text-xs font-medium transition-colors",
                    active
                      ? "bg-primary text-primary-foreground"
                      : done
                        ? "bg-[var(--pill)] text-foreground"
                        : "bg-secondary text-muted-foreground",
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setStepIndex(totalSteps)}
              className={cn(
                "inline-flex h-6 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-medium transition-colors",
                isReview ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
              )}
            >
              Проверка
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-[13px] text-muted-foreground" data-testid="oki-scenario-progress">
            {isReview ? "Проверка ответов" : `Вопрос ${stepIndex + 1} из ${totalSteps}`}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть пошаговый сценарий"
            data-testid="oki-scenario-close"
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full bg-secondary text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {currentStep ? (
        <div className="space-y-2">
          <p className="text-[17px] font-medium leading-snug text-foreground" data-testid="oki-scenario-question">
            {currentStep.question}
          </p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {currentStep.options.map((opt, idx) => {
              const selected = answers[currentStep.id] === opt.label;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`oki-scenario-option-${opt.id}`}
                  onClick={() => selectAnswer(opt.label)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2 rounded-[10px] border px-2.5 py-1.5 text-left transition-colors",
                    selected
                      ? "border-foreground bg-foreground/[0.04]"
                      : "border-border bg-transparent hover:border-foreground/35 hover:bg-foreground/[0.03]",
                  )}
                >
                  <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--pill)] text-[13px] font-semibold text-foreground">
                    {idx + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[15px] font-medium leading-snug text-foreground">{opt.label}</span>
                      {opt.recommended ? (
                        <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground">
                          Рекомендую
                        </span>
                      ) : null}
                    </span>
                    {opt.hint ? (
                      <span className="mt-0.5 block line-clamp-1 text-[13.5px] leading-snug text-muted-foreground">{opt.hint}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}

            {currentStep.allowCustom ? (
              <div className="rounded-[10px] border border-border bg-transparent px-2.5 py-1.5 transition-colors hover:border-foreground/35 hover:bg-foreground/[0.03]">
                {!customOpen ? (
                  <button
                    type="button"
                    data-testid="oki-scenario-custom-toggle"
                    onClick={() => setCustomOpen(true)}
                    className="flex h-full w-full cursor-pointer items-center gap-2 text-left text-[15px] text-muted-foreground hover:text-foreground"
                  >
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--pill)] text-[13px] font-semibold text-foreground">
                      {currentStep.options.length + 1}
                    </span>
                    <span>Свой вариант</span>
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={customDraft}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      placeholder={currentStep.customPlaceholder ?? "Напиши свой ответ..."}
                      data-testid="oki-scenario-custom-input"
                      className="min-w-0 flex-1 rounded-[8px] border border-input bg-background px-2.5 py-1.5 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && customDraft.trim()) {
                          e.preventDefault();
                          selectAnswer(customDraft.trim());
                        }
                      }}
                    />
                    <button
                      type="button"
                      disabled={!customDraft.trim()}
                      data-testid="oki-scenario-custom-save"
                      onClick={() => selectAnswer(customDraft.trim())}
                      className="shrink-0 cursor-pointer rounded-[8px] bg-primary px-2.5 py-1.5 text-[14px] font-semibold text-primary-foreground disabled:opacity-40"
                    >
                      Далее
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <button
              type="button"
              onClick={goBack}
              disabled={stepIndex === 0}
              data-testid="oki-scenario-back"
              className="cursor-pointer rounded-full px-2.5 py-1.5 text-[14px] text-muted-foreground hover:text-foreground disabled:opacity-30"
            >
              Назад
            </button>
            <button
              type="button"
              onClick={skipStep}
              data-testid="oki-scenario-skip"
              className="cursor-pointer rounded-full border border-border bg-secondary px-3 py-1.5 text-[14px] font-medium text-foreground/80 hover:border-foreground/30 hover:text-foreground"
            >
              Пропустить
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2" data-testid="oki-scenario-review">
          <p className="text-[15px] font-medium text-foreground">
            Проверь ответы и отправь - дальше OKI соберёт результат:
          </p>
          <div className="space-y-1 rounded-[10px] border border-border bg-background/60 p-2.5">
            {scenario.steps.map((st, idx) => (
              <div key={st.id} className="flex items-baseline justify-between gap-2 text-[14px]">
                <span className="text-muted-foreground">
                  {idx + 1}. {st.question}
                </span>
                <span className="shrink-0 font-medium text-foreground">
                  {answers[st.id] || "Пропущено"}
                </span>
              </div>
            ))}
          </div>
          <input
            type="text"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Уточни или вставь ссылку"
            data-testid="oki-scenario-note"
            className="w-full rounded-[8px] border border-input bg-background px-2.5 py-1.5 text-base text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goBack}
              className="cursor-pointer rounded-full px-2.5 py-1.5 text-[14px] text-muted-foreground hover:text-foreground"
            >
              Назад
            </button>
            <button
              type="button"
              data-testid="oki-scenario-submit"
              onClick={handleConfirm}
              className="cursor-pointer rounded-full bg-primary px-3.5 py-1.5 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Отправить в OKI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
