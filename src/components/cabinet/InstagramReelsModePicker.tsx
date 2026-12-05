import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/lib/cabinet-i18n";
import type { InstagramReelsMode, InstagramReelsSetting } from "@/lib/instagram-trial";
import { ChoiceChip } from "./ChoiceChip";

/**
 * Выбор режима Reels в Instagram: «Основная лента» или «Пробный» (Instagram Trial Reels).
 * У пробного - галочка автопереноса в основную ленту (SS_PERFORMANCE, включена по умолчанию).
 */
export function InstagramReelsModePicker({
  value,
  onChange,
  disabled = false,
  idPrefix,
  compact = false,
}: {
  value: InstagramReelsSetting;
  onChange: (next: InstagramReelsSetting) => void;
  disabled?: boolean;
  /** Уникальный id для галочки: в «Профиле» и в окне «Опубликовать» блоков может быть несколько. */
  idPrefix: string;
  /** Окно «Опубликовать»: без длинных пояснений. */
  compact?: boolean;
}) {
  const t = useT();
  const options: { mode: InstagramReelsMode; title: string; hint: string }[] = [
    { mode: "reels", title: t.reelsMode.reels, hint: t.reelsMode.reelsHint },
    { mode: "feed", title: t.reelsMode.feed, hint: t.reelsMode.feedHint },
    { mode: "trial", title: t.reelsMode.trial, hint: t.reelsMode.trialHint },
  ];
  const autoId = `${idPrefix}-trial-auto`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* Две карточки в ряд, только если каждой хватает ~10 rem; на узком экране - одна колонка. */}
      <div
        role="radiogroup"
        aria-label={t.reelsMode.title}
        className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10.5rem),1fr))] gap-2"
      >
        {options.map((option) => {
          const active = value.mode === option.mode;
          return (
            <ChoiceChip
              key={option.mode}
              role="radio"
              aria-checked={active}
              active={active}
              disabled={disabled}
              data-testid={`reels-mode-${option.mode}`}
              className="min-w-0 break-words px-3 py-2.5 disabled:cursor-not-allowed disabled:opacity-70"
              onClick={() => onChange({ ...value, mode: option.mode })}
            >
              <span className="block text-[14px]">{option.title}</span>
              <span className="mt-0.5 block text-[12px] font-normal leading-snug text-muted-foreground">
                {option.hint}
              </span>
            </ChoiceChip>
          );
        })}
      </div>
      {value.mode === "trial" && (
        <div className="flex flex-col gap-1">
          <label
            htmlFor={autoId}
            className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug"
          >
            <Checkbox
              id={autoId}
              checked={value.graduation === "SS_PERFORMANCE"}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange({ ...value, graduation: checked === true ? "SS_PERFORMANCE" : "MANUAL" })
              }
              className="mt-0.5"
            />
            <span>{t.reelsMode.autoGraduate}</span>
          </label>
          {value.graduation === "MANUAL" && (
            <p className="pl-[26px] text-[12px] leading-snug text-muted-foreground">
              {t.reelsMode.manualHint}
            </p>
          )}
          {!compact && (
            <p className="text-[12px] leading-snug text-muted-foreground">
              {t.reelsMode.eligibility}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
