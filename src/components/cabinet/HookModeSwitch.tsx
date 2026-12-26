import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HookMode } from "@/lib/podlozhka-project";

/** «Подложка»: тип хука одной кнопкой - сегмент «Простой / Сценарный». Переключил - превью сразу меняется. */
export function HookModeSwitch({
  value,
  onChange,
  scenarioLocked = false,
  onLockedScenario,
  disabled = false,
  labels = { simple: "Простой", scenario: "Сценарный", aria: "Тип хука" },
  testId = "hook-mode-switch",
}: {
  value: HookMode;
  onChange: (mode: HookMode) => void;
  scenarioLocked?: boolean;
  /** Закрытый «Сценарный» можно нажать: вместо переключения - подсказка, что нужно (окно про «База знаний о тебе»). */
  onLockedScenario?: (() => void) | undefined;
  disabled?: boolean;
  labels?: { simple: string; scenario: string; aria: string };
  testId?: string;
}) {
  const options: { id: HookMode; label: string; locked: boolean }[] = [
    { id: "simple", label: labels.simple, locked: false },
    { id: "scenario", label: labels.scenario, locked: scenarioLocked },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={labels.aria}
      className="grid w-full min-w-0 grid-cols-2 gap-1 rounded-xl bg-muted p-1"
      data-testid={testId}
      data-mode={value}
    >
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled || (o.locked && !onLockedScenario)}
            aria-haspopup={o.locked && onLockedScenario ? "dialog" : undefined}
            onClick={() => {
              if (o.locked) {
                onLockedScenario?.();
                return;
              }
              if (!on) onChange(o.id);
            }}
            className={cn(
              "flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold transition-colors disabled:opacity-50",
              o.locked && onLockedScenario && "opacity-70 hover:opacity-100",
              on ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
            data-testid={`${testId}-${o.id}`}
          >
            {o.locked && <Lock className="size-3.5 shrink-0" aria-hidden="true" />}
            <span className="truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
