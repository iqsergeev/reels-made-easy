import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  Film,
  ImageIcon,
  Loader2,
  Music,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { templateFetch } from "@/lib/video-templates/client-fetch";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import {
  DEFAULT_MONTAGE_BRIEF,
  estimateMontageCredits,
  estimateMontageReeditCredits,
  formatMontageDuration,
  MONTAGE_MAX_CLIP_BYTES,
  MONTAGE_MAX_CLIP_DURATION_SEC,
  MONTAGE_COVER_CREDITS,
  MONTAGE_COVER_TITLE_MAX,
  MONTAGE_MAX_CLIPS,
  MONTAGE_MAX_TOTAL_DURATION_SEC,
  MONTAGE_MUSIC_OPTIONS,
  MONTAGE_PACE_OPTIONS,
  MONTAGE_SOURCE_TEXT_NOTICE,
  type MontageBrief,
  type MontageClipInput,
  type MontageJobSnapshot,
  type MontageMode,
  type MontageMusicMood,
  type MontagePace,
} from "@/lib/video-montage";
import { SUBTITLE_STYLES, type SubtitleStyleId } from "@/lib/video-subtitles";

type LocalClip = {
  id: string;
  file: File;
  fileName: string;
  sizeBytes: number;
  durationSec: number;
  storagePath: string | null;
  uploading: boolean;
  checkingText?: boolean;
  textDetected?: boolean;
  error: string | null;
};

/** Автоопределение длительности ролика в браузере через метаданные видео. */
function detectVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    const done = (dur: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(2)) : 0);
    };
    video.onloadedmetadata = () => done(video.duration);
    video.onerror = () => done(0);
    video.src = url;
  });
}

function formatSizeMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} МБ` : `${mb.toFixed(1)} МБ`;
}

/**
 * Встроенная студия «Монтаж из твоих видео» прямо внутри чата OKI:
 * - загрузка до 10 клипов с автоопределением длительности;
 * - короткий фиксированный бриф и выбор стиля субтитров;
 * - прозрачная стоимость в кредитах до запуска;
 * - живой прогресс сборки и постредактор без повторной загрузки.
 */
export function OkiVideoMontageStudio() {
  const batchIdRef = useRef<string>(`m-${Date.now().toString(36)}`);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const subtitleAutoDisabledRef = useRef(false);
  const removedClipIdsRef = useRef<Set<string>>(new Set());

  const [clips, setClips] = useState<LocalClip[]>([]);
  const [brief, setBrief] = useState<MontageBrief>(DEFAULT_MONTAGE_BRIEF);
  const [starting, setStarting] = useState(false);
  const [job, setJob] = useState<MontageJobSnapshot | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [coverTitle, setCoverTitle] = useState("");
  const [coverFrameSec, setCoverFrameSec] = useState<number | null>(null);
  const [coverFramesLoading, setCoverFramesLoading] = useState(false);
  const [coverGenerating, setCoverGenerating] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const coverFramesRequestedRef = useRef<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Постредактор
  const [showReedit, setShowReedit] = useState(false);
  const [reediting, setReediting] = useState(false);
  const [editStyle, setEditStyle] = useState<SubtitleStyleId>(DEFAULT_MONTAGE_BRIEF.subtitleStyle);
  const [editSubtitles, setEditSubtitles] = useState<boolean>(DEFAULT_MONTAGE_BRIEF.includeSubtitles);
  const [editMusic, setEditMusic] = useState<boolean>(DEFAULT_MONTAGE_BRIEF.includeMusic);
  const [editMusicMood, setEditMusicMood] = useState<MontageMusicMood>(DEFAULT_MONTAGE_BRIEF.musicMood);
  const [editFirstPhrase, setEditFirstPhrase] = useState<string>("");
  const [editTrimStart, setEditTrimStart] = useState<string>("0");
  const [editTrimEnd, setEditTrimEnd] = useState<string>("");

  const totalDurationSec = useMemo(
    () => clips.reduce((sum, c) => sum + (c.durationSec > 0 ? c.durationSec : 0), 0),
    [clips],
  );

  const price = useMemo(
    () =>
      estimateMontageCredits({
        totalDurationSec: totalDurationSec > 0 ? totalDurationSec : 15,
        includeSubtitles: brief.includeSubtitles,
        includeInserts: brief.includeInserts,
        includeMusic: brief.includeMusic,
      }),
    [totalDurationSec, brief.includeSubtitles, brief.includeInserts, brief.includeMusic],
  );

  const uploadClipFile = useCallback(async (clipId: string, file: File) => {
    try {
      const urlRes = await templateFetch("/api/video-montage/upload-url", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, batchId: batchIdRef.current }),
      });
      const urlData = (await urlRes.json()) as {
        ok?: boolean;
        path?: string;
        signedUrl?: string;
        error?: string;
      };
      if (!urlRes.ok || !urlData.ok || !urlData.signedUrl || !urlData.path) {
        throw new Error(urlData.error || "Не удалось подготовить загрузку");
      }

      const putRes = await fetch(urlData.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "video/mp4" },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Ошибка загрузки (${putRes.status})`);
      }

      setClips((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? { ...c, storagePath: urlData.path ?? null, uploading: false, checkingText: true, error: null }
            : c,
        ),
      );
      let textDetected = false;
      try {
        const check = await templateFetch("/api/video-montage/detect-text", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ storagePath: urlData.path }),
        });
        const result = (await check.json()) as { ok?: boolean; sourceTextDetected?: boolean };
        textDetected = Boolean(check.ok && result.ok && result.sourceTextDetected);
      } catch {
        // Сервер повторит проверку во время сборки.
      }
      setClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, checkingText: false, textDetected } : c)),
      );
      if (textDetected && !removedClipIdsRef.current.has(clipId)) {
        subtitleAutoDisabledRef.current = true;
        setBrief((b) => (b.subtitlesOverride ? b : { ...b, includeSubtitles: false }));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка загрузки";
      setClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, uploading: false, error: message } : c)),
      );
    }
  }, []);

  const handleFilesSelected = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      setErrorMsg(null);
      const remaining = MONTAGE_MAX_CLIPS - clips.length;
      if (remaining <= 0) {
        toast.error(`Можно загрузить не больше ${MONTAGE_MAX_CLIPS} роликов`);
        return;
      }

      const incoming = Array.from(fileList).slice(0, remaining);
      for (const file of incoming) {
        if (file.size > MONTAGE_MAX_CLIP_BYTES) {
          toast.error(`Файл «${file.name}» больше 200 МБ`);
          continue;
        }
        const durationSec = await detectVideoDuration(file);
        if (durationSec > MONTAGE_MAX_CLIP_DURATION_SEC) {
          toast.error(`Ролик «${file.name}» длиннее 20 минут`);
          continue;
        }
        const id = `clip-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const nextClip: LocalClip = {
          id,
          file,
          fileName: file.name,
          sizeBytes: file.size,
          durationSec,
          storagePath: null,
          uploading: true,
          error: null,
        };
        setClips((prev) => [...prev, nextClip]);
        void uploadClipFile(id, file);
      }

      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    [clips.length, uploadClipFile],
  );

  const moveClip = (index: number, delta: -1 | 1) => {
    setClips((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
  };

  const removeClip = (id: string) => {
    removedClipIdsRef.current.add(id);
    const remaining = clips.filter((c) => c.id !== id);
    setClips((prev) => prev.filter((c) => c.id !== id));
    if (subtitleAutoDisabledRef.current && !remaining.some((c) => c.textDetected)) {
      subtitleAutoDisabledRef.current = false;
      setBrief((b) => ({ ...b, includeSubtitles: true, subtitlesOverride: false }));
    }
  };

  // Опрос статуса сборки
  useEffect(() => {
    if (!jobId) return;
    if (job?.status === "ready" || job?.status === "failed") return;
    let active = true;
    const poll = async () => {
      try {
        const res = await templateFetch(`/api/video-montage/status?jobId=${encodeURIComponent(jobId)}`, {
          method: "GET",
          credentials: "include",
        });
        const data = (await res.json()) as { ok?: boolean; job?: MontageJobSnapshot; error?: string };
        if (!active) return;
        if (data.ok && data.job) {
          setJob(data.job);
          if (data.job.status === "ready") {
            setEditStyle(data.job.brief.subtitleStyle);
            setEditSubtitles(data.job.brief.includeSubtitles);
            setEditMusic(data.job.brief.includeMusic);
            setEditMusicMood(data.job.brief.musicMood === "none" ? "upbeat" : data.job.brief.musicMood);
            setEditFirstPhrase(data.job.brief.firstPhrase);
            setEditTrimStart(String(data.job.trimStartSec ?? 0));
            setEditTrimEnd(data.job.outputDurationSec ? String(Math.round(data.job.outputDurationSec * 10) / 10) : "");
          } else if (data.job.status === "failed") {
            setErrorMsg(data.job.error || "Не удалось собрать ролик - кредиты возвращены на баланс");
          }
        }
      } catch {
        // Повторим на следующем тике
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [jobId, job?.status]);

  const anyUploading = clips.some((c) => c.uploading);
  const anyCheckingText = clips.some((c) => c.checkingText);
  const sourceTextDetected = clips.some((c) => c.textDetected);

  const setFormSubtitles = (enabled: boolean) => {
    subtitleAutoDisabledRef.current = false;
    setBrief((b) => ({
      ...b,
      includeSubtitles: enabled,
      subtitlesOverride: enabled && (sourceTextDetected || Boolean(b.subtitlesOverride)),
    }));
  };
  const readyClips = clips.filter((c) => c.storagePath && !c.uploading && !c.error);
  const durationExceeded = totalDurationSec > MONTAGE_MAX_TOTAL_DURATION_SEC;
  const canStart = readyClips.length > 0 && !anyUploading && !anyCheckingText && !starting && !durationExceeded;

  const handleStartMontage = async () => {
    if (!canStart) return;
    setErrorMsg(null);
    setStarting(true);
    try {
      const payloadClips: MontageClipInput[] = readyClips.map((c, idx) => ({
        id: c.id,
        storagePath: c.storagePath!,
        fileName: c.fileName,
        durationSec: c.durationSec,
        sizeBytes: c.sizeBytes,
        order: idx,
      }));
      const res = await templateFetch("/api/video-montage/start", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clips: payloadClips, brief }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        jobId?: string;
        creditsCharged?: number;
        balance?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.jobId) {
        throw new Error(data.error || "Не удалось запустить монтаж");
      }
      if (typeof data.balance === "number") {
        updateLiveCredits(data.balance);
      }
      setJobId(data.jobId);
      setJob({
        id: data.jobId,
        status: "processing",
        stage: "Скачиваю исходники",
        progress: 8,
        creditsCharged: data.creditsCharged ?? price.total,
        creditsRefunded: false,
        speechDetected: false,
        brief,
        clips: payloadClips,
        plan: null,
        outputUrl: null,
        outputDurationSec: null,
        generatedContentId: null,
        trimStartSec: 0,
        trimEndSec: null,
        error: null,
        createdAt: new Date().toISOString(),
        completedAt: null,
        coverUrl: null,
        coverTitle: null,
        coverFrameSec: null,
        coverCandidates: [],
        defaultCoverTitle: "",
      });
      toast.success(`Монтаж запущен - списано ${data.creditsCharged ?? price.total} кр.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Не удалось запустить монтаж";
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setStarting(false);
    }
  };

  const handleReedit = async () => {
    if (!job || reediting) return;
    setReediting(true);
    setErrorMsg(null);
    try {
      const parsedStart = Number(editTrimStart.replace(",", "."));
      const parsedEnd = editTrimEnd.trim() ? Number(editTrimEnd.replace(",", ".")) : null;
      const res = await templateFetch("/api/video-montage/reedit", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          briefPatch: {
            subtitleStyle: editStyle,
            includeSubtitles: editSubtitles,
            includeMusic: editMusic,
            musicMood: editMusic ? editMusicMood : "none",
            firstPhrase: editFirstPhrase.trim(),
          },
          trimStartSec: Number.isFinite(parsedStart) && parsedStart >= 0 ? parsedStart : 0,
          trimEndSec: parsedEnd !== null && Number.isFinite(parsedEnd) && parsedEnd > 0 ? parsedEnd : null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        job?: MontageJobSnapshot;
        balance?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.job) {
        throw new Error(data.error || "Не удалось пересобрать ролик");
      }
      if (typeof data.balance === "number") updateLiveCredits({ balance: data.balance });
      setJob(data.job);
      setShowReedit(false);
      toast.success("Ролик обновлён и сохранён в «Мой контент»");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Не удалось пересобрать ролик";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setReediting(false);
    }
  };

  const handleReset = () => {
    setJob(null);
    setJobId(null);
    setErrorMsg(null);
    setShowReedit(false);
    setCoverTitle("");
    setCoverFrameSec(null);
    setCoverError(null);
    coverFramesRequestedRef.current = null;
  };


  // Подбор кадров для обложки, когда ролик готов (бесплатно)
  useEffect(() => {
    if (!job || job.status !== "ready" || !job.outputUrl) return;
    setCoverTitle((prev) => prev || job.coverTitle || job.defaultCoverTitle || "");
    if (job.coverFrameSec !== null && job.coverFrameSec !== undefined) {
      setCoverFrameSec((prev) => (prev === null ? job.coverFrameSec : prev));
    }
    if (job.coverCandidates.length > 0) {
      setCoverFrameSec((prev) => (prev === null ? job.coverCandidates[0]!.sec : prev));
      return;
    }
    if (coverFramesRequestedRef.current === job.id) return;
    coverFramesRequestedRef.current = job.id;
    let active = true;
    setCoverFramesLoading(true);
    void (async () => {
      try {
        const res = await templateFetch("/api/video-montage/cover-frames", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: job.id }),
        });
        const data = (await res.json()) as { ok?: boolean; job?: MontageJobSnapshot; error?: string };
        if (!active) return;
        if (data.ok && data.job) {
          setJob(data.job);
          if (data.job.coverCandidates[0]) setCoverFrameSec((prev) => (prev === null ? data.job!.coverCandidates[0]!.sec : prev));
        } else {
          setCoverError(data.error || "Не удалось подобрать кадры для обложки");
        }
      } catch {
        if (active) setCoverError("Не удалось подобрать кадры для обложки");
      } finally {
        if (active) setCoverFramesLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [job]);

  const handleGenerateCover = async () => {
    if (!job || coverGenerating) return;
    setCoverGenerating(true);
    setCoverError(null);
    try {
      const res = await templateFetch("/api/video-montage/cover", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: job.id, title: coverTitle, frameSec: coverFrameSec }),
      });
      const data = (await res.json()) as { ok?: boolean; job?: MontageJobSnapshot; balance?: number; error?: string };
      if (data.ok && data.job) {
        setJob(data.job);
        if (typeof data.balance === "number") updateLiveCredits(data.balance);
      } else {
        setCoverError(data.error || "Не удалось сделать обложку");
      }
    } catch {
      setCoverError("Не удалось сделать обложку");
    } finally {
      setCoverGenerating(false);
    }
  };

  const isProcessing = job?.status === "queued" || job?.status === "processing";
  const isReady = job?.status === "ready" && Boolean(job.outputUrl);

  return (
    <div
      className="w-full min-w-0 space-y-4 rounded-[20px] border border-border bg-card p-3.5 text-foreground shadow-sm sm:p-5"
      data-testid="oki-video-montage-studio"
    >
      {/* Шапка */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <Scissors className="size-4 shrink-0 text-foreground" />
            <h3 className="text-[16px] font-semibold leading-snug text-foreground">
              Монтаж из твоих видео
            </h3>
          </div>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            Загрузи до 10 клипов - соберу вертикальный Reels 1080×1920 с субтитрами, музыкой и динамикой.
          </p>
        </div>
        {isReady || job?.status === "failed" ? (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-1.5 text-[12px] font-medium text-foreground transition hover:bg-muted"
          >
            <RefreshCw className="size-3.5" />
            Новый монтаж
          </button>
        ) : null}
      </div>

      {/* ПРОГРЕСС СБОРКИ */}
      {isProcessing && job ? (
        <div className="space-y-3 rounded-2xl border border-border bg-muted/40 p-4" data-testid="montage-progress">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="flex items-center gap-2 font-medium text-foreground">
              <Loader2 className="size-4 animate-spin text-foreground" />
              {job.stage}
            </span>
            <span className="tabular-nums text-muted-foreground">{job.progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-foreground transition-all duration-500"
              style={{ width: `${Math.max(8, Math.min(100, job.progress))}%` }}
            />
          </div>
          {job.plan?.sourceTextDetected && !job.brief.includeSubtitles ? (
            <p className="text-[13px] text-foreground" role="status">{MONTAGE_SOURCE_TEXT_NOTICE}</p>
          ) : null}
          <p className="text-[12px] text-muted-foreground">
            Обычно сборка занимает 30-90 секунд. Ролик автоматически появится здесь и в «Моём контенте».
          </p>
        </div>
      ) : null}

      {/* ГОТОВЫЙ РЕЗУЛЬТАТ + ПОСТРЕДАКТОР */}
      {isReady && job && job.outputUrl ? (
        <div className="space-y-4" data-testid="montage-result">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-muted/30 p-3.5 sm:flex-row sm:items-start">
            <video
              key={job.outputUrl}
              src={job.outputUrl}
              controls
              playsInline
              className="aspect-[9/16] w-full max-w-[240px] rounded-xl border border-border bg-black object-cover"
            />
            <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                  <Check className="size-3" />
                  Сохранено в «Мой контент»
                </div>
                <p className="text-[14px] font-medium text-foreground">
                  {job.plan?.summary || "Ролик собран в формате 1080×1920"}
                </p>
                <p className="text-[12px] text-muted-foreground">
                  Длительность: {formatMontageDuration(job.outputDurationSec ?? 0)} · Списано: {job.creditsCharged} кр.
                </p>
              </div>

              {job.plan?.sourceTextDetected ? (
                <div
                  className="space-y-2 rounded-xl border border-border bg-card p-3 text-[13px] text-foreground"
                  data-testid="montage-result-source-text-notice"
                  role="status"
                >
                  <p>
                    {job.brief.includeSubtitles
                      ? "В исходнике уже есть текст - твои субтитры тоже включены, их можно выключить"
                      : MONTAGE_SOURCE_TEXT_NOTICE}
                  </p>
                  {!job.brief.includeSubtitles && !showReedit ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditSubtitles(true);
                        setShowReedit(true);
                      }}
                      className="rounded-full border border-border bg-muted px-3 py-1.5 text-[12px] font-medium text-foreground"
                    >
                      Включить субтитры
                    </button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <a
                  href={job.outputUrl}
                  download="xreels-montage.mp4"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[13px] font-semibold text-background transition hover:opacity-90"
                >
                  <Download className="size-4" />
                  Скачать MP4
                </a>
                <button
                  type="button"
                  onClick={() => setShowReedit((v) => !v)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-border bg-muted/60 px-4 py-2 text-[13px] font-medium text-foreground transition hover:bg-muted"
                  data-testid="montage-reedit-toggle"
                >
                  <SlidersHorizontal className="size-4" />
                  Поправить ({estimateMontageReeditCredits()} кр.)
                </button>
              </div>

              {showReedit ? (
                <div className="space-y-3 rounded-xl border border-border bg-card p-3" data-testid="montage-reedit-panel">
                  <p className="text-[12px] font-medium text-foreground">
                    Правка без повторной загрузки клипов ({estimateMontageReeditCredits()} кр.)
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setEditSubtitles((v) => !v)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-[12px] font-medium transition",
                        editSubtitles
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-muted/50 text-foreground",
                      )}
                    >
                      Субтитры: {editSubtitles ? "вкл" : "выкл"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditMusic((v) => !v)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-[12px] font-medium transition",
                        editMusic
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-muted/50 text-foreground",
                      )}
                    >
                      Музыка: {editMusic ? "вкл" : "выкл"}
                    </button>
                  </div>

                  {editSubtitles ? (
                    <div className="space-y-1.5">
                      <label className="text-[12px] text-muted-foreground">Стиль субтитров</label>
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                        {SUBTITLE_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setEditStyle(st.id)}
                            className={cn(
                              "rounded-xl border px-2.5 py-2 text-left text-[12px] transition",
                              editStyle === st.id
                                ? "border-foreground bg-foreground text-background"
                                : "border-border bg-muted/40 text-foreground hover:bg-muted",
                            )}
                          >
                            <div className="font-semibold">{st.name}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {editMusic ? (
                    <div className="flex flex-wrap gap-1.5">
                      {MONTAGE_MUSIC_OPTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setEditMusicMood(m.id)}
                          className={cn(
                            "rounded-full border px-3 py-1 text-[12px] transition",
                            editMusicMood === m.id
                              ? "border-foreground bg-foreground text-background"
                              : "border-border bg-muted/40 text-foreground",
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[12px] text-muted-foreground">Начало (сек)</label>
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={editTrimStart}
                        onChange={(e) => setEditTrimStart(e.target.value)}
                        className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[12px] text-muted-foreground">Конец (сек)</label>
                      <input
                        type="number"
                        min={1}
                        step={0.5}
                        value={editTrimEnd}
                        onChange={(e) => setEditTrimEnd(e.target.value)}
                        placeholder="До конца"
                        className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[12px] text-muted-foreground">Первая фраза поверх начала</label>
                    <input
                      type="text"
                      value={editFirstPhrase}
                      onChange={(e) => setEditFirstPhrase(e.target.value)}
                      maxLength={120}
                      placeholder="Оставь пустым, чтобы убрать"
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={reediting}
                    onClick={() => void handleReedit()}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-foreground px-4 py-2 text-[13px] font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
                  >
                    {reediting ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                    {reediting ? "Пересобираю ролик..." : `Пересобрать ролик - ${estimateMontageReeditCredits()} кр.`}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
          <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-3.5" data-testid="montage-cover">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ImageIcon className="size-4 text-foreground" />
                <p className="text-[14px] font-semibold text-foreground">Обложка</p>
              </div>
              <p className="text-[12px] text-muted-foreground">
                Вертикальная обложка 3:4, 1080×1440. Заголовок можно поправить, кадр - выбрать из предложенных.
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-[12px] text-muted-foreground" htmlFor="montage-cover-title">Заголовок на обложке</label>
              <input
                id="montage-cover-title"
                type="text"
                value={coverTitle}
                maxLength={MONTAGE_COVER_TITLE_MAX}
                onChange={(e) => setCoverTitle(e.target.value)}
                placeholder={job.defaultCoverTitle}
                className="h-10 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                data-testid="montage-cover-title"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-[12px] text-muted-foreground">Кадр для фона</p>
              {coverFramesLoading ? (
                <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Подбираю кадры...
                </p>
              ) : null}
              {job.coverCandidates.length > 0 ? (
                <div className="flex flex-wrap gap-2" data-testid="montage-cover-frames">
                  {job.coverCandidates.map((cand, idx) => {
                    const selected = coverFrameSec !== null && Math.abs(coverFrameSec - cand.sec) < 0.02;
                    return (
                      <button
                        key={cand.sec}
                        type="button"
                        onClick={() => setCoverFrameSec(cand.sec)}
                        aria-pressed={selected}
                        aria-label={"Кадр " + (idx + 1)}
                        className={cn(
                          "relative aspect-[3/4] w-[72px] overflow-hidden rounded-lg border bg-black",
                          selected ? "border-foreground ring-2 ring-foreground" : "border-border",
                        )}
                      >
                        <img src={cand.url} alt="" className="h-full w-full object-cover" />
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={coverGenerating || coverFramesLoading}
                onClick={() => void handleGenerateCover()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-[13px] font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
                data-testid="montage-cover-generate"
              >
                {coverGenerating ? <Loader2 className="size-4 animate-spin" /> : <ImageIcon className="size-4" />}
                {coverGenerating ? "Делаю обложку..." : (job.coverUrl ? "Обновить обложку" : "Сделать обложку") + " (" + MONTAGE_COVER_CREDITS + " кр.)"}
              </button>
              {job.coverUrl ? (
                <a
                  href={job.coverUrl}
                  download="xreels-cover.png"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-border bg-muted/60 px-4 py-2 text-[13px] font-medium text-foreground transition hover:bg-muted"
                  data-testid="montage-cover-download"
                >
                  <Download className="size-4" />
                  Скачать обложку
                </a>
              ) : null}
            </div>

            {coverError ? <p className="text-[12px] text-foreground" role="alert">{coverError}</p> : null}

            {job.coverUrl ? (
              <img
                src={job.coverUrl}
                alt={job.coverTitle ? "Обложка: " + job.coverTitle : "Обложка ролика"}
                className="aspect-[3/4] w-full max-w-[220px] rounded-xl border border-border object-cover"
                data-testid="montage-cover-preview"
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ФОРМА НАСТРОЙКИ (когда задача не в процессе и не готова) */}
      {!isProcessing && !isReady ? (
        <div className="space-y-4">
          {/* 1. Загрузка клипов */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-foreground">
                1. Исходные видео ({clips.length}/{MONTAGE_MAX_CLIPS})
              </span>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {formatMontageDuration(totalDurationSec)} / 40:00
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v"
              multiple
              onChange={(e) => void handleFilesSelected(e.target.files)}
              className="hidden"
              data-testid="montage-file-input"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={clips.length >= MONTAGE_MAX_CLIPS}
              data-testid="montage-upload-btn"
              className="flex min-h-[64px] w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-3 text-center transition hover:border-foreground/50 hover:bg-muted/50 disabled:opacity-50"
            >
              <div className="flex items-center gap-2 text-[14px] font-medium text-foreground">
                <Upload className="size-4" />
                Добавить видео с устройства
              </div>
              <span className="text-[12px] text-muted-foreground">
                До 10 клипов, каждый до 200 МБ и 20 мин · длительность определится сама
              </span>
            </button>

            {clips.length > 0 ? (
              <div className="space-y-1.5" data-testid="montage-clips-list">
                {clips.map((c, idx) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Film className="size-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-foreground">{c.fileName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {c.durationSec > 0 ? formatMontageDuration(c.durationSec) : "..."} · {formatSizeMb(c.sizeBytes)}
                          {c.uploading ? " · загружаю..." : c.error ? ` · ${c.error}` : " · готово"}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveClip(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Выше"
                        className="flex size-7 items-center justify-center rounded-lg border border-border bg-card text-foreground disabled:opacity-30"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveClip(idx, 1)}
                        disabled={idx === clips.length - 1}
                        aria-label="Ниже"
                        className="flex size-7 items-center justify-center rounded-lg border border-border bg-card text-foreground disabled:opacity-30"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeClip(c.id)}
                        aria-label="Удалить"
                        className="flex size-7 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* 2. Короткий бриф */}
          <div className="space-y-3 border-t border-border pt-3.5">
            <span className="text-[13px] font-semibold text-foreground">2. Короткий бриф</span>

            {/* Дубли vs история */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "retakes", title: "Дубли одного текста", desc: "Выберу лучший дубль и уберу паузы" },
                  { id: "story", title: "Части одной истории", desc: "Склею по порядку в динамичный ролик" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBrief((b) => ({ ...b, mode: opt.id as MontageMode }))}
                  className={cn(
                    "rounded-xl border px-3 py-2.5 text-left transition",
                    brief.mode === opt.id
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                  )}
                >
                  <div className="text-[13px] font-semibold leading-tight">{opt.title}</div>
                  <div
                    className={cn(
                      "mt-0.5 text-[11px] leading-snug",
                      brief.mode === opt.id ? "text-background/80" : "text-muted-foreground",
                    )}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* Цель и первая фраза */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-[12px] text-muted-foreground">Цель или призыв (необязательно)</label>
                <input
                  type="text"
                  value={brief.goal}
                  onChange={(e) => setBrief((b) => ({ ...b, goal: e.target.value }))}
                  maxLength={240}
                  placeholder="Например: напиши «ХОЧУ» в директ"
                  className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[12px] text-muted-foreground">Первая фраза на экране (необязательно)</label>
                <input
                  type="text"
                  value={brief.firstPhrase}
                  onChange={(e) => setBrief((b) => ({ ...b, firstPhrase: e.target.value }))}
                  maxLength={120}
                  placeholder="Хук в первые 2-3 секунды"
                  className="h-11 w-full rounded-xl border border-border bg-background px-3 text-[16px] text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>

            {/* Темп */}
            <div className="space-y-1.5">
              <label className="text-[12px] text-muted-foreground">Темп монтажа</label>
              <div className="grid grid-cols-3 gap-1.5">
                {MONTAGE_PACE_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setBrief((b) => ({ ...b, pace: p.id as MontagePace }))}
                    className={cn(
                      "rounded-xl border px-2.5 py-2 text-center text-[12px] font-medium transition",
                      brief.pace === p.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Элементы */}
            <div className="space-y-1.5">
              <label className="text-[12px] text-muted-foreground">Что добавить в ролик</label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setFormSubtitles(!brief.includeSubtitles)}
                  className={cn(
                    "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition",
                    brief.includeSubtitles
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                  )}
                >
                  <Subtitles className="size-3.5" />
                  Субтитры (+1 кр.)
                </button>
                <button
                  type="button"
                  onClick={() => setBrief((b) => ({ ...b, includeInserts: !b.includeInserts }))}
                  className={cn(
                    "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition",
                    brief.includeInserts
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                  )}
                >
                  <Sparkles className="size-3.5" />
                  Врезки-акценты (+2 кр.)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBrief((b) => ({
                      ...b,
                      includeMusic: !b.includeMusic,
                      musicMood: !b.includeMusic ? (b.musicMood === "none" ? "upbeat" : b.musicMood) : "none",
                    }))
                  }
                  className={cn(
                    "inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition",
                    brief.includeMusic
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                  )}
                >
                  <Music className="size-3.5" />
                  Музыка (+1 кр.)
                </button>
              </div>
            </div>

            {anyCheckingText ? (
              <p className="flex items-center gap-2 text-[12px] text-muted-foreground" role="status">
                <Loader2 className="size-3.5 animate-spin" />
                Проверяю, есть ли текст в исходных видео...
              </p>
            ) : null}
            {sourceTextDetected ? (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3 text-[13px] text-foreground"
                data-testid="montage-source-text-notice"
                role="status"
              >
                <span>
                  {brief.includeSubtitles
                    ? "В исходнике уже есть текст - твои субтитры тоже включены, их можно выключить"
                    : MONTAGE_SOURCE_TEXT_NOTICE}
                </span>
                {!brief.includeSubtitles ? (
                  <button
                    type="button"
                    onClick={() => setFormSubtitles(true)}
                    className="rounded-full border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-foreground"
                  >
                    Включить субтитры
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Настроение музыки */}
            {brief.includeMusic ? (
              <div className="flex flex-wrap gap-1.5">
                {MONTAGE_MUSIC_OPTIONS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setBrief((b) => ({ ...b, musicMood: m.id }))}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[12px] transition",
                      brief.musicMood === m.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Стиль субтитров */}
            {brief.includeSubtitles ? (
              <div className="space-y-1.5">
                <label className="text-[12px] text-muted-foreground">Стиль субтитров</label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" data-testid="montage-subtitle-styles">
                  {SUBTITLE_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setBrief((b) => ({ ...b, subtitleStyle: st.id }))}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left transition",
                        brief.subtitleStyle === st.id
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-muted/30 text-foreground hover:bg-muted/60",
                      )}
                    >
                      <div className="text-[12px] font-semibold leading-tight">{st.name}</div>
                      <div
                        className={cn(
                          "mt-0.5 truncate text-[11px]",
                          brief.subtitleStyle === st.id ? "text-background/80" : "text-muted-foreground",
                        )}
                      >
                        {st.sample}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {errorMsg ? (
            <p className="rounded-xl border border-border bg-muted/60 px-3 py-2 text-[13px] text-foreground">
              {errorMsg}
            </p>
          ) : null}

          {/* 3. Прозрачная стоимость и кнопка запуска */}
          <div
            className="flex flex-col gap-3 rounded-2xl border border-border bg-muted/40 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            data-testid="montage-price-bar"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="text-[14px] font-semibold text-foreground" data-testid="montage-price-total">
                Стоимость: {price.total} кр.
              </div>
              <p className="text-[12px] text-muted-foreground">
                База {price.base} + {price.minutesCounted} мин ({price.durationCredits} кр.)
                {price.subtitlesCredits + price.insertsCredits + price.musicCredits > 0
                  ? ` + опции ${price.subtitlesCredits + price.insertsCredits + price.musicCredits} кр.`
                  : ""}
                {" · "}при ошибке кредиты вернутся автоматически
              </p>
            </div>
            <button
              type="button"
              disabled={!canStart}
              onClick={() => void handleStartMontage()}
              data-testid="montage-start-btn"
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-[14px] font-semibold text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
            >
              {starting || anyUploading || anyCheckingText ? <Loader2 className="size-4 animate-spin" /> : <Scissors className="size-4" />}
              {anyUploading ? "Загружаю клипы..." : anyCheckingText ? "Проверяю текст..." : starting ? "Запускаю..." : `Собрать ролик - ${price.total} кр.`}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
