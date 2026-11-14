import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  FileVideo,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { createReelBatch } from "@/lib/reel-batches.functions";
import { generateHookPreview, saveCodeWord } from "@/lib/hook-preview.functions";
import { createVideoUpload, isAbortedUpload, type VideoUpload } from "@/lib/resumable-upload";
import {
  formatMegabytes,
  formatUploadProgress,
  nextUploadsToStart,
  summarizeUploads,
  uploadPercent,
  videoContentType,
  type UploadStatus,
} from "@/lib/upload-queue";
import { applyPickLimit, isMobileViewport, uploadLimits } from "@/lib/upload-limits";
import {
  applyGeneratedHooks,
  canAssembleBatch,
  collectHookChunks,
  hookGenerateChunks,
  hooksAreLoading,
  hooksAreReady,
  idsNeedingHooks,
  markHooksError,
  markHooksLoading,
  queueHooksForRetry,
  rewriteHooksCodeWord,
  type HookStatus,
} from "@/lib/hook-queue";
import { CODE_WORD_MAX, HOOK_TEXT_MAX, normalizeCodeWord, withCodeWord } from "@/lib/hook-text";
import { Lead } from "./ChoiceChip";
import type { Brief } from "@/lib/cabinet-content";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
const VIDEO_BUCKET = "reel-source-videos";

type VideoFile = {
  file: File;
  id: string;
  status: UploadStatus;
  contentType: string;
  size: number;
  loaded: number;
  path?: string;
  previewUrl: string;
  hookText: string;
  hookStatus: HookStatus;
};

export function StartStep({
  onQueued,
  brief,
  notes = [],
  onCodeWord,
  mode = "full",
}: {
  onQueued: () => void;
  brief: Brief;
  notes?: string[];
  onCodeWord?: (codeWord: string) => void;
  /** demo — ровно три подложки; full — после оплаты, без лимита партий. */
  mode?: "demo" | "full";
}) {
  const { lang } = useLang();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const demo = mode === "demo";
  const [mobile, setMobile] = useState(true);
  useEffect(() => {
    const check = () => setMobile(isMobileViewport(window.innerWidth, navigator.userAgent));
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  const limits = uploadLimits({ demo, mobile });
  const queueBatch = useServerFn(createReelBatch);
  const generate = useServerFn(generateHookPreview);
  const storeCodeWord = useServerFn(saveCodeWord);
  const [files, setFiles] = useState<VideoFile[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [codeWord, setCodeWord] = useState(() => normalizeCodeWord(brief.codeWord));
  const [hookSource, setHookSource] = useState<"ai" | "templates" | null>(null);
  const uploads = useRef(new Map<string, VideoUpload>());
  const running = useRef(new Set<string>());
  const hookJobs = useRef(new Set<string>());
  const userId = useRef<string | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  const briefRef = useRef(brief);
  briefRef.current = brief;
  const notesRef = useRef(notes);
  notesRef.current = notes;
  // Зафиксированное слово: в инпуте можно править, а в хуки оно попадает после blur / «Перегенерировать».
  const appliedWordRef = useRef(normalizeCodeWord(brief.codeWord));
  const summary = summarizeUploads(files);
  const hookReady = hooksAreReady(files);
  const hookLoading = hooksAreLoading(files);
  const canAssemble = canAssembleBatch({
    fileCount: files.length,
    allUploaded: summary.allUploaded,
    hooksReady: hookReady,
    demo,
    exact: limits.exact,
  });
  const busy = summary.pending > 0 || hookLoading || submitting;

  function addFiles(fileList: FileList | null, fromFolder = false) {
    if (!fileList) return;
    // Из папки берём только видео: фото и служебные файлы молча пропускаем.
    const all = Array.from(fileList).filter((file) => !fromFolder || videoContentType(file));
    if (fromFolder && all.length === 0) {
      setError(t.upload.errFolderEmpty);
      return;
    }
    const typed = all.map((file) => ({ file, contentType: videoContentType(file) }));
    if (typed.some((item) => !item.contentType)) {
      setError(t.upload.errNotVideo);
      return;
    }
    const tooLarge = all.find((file) => file.size > MAX_VIDEO_SIZE);
    if (tooLarge) {
      setError(t.upload.errTooLarge);
      return;
    }
    setFiles((current) => {
      const known = new Set(
        current.map(({ file }) => `${file.name}:${file.size}:${file.lastModified}`),
      );
      const next = typed.filter(
        ({ file }) => !known.has(`${file.name}:${file.size}:${file.lastModified}`),
      );
      const { accepted, message } = applyPickLimit(next, current.length, limits, mobile, lang);
      setError(message);
      return [
        ...current,
        ...accepted.map(({ file, contentType }) => ({
          file,
          id: crypto.randomUUID(),
          status: "queued" as const,
          contentType: contentType!,
          size: file.size,
          loaded: 0,
          previewUrl: URL.createObjectURL(file),
          hookText: "",
          hookStatus: "queued" as const,
        })),
      ];
    });
  }

  const updateFile = useCallback((id: string, patch: Partial<VideoFile>) => {
    setFiles((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const runUpload = useCallback(
    async (item: VideoFile) => {
      if (running.current.has(item.id)) return;
      running.current.add(item.id);
      try {
        if (!userId.current) {
          const { data } = await supabase.auth.getSession();
          userId.current = data.session?.user.id ?? null;
        }
        if (!userId.current) {
          updateFile(item.id, { status: "error" });
          setError(t.upload.errSession);
          return;
        }
        const fileName = item.file.name.replaceAll(/[\\/]/g, "_");
        const path = item.path ?? `${userId.current}/${item.id}-${fileName}`;
        let upload = uploads.current.get(item.id);
        if (!upload) {
          let lastPercent = -1;
          upload = createVideoUpload({
            bucket: VIDEO_BUCKET,
            path,
            file: item.file,
            contentType: item.contentType,
            onProgress: (loaded, total) => {
              const percent = uploadPercent(loaded, total);
              if (percent === lastPercent) return;
              lastPercent = percent;
              updateFile(item.id, { loaded });
            },
          });
          uploads.current.set(item.id, upload);
        }
        updateFile(item.id, { path });
        await upload.start();
        updateFile(item.id, { status: "uploaded", loaded: item.size, path });
      } catch (uploadError) {
        if (isAbortedUpload(uploadError)) return;
        updateFile(item.id, { status: "error" });
      } finally {
        running.current.delete(item.id);
      }
    },
    [updateFile, t],
  );

  // Очередь: одновременно грузим не больше двух файлов, остальные ждут.
  useEffect(() => {
    const ids = nextUploadsToStart(files);
    if (ids.length === 0) return;
    const starting = files.filter((item) => ids.includes(item.id));
    setFiles((current) =>
      current.map((item) => (ids.includes(item.id) ? { ...item, status: "uploading" } : item)),
    );
    for (const item of starting) void runUpload(item);
  }, [files, runUpload]);

  const requestHooks = useCallback(
    (count: number) => {
      const current = briefRef.current;
      return generate({
        data: {
          niche: current.niche || null,
          codeWord: appliedWordRef.current,
          product: current.product.slice(0, 200),
          audience: current.audience.slice(0, 200),
          tone: current.tone,
          notes: notesRef.current.slice(0, 5).map((n) => n.slice(0, 300)),
          lang,
          count,
        },
      });
    },
    [generate, lang],
  );

  // Хуки заказываем сразу, как только появились новые подложки — не ждём конца загрузки.
  useEffect(() => {
    const needed = idsNeedingHooks(files).filter((id) => !hookJobs.current.has(id));
    if (needed.length === 0) return;
    for (const id of needed) hookJobs.current.add(id);
    setFiles((current) => markHooksLoading(current, needed));
    void (async () => {
      try {
        const result = await collectHookChunks(hookGenerateChunks(needed.length), (count) =>
          requestHooks(count),
        );
        setHookSource(result.source);
        setFiles((current) => applyGeneratedHooks(current, needed, result.hooks));
      } catch {
        setFiles((current) => markHooksError(current, needed));
        setError(t.hooks.errGenerate);
      } finally {
        for (const id of needed) hookJobs.current.delete(id);
      }
    })();
  }, [files, requestHooks, t]);

  // Пока идёт загрузка или генерация хуков, предупреждаем при закрытии вкладки.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Уходя с экрана, останавливаем незаконченные загрузки и освобождаем превью.
  useEffect(() => {
    const active = uploads.current;
    return () => {
      for (const upload of active.values()) upload.abort();
      for (const item of filesRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

  function retry(id: string) {
    setError("");
    updateFile(id, { status: "queued" });
  }

  function retryHook(id: string) {
    setError("");
    setFiles((current) => queueHooksForRetry(current, [id]));
  }

  function retryAllHooks() {
    if (submitting || hookLoading) return;
    setError("");
    setFiles((current) => queueHooksForRetry(current, "all"));
  }

  function remove(item: VideoFile) {
    const upload = uploads.current.get(item.id);
    if (item.status !== "uploaded") upload?.abort();
    uploads.current.delete(item.id);
    hookJobs.current.delete(item.id);
    URL.revokeObjectURL(item.previewUrl);
    if (item.status === "uploaded" && item.path) {
      void supabase.storage.from(VIDEO_BUCKET).remove([item.path]);
    }
    setFiles((current) => current.filter((entry) => entry.id !== item.id));
  }

  /** Новое кодовое слово: подставляем его во все готовые хуки, не дожидаясь генерации. */
  function applyCodeWord() {
    const next = normalizeCodeWord(codeWord);
    const previous = appliedWordRef.current;
    setCodeWord(next);
    appliedWordRef.current = next;
    setFiles((current) => rewriteHooksCodeWord(current, previous, next, lang, brief.tone));
    onCodeWord?.(next);
  }

  // Кодовое слово из профиля может прийти чуть позже первого рендера.
  useEffect(() => {
    if (!brief.codeWord.trim()) return;
    const incoming = normalizeCodeWord(brief.codeWord);
    if (appliedWordRef.current === incoming) return;
    if (filesRef.current.some((item) => item.hookText)) {
      setFiles((current) =>
        rewriteHooksCodeWord(current, appliedWordRef.current, incoming, lang, brief.tone),
      );
    }
    appliedWordRef.current = incoming;
    setCodeWord(incoming);
  }, [brief.codeWord, brief.tone, lang]);

  function editHook(id: string, hookText: string) {
    updateFile(id, { hookText });
  }

  async function startBatch() {
    if (!canAssemble || submitting) return;
    const word = normalizeCodeWord(codeWord);
    const final = files.map((item) => withCodeWord(item.hookText, word, lang, brief.tone));
    setFiles((current) =>
      current.map((item, i) => ({ ...item, hookText: final[i]!, hookStatus: "ready" as const })),
    );
    setError("");
    setSubmitting(true);
    try {
      void storeCodeWord({ data: { codeWord: word } }).catch(() => undefined);
      onCodeWord?.(word);
      const result = await queueBatch({
        data: {
          assets: files.map((item, i) => ({
            path: item.path ?? "",
            name: item.file.name,
            size: item.file.size,
            contentType: item.contentType,
            hookText: final[i]!,
          })),
          niche: brief.niche || null,
          lang,
        },
      });
      if (!result.ok) {
        setError(t.serverError(result.error));
        return;
      }
      uploads.current.clear();
      onQueued();
    } catch {
      setError(t.hooks.errStart);
    } finally {
      setSubmitting(false);
    }
  }

  const hookBusy = hookLoading || submitting;

  return (
    <>
      {demo ? (
        <>
          <h1 className="text-[32px] leading-tight">{t.upload.demoTitle}</h1>
          <Lead>{t.upload.demoLead}</Lead>
        </>
      ) : (
        <>
          <h1 className="text-[32px] leading-tight">{t.upload.title}</h1>
          <Lead>{t.upload.lead}</Lead>
        </>
      )}

      <input
        ref={input}
        type="file"
        accept="video/*,.mov,.mp4"
        multiple
        className="sr-only"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {!demo && (
        <input
          ref={folderInput}
          type="file"
          multiple
          className="sr-only"
          {...{ webkitdirectory: "", directory: "" }}
          onChange={(event) => {
            addFiles(event.target.files, true);
            event.target.value = "";
          }}
        />
      )}

      <div
        className={`mt-6 flex flex-col items-center gap-3 rounded-lg border-2 border-dashed bg-stage px-6 py-12 text-center transition-colors ${
          dragging ? "border-brand" : "border-input"
        }`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
      >
        <svg
          width="44"
          height="44"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="text-brand"
        >
          <path d="M12 16V4" />
          <path d="M7 9l5-5 5 5" />
          <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
        </svg>
        <div className="font-display text-[19px] font-semibold">
          {demo ? t.upload.dropTitleDemo : t.upload.dropTitle}
        </div>
        <div className="text-sm text-muted-foreground">
          {demo
            ? t.upload.dropDemoAdded(files.length, limits.exact ?? 0)
            : mobile
              ? t.upload.dropMobile(limits.perPick)
              : t.upload.dropDesktop}
        </div>
        <div className="mt-2 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
          <Button
            variant="hero"
            size="xl"
            disabled={demo && files.length >= (limits.exact ?? 0)}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" />
            {t.upload.pickFiles}
          </Button>
          {!demo && !mobile && (
            <Button variant="outline" size="xl" onClick={() => folderInput.current?.click()}>
              <FolderOpen aria-hidden="true" />
              {t.upload.pickFolder}
            </Button>
          )}
        </div>
      </div>

      {!demo && (
        <details className="mt-4 max-w-[820px] rounded-lg border border-border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-semibold">{t.upload.folderSummary}</summary>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted-foreground">
            {t.upload.folderSteps.map(([title, text]) => (
              <li key={text}>
                {title && <b>{title}</b>} {text}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-muted-foreground">{t.upload.folderNote(limits.perBatch)}</p>
        </details>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {files.length > 0 && (
        <section className="mt-4 max-w-[820px] rounded-lg border border-border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold" aria-live="polite">
                {t.upload.uploadedOf(summary.uploaded, summary.total)}
              </p>
              <p className="text-xs text-muted-foreground">
                {t.upload.bytesOf(
                  formatMegabytes(summary.loadedBytes),
                  formatMegabytes(summary.totalBytes),
                )}
                {summary.failed > 0 && t.upload.errorsCount(summary.failed)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={submitting || (demo && files.length >= (limits.exact ?? 0))}
              onClick={() => input.current?.click()}
            >
              {t.upload.addMore}
            </Button>
          </div>
          <Progress
            value={summary.percent}
            className="mt-3 h-1.5"
            aria-label={t.upload.overall(summary.percent)}
          />

          <div className="mt-4 flex max-w-[520px] flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-sm text-muted-foreground">
              {t.hooks.codeWord}
              <Input
                value={codeWord}
                maxLength={CODE_WORD_MAX}
                onChange={(e) => setCodeWord(e.target.value)}
                onBlur={applyCodeWord}
                className="h-12 uppercase"
              />
            </label>
            <Button
              variant="outline"
              size="lg"
              className="h-12"
              disabled={hookBusy}
              onClick={() => {
                applyCodeWord();
                retryAllHooks();
              }}
            >
              {hookLoading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}{" "}
              {t.hooks.regenerateAll}
            </Button>
          </div>
          {hookSource === "templates" && (
            <p className="mt-2 text-xs text-muted-foreground">{t.hooks.templates}</p>
          )}

          <ul className="mt-3 divide-y divide-border">
            {files.map((item, index) => (
              <li key={item.id} className="py-3">
                <div className="flex gap-3">
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-muted sm:h-[7.5rem] sm:w-[4.2rem]">
                    <video
                      src={item.previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="size-full object-cover"
                    />
                    {(item.hookStatus === "loading" || item.hookStatus === "queued") && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] font-semibold text-white">
                        {t.hooks.writing}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                      {item.status === "uploaded" ? (
                        <CheckCircle2 className="size-5 shrink-0 text-brand" aria-hidden="true" />
                      ) : item.status === "error" ? (
                        <AlertCircle
                          className="size-5 shrink-0 text-destructive"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileVideo className="size-5 shrink-0 text-brand" aria-hidden="true" />
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm">{item.file.name}</span>
                      {item.status === "error" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 px-2.5"
                          onClick={() => retry(item.id)}
                        >
                          <RotateCcw className="size-3.5" aria-hidden="true" />
                          {t.upload.retry}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0"
                        aria-label={t.upload.remove(item.file.name)}
                        disabled={submitting}
                        onClick={() => remove(item)}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3">
                      <Progress
                        value={
                          item.status === "uploaded" ? 100 : uploadPercent(item.loaded, item.size)
                        }
                        className={`h-1.5 flex-1 ${item.status === "error" ? "bg-destructive/20" : ""}`}
                        aria-label={t.upload.fileProgress(item.file.name)}
                      />
                      <span
                        className={`shrink-0 text-xs tabular-nums ${
                          item.status === "error" ? "text-destructive" : "text-muted-foreground"
                        }`}
                      >
                        {item.status === "uploaded"
                          ? t.upload.fileUploaded(formatMegabytes(item.size))
                          : item.status === "error"
                            ? t.upload.fileError
                            : item.status === "queued"
                              ? t.upload.fileQueued(formatMegabytes(item.size))
                              : formatUploadProgress(item.loaded, item.size, lang)}
                      </span>
                    </div>
                    <label
                      className="mt-2 block text-xs text-muted-foreground"
                      htmlFor={`hook-${item.id}`}
                    >
                      {t.hooks.clipLabel(index + 1, item.file.name)}
                    </label>
                    <Textarea
                      id={`hook-${item.id}`}
                      value={item.hookText}
                      maxLength={HOOK_TEXT_MAX}
                      rows={3}
                      disabled={
                        item.hookStatus === "loading" || item.hookStatus === "queued" || submitting
                      }
                      onChange={(e) => editHook(item.id, e.target.value)}
                      placeholder={
                        item.hookStatus === "loading" || item.hookStatus === "queued"
                          ? t.hooks.writing
                          : undefined
                      }
                      className="mt-1 text-sm"
                    />
                    {item.hookText &&
                      !item.hookText.toUpperCase().includes(normalizeCodeWord(codeWord)) && (
                        <p className="mt-1 text-xs text-destructive">{t.hooks.noCodeWord}</p>
                      )}
                    {item.hookStatus === "error" && (
                      <p className="mt-1 text-xs text-destructive">{t.hooks.errGenerate}</p>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mt-1"
                      disabled={hookBusy}
                      onClick={() => retryHook(item.id)}
                    >
                      {item.hookStatus === "loading" || item.hookStatus === "queued" ? (
                        <LoaderCircle className="animate-spin" />
                      ) : (
                        <RefreshCw />
                      )}{" "}
                      {item.hookStatus === "error" ? t.upload.retry : t.hooks.another}
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {summary.failed > 0 && summary.pending === 0 && (
            <p className="mt-3 text-sm text-destructive">{t.upload.notAllUploaded}</p>
          )}
          <Button
            variant="hero"
            size="xl"
            className="mt-5 w-full sm:w-auto"
            onClick={() => void startBatch()}
            disabled={!canAssemble || submitting}
          >
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {!busy && canAssemble && <Sparkles aria-hidden="true" />}
            {submitting
              ? t.upload.creating
              : summary.pending > 0
                ? t.upload.uploading(summary.uploaded, summary.total)
                : hookLoading
                  ? t.upload.writingHooks
                  : demo && limits.exact !== null && files.length < limits.exact
                    ? t.upload.needMore(Math.max(0, limits.exact - files.length))
                    : t.upload.build}
          </Button>
        </section>
      )}

      <div className="mt-9 grid max-w-[820px] gap-3 sm:grid-cols-3">
        {t.upload.steps.map((s) => (
          <div key={s.n} className="rounded-lg border border-border bg-card p-5 shadow-card">
            <div className="font-display text-[13px] text-brand">{s.n}</div>
            <div className="mt-2 font-semibold">{s.title}</div>
            <div className="mt-1 text-sm text-muted-foreground">{s.note}</div>
          </div>
        ))}
      </div>
    </>
  );
}
