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
import { Lead } from "./ChoiceChip";
import type { NicheId } from "@/lib/cabinet-content";

const STEPS = [
  { n: "01", title: "Сортировка", note: "Сами разложим по сюжетам и уберём брак" },
  { n: "02", title: "Хуки под нишу", note: "Напишем по механикам из роликов-миллионников" },
  { n: "03", title: "Монтаж", note: "Соберём столько роликов, сколько нужно на период" },
];

const MAX_VIDEO_SIZE = 500 * 1024 * 1024;
const VIDEO_BUCKET = "reel-source-videos";
const SESSION_EXPIRED = "Сессия закончилась. Войди в кабинет ещё раз и повтори загрузку.";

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
}: {
  onQueued: () => void;
  niche: NicheId | "";
  /** demo — ровно три подложки и переход к хукам; full — после оплаты, без лимита партий. */
  mode?: "demo" | "full";
  onUploaded?: (clips: UploadedClip[]) => void;
}) {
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
      setError("В этой папке нет видео. Выбери папку с роликами MP4 или MOV.");
      return;
    }
    const typed = all.map((file) => ({ file, contentType: videoContentType(file) }));
    if (typed.some((item) => !item.contentType)) {
      setError("Выбери видеофайлы: MP4, MOV или другой поддерживаемый формат.");
      return;
    }
    const tooLarge = all.find((file) => file.size > MAX_VIDEO_SIZE);
    if (tooLarge) {
      setError("Один файл может весить до 500 МБ.");
      return;
    }
    setFiles((current) => {
      const known = new Set(
        current.map(({ file }) => `${file.name}:${file.size}:${file.lastModified}`),
      );
      const next = typed.filter(
        ({ file }) => !known.has(`${file.name}:${file.size}:${file.lastModified}`),
      );
      const { accepted, message } = applyPickLimit(next, current.length, limits, mobile);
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
          setError(SESSION_EXPIRED);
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
    [updateFile],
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
      const result = await queueBatch({
        data: {
          assets: files.map((item) => ({
            path: item.path ?? "",
            name: item.file.name,
            size: item.file.size,
            contentType: item.contentType,
          })),
          niche: niche || null,
          lang: (localStorage.getItem("reels-lang") ?? navigator.language)
            .toLowerCase()
            .startsWith("en")
            ? "en"
            : "ru",
        },
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      uploads.current.clear();
      onQueued();
    } catch {
      setError("Не удалось создать партию. Проверь соединение и попробуй ещё раз.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {demo ? (
        <>
          <h1 className="text-[32px] leading-tight">Первые три подложки</h1>
          <Lead>
            Загрузите первые три подложки для видео, чтобы мы сделали на них хуки. Подойдут любые
            вертикальные видео из галереи: прогулка, кафе, дорога, работа.
          </Lead>
        </>
      ) : (
        <>
          <h1 className="text-[32px] leading-tight">Новая партия Reels</h1>
          <Lead>
            Закинь видео — остальное сделаем сами: отсортируем, напишем хуки под твою нишу и
            смонтируем партию роликов на две недели вперёд.
          </Lead>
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
          {demo ? "Выбери 3 видео из галереи" : "Перетащи сюда видео из галереи"}
        </div>
        <div className="text-sm text-muted-foreground">
          {demo
            ? `Добавлено ${files.length} из ${limits.exact}. Снимать ничего не нужно.`
            : mobile
              ? `С телефона — до ${limits.perPick} видео за раз, выбирать можно несколько раз.`
              : "Прогулки, кафе, дорога, работа. Можно выбрать сразу целую папку."}
        </div>
        <div className="mt-2 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
          <Button
            variant="hero"
            size="xl"
            disabled={demo && files.length >= (limits.exact ?? 0)}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" />
            Выбрать файлы
          </Button>
          {!demo && !mobile && (
            <Button variant="outline" size="xl" onClick={() => folderInput.current?.click()}>
              <FolderOpen aria-hidden="true" />
              Загрузить папку
            </Button>
          )}
        </div>
      </div>

      {!demo && (
        <details className="mt-4 max-w-[820px] rounded-lg border border-border bg-card p-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            Много видео? Подготовь их на компьютере и загрузи папкой
          </summary>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-muted-foreground">
            <li>
              <b>iPhone → Mac:</b> подключи телефон кабелем, открой «Фото» → «Импорт» и выбери
              видео. Или в «Фото» на iPhone выдели ролики → «Поделиться» → AirDrop на Mac.
            </li>
            <li>
              <b>iPhone → Windows:</b> подключи кабелем, нажми «Доверять» на телефоне, открой
              «Проводник» → Apple iPhone → DCIM и скопируй видео в отдельную папку.
            </li>
            <li>
              <b>Android:</b> подключи кабелем, выбери на телефоне режим «Передача файлов»,
              открой память телефона → DCIM/Camera и скопируй видео. На Mac — через Android File
              Transfer.
            </li>
            <li>Сложи подложки в одну папку, открой кабинет на компьютере и нажми «Загрузить папку».</li>
          </ol>
          <p className="mt-2 text-muted-foreground">
            Из папки берём только видео (MP4, MOV), фото пропускаем. В одну партию — до{" "}
            {limits.perBatch} видео, загрузка продолжается с места обрыва.
          </p>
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
                Загружено {summary.uploaded} из {summary.total}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatMegabytes(summary.loadedBytes)} из {formatMegabytes(summary.totalBytes)} МБ
                {summary.failed > 0 && ` · ошибок: ${summary.failed}`}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={submitting || (demo && files.length >= (limits.exact ?? 0))}
              onClick={() => input.current?.click()}
            >
              Добавить ещё
            </Button>
          </div>
          <Progress
            value={summary.percent}
            className="mt-3 h-1.5"
            aria-label={`Общий прогресс: ${summary.percent}%`}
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
                      Повторить
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    aria-label={`Убрать ${item.file.name}`}
                    disabled={submitting}
                    onClick={() => remove(item)}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
                <div className="mt-1.5 flex items-center gap-3 pl-7 sm:pl-8">
                  <Progress
                    value={item.status === "uploaded" ? 100 : uploadPercent(item.loaded, item.size)}
                    className={`h-1.5 flex-1 ${item.status === "error" ? "bg-destructive/20" : ""}`}
                    aria-label={`Прогресс загрузки ${item.file.name}`}
                  />
                  <span
                    className={`shrink-0 text-xs tabular-nums ${
                      item.status === "error" ? "text-destructive" : "text-muted-foreground"
                    }`}
                  >
                    {item.status === "uploaded"
                      ? `Загружено · ${formatMegabytes(item.size)} МБ`
                      : item.status === "error"
                        ? "Ошибка"
                        : item.status === "queued"
                          ? `В очереди · ${formatMegabytes(item.size)} МБ`
                          : formatUploadProgress(item.loaded, item.size)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {summary.failed > 0 && summary.pending === 0 && (
            <p className="mt-3 text-sm text-destructive">
              Не все видео загрузились. Нажми «Повторить» у файлов с ошибкой или убери их.
            </p>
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
              ? "Создаём партию…"
              : summary.pending > 0
                ? `Загружаем ${summary.uploaded}/${summary.total}…`
                : demo
                  ? readyForHooks
                    ? "Сделать хуки"
                    : `Нужно ещё ${Math.max(0, (limits.exact ?? 0) - files.length)}`
                  : "Собрать партию"}
          </Button>
        </section>
      )}

      <div className="mt-9 grid max-w-[820px] gap-3 sm:grid-cols-3">
        {STEPS.map((s) => (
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
