import { PlanErrorNote } from "./PlanLimitCard";
import { prepareBackingFile, splitBackingFile, splitResultText } from "@/lib/backing-trim";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  CheckCircle2,
  FileImage,
  FileVideo,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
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
  isImageType,
  sourceContentType,
  SOURCE_ACCEPT,
  type UploadStatus,
} from "@/lib/upload-queue";
import { applyPickLimit, canStart, uploadLimits } from "@/lib/upload-limits";
import { Eyebrow } from "./ChoiceChip";
import { BackingExamples } from "./BackingExamples";
import { CodeWordInput, CodeWordPicker, CodeWordRewardInput } from "./CodeWordPicker";
import { resolveCodeWords, resolveRewards, type CodeWordMode } from "@/lib/code-words";
import { optionalReward } from "@/lib/hook-text";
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

/** Загруженная подложка (фото или видео), которую демо-шаг передаёт на предпросмотр хуков. */
export type UploadedClip = {
  path: string;
  name: string;
  size: number;
  contentType: string;
  /** Локальная ссылка на файл для превью, живёт только в этой вкладке. */
  previewUrl: string;
  /** Превью подложки (0030), если есть: кадр виден до загрузки видео. */
  posterUrl?: string | undefined;
};

export function StartStep({
  onQueued,
  niche,
  mode = "full",
  demoRemaining,
  onUploaded,
  codeWord = "",
  codeWordMode = "none",
  codeWordReward = "",
  onCodeWord,
  rewardPersistable = true,
  inline = false,
  initialFiles,
}: {
  onQueued: () => void;
  niche: NicheId | "";
  /** demo — переход к хукам; full — после оплаты, сборка сразу. В обоих режимах 1–3 файла. */
  mode?: "demo" | "full";
  /** Сколько подложек ещё можно добавить в демо. Сужает потолок партии. */
  demoRemaining?: number | undefined;
  onUploaded?: (clips: UploadedClip[]) => void;
  /** Кодовое слово «на все» и режим — для платной партии, где нет экрана хуков. */
  codeWord?: string;
  codeWordMode?: CodeWordMode;
  /** Что получит подписчик за слово — значение «на все». */
  codeWordReward?: string;
  onCodeWord?: (patch: { codeWord: string; codeWordMode: CodeWordMode; codeWordReward: string }) => void;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardPersistable?: boolean;
  /** Встроенный режим (экран готовых роликов): без заголовка и зоны загрузки, файлы уже выбраны. */
  inline?: boolean;
  /** Файлы, выбранные кнопкой «Выбрать файл»: сразу проходят ту же проверку и загрузку. */
  initialFiles?: File[];
}) {
  const { lang } = useLang();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  /** id файла, который сейчас заменяем через replaceInput. */
  const replacing = useRef<string | null>(null);
  const demo = mode === "demo";
  const limits = uploadLimits({ remaining: demo ? demoRemaining : undefined });
  const queueBatch = useServerFn(createReelBatch);
  const [files, setFiles] = useState<VideoFile[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wordMode, setWordMode] = useState<CodeWordMode>(codeWordMode);
  const [word, setWord] = useState(codeWord);
  const [reward, setReward] = useState(() => optionalReward(codeWordReward));
  /** Слова роликов в режиме «своё на каждый», по id файла. */
  const [words, setWords] = useState<Record<string, string>>({});
  const [rewards, setRewards] = useState<Record<string, string>>({});
  const uploads = useRef(new Map<string, VideoUpload>());
  const running = useRef(new Set<string>());
  const userId = useRef<string | null>(null);
  const summary = summarizeUploads(files);
  const busy = summary.pending > 0 || submitting;
  const full = files.length >= limits.max;

  /** Проверяет выбор: тип и размер. null — если что-то не так (ошибка уже показана). */
  function typedFiles(fileList: FileList | File[] | null | undefined) {
    if (!fileList || fileList.length === 0) return null;
    const all = Array.from(fileList);
    const typed = all.map((file) => ({ file, contentType: sourceContentType(file) }));
    if (typed.some((item) => !item.contentType)) {
      setError(t.upload.errNotSupported);
      return null;
    }
    if (all.some((file) => file.size > MAX_VIDEO_SIZE)) {
      setError(t.upload.errTooLarge);
      return null;
    }
    return typed as { file: File; contentType: string }[];
  }

  function toItem({ file, contentType }: { file: File; contentType: string }): VideoFile {
    return { file, id: crypto.randomUUID(), status: "queued", contentType, size: file.size, loaded: 0 };
  }

  async function addFiles(fileList: FileList | File[] | null | undefined) {
    const typed = typedFiles(fileList);
    if (!typed) return;
    const expanded: { file: File; contentType: string }[] = [];
    for (const item of typed) {
      if (isImageType(item.contentType)) {
        expanded.push(item);
        continue;
      }
      const split = await splitBackingFile(item.file, demoRemaining == null ? {} : { maxParts: demoRemaining });
      if (split.split) setError(splitResultText(split, lang === "en" ? "en" : "ru"));
      for (const file of split.files) expanded.push({ file, contentType: item.contentType });
    }
    setFiles((current) => {
      const known = new Set(
        current.map(({ file }) => `${file.name}:${file.size}:${file.lastModified}`),
      );
      const next = expanded.filter(
        ({ file }) => !known.has(`${file.name}:${file.size}:${file.lastModified}`),
      );
      const { accepted, message } = applyPickLimit(next, current.length, limits, lang);
      if (message) setError(message);
      return [...current, ...accepted.map(toItem)];
    });
  }

  /** Останавливает загрузку файла и удаляет уже загруженный объект из хранилища. */
  function discard(item: VideoFile) {
    const upload = uploads.current.get(item.id);
    if (item.status !== "uploaded") upload?.abort();
    uploads.current.delete(item.id);
    if (item.status === "uploaded" && item.path) {
      void supabase.storage.from(VIDEO_BUCKET).remove([item.path]);
    }
  }

  /** Замена: новый файл встаёт на место старого, старый удаляется. */
  function replaceFile(fileList: FileList | null) {
    const id = replacing.current;
    replacing.current = null;
    const typed = typedFiles(fileList);
    if (!id || !typed) return;
    const old = files.find((item) => item.id === id);
    if (!old) return;
    discard(old);
    const next = toItem(typed[0]!);
    setError("");
    setWords((cur) => {
      const { [id]: kept, ...rest } = cur;
      return kept === undefined ? rest : { ...rest, [next.id]: kept };
    });
    setFiles((current) => current.map((item) => (item.id === id ? next : item)));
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
          // Длинные ролики уже разрезаны на куски до 15 секунд. Фото не трогаем.
          const prepared = isImageType(item.contentType) ? null : await prepareBackingFile(item.file);
          const file = prepared?.trimmed ? prepared.file : item.file;
          if (file !== item.file) updateFile(item.id, { file, size: file.size });
          upload = createVideoUpload({
            bucket: VIDEO_BUCKET,
            path,
            file,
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
        // После обрезки размер меньше исходного: «загружено» - по факту.
        setFiles((current) =>
          current.map((it) => (it.id === item.id ? { ...it, status: "uploaded", loaded: it.size, path } : it)),
        );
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
    discard(item);
    setError("");
    setFiles((current) => current.filter((entry) => entry.id !== item.id));
  }

  // Файлы, выбранные снаружи (кнопка «Выбрать файл»), — в ту же очередь с теми же проверками.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !initialFiles?.length) return;
    seeded.current = true;
    addFiles(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** От одного до трёх файлов, всё загружено — можно дальше. */
  const ready = summary.allUploaded && canStart(files.length, limits);

  function toHooks() {
    if (!ready || !onUploaded) return;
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
    if (!ready || submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const eff = resolveCodeWords(wordMode, word, files.map((item) => words[item.id]), files.length);
      const gifts = resolveRewards(wordMode, reward, files.map((item) => rewards[item.id]), files.length);
      onCodeWord?.({ codeWord: word, codeWordMode: wordMode, codeWordReward: reward });
      const result = await queueBatch({
        data: {
          assets: files.map((item, i) => ({
            path: item.path ?? "",
            name: item.file.name,
            size: item.file.size,
            contentType: item.contentType,
            ...(eff[i] ? { codeWord: eff[i] } : {}),
            ...(gifts[i] ? { codeWordReward: gifts[i] } : {}),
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
      {inline ? null : demo ? (
        <>
          <Eyebrow>{t.upload.demoEyebrow}</Eyebrow>
          <h1 className="mt-2 text-[32px] leading-tight">
            {demoRemaining != null && demoRemaining < 3
              ? t.upload.demoTitleMore(demoRemaining)
              : t.upload.demoTitle}
          </h1>
        </>
      ) : (
        <h1 className="text-[32px] leading-tight">{t.upload.title}</h1>
      )}

      <input
        ref={input}
        type="file"
        accept={SOURCE_ACCEPT}
        multiple
        className="sr-only"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={replaceInput}
        type="file"
        accept={SOURCE_ACCEPT}
        className="sr-only"
        onChange={(event) => {
          replaceFile(event.target.files);
          event.target.value = "";
        }}
      />

      {/* Встроенный режим: файлы уже выбраны, «Добавить ещё» есть в списке ниже. */}
      {inline ? null : (
        <div
          className={`mt-6 flex flex-col items-center gap-3 rounded-lg border-2 border-dashed bg-stage px-6 py-10 text-center transition-colors ${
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
          <div className="font-display text-[19px] font-semibold">{t.upload.caption}</div>
          <Button
            variant="hero"
            size="xl"
            className={`mt-2 sm:w-auto ${cabinetCtaClass}`}
            disabled={full || submitting}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden="true" />
            {t.upload.pickFiles}
          </Button>
        </div>
      )}

      <PlanErrorNote error={error} className="mt-3" />

      {/* Какое видео нужно: примеры подложек рядом с загрузкой, пока файлы не выбраны. */}
      {!inline && files.length === 0 && <BackingExamples className="mt-6" />}

      {files.length > 0 && (
        <section className="mt-4 max-w-[820px] rounded-lg border border-border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold tabular-nums" aria-live="polite">
                {t.upload.count(files.length, limits.max)}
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
              disabled={submitting || full}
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
                  ) : isImageType(item.contentType) ? (
                    <FileImage className="size-5 shrink-0 text-brand" aria-hidden="true" />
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
                    size="sm"
                    className="h-8 shrink-0 px-2"
                    aria-label={t.upload.replaceFile(item.file.name)}
                    disabled={submitting}
                    onClick={() => {
                      replacing.current = item.id;
                      replaceInput.current?.click();
                    }}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t.upload.replace}</span>
                  </Button>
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
                  <div className="mt-1.5 grid gap-2 pl-7 sm:pl-8">
                    <CodeWordInput
                      index={files.indexOf(item)}
                      value={words[item.id] ?? ""}
                      fallback={word}
                      disabled={submitting}
                      onChange={(value) => setWords((cur) => ({ ...cur, [item.id]: value }))}
                      className="max-w-[260px]"
                    />
                    <CodeWordRewardInput
                      index={files.indexOf(item)}
                      value={rewards[item.id] ?? ""}
                      fallback={reward}
                      disabled={submitting}
                      persistable={rewardPersistable}
                      onChange={(value) => setRewards((cur) => ({ ...cur, [item.id]: value }))}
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
                onMode={(next) => {
                  setWordMode(next);
                  onCodeWord?.({ codeWord: word, codeWordMode: next, codeWordReward: reward });
                }}
                onWord={setWord}
                onWordBlur={() => onCodeWord?.({ codeWord: word, codeWordMode: wordMode, codeWordReward: reward })}
                reward={reward}
                onReward={setReward}
                onRewardBlur={() => {
                  const next = optionalReward(reward);
                  setReward(next);
                  onCodeWord?.({ codeWord: word, codeWordMode: wordMode, codeWordReward: next });
                }}
                rewardPersistable={rewardPersistable}
              />
            </div>
          )}
          <Button
            variant="hero"
            size="xl"
            className={`mt-5 sm:w-auto ${cabinetCtaClass}`}
            onClick={() => void startBatch()}
            disabled={!ready || submitting}
          >
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            {submitting
              ? t.upload.creating
              : summary.pending > 0
                ? t.upload.uploading(summary.uploaded, summary.total)
                : demo
                  ? t.upload.makeHooks
                  : t.upload.build}
          </Button>
        </section>
      )}
    </>
  );
}
