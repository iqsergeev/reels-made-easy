import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowUp, Check, Film, Loader2, Plus, Trash2, Type, X } from "lucide-react";
import { toast } from "sonner";
import { resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import type { GeneratedItem } from "@/lib/content.functions";
import {
  DEFAULT_SUBTITLE_STYLE,
  MAX_STITCH_VIDEOS,
  SUBTITLE_STYLES,
  findActiveSubtitleCue,
  formatTimecode,
  type SubtitleSegment,
  type SubtitleStyleId,
} from "@/lib/video-subtitles";
import { renderSubtitledVideoFn, stitchAndTranscribeFn } from "@/lib/video-stitch.functions";

const OUTLINE = "0 0 2px rgba(0,0,0,0.95), 0 0 4px rgba(0,0,0,0.9), 0 2px 3px rgba(0,0,0,0.8)";

/** Слова фразы в выбранном стиле - общая отрисовка для живого слоя на видео и мини-превью стилей. */
export function SubtitleStyledLine({ styleId, words, activeIndex, size = "md" }: { styleId: SubtitleStyleId; words: string[]; activeIndex: number; size?: "sm" | "md" }) {
  const sm = size === "sm";
  const base: Record<SubtitleStyleId, string> = {
    classic: sm ? "text-[11px] font-bold" : "text-[17px] font-bold",
    pill: sm ? "text-[10.5px] font-semibold" : "text-[16px] font-semibold",
    bold: sm ? "text-[12px] font-black uppercase tracking-tight" : "text-[20px] font-black uppercase tracking-tight",
    minimal: sm ? "text-[9.5px] font-medium" : "text-[14px] font-medium",
  };
  const shadow: CSSProperties = styleId === "pill" ? {} : { textShadow: OUTLINE };
  const line = (
    <span className={cn("leading-tight", base[styleId])} style={shadow}>
      {words.map((w, i) => {
        const on = i === activeIndex;
        return (
          <span key={i} data-active={on ? "true" : undefined}
            className={cn("inline-block transition-transform", on ? "text-white" : styleId === "bold" ? "text-white/60" : "text-white/75",
              on && styleId !== "minimal" ? "scale-110" : "", on && styleId === "minimal" ? "font-bold" : "")}
            style={{ marginRight: i < words.length - 1 ? "0.3em" : 0 }}>
            {w}
          </span>
        );
      })}
    </span>
  );
  return styleId === "pill" ? <span className={cn("inline-block rounded-lg bg-black/60", sm ? "px-1.5 py-0.5" : "px-3 py-1.5")}>{line}</span> : line;
}

type Step = "select" | "edit";

export function VideoStitchSubtitlesModal({
  open,
  videos,
  onClose,
  onCreated,
}: {
  open: boolean;
  videos: GeneratedItem[];
  onClose: () => void;
  onCreated: (item: GeneratedItem) => void;
}) {
  const [step, setStep] = useState<Step>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draftId, setDraftId] = useState<string | null>(null);
  const [stitchedVideoUrl, setStitchedVideoUrl] = useState<string | null>(null);
  const [stitchedAspect, setStitchedAspect] = useState<string>("9:16");
  const [durationSec, setDurationSec] = useState(0);
  const [segments, setSegments] = useState<SubtitleSegment[]>([]);
  const [noSpeech, setNoSpeech] = useState(false);
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [styleId, setStyleId] = useState<SubtitleStyleId>(DEFAULT_SUBTITLE_STYLE);
  const [title, setTitle] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const syncTime = () => setCurrentTime(videoRef.current?.currentTime ?? 0);
  const stopRaf = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  };
  const startRaf = () => {
    stopRaf();
    const tick = () => {
      syncTime();
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };
  useEffect(() => stopRaf, []);
  const isLandscapePreview = stitchedAspect === "16:9";
  const liveCue = useMemo(
    () => findActiveSubtitleCue(segments, currentTime, styleId, { isLandscape: isLandscapePreview }),
    [segments, currentTime, styleId, isLandscapePreview],
  );

  useEffect(() => {
    if (!open) return;
    setStep("select");
    setSelectedIds([]);
    setBusy(false);
    setError(null);
    setDraftId(null);
    setStitchedVideoUrl(null);
    setStitchedAspect("9:16");
    setDurationSec(0);
    setSegments([]);
    setNoSpeech(false);
    setIncludeSubtitles(true);
    setStyleId(DEFAULT_SUBTITLE_STYLE);
    setTitle("");
  }, [open]);

  const byId = useMemo(() => new Map(videos.map((v) => [v.id, v])), [videos]);
  const selectedVideos = useMemo(
    () => selectedIds.map((id) => byId.get(id)).filter((v): v is GeneratedItem => Boolean(v)),
    [selectedIds, byId],
  );

  if (!open) return null;

  const toggleSelect = (id: string) => {
    setError(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_STITCH_VIDEOS) {
        setError(`Можно выбрать до ${MAX_STITCH_VIDEOS} роликов`);
        return prev;
      }
      return [...prev, id];
    });
  };

  const moveSelected = (index: number, delta: -1 | 1) => {
    setSelectedIds((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved!);
      return next;
    });
  };

  const handleStitchAndTranscribe = async () => {
    if (selectedIds.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await stitchAndTranscribeFn({ data: { contentIds: selectedIds } });
      if (!res?.ok) {
        setError(res?.error || "Не удалось подготовить ролик - попробуй ещё раз");
        return;
      }
      setDraftId(res.draftId);
      setStitchedVideoUrl(res.stitchedVideoUrl);
      setStitchedAspect(res.aspect || selectedVideos[0]?.aspect || "9:16");
      setDurationSec(res.durationSec);
      setSegments(res.segments);
      setNoSpeech(res.noSpeech);
      setIncludeSubtitles(!res.noSpeech);
      setTitle(selectedIds.length > 1 ? "Склеенный ролик" : "Ролик с субтитрами");
      setStep("edit");
    } catch {
      setError("Не удалось обработать ролики - попробуй ещё раз");
    } finally {
      setBusy(false);
    }
  };

  const updateSegmentText = (id: string, text: string) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)));
  };

  const removeSegment = (id: string) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const addManualSegment = () => {
    setIncludeSubtitles(true);
    setSegments((prev) => {
      const last = prev[prev.length - 1];
      const startSec = last ? Number(last.endSec.toFixed(1)) : 0;
      const maxDur = durationSec > 0 ? durationSec : startSec + 3;
      const endSec = Math.min(Math.max(startSec + 2.5, startSec + 0.5), Math.max(startSec + 1, maxDur));
      return [
        ...prev,
        {
          id: `seg-manual-${Date.now()}-${prev.length + 1}`,
          startSec,
          endSec: Number(endSec.toFixed(1)),
          text: "",
        },
      ];
    });
  };

  const handleRender = async () => {
    if (!draftId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await renderSubtitledVideoFn({
        data: {
          draftId,
          segments,
          styleId,
          includeSubtitles,
          title: title.trim() || undefined,
        },
      });
      if (!res?.ok) {
        setError(res?.error || "Не удалось собрать ролик - попробуй ещё раз");
        return;
      }
      toast("Ролик готов и добавлен в «Мой контент»");
      onCreated(res.item);
      onClose();
    } catch {
      setError("Не удалось собрать ролик - попробуй ещё раз");
    } finally {
      setBusy(false);
    }
  };

  const primaryStep1Label =
    selectedIds.length > 1 ? "Склеить и распознать речь" : "Распознать речь";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm max-sm:p-2"
      role="dialog"
      aria-modal="true"
      aria-label="Склеить и добавить субтитры"
      data-testid="video-stitch-modal"
    >
      <div className="flex max-h-[90dvh] w-full max-w-[780px] flex-col overflow-hidden rounded-3xl border border-border bg-card text-foreground shadow-2xl">
        {/* Шапка */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[18px] font-semibold leading-tight">
              Склеить и добавить субтитры
            </h2>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              {step === "select"
                ? `Шаг 1 из 2 - выбери от 1 до ${MAX_STITCH_VIDEOS} роликов в нужном порядке`
                : "Шаг 2 из 2 - проверь текст субтитров и выбери стиль"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Закрыть"
            data-testid="video-stitch-close"
            className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {/* Тело */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error ? (
            <div
              role="alert"
              data-testid="video-stitch-error"
              className="mb-4 rounded-2xl border border-border bg-[var(--pill)] px-4 py-3 text-[13px] text-foreground"
            >
              {error}
            </div>
          ) : null}

          {step === "select" ? (
            <div className="space-y-4">
              {selectedVideos.length > 0 ? (
                <div
                  className="rounded-2xl border border-border bg-background p-3.5"
                  data-testid="video-stitch-order"
                >
                  <div className="mb-2 text-[12px] font-semibold text-muted-foreground">
                    Порядок склейки ({selectedVideos.length} из {MAX_STITCH_VIDEOS})
                  </div>
                  <div className="space-y-2">
                    {selectedVideos.map((v, idx) => (
                      <div
                        key={v.id}
                        data-testid={`video-stitch-order-item-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-[12px] font-bold text-background">
                            {idx + 1}
                          </span>
                          <span className="truncate text-[13px] font-medium">
                            {v.prompt || "Ролик"}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveSelected(idx, -1)}
                            disabled={idx === 0 || busy}
                            aria-label="Поднять выше"
                            data-testid={`video-stitch-up-${idx}`}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowUp className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSelected(idx, 1)}
                            disabled={idx === selectedVideos.length - 1 || busy}
                            aria-label="Опустить ниже"
                            data-testid={`video-stitch-down-${idx}`}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <ArrowDown className="size-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleSelect(v.id)}
                            disabled={busy}
                            aria-label="Убрать из списка"
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground hover:bg-muted disabled:opacity-30"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {videos.length === 0 ? (
                <div className="rounded-2xl border border-border bg-background p-6 text-center text-[13.5px] text-muted-foreground">
                  В «Моём контенте» пока нет готовых видео.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-2" data-testid="video-stitch-grid">
                  {videos.map((v) => {
                    const orderIdx = selectedIds.indexOf(v.id);
                    const isSelected = orderIdx >= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => toggleSelect(v.id)}
                        disabled={busy}
                        data-testid={`video-stitch-pick-${v.id}`}
                        aria-pressed={isSelected}
                        className={cn(
                          "group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border text-left transition-colors",
                          isSelected
                            ? "border-foreground bg-[var(--pill)]"
                            : "border-border bg-background hover:border-foreground/40",
                        )}
                      >
                        <div className="relative aspect-[9/16] w-full overflow-hidden bg-black">
                          {v.posterUrl ? (
                            <img
                              src={v.posterUrl}
                              alt=""
                              className={v.aspect === "16:9" ? "size-full object-contain" : "size-full object-cover"}
                            />
                          ) : v.url ? (
                            <video
                              src={resolveBrowserVideoUrl(v.url)}
                              muted
                              playsInline
                              preload="metadata"
                              className={v.aspect === "16:9" ? "size-full object-contain" : "size-full object-cover"}
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-muted-foreground">
                              <Film className="size-6" aria-hidden="true" />
                            </div>
                          )}
                          <span
                            className={cn(
                              "absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-full border text-[12px] font-bold transition-colors",
                              isSelected
                                ? "border-foreground bg-foreground text-background"
                                : "border-white/30 bg-black/65 text-white",
                            )}
                          >
                            {isSelected ? orderIdx + 1 : ""}
                          </span>
                        </div>
                        <div className="p-2.5">
                          <div className="line-clamp-2 text-[12px] font-medium leading-snug text-foreground">
                            {v.prompt || "Ролик"}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div
              className={
                isLandscapePreview
                  ? "grid grid-cols-1 gap-5 md:grid-cols-[320px_1fr]"
                  : "grid grid-cols-1 gap-5 md:grid-cols-[240px_1fr]"
              }
            >
              {/* Левая колонка - превью и название */}
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-2xl border border-border bg-black">
                  {stitchedVideoUrl ? (
                    <video
                      ref={videoRef}
                      src={resolveBrowserVideoUrl(stitchedVideoUrl)}
                      controls
                      playsInline
                      preload="auto"
                      onTimeUpdate={syncTime}
                      onSeeked={syncTime}
                      onPlay={startRaf}
                      onPause={() => {
                        stopRaf();
                        syncTime();
                      }}
                      onEnded={stopRaf}
                      className={isLandscapePreview ? "aspect-video w-full object-contain" : "aspect-[9/16] w-full object-contain"}
                      data-aspect={stitchedAspect}
                      data-testid="video-stitch-preview"
                    />
                  ) : null}
                  {includeSubtitles && liveCue ? (
                    <div
                      className={
                        isLandscapePreview
                          ? "pointer-events-none absolute inset-x-3 bottom-[10%] flex justify-center text-center"
                          : "pointer-events-none absolute inset-x-3 bottom-[18%] flex justify-center text-center"
                      }
                      data-testid="video-stitch-live-subtitles"
                      data-style={styleId}
                    >
                      <SubtitleStyledLine
                        styleId={styleId}
                        words={liveCue.words.map((w) => w.word)}
                        activeIndex={liveCue.activeWordIndex}
                      />
                    </div>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-muted-foreground">
                    Название в «Моём контенте»
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ролик с субтитрами"
                    data-testid="video-stitch-title"
                    className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[13.5px] text-foreground outline-none focus:border-foreground/50"
                  />
                </div>
              </div>

              {/* Правая колонка - переключатель, текст и стили */}
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background px-4 py-3">
                  <div>
                    <div className="text-[13.5px] font-semibold">Добавить субтитры</div>
                    <div className="text-[12px] text-muted-foreground">
                      Можно выключить и сохранить просто склеенный ролик
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={includeSubtitles}
                    data-testid="video-stitch-toggle-subtitles"
                    onClick={() => setIncludeSubtitles((v) => !v)}
                    className={cn(
                      "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors",
                      includeSubtitles
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-[var(--pill)] text-foreground",
                    )}
                  >
                    {includeSubtitles ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" />
                        Вкл
                      </>
                    ) : (
                      "Выкл"
                    )}
                  </button>
                </div>

                {includeSubtitles ? (
                  <>
                    {/* Выбор стиля */}
                    <div>
                      <div className="mb-2 flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
                        <Type className="size-3.5" aria-hidden="true" />
                        Стиль субтитров
                      </div>
                      <div className="grid grid-cols-2 gap-2" data-testid="video-stitch-styles">
                        {SUBTITLE_STYLES.map((st) => {
                          const active = styleId === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setStyleId(st.id)}
                              data-testid={`video-stitch-style-${st.id}`}
                              aria-pressed={active}
                              className={cn(
                                "cursor-pointer rounded-2xl border p-3 text-left transition-colors",
                                active
                                  ? "border-foreground bg-foreground text-background"
                                  : "border-border bg-background text-foreground hover:border-foreground/40",
                              )}
                            >
                              <div className="text-[13px] font-semibold">{st.name}</div>
                              <div
                                className={cn(
                                  "mt-0.5 text-[11.5px] leading-snug",
                                  active ? "text-background/80" : "text-muted-foreground",
                                )}
                              >
                                {st.description}
                              </div>
                              <div
                                className="mt-2 flex h-9 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-black px-1.5 text-center"
                                data-testid={`video-stitch-style-preview-${st.id}`}
                              >
                                <SubtitleStyledLine styleId={st.id} words={["Твой", "ролик", "готов"]} activeIndex={1} size="sm" />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Фразы и правка опечаток */}
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-muted-foreground">
                          Распознанный текст (можно поправить опечатки)
                        </span>
                        <button
                          type="button"
                          onClick={addManualSegment}
                          data-testid="video-stitch-add-segment"
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 text-[11.5px] font-semibold text-foreground hover:bg-muted"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                          Добавить фразу
                        </button>
                      </div>

                      {noSpeech && segments.length === 0 ? (
                        <div
                          className="rounded-2xl border border-border bg-background p-4 text-[13px] text-muted-foreground"
                          data-testid="video-stitch-no-speech"
                        >
                          Речь в ролике не нашлась - добавь фразы вручную кнопкой выше или выключи субтитры, чтобы сохранить чистую склейку.
                        </div>
                      ) : (
                        <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1" data-testid="video-stitch-segments">
                          {segments.map((seg, idx) => (
                            <div
                              key={seg.id}
                              className="flex items-start gap-2 rounded-xl border border-border bg-background p-2.5"
                            >
                              <span className="mt-1.5 shrink-0 rounded-full bg-[var(--pill)] px-2 py-0.5 font-mono text-[11px] text-foreground">
                                {formatTimecode(seg.startSec)} - {formatTimecode(seg.endSec)}
                              </span>
                              <textarea
                                rows={2}
                                value={seg.text}
                                onChange={(e) => updateSegmentText(seg.id, e.target.value)}
                                placeholder="Введи текст фразы"
                                data-testid={`video-stitch-segment-${idx}`}
                                className="min-w-0 flex-1 resize-none rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] leading-snug text-foreground outline-none focus:border-foreground/50"
                              />
                              <button
                                type="button"
                                onClick={() => removeSegment(seg.id)}
                                aria-label="Удалить фразу"
                                className="mt-1 inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground hover:bg-muted"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Подвал */}
        <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3.5">
          {step === "edit" ? (
            <button
              type="button"
              onClick={() => setStep("select")}
              disabled={busy}
              data-testid="video-stitch-back"
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] px-4 text-[13.5px] font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              Назад
            </button>
          ) : (
            <span className="text-[12.5px] text-muted-foreground">
              {selectedIds.length > 0 ? `Выбрано: ${selectedIds.length}` : "Выбери хотя бы 1 ролик"}
            </span>
          )}

          {step === "select" ? (
            <button
              type="button"
              onClick={() => void handleStitchAndTranscribe()}
              disabled={selectedIds.length === 0 || busy}
              data-testid="video-stitch-next"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {busy ? "Склеиваю и распознаю..." : primaryStep1Label}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRender()}
              disabled={busy}
              data-testid="video-stitch-render"
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {busy ? "Собираю ролик..." : "Собрать готовый ролик"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
