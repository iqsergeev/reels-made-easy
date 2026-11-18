import { useEffect, useId, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import type { AutopilotMusicMode, AutopilotMusicSetting } from "@/lib/autopilot-music";
import { musicChoiceFromSetting } from "@/lib/autopilot-music";
import { InstagramMusicPicker } from "./InstagramMusicPicker";
import { ChoiceChip } from "./ChoiceChip";
import { useAutopilotMusicApi } from "./autopilot-music-context";

/**
 * Музыка автопилота в карточке настроек публикации рядом с «Автопилотом»:
 * трендовая автоматически, свой трек из каталога Instagram или без музыки.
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
  const options: { mode: AutopilotMusicMode; title: string; hint: string }[] = [
    { mode: "trending", title: m.trending, hint: m.trendingHint },
    { mode: "custom", title: m.custom, hint: m.customHint },
    { mode: "none", title: m.none, hint: m.noneHint },
  ];
  const showKeep = value.mode === "trending";

  return (
    <div className={cn("min-w-0", className)} data-testid="autopilot-music">
      <p className="text-[13px] font-semibold leading-tight">{m.title}</p>
      <div role="radiogroup" aria-label={m.title} className="mt-2 grid gap-2">
        {options.map((option) => {
          const active = value.mode === option.mode;
          return (
            <ChoiceChip
              key={option.mode}
              role="radio"
              aria-checked={active}
              active={active}
              disabled={busy}
              data-testid={`autopilot-music-${option.mode}`}
              className="px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-70"
              onClick={() => void change({ ...value, mode: option.mode })}
            >
              <span className="block text-[14px]">{option.title}</span>
              <span className="mt-0.5 block text-[12px] font-normal leading-snug text-muted-foreground">
                {option.hint}
              </span>
            </ChoiceChip>
          );
        })}
      </div>
      {showKeep && (
        <label htmlFor={keepId} className="mt-2 flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug">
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
      {value.mode === "custom" && (
        <div className="mt-3">
          <InstagramMusicPicker
            api={api.catalog}
            value={musicChoiceFromSetting(value)}
            onChange={(choice) =>
              void change({
                ...value,
                keepVideoSound: choice?.keepVideoSound ?? value.keepVideoSound,
                track: choice
                  ? { audioId: choice.audioId, title: choice.title, artist: choice.artist }
                  : null,
              })
            }
            disabled={busy}
            needFacebook={api.needFacebook}
            tiktokToo={api.tiktokConnected}
          />
        </div>
      )}
      {value.mode === "trending" && api.needFacebook && (
        <div role="alert" className="mt-3 rounded-md bg-muted p-2.5 text-[13px] leading-snug">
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
      {value.mode === "trending" && api.tiktokConnected && !api.needFacebook && (
        <p className="mt-2 text-[12px] leading-snug text-muted-foreground">{m.tiktokTrending}</p>
      )}
      {error && (
        <p className="mt-1 text-[13px] leading-snug text-destructive" role="status">
          {t.backings.autopilotSaveError}
        </p>
      )}
    </div>
  );
}
