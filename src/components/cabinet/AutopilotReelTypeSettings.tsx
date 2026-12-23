import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { useAutopilotReelTypeApi } from "./autopilot-reel-type-context";

/**
 * Единый формат роликов автопилота: только сценарные ролики на основе глубокого анализа.
 * Шаблонные «простые» тексты убраны.
 */
export function AutopilotReelTypeSettings({ className }: { className?: string }) {
  const t = useT();
  const api = useAutopilotReelTypeApi();

  if (!api || !api.editable) return null;

  const m = t.backings.autopilotReelType;

  return (
    <div className={cn("min-w-0", className)} data-testid="autopilot-reel-type">
      <p className="text-[13px] font-semibold leading-tight">{m.title}</p>
      <div
        role="status"
        aria-label={m.title}
        className="mt-1.5 inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-muted px-3 py-1.5"
      >
        <span
          data-testid="autopilot-reel-type-scenario"
          className="text-[13px] font-semibold leading-none text-foreground"
        >
          {m.scenario}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{m.scenarioHint}</p>
    </div>
  );
}
