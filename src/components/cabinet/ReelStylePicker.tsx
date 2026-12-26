import { ChoiceChip } from "./ChoiceChip";
import { useT } from "@/lib/cabinet-i18n";
import type { ReelStyle } from "@/lib/scenario-reels";

/** «Простые ролики / Сценарные ролики» на шаге сборки во вкладке «Ролики с заголовками». */
export function ReelStylePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ReelStyle;
  onChange: (style: ReelStyle) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const options: { style: ReelStyle; title: string; hint: string }[] = [
    { style: "simple", title: t.hooks.styleSimple, hint: t.hooks.styleSimpleHint },
    { style: "scenario", title: t.hooks.styleScenario, hint: t.hooks.styleScenarioHint },
  ];
  return (
    <div role="radiogroup" aria-label={t.hooks.styleLabel} className="mt-5 grid gap-2 sm:grid-cols-2">
      {options.map((option) => {
        const active = value === option.style;
        return (
          <ChoiceChip
            key={option.style}
            role="radio"
            aria-checked={active}
            active={active}
            disabled={disabled}
            data-testid={`reel-style-${option.style}`}
            className="px-3 py-2.5 disabled:cursor-not-allowed disabled:opacity-70"
            onClick={() => onChange(option.style)}
          >
            <span className="block text-[14px]">{option.title}</span>
            <span className="mt-0.5 block text-[12px] font-normal leading-snug text-muted-foreground">{option.hint}</span>
          </ChoiceChip>
        );
      })}
    </div>
  );
}
