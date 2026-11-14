import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  FileVideo,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { createReelBatch } from "@/lib/reel-batches.functions";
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
import { Eyebrow } from "./ChoiceChip";
import { CodeWordInput, CodeWordPicker } from "./CodeWordPicker";
import { resolveCodeWords, type CodeWordMode } from "@/lib/code-words";
import type { NicheId } from "@/lib/cabinet-content";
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
};

/** Загруженная подложка, которую демо-шаг передаёт на предпросмотр хуков. */
export type UploadedClip = {
  path: string;
  name: string;
  size: number;
  contentType: string;
  /** Локальная ссылка на файл для превью, живёт только в этой вкладке. */
  previewUrl: string;
};

export function StartStep({
  onQueued,
  niche,
  mode = "full",
  onUploaded,
  codeWord = "",
  codeWordMode = "single",
  onCodeWord,
}: {
  onQueued: () => void;
  niche: NicheId | "";
  /** demo — ровно три подложки и переход к хукам; full — после оплаты, без лимита партий. */
  mode?: "demo" | "full";
  onUploaded?: (clips: UploadedClip[]) => void;
  /** Кодовое слово «на все» и режим — для платной партии, где нет экрана хуков. */
  codeWord?: string;
  codeWordMode?: CodeWordMode;
  onCodeWord?: (patch: { codeWord: string; codeWordMode: CodeWordMode }) => void;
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
  const [files, setFiles] = useState<VideoFile[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wordMode, setWordMode] = useState<CodeWordMode>(codeWordMode);
  const [word, setWord] = useState(codeWord);
  /** Слова роликов в режиме «своё на каждый», по id файла. */
  const [words, setWords] = useState<Record<string, string>>({});
  const uploads = useRef(new Map<string, VideoUpload>());
  const running = useRef(new Set<string>());
  const userId = useRef<string | null>(null);
  const summary = summarizeUploads(files);
  const busy = summary.pending > 0 || submitting;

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

  // Пока идёт загрузка, предупреждаем при закрытии вкладки.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Уходя с экрана, останавливаем незаконченные загрузки.
  useEffect(() => {
    const active = uploads.current;
    return () => {
      for (const upload of active.values()) upload.abort();
    };
  }, []);

  function retry(id: string) {
    setError("");
    updateFile(id, { status: "queued" });
  }

  function remove(item: VideoFile) {
    const upload = uploads.current.get(item.id);
    if (item.status !== "uploaded") upload?.abort();
    uploads.current.delete(item.id);
    if (item.status === "uploaded" && item.path) {
      void supabase.storage.from(VIDEO_BUCKET).remove([item.path]);
    }
    setFiles((current) => current.filter((entry) => entry.id !== item.id));
  }

  const readyForHooks = demo && summary.allUploaded && files.length === limits.exact;

  function toHooks() {
    if (!readyForHooks || !onUploaded) return;
    uploads.current.clear();
    onUploaded(
      files.map((item) => ({
        path: item.path ?? "",
        name: item.file.name,
        size: item.file.size,
        contentType: item.contentType,
        previewUrl: URL.createObjectURL(item.file),
      })),
    );
  }

  async function startBatch() {
    if (demo) return toHooks();
    if (!summary.allUploaded || submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const eff = resolveCodeWords(wordMode, word, files.map((item) => words[item.id]), files.length);
      onCodeWord?.({ codeWord: word, codeWordMode: wordMode });
      const result = await queueBatch({
        data: {
          assets: files.map((item, i) => ({
            path: item.path ?? "",
            name: item.file.name,
            size: item.file.size,
            contentType: item.contentType,
            codeWord: eff[i]!,
          })),
          niche: niche || null,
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
      setError(t.upload.errCreate);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {demo ? (
        <>
          <Eyebrow>{t.upload.demoEyebrow}</Eyebrow>
          <h1 className="mt-2 text-[32px] leading-tight">{t.upload.demoTitle}</h1>
        </>
      ) : (
        <h1 className="text-[32px] leading-tight">{t.upload.title}</h1>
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
          <ul className="mt-3 divide-y divide-border">
            {files.map((item) => (
              <li key={item.id} className="py-2.5">
                <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                  {item.status === "uploaded" ? (
                    <CheckCircle2 className="size-5 shrink-0 text-brand" aria-hidden="true" />
                  ) : item.status === "error" ? (
                    <AlertCircle className="size-5 shrink-0 text-destructive" aria-hidden="true" />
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
                {!demo && wordMode === "per_reel" && (
                  <div className="mt-1.5 pl-7 sm:pl-8">
                    <CodeWordInput
                      index={files.indexOf(item)}
                      value={words[item.id] ?? ""}
                      fallback={word}
                      disabled={submitting}
                      onChange={(value) => setWords((cur) => ({ ...cur, [item.id]: value }))}
                      className="max-w-[260px]"
                    />
                  </div>
                )}
                <div className="mt-1.5 flex items-center gap-3 pl-7 sm:pl-8">
                  <Progress
                    value={item.status === "uploaded" ? 100 : uploadPercent(item.loaded, item.size)}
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
              </li>
            ))}
          </ul>
          {summary.failed > 0 && summary.pending === 0 && (
            <p className="mt-3 text-sm text-destructive">{t.upload.notAllUploaded}</p>
          )}
          {!demo && (
            <div className="mt-5 border-t border-border pt-4">
              <CodeWordPicker
                mode={wordMode}
                word={word}
                disabled={submitting}
                onMode={setWordMode}
                onWord={setWord}
              />
            </div>
          )}
          <Button
            variant="hero"
            size="xl"
            className="mt-5 w-full sm:w-auto"
            onClick={() => void startBatch()}
            disabled={!summary.allUploaded || submitting || (demo && !readyForHooks)}
          >
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {submitting
              ? t.upload.creating
              : summary.pending > 0
                ? t.upload.uploading(summary.uploaded, summary.total)
                : demo
                  ? readyForHooks
                    ? t.upload.makeHooks
                    : t.upload.needMore(Math.max(0, (limits.exact ?? 0) - files.length))
                  : t.upload.build}
          </Button>
        </section>
      )}
    </>
  );
}
