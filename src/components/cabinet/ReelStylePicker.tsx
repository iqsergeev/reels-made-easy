import { useEffect } from "react";
import { useT } from "@/lib/cabinet-i18n";
import type { ReelStyle } from "@/lib/scenario-reels";

/** Единый сценарный формат роликов с подложкой (шаблонные простые тексты убраны). */
export function ReelStylePicker({
  value,
  onChange,
}: {
  value: ReelStyle;
  onChange: (style: ReelStyle) => void;
  disabled?: boolean;
}) {
  const t = useT();
  useEffect(() => {
    if (value !== "scenario") onChange("scenario");
  }, [value, onChange]);

  return (
    <div
      role="status"
      aria-label={t.hooks.styleLabel}
      data-testid="reel-style-scenario"
      className="mt-5 rounded-xl border border-border bg-muted px-3.5 py-2.5 text-left"
    >
      <span className="block text-sm font-medium text-foreground">{t.hooks.styleScenario}</span>
      <span className="mt-0.5 block text-xs text-muted-foreground">{t.hooks.styleScenarioHint}</span>
    </div>
  );
}
