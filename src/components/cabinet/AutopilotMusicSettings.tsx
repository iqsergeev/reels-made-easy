import { useEffect, useId, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotMusicSetting } from "@/lib/autopilot-music";
import { useAutopilotMusicApi } from "./autopilot-music-context";

/**
 * Музыка автопилота рядом с «Автопилотом» и «Режимом Reels»: тот же Switch,
 * «Без музыки» / «Трендовая музыка», сохраняется сразу.
 */
export function AutopilotMusicSettings({ className }: { className?: string }) {
  const t = useT();
  const api = useAutopilotMusicApi();
  const keepId = useId();
  const [value, setValue] = useState<AutopilotMusicSetting | null>(api?.value ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (api) setValue(api.value);
  }, [api]);

  if (!api || !api.editable || !value) return null;

  const change = async (next: AutopilotMusicSetting) => {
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

  const m = t.backings.autopilotMusic;
  const trending = value.mode === "trending";

  return (
    <div className={cn("min-w-0", className)} data-testid="autopilot-music">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <p className="text-[13px] font-semibold leading-tight">{m.title}</p>
        <span
          className={cn(
            "text-[13px]",
            trending ? "text-muted-foreground" : "font-semibold text-foreground",
          )}
        >
          {m.none}
        </span>
        <Switch
          checked={trending}
          disabled={busy}
          onCheckedChange={(on) => void change({ ...value, mode: on ? "trending" : "none" })}
          aria-label={m.toggleAria(trending)}
          className="data-[state=checked]:bg-brand"
        />
        <span
          className={cn(
            "text-[13px]",
            trending ? "font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {m.trending}
        </span>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{trending ? m.trendingHint : m.noneHint}</p>
      {trending && (
        <label htmlFor={keepId} className="mt-1.5 flex cursor-pointer items-start gap-2 text-[13px] leading-snug">
          <Checkbox
            id={keepId}
            checked={value.keepVideoSound}
            disabled={busy}
            onCheckedChange={(checked) => void change({ ...value, keepVideoSound: checked === true })}
            className="mt-0.5"
          />
          <span>{m.keepVideoSound}</span>
        </label>
      )}
      {trending && api.needFacebook && (
        <div role="alert" className="mt-2 rounded-md bg-muted p-2.5 text-[13px] leading-snug">
          <p>{t.calendar.music.needFacebook}</p>
          <button
            type="button"
            className="mt-2 inline-flex h-8 items-center rounded-md border border-border px-2.5 text-[12px]"
            onClick={api.catalog.reconnectFacebook}
          >
            {t.calendar.music.reconnect}
          </button>
        </div>
      )}
      {error && (
        <p className="mt-1 text-[13px] leading-snug text-destructive" role="status">
          {t.backings.autopilotSaveError}
        </p>
      )}
    </div>
  );
}
