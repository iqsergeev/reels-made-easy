import { useEffect } from "react";
import type { HookMode } from "@/lib/podlozhka-project";

/**
 * Единый сценарный формат подложек: шаблонные («простые») тексты убраны,
 * все подложки собираются со сценарными текстами на основе глубокого анализа профиля.
 */
export function HookModeSwitch({
  value,
  onChange,
  labels = { simple: "Простой", scenario: "Сценарный", aria: "Формат текста" },
  testId = "hook-mode-switch",
}: {
  value: HookMode;
  onChange: (mode: HookMode) => void;
  scenarioLocked?: boolean;
  onLockedScenario?: (() => void) | undefined;
  disabled?: boolean;
  labels?: { simple: string; scenario: string; aria: string };
  testId?: string;
}) {
  useEffect(() => {
    if (value !== "scenario") onChange("scenario");
  }, [value, onChange]);

  return (
    <div
      role="status"
      aria-label={labels.aria}
      className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"
      data-testid={testId}
      data-mode="scenario"
    >
      <span className="font-semibold" data-testid={`${testId}-scenario`}>
        {labels.scenario}
      </span>
      <span className="truncate text-muted-foreground">
        Тексты на основе глубокого анализа профиля
      </span>
    </div>
  );
}
