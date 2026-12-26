import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { DEFAULT_REELS_SETTING } from "@/lib/instagram-trial";
import { DEFAULT_AUTOPILOT_MUSIC } from "@/lib/autopilot-music";
import {
  resolveVideoOptions,
  type ResolvedVideoOptions,
  type VideoMusicChoice,
  type VideoOptions,
} from "@/lib/video-mode";
import { ChoiceChip } from "./ChoiceChip";
import { InstagramReelsModePicker } from "./InstagramReelsModePicker";
import { useAutopilotMusicApi } from "./autopilot-music-context";
import { useReelsModeApi } from "./reels-mode-context";

/** Выбор ролика с учётом значений аккаунта (они остаются скрытыми значениями по умолчанию). */
export function useResolvedVideoOptions(
  own: VideoOptions | null | undefined,
): ResolvedVideoOptions {
  const reels = useReelsModeApi();
  const music = useAutopilotMusicApi();
  return resolveVideoOptions(
    own,
    reels?.value ?? DEFAULT_REELS_SETTING,
    music?.value ?? DEFAULT_AUTOPILOT_MUSIC,
  );
}

export function useVideoSummary(
  own: VideoOptions | null | undefined,
  originalSound = false,
): string {
  const t = useT();
  const r = useResolvedVideoOptions(own);
  const v = t.videoOptions;
  const mode =
    r.mode === "reels"
      ? t.reelsMode.reels
      : r.mode === "trial"
        ? t.reelsMode.trial
        : t.reelsMode.feed;
  if (originalSound) return `${mode} · ${v.originalSound}`;
  const music =
    r.music === "none" ? v.musicNone : r.music === "custom" ? v.musicCustom : v.musicTrending;
  return v.summary(mode, music);
}

/**
 * Режим выхода («Reels», «Основная лента», «Пробный») и музыка одного ролика - или всех роликов сборки.
 * Крупные зоны касания (не меньше 44 px). own - только то, что человек менял; остальное берётся
 * из значений аккаунта, поэтому у существующих пользователей ничего не меняется само.
 */
export function VideoOptionsPicker({
  own,
  onChange,
  disabled = false,
  idPrefix,
}: {
  own: VideoOptions | null;
  onChange: (next: VideoOptions) => void;
  disabled?: boolean;
  idPrefix: string;
}) {
  const t = useT();
  const v = t.videoOptions;
  const musicApi = useAutopilotMusicApi();
  const resolved = useResolvedVideoOptions(own);
  const keepId = `${useId()}-${idPrefix}-keep`;
  const setMusic = (music: VideoMusicChoice) =>
    onChange({
      ...(own ?? {}),
      music,
      ...(music === "trending" ? { keepVideoSound: resolved.keepVideoSound } : {}),
    });
  const musicOptions: { id: VideoMusicChoice; title: string; hint: string }[] = [
    { id: "trending", title: v.musicTrending, hint: v.musicTrendingHint },
    { id: "none", title: v.musicNone, hint: v.musicNoneHint },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid={`video-options-${idPrefix}`}>
      <div className="flex min-w-0 flex-col gap-2" data-testid="video-options-mode">
        <span className="text-[14px] font-semibold">{v.modeTitle}</span>
        <InstagramReelsModePicker
          value={{ mode: resolved.mode, graduation: resolved.graduation }}
          onChange={(next) =>
            onChange({
              ...(own ?? {}),
              mode: next.mode,
              ...(next.mode === "trial" ? { graduation: next.graduation } : {}),
            })
          }
          disabled={disabled}
          idPrefix={`${idPrefix}-mode`}
          compact
        />
      </div>
      <div className="flex min-w-0 flex-col gap-2" data-testid="video-options-music">
        <span className="text-[14px] font-semibold">{v.musicTitle}</span>
        <div
          role="radiogroup"
          aria-label={v.musicTitle}
          className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10.5rem),1fr))] gap-2"
        >
          {musicOptions.map((o) => (
            <ChoiceChip
              key={o.id}
              role="radio"
              aria-checked={resolved.music === o.id}
              active={resolved.music === o.id}
              disabled={disabled}
              data-testid={`video-music-${o.id}`}
              className="min-h-11 min-w-0 break-words px-3 py-2.5 disabled:cursor-not-allowed disabled:opacity-70"
              onClick={() => setMusic(o.id)}
            >
              <span className="block text-[14px]">{o.title}</span>
              <span className="mt-0.5 block text-[12px] font-normal leading-snug text-muted-foreground">
                {o.hint}
              </span>
            </ChoiceChip>
          ))}
        </div>
        {resolved.music === "custom" && (
          <p className="text-[12px] leading-snug text-muted-foreground">{v.musicCustom}</p>
        )}
        {resolved.music === "trending" && (
          <label
            htmlFor={keepId}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2.5 text-[13px] leading-snug",
            )}
          >
            <Checkbox
              id={keepId}
              checked={resolved.keepVideoSound}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange({ ...(own ?? {}), music: "trending", keepVideoSound: checked === true })
              }
            />
            <span>{v.keepSound}</span>
          </label>
        )}
        {resolved.music === "trending" && musicApi?.needFacebook && (
          <div role="alert" className="rounded-md bg-muted p-2.5 text-[13px] leading-snug">
            <p>{t.calendar.music.needFacebook}</p>
            <button
              type="button"
              className="mt-2 inline-flex h-11 items-center rounded-md border border-border px-3 text-[13px]"
              onClick={musicApi.catalog.reconnectFacebook}
            >
              {t.calendar.music.reconnect}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
