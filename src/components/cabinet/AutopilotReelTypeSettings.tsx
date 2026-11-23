import { useEffect, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { AUTOPILOT_REEL_TYPES, type AutopilotReelType } from "@/lib/autopilot-reel-type";
import { useAutopilotReelTypeApi } from "./autopilot-reel-type-context";

/**
 * «Какие ролики собирать» рядом с «Автопилотом»: «Простые», «Сценарные», «Чередовать».
 * Сохраняется сразу (set_profile_autopilot_reel_type).
 */
export function AutopilotReelTypeSettings({ className }: { className?: string }) {
  const t = useT();
  const api = useAutopilotReelTypeApi();
  const [value, setValue] = useState<AutopilotReelType | null>(api?.value ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (api) setValue(api.value);
  }, [api]);

  if (!api || !api.editable || !value) return null;

  const change = async (next: AutopilotReelType) => {
    if (next === value) return;
    const prev = value;
    setValue(next);
    setBusy(true);
    setError(false);
    try {
      const res = await api.save(next);
      if (!res.ok) {
        setValue(prev);
        setError(true);
      }
    } catch {
      setValue(prev);
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const m = t.backings.autopilotReelType;
  const hint =
    value === "simple" ? m.simpleHint : value === "scenario" ? m.scenarioHint : m.alternateHint;

  return (
    <div className={cn("min-w-0", className)} data-testid="autopilot-reel-type">
      <p className="text-[13px] font-semibold leading-tight">{m.title}</p>
      <div
        role="radiogroup"
        aria-label={m.title}
        className="mt-1.5 inline-flex max-w-full rounded-full border border-border bg-muted p-0.5"
      >
        {AUTOPILOT_REEL_TYPES.map((type) => {
          const active = value === type;
          return (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={busy}
              data-testid={`autopilot-reel-type-${type}`}
              onClick={() => void change(type)}
              className={cn(
                "h-8 min-w-0 rounded-full px-3 text-[13px] leading-none transition-colors disabled:cursor-not-allowed",
                active
                  ? "bg-card font-semibold text-foreground shadow-sm ring-1 ring-peach"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m[type]}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{hint}</p>
      {error && (
        <p className="mt-1 text-[13px] leading-snug text-destructive" role="status">
          {t.backings.autopilotSaveError}
        </p>
      )}
    </div>
  );
}
