import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ExternalLink, LoaderCircle, Music, Pause, Play, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/cabinet-i18n";
import {
  MUSIC_QUERY_MAX,
  formatTrackDuration,
  type InstagramMusicApi,
  type MusicChoice,
  type MusicSearchError,
  type MusicTrack,
} from "@/lib/instagram-music";

type ListState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "ok"; tracks: MusicTrack[]; query: string }
  | { kind: "error"; error: MusicSearchError };

const trackLine = (track: { title: string; artist: string }) =>
  track.artist ? `${track.title} - ${track.artist}` : track.title;

/**
 * «Музыка» в окне «Опубликовать» (только Instagram): по умолчанию без музыки,
 * по кнопке - тренды каталога Instagram и поиск, превью трека и выбор.
 * Видео не меняется: трек прикрепляет Instagram при публикации.
 */
export function InstagramMusicPicker({
  api,
  value,
  onChange,
  disabled = false,
  needFacebook = false,
  tiktokToo = false,
}: {
  api: InstagramMusicApi;
  value: MusicChoice | null;
  onChange: (value: MusicChoice | null) => void;
  disabled?: boolean;
  /** Публикация ответила, что аккаунт подключён через вход Instagram. */
  needFacebook?: boolean;
  /** TikTok тоже выбран: напомнить, что туда трек не уйдёт. */
  tiktokToo?: boolean;
}) {
  const t = useT();
  const m = t.calendar.music;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [list, setList] = useState<ListState>({ kind: "idle" });
  const [playing, setPlaying] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestRef = useRef(0);

  const stopPreview = () => {
    audioRef.current?.pause();
    setPlaying(null);
  };

  useEffect(() => () => audioRef.current?.pause(), []);

  async function load(q: string) {
    const id = ++requestRef.current;
    setList({ kind: "loading" });
    try {
      const res = await api.search(q);
      if (id !== requestRef.current) return;
      setList(
        res.ok ? { kind: "ok", tracks: res.tracks, query: q } : { kind: "error", error: res.error },
      );
    } catch {
      if (id === requestRef.current) setList({ kind: "error", error: "unavailable" });
    }
  }

  function expand() {
    setOpen(true);
    if (list.kind === "idle" || list.kind === "error") void load("");
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    void load(query.trim());
  }

  function togglePreview(track: MusicTrack) {
    if (!track.previewUrl) return;
    if (playing === track.audioId) return stopPreview();
    const audio = audioRef.current ?? new Audio();
    audioRef.current = audio;
    audio.pause();
    audio.src = track.previewUrl;
    audio.onended = () => setPlaying(null);
    audio.onerror = () => setPlaying(null);
    setPlaying(track.audioId);
    void audio.play()?.catch(() => setPlaying(null));
  }

  function choose(track: MusicTrack) {
    onChange({
      audioId: track.audioId,
      title: track.title,
      artist: track.artist,
      keepVideoSound: value?.keepVideoSound ?? true,
    });
    stopPreview();
    setOpen(false);
  }

  const showFacebook = needFacebook || (list.kind === "error" && list.error === "facebook_login");

  return (
    <section aria-label={m.title} className="min-w-0 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center gap-2">
        <Music className="size-4 shrink-0 text-brand" aria-hidden="true" />
        <span className="text-[14px] font-semibold">{m.title}</span>
        <span
          className="min-w-0 flex-1 truncate text-right text-[13px] text-muted-foreground"
          data-testid="music-value"
        >
          {value ? trackLine(value) : m.none}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {!open && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-[12px]"
            disabled={disabled}
            onClick={expand}
          >
            {value ? m.change : m.choose}
          </Button>
        )}
        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2.5 text-[12px] text-muted-foreground"
            disabled={disabled}
            onClick={() => onChange(null)}
          >
            {m.remove}
          </Button>
        )}
      </div>

      {value && (
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-[13px]">
          <Checkbox
            checked={value.keepVideoSound}
            disabled={disabled}
            onCheckedChange={(v) => onChange({ ...value, keepVideoSound: v === true })}
          />
          <span>{m.keepVideoSound}</span>
        </label>
      )}

      {showFacebook && (
        <div role="alert" className="mt-3 rounded-md bg-muted p-2.5 text-[13px] leading-snug">
          <p>{m.needFacebook}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2 h-8 px-2.5 text-[12px]"
            onClick={api.reconnectFacebook}
          >
            {m.reconnect}
          </Button>
        </div>
      )}

      {open && !showFacebook && (
        <div className="mt-3 min-w-0">
          <form onSubmit={onSearch} className="flex min-w-0 gap-2">
            <Input
              value={query}
              maxLength={MUSIC_QUERY_MAX}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={m.searchPlaceholder}
              aria-label={m.searchLabel}
              className="h-9 min-w-0 flex-1 text-[14px]"
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="h-9 shrink-0 px-3"
              disabled={list.kind === "loading"}
            >
              <Search className="size-4" aria-hidden="true" />
              {m.search}
            </Button>
          </form>

          {list.kind === "loading" && (
            <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {m.loading}
            </p>
          )}
          {list.kind === "error" && (
            <p role="alert" className="mt-3 text-[13px] text-destructive">
              {list.error === "key" || list.error === "not_configured" ? m.errorKey : m.error}
            </p>
          )}
          {list.kind === "ok" && (
            <>
              <p className="mt-3 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                {list.query ? m.results : m.trending}
              </p>
              {list.tracks.length === 0 ? (
                <p className="mt-1 text-[13px] text-muted-foreground">{m.empty}</p>
              ) : (
                <ul
                  className="mt-1 max-h-60 min-w-0 overflow-x-hidden overflow-y-auto pr-1"
                  aria-label={list.query ? m.results : m.trending}
                >
                  {list.tracks.map((track) => {
                    const selected = value?.audioId === track.audioId;
                    const isPlaying = playing === track.audioId;
                    return (
                      <li
                        key={track.audioId}
                        className="flex min-w-0 items-center gap-2 border-b border-border py-1.5 last:border-b-0"
                      >
                        {track.previewUrl || !track.instagramUrl ? (
                          <button
                            type="button"
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-brand disabled:opacity-40"
                            disabled={!track.previewUrl}
                            aria-label={
                              track.previewUrl
                                ? isPlaying
                                  ? m.pause(track.title)
                                  : m.play(track.title)
                                : m.noPreview(track.title)
                            }
                            title={track.previewUrl ? undefined : m.noPreview(track.title)}
                            onClick={() => togglePreview(track)}
                          >
                            {isPlaying ? (
                              <Pause className="size-3.5" aria-hidden="true" />
                            ) : (
                              <Play className="size-3.5" aria-hidden="true" />
                            )}
                          </button>
                        ) : (
                          // Превью от Meta нет (downloadUrl null) - слушаем на странице звука в Instagram.
                          <a
                            href={track.instagramUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border text-brand"
                            aria-label={m.listenInInstagram(track.title)}
                            title={m.listenInInstagram(track.title)}
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </a>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold">
                            {track.title}
                          </span>
                          <span className="block truncate text-[12px] text-muted-foreground">
                            {[track.artist, formatTrackDuration(track.durationMs)]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <Button
                          type="button"
                          variant={selected ? "secondary" : "outline"}
                          size="sm"
                          className="h-7 shrink-0 px-2 text-[11px]"
                          disabled={disabled}
                          aria-pressed={selected}
                          aria-label={`${selected ? m.selected : m.select}: ${trackLine(track)}`}
                          onClick={() => choose(track)}
                        >
                          {selected && <Check className="size-3.5" aria-hidden="true" />}
                          {selected ? m.selected : m.select}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <p className="mt-2 text-[12px] leading-snug text-muted-foreground">
        {tiktokToo ? `${m.hint} ${m.hintTiktok}` : m.hint}
      </p>
    </section>
  );
}
