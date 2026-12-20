import { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatScenarioAnswersBrief, type OkiScenarioCard } from "@/lib/oki-scenario-cards";

/**
 * Пошаговая карточка вопросов OKI над полем ввода (в стиле пошагового мастера):
 * «Вопрос N из M», индикатор шагов, варианты ответов, «Свой вариант»,
 * «Пропустить» и финальный экран проверки ответов перед отправкой.
 * Строго монохромная тёмная палитра xReels.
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
      className="mb-2.5 w-full overflow-hidden rounded-[18px] border border-[#2A2A2A] bg-[#141414] p-4 text-left"
      data-testid="oki-scenario-flow"
      role="region"
      aria-label={`Пошаговый сценарий: ${scenario.title}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#A3A3A3]">
            Сценарий · {scenario.title}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                    "inline-flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-full px-2 text-[12px] font-medium transition-colors",
                    active
                      ? "bg-[#F5F5F5] text-[#0A0A0A]"
                      : done
                        ? "bg-[#2E2E2E] text-[#F5F5F5]"
                        : "bg-[#1F1F1F] text-[#A3A3A3]",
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
                "inline-flex h-6 cursor-pointer items-center justify-center rounded-full px-2.5 text-[12px] font-medium transition-colors",
                isReview ? "bg-[#F5F5F5] text-[#0A0A0A]" : "bg-[#1F1F1F] text-[#A3A3A3]",
              )}
            >
              Проверка
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[12px] text-[#A3A3A3]" data-testid="oki-scenario-progress">
            {isReview ? "Проверка ответов" : `Вопрос ${stepIndex + 1} из ${totalSteps}`}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть пошаговый сценарий"
            data-testid="oki-scenario-close"
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-[#1F1F1F] text-[#A3A3A3] transition-colors hover:bg-[#2E2E2E] hover:text-[#F5F5F5]"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {currentStep ? (
        <div className="space-y-2.5">
          <p className="text-[15px] font-medium leading-snug text-[#F5F5F5]" data-testid="oki-scenario-question">
            {currentStep.question}
          </p>
          <div className="space-y-1.5">
            {currentStep.options.map((opt, idx) => {
              const selected = answers[currentStep.id] === opt.label;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`oki-scenario-option-${opt.id}`}
                  onClick={() => selectAnswer(opt.label)}
                  className={cn(
                    "flex w-full cursor-pointer items-start justify-between gap-3 rounded-[12px] border px-3 py-2.5 text-left transition-colors",
                    selected
                      ? "border-[#F5F5F5] bg-[#1F1F1F]"
                      : "border-[#2A2A2A] bg-[#181818] hover:border-[#4A4A4A] hover:bg-[#1F1F1F]",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] bg-[#2E2E2E] text-[12px] font-semibold text-[#F5F5F5]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-medium text-[#F5F5F5]">{opt.label}</span>
                        {opt.recommended ? (
                          <span className="rounded-full bg-[#2E2E2E] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.04em] text-[#D4D4D4]">
                            Рекомендую
                          </span>
                        ) : null}
                      </div>
                      {opt.hint ? (
                        <p className="mt-0.5 text-[12px] leading-snug text-[#A3A3A3]">{opt.hint}</p>
                      ) : null}
                    </div>
                  </div>
                </button>
              );
            })}

            {currentStep.allowCustom ? (
              <div className="rounded-[12px] border border-[#2A2A2A] bg-[#181818] p-2.5">
                {!customOpen ? (
                  <button
                    type="button"
                    data-testid="oki-scenario-custom-toggle"
                    onClick={() => setCustomOpen(true)}
                    className="flex w-full cursor-pointer items-center gap-2.5 text-left text-[14px] text-[#A3A3A3] hover:text-[#F5F5F5]"
                  >
                    <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-[6px] bg-[#2E2E2E] text-[12px] font-semibold text-[#F5F5F5]">
                      {currentStep.options.length + 1}
                    </span>
                    <span>Свой вариант</span>
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customDraft}
                      onChange={(e) => setCustomDraft(e.target.value)}
                      placeholder={currentStep.customPlaceholder ?? "Напиши свой ответ..."}
                      data-testid="oki-scenario-custom-input"
                      className="min-w-0 flex-1 rounded-[10px] border border-[#3A3A3A] bg-[#0A0A0A] px-3 py-2 text-[14px] text-[#F5F5F5] placeholder:text-[#737373] focus:outline-none focus:ring-1 focus:ring-[#F5F5F5]"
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
                      className="shrink-0 cursor-pointer rounded-[10px] bg-[#F5F5F5] px-3.5 py-2 text-[13px] font-semibold text-[#0A0A0A] disabled:opacity-40"
                    >
                      Далее
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={goBack}
              disabled={stepIndex === 0}
              data-testid="oki-scenario-back"
              className="cursor-pointer rounded-full px-3 py-1.5 text-[13px] text-[#A3A3A3] hover:text-[#F5F5F5] disabled:opacity-30"
            >
              Назад
            </button>
            <button
              type="button"
              onClick={skipStep}
              data-testid="oki-scenario-skip"
              className="cursor-pointer rounded-full border border-[#2A2A2A] bg-[#1F1F1F] px-3.5 py-1.5 text-[13px] font-medium text-[#D4D4D4] hover:border-[#4A4A4A] hover:text-[#F5F5F5]"
            >
              Пропустить
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3" data-testid="oki-scenario-review">
          <p className="text-[14px] font-medium text-[#F5F5F5]">
            Проверь ответы и отправь - дальше OKI соберёт результат:
          </p>
          <p className="text-[12px] text-[#A3A3A3]">{scenario.resultSummary}</p>
          <div className="space-y-1.5 rounded-[12px] border border-[#2A2A2A] bg-[#0F0F0F] p-3">
            {scenario.steps.map((st, idx) => (
              <div key={st.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="text-[#A3A3A3]">
                  {idx + 1}. {st.question}
                </span>
                <span className="shrink-0 font-medium text-[#F5F5F5]">
                  {answers[st.id] || "Пропущено"}
                </span>
              </div>
            ))}
          </div>
          <input
            type="text"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="Необязательно: добавь уточнение или ссылку..."
            data-testid="oki-scenario-note"
            className="w-full rounded-[10px] border border-[#3A3A3A] bg-[#0A0A0A] px-3 py-2 text-[14px] text-[#F5F5F5] placeholder:text-[#737373] focus:outline-none focus:ring-1 focus:ring-[#F5F5F5]"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goBack}
              className="cursor-pointer rounded-full px-3 py-1.5 text-[13px] text-[#A3A3A3] hover:text-[#F5F5F5]"
            >
              Назад
            </button>
            <button
              type="button"
              data-testid="oki-scenario-submit"
              onClick={handleConfirm}
              className="cursor-pointer rounded-full bg-[#F5F5F5] px-4 py-2 text-[14px] font-semibold text-[#0A0A0A] transition-opacity hover:opacity-90"
            >
              Отправить в OKI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
