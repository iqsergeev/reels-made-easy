import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/cabinet-i18n";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { cn } from "@/lib/utils";
import { useReelsModeApi } from "./reels-mode-context";

/**
 * Переключатель режима Reels в Instagram рядом с «Автопилотом»: тот же Switch и вид,
 * «Основная лента» / «Пробный», сохраняется сразу (set_profile_instagram_reels_mode).
 * При «Пробном» - компактная галочка автопереноса в основную ленту.
 */
export function ReelsModeToggle({ className, idPrefix }: { className?: string; idPrefix: string }) {
  const t = useT();
  const api = useReelsModeApi();
  const [value, setValue] = useState<InstagramReelsSetting | null>(api?.value ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (api) setValue(api.value);
  }, [api]);

  if (!api || !api.editable || !value) return null;

  const change = async (next: InstagramReelsSetting) => {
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

  const trial = value.mode === "trial";
  const autoId = `${idPrefix}-reels-toggle-auto`;
  return (
    <div className={cn("min-w-0", className)} data-testid="reels-mode-toggle">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="text-[13px] font-semibold leading-tight">{t.reelsMode.toggleTitle}</p>
        <span
          className={cn(
            "text-[13px]",
            trial ? "text-muted-foreground" : "font-semibold text-foreground",
          )}
        >
          {t.reelsMode.feed}
        </span>
        <Switch
          checked={trial}
          disabled={busy}
          onCheckedChange={(on) => void change({ ...value, mode: on ? "trial" : "feed" })}
          aria-label={t.reelsMode.toggleAria(trial)}
          className="data-[state=checked]:bg-brand"
        />
        <span
          className={cn(
            "text-[13px]",
            trial ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {t.reelsMode.trial}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
        {t.reelsMode.toggleCaption}
      </p>
      {trial && (
        <label
          htmlFor={autoId}
          className="mt-1.5 flex cursor-pointer items-start gap-2 text-[13px] leading-snug"
        >
          <Checkbox
            id={autoId}
            checked={value.graduation === "SS_PERFORMANCE"}
            disabled={busy}
            onCheckedChange={(checked) =>
              void change({ ...value, graduation: checked === true ? "SS_PERFORMANCE" : "MANUAL" })
            }
            className="mt-0.5"
          />
          <span>{t.reelsMode.autoGraduate}</span>
        </label>
      )}
      {error && (
        <p className="mt-1 text-[13px] leading-snug text-destructive" role="alert">
          {t.reelsMode.saveError}
        </p>
      )}
    </div>
  );
}
