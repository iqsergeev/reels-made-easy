import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, ChevronDown, ChevronUp, Film, LoaderCircle, Play, Trash2, Upload, X } from "lucide-react";
import { Button, cabinetCtaClass, cabinetPrimaryPillClass } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { createVideoUpload } from "@/lib/resumable-upload";
import {
  BACKING_UPLOAD_CONCURRENCY,
  BACKING_UPLOAD_MAX,
  isReadableVideo,
  nextUploadsToStart,
  partitionVideoFiles,
  uploadPercent,
  videoContentType,
} from "@/lib/upload-queue";
import { captureVideoPoster, probeVideoMetadata } from "@/lib/video-preview";
import { REACH_SOURCE_BUCKET, safeFileName } from "@/lib/reach-section";
import {
  deleteReachBacking,
  getUserBackings,
  saveReachBackings,
  type ReachBacking,
} from "@/lib/reach-section.functions";
import { funnelBackingPath } from "@/lib/funnel-clean";
import { isShortBacking, prepareBackingFile, splitBackingFile, splitProgressText, splitResultText } from "@/lib/backing-trim";
import { BackingExamples } from "./BackingExamples";
import { type AutopilotPanelState } from "./AutopilotPanel";
import { AutopilotStatusIndicator } from "./AutopilotStatusIndicator";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { BackingThumb } from "./BackingThumb";
import { sendBackingPoster } from "@/lib/use-backing-poster";
import { journalDrop, journalSet, readJournal, splitJournal } from "@/lib/backing-upload-journal";
import { bindFilePickerCancel, resetFileInput, restoreOrphanUiLocks } from "@/lib/file-picker-ui";

/** «Последняя» - подложка, которая позже всех ушла в ролик. */
export function lastUsedBackingPath(backings: readonly ReachBacking[]): string | undefined {
  return backings.reduce<ReachBacking | null>(
    (best, b) => (b.lastUsedAt && (!best?.lastUsedAt || b.lastUsedAt > best.lastUsedAt) ? b : best),
    null,
  )?.path;
}


/** Есть ли у подложки превью (своё или кадр готового ролика). */
export function backingPosterUrl(b: ReachBacking): string | undefined {
  return b.posterUrl || b.fallbackPosterUrl;
}

/** Для свёрнутой строки: берём подложку с постером, если он есть хотя бы у одной. */
export function summaryBacking(
  backings: readonly ReachBacking[],
  selectedPaths: readonly string[],
  lastUsedPath: string | undefined,
): ReachBacking | null {
  const preferred = [selectedPaths[0], lastUsedPath];
  for (const path of preferred) {
    if (!path) continue;
    const found = backings.find((b) => b.path === path && backingPosterUrl(b));
    if (found) return found;
  }
  return (
    backings.find((b) => backingPosterUrl(b)) ??
    backings.find((b) => b.path === selectedPaths[0]) ??
    backings.find((b) => b.path === lastUsedPath) ??
    backings[0] ??
    null
  );
}

function SummaryThumb({ backing }: { backing: ReachBacking }) {
  const poster = backingPosterUrl(backing);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [poster]);
  if (!poster || broken) {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground" aria-hidden="true">
        <Film className="size-4" />
      </span>
    );
  }
  return (
    <span className="size-9 shrink-0 overflow-hidden rounded-md bg-muted" aria-hidden="true">
      <img src={poster} alt="" decoding="async" className="size-full object-cover" onError={() => setBroken(true)} />
    </span>
  );
}


type BackingInput = { path: string; name: string; size: number; contentType: string };

export type BackingLibrary = {
  loaded: boolean;
  failed: boolean;
  /** user_backings (0021) есть: подложки можно удалять. */
  library: boolean;
  backings: ReachBacking[];
  /** Выбранные подложки по порядку выбора: из них «Создать видео» собирает ролики из галереи. */
  selectedPaths: string[];
  selected: ReachBacking[];
  /** «Сделать со всеми подложками»: выбранными считаются все загруженные, без ручных галочек. */
  useAllBackings: boolean;
  setUseAllBackings: (on: boolean) => void;
  /** Главная подложка: первая выбранная или «Последняя» - по умолчанию для охватных. */
  primary: ReachBacking | null;
  toggle: (path: string) => void;
  reload: () => Promise<void>;
  /** folder "funnel" - подложка из воронки нового пользователя (первая сборка без водяного знака). */
  upload: (
    file: File,
    onProgress: (percent: number) => void,
    opts?: { folder?: "funnel" },
  ) => Promise<ReachBacking & { durationSec?: number | null }>;
  remove: (path: string) => Promise<{ ok: boolean; error?: string }>;
  /** Загрузки, оборванные перезагрузкой страницы (файл не успел дойти): имена файлов. */
  interrupted: string[];
  dismissInterrupted: () => void;
  /** Сколько файлов сейчас уходит на сервер: для индикатора у пункта «Цех» (не зависит от того, открыт ли «Цех»). */
  uploading: number;
  /** Подложка ушла в ролик: она становится «Последней» и первой в списке. */
  markUsed: (path: string) => void;
  lastAutopilot: {
    enabled?: boolean | undefined;
    queued?: number | undefined;
    leftover?: number | undefined;
    pendingLeft?: number | undefined;
    paymentRequired?: boolean | undefined;
    error?: string | undefined;
    buffer?: { tomorrowReady: number; slotsPerDay: number; assemble: number } | undefined;
    shortage?: number | undefined;
  } | null;
};


/**
 * Состояние общего блока «Ваши подложки». Живёт в кабинете над вкладками «Студии»,
 * поэтому выбор один и тот же для «Роликов из галереи» и охватных роликов.
 */
export function useBackingLibrary(enabled: boolean, opts?: { lang?: "ru" | "en" }): BackingLibrary {
  const load = useServerFn(getUserBackings);
  const saveMany = useServerFn(saveReachBackings);
  const drop = useServerFn(deleteReachBacking);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lastAutopilot, setLastAutopilot] = useState<BackingLibrary["lastAutopilot"]>(null);
  const [library, setLibrary] = useState(false);
  const [backings, setBackings] = useState<ReachBacking[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [useAllBackings, setUseAllState] = useState(false);
  useEffect(() => {
    try {
      setUseAllState(window.localStorage.getItem("xreels:use-all-backings") === "1");
    } catch {
      /* ignore */
    }
  }, []);
  const setUseAllBackings = useCallback((on: boolean) => {
    setUseAllState(on);
    try {
      window.localStorage.setItem("xreels:use-all-backings", on ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (on) {
      touched.current = true;
      setSelectedPaths(backingsRef.current.map((b) => b.path));
    }
  }, []);
  const touched = useRef(false);
  const userId = useRef<string | null>(null);
  const backingsRef = useRef<ReachBacking[]>([]);
  backingsRef.current = backings;
  const pendingSave = useRef<BackingInput[]>([]);
  const saving = useRef(false);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(0);
  const [uploading, setUploading] = useState(0);
  const journalChecked = useRef(false);
  const reloadRef = useRef<(() => Promise<void>) | null>(null);
  const [interrupted, setInterrupted] = useState<string[]>([]);
  /** Превью только что загруженных подложек: уходит на сервер после записи подложки в базу (0030). */
  const pendingPosters = useRef(new Map<string, Promise<string | null>>());

  const flushSaves = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      while (pendingSave.current.length) {
        const batch = pendingSave.current.splice(0);
        try {
          let res = await saveMany({ data: { items: batch, lang: opts?.lang ?? "ru" } }).catch((e: unknown) => {
            console.error("save backings failed", e);
            return null;
          });
          // Сбой сети или сервера: ещё две попытки. Не вышло - запись останется в журнале
          // и допишется при следующем открытии страницы, подложка не пропадёт.
          for (let attempt = 1; attempt <= 2 && !res?.ok; attempt++) {
            await new Promise((r) => setTimeout(r, 1500 * attempt));
            res = await saveMany({ data: { items: batch, lang: opts?.lang ?? "ru" } }).catch(() => null);
          }
          if (!res) console.error("save backings failed");
          else if (!res.ok) console.error("save backings failed", res.error);
          else {
            if (userId.current) journalDrop(userId.current, batch.map((b) => b.path));
            if ("autopilot" in res && res.autopilot) setLastAutopilot(res.autopilot);
            for (const item of batch) {
              const poster = pendingPosters.current.get(item.path);
              pendingPosters.current.delete(item.path);
              void poster?.then((dataUrl) => {
                if (dataUrl) sendBackingPoster(item.path, dataUrl);
              });
            }
          }
        } catch (e) {
          console.error("save backings failed", e);
        }
      }
    } finally {
      saving.current = false;
      if (pendingSave.current.length) void flushSaves();
    }
  }, [saveMany, opts?.lang]);

  const scheduleFlush = useCallback(() => {
    if (flushTimer.current) return;
    flushTimer.current = setTimeout(() => {
      flushTimer.current = null;
      void flushSaves();
    }, 80);
  }, [flushSaves]);

  const reload = useCallback(async () => {
    try {
      setFailed(false);
      const res = await load();
      setLibrary(res.library);
      if (!journalChecked.current) {
        journalChecked.current = true;
        if (!userId.current) {
          const { data: session } = await supabase.auth.getSession();
          userId.current = session.session?.user.id ?? null;
        }
        if (userId.current) {
          const { resave, interrupted: cut } = splitJournal(
            readJournal(userId.current),
            new Set(res.backings.map((b) => b.path)),
          );
          // Уже на сервере или оборвано - из журнала убираем; недописанные - дописываем.
          const known = readJournal(userId.current)
            .filter((e) => !resave.some((r) => r.path === e.path))
            .map((e) => e.path);
          journalDrop(userId.current, known);
          if (cut.length) setInterrupted(cut.map((e) => e.name));
          if (resave.length) {
            pendingSave.current.push(...resave.map(({ path, name, size, contentType }) => ({ path, name, size, contentType })));
            void flushSaves().then(() => reloadRef.current?.());
          }
        }
      }
      setBackings((prev) => {
        // Только что загруженные, но ещё не сохранённые (сбой записи) - не теряем до перезагрузки.
        const known = new Set(res.backings.map((b) => b.path));
        return [...res.backings, ...prev.filter((b) => !known.has(b.path) && b.url.startsWith("blob:"))];
      });
      setSelectedPaths((cur) => {
        // По умолчанию выбрана «Последняя» (сервер отдаёт её первой), пока клиент сам ничего не менял.
        if (!touched.current && cur.length === 0 && res.backings[0]) return [res.backings[0].path];
        return cur;
      });
    } catch (e) {
      console.error("user backings load failed", e);
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [load, flushSaves]);
  reloadRef.current = reload;

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  // Пока файл грузится или запись не подтверждена, уход со страницы спрашиваем (где браузер умеет).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (inFlight.current > 0 || pendingSave.current.length > 0 || saving.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => () => {
    if (flushTimer.current) clearTimeout(flushTimer.current);
  }, []);

  const upload = useCallback(
    async (original: File, onProgress: (percent: number) => void, opts?: { folder?: "funnel" }) => {
      if (!userId.current) {
        const { data: session } = await supabase.auth.getSession();
        userId.current = session.session?.user.id ?? null;
      }
      if (!userId.current) throw new Error("No session");
      // Длиннее 15 секунд режем на куски; этот вызов грузит первый кусок, остальные ставит экран загрузки.
      const prepared = await prepareBackingFile(original);
      const file = prepared.file;
      const contentType = videoContentType(file) ?? "video/mp4";
      const path =
        opts?.folder === "funnel"
          ? funnelBackingPath(userId.current, crypto.randomUUID(), file.name)
          : `${userId.current}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      inFlight.current += 1;
      setUploading((n) => n + 1);
      const item = { path, name: file.name.slice(0, 255), size: file.size, contentType };
      journalSet(userId.current, item, "uploading");
      // Первый кадр - из исходного файла, пока идёт загрузка: превью есть сразу и на сервере.
      const poster = captureVideoPoster(original).catch(() => null);
      pendingPosters.current.set(path, poster);
      try {
        await createVideoUpload({
          bucket: REACH_SOURCE_BUCKET,
          path,
          file,
          contentType,
          onProgress: (loadedBytes, total) => onProgress(uploadPercent(loadedBytes, total)),
        }).start();
        const saved = item;
        journalSet(userId.current!, item, "saving");
        // Список не перечитываем: добавляем локально, запись в базу - пачкой.
        pendingSave.current.push(saved);
        if (inFlight.current <= 1) {
          if (flushTimer.current) {
            clearTimeout(flushTimer.current);
            flushTimer.current = null;
          }
          void flushSaves();
        } else {
          scheduleFlush();
        }
        const next: ReachBacking = { ...saved, url: URL.createObjectURL(file), lastUsedAt: null };
        setBackings((prev) => [next, ...prev.filter((b) => b.path !== next.path)]);
        void poster.then((posterUrl) => {
          if (posterUrl) setBackings((prev) => prev.map((b) => (b.path === path && !b.posterUrl ? { ...b, posterUrl } : b)));
        });
        touched.current = true;
        setSelectedPaths((cur) => [...cur.filter((p) => p !== next.path), next.path]);
        return { ...next, durationSec: prepared.durationSec };
      } catch (e) {
        pendingPosters.current.delete(path);
        if (userId.current) journalDrop(userId.current, [path]);
        throw e;
      } finally {
        inFlight.current = Math.max(0, inFlight.current - 1);
        setUploading((n) => Math.max(0, n - 1));
        if (inFlight.current === 0 && pendingSave.current.length) {
          if (flushTimer.current) {
            clearTimeout(flushTimer.current);
            flushTimer.current = null;
          }
          void flushSaves();
        }
      }
    },
    [flushSaves, scheduleFlush],
  );

  const remove = useCallback(
    async (path: string) => {
      const res = await drop({ data: { path } });
      if (!res.ok) return { ok: false, error: res.error };
      const rest = backingsRef.current.filter((b) => b.path !== path);
      setBackings(rest);
      setSelectedPaths((cur) => cur.filter((p) => p !== path));
      return { ok: true };
    },
    [drop],
  );

  const markUsed = useCallback((path: string) => {
    const usedAt = new Date().toISOString();
    setBackings((prev) => {
      const used = prev.find((b) => b.path === path);
      return used ? [{ ...used, lastUsedAt: usedAt }, ...prev.filter((b) => b.path !== path)] : prev;
    });
  }, []);

  const toggle = useCallback((path: string) => {
    touched.current = true;
    setSelectedPaths((cur) => (cur.includes(path) ? cur.filter((p) => p !== path) : [...cur, path]));
  }, []);

  const byPath = new Map(backings.map((b) => [b.path, b]));
  const effectivePaths = useAllBackings ? backings.map((b) => b.path) : selectedPaths;
  const selected = effectivePaths.map((p) => byPath.get(p)).filter((b): b is ReachBacking => Boolean(b));
  const primary = selected[0] ?? backings.find((b) => b.path === lastUsedBackingPath(backings)) ?? backings[0] ?? null;
  const dismissInterrupted = useCallback(() => setInterrupted([]), []);
  return {
    loaded,
    failed,
    library,
    backings,
    selectedPaths: useAllBackings ? backings.map((b) => b.path) : selectedPaths,
    selected,
    useAllBackings,
    setUseAllBackings,
    primary,
    toggle: useAllBackings ? () => undefined : toggle,
    reload,
    upload,
    remove,
    markUsed,
    lastAutopilot,
    interrupted,
    dismissInterrupted,
    uploading,
  };
}

type ViewProps = {
  backings: ReachBacking[];
  selectedPaths: readonly string[];
  canDelete: boolean;
  loading?: boolean | undefined;
  failed?: boolean | undefined;
  onRetry?: (() => void) | undefined;
  onToggle: (path: string) => void;
  onUpload: (file: File, onProgress: (percent: number) => void) => Promise<unknown>;
  onDelete?: ((path: string) => Promise<{ ok: boolean; error?: string }>) | undefined;
  className?: string | undefined;
  /** На экране готовой сборки: «Загрузить ещё» запускает новую сборку из галереи, а не просто кладёт файл в библиотеку. */
  onUploadMore?: (() => void) | undefined;
  autopilot?: (AutopilotPanelState & { onOpen: () => void }) | undefined;
  hideUpload?: boolean | undefined;
  wizard?: boolean | undefined;
  /** Тумблер «Сделать со всеми подложками» включён: все подложки отмечены, ручной выбор закрыт. */
  useAll?: boolean | undefined;
  /** Сколько ещё подложек можно сохранить. Нет числа - без лимита. */
  remainingParts?: number | undefined;
};

type LocalUpload = {
  id: string;
  file: File;
  name: string;
  previewUrl: string;
  posterUrl: string | null;
  percent: number;
  status: "queued" | "uploading" | "error";
};

/**
 * Общий компактный блок «Ваши подложки» над вкладками «Студии»: загрузка, обложки
 * сохранённых подложек (тап - просмотр в окне), выбор, удаление с подтверждением
 * и примеры подложек. Подложки подходят и к роликам из галереи, и к охватным.
 * Если подложка уже есть, блок свёрнут в одну строку, чтобы не занимать экран.
 */
export function SharedBackingsView({
  backings,
  selectedPaths,
  canDelete,
  loading = false,
  failed = false,
  onRetry,
  onToggle,
  onUpload,
  onDelete,
  className,
  onUploadMore,
  autopilot,
  hideUpload = false,
  useAll = false,
  wizard = false,
  remainingParts,
}: ViewProps) {
  const t = useT();
  const { lang } = useLang();
  const w = (ru: string, en: string) => lang === "en" ? en : ru;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [watching, setWatching] = useState<ReachBacking | { name: string; url: string; path?: string } | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const uploadsRef = useRef<LocalUpload[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const picking = useRef(false);
  const [pickerEpoch, setPickerEpoch] = useState(0);
  const inputId = useId();
  const listId = useId();
  const lastUsedPath = lastUsedBackingPath(backings);
  const allowDelete = canDelete && Boolean(onDelete);
  const empty = !loading && !failed && backings.length === 0 && uploads.length === 0;
  const busy = uploads.some((u) => u.status === "queued" || u.status === "uploading");
  const waiting = loading && backings.length === 0 && !failed && uploads.length === 0;
  const uploadFailed = uploads.some((u) => u.status === "error");
  // Ошибки загрузки не прячем в свёрнутую строку: блок остаётся открытым с «Повторить».
  const collapsed = !failed && backings.length > 0 && !opened && !busy && !uploadFailed && !error && !notice;
  const thumb = summaryBacking(backings, selectedPaths, lastUsedPath);

  const setUploadList = (next: LocalUpload[] | ((prev: LocalUpload[]) => LocalUpload[])) => {
    const resolved = typeof next === "function" ? next(uploadsRef.current) : next;
    uploadsRef.current = resolved;
    setUploads(resolved);
  };

  const patchUpload = (id: string, patch: Partial<LocalUpload>) => {
    setUploadList((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const kickUploads = useCallback(() => {
    const ids = nextUploadsToStart(uploadsRef.current, BACKING_UPLOAD_CONCURRENCY);
    for (const id of ids) {
      const item = uploadsRef.current.find((u) => u.id === id);
      if (!item) continue;
      patchUpload(id, { status: "uploading", percent: 0 });
      void onUpload(item.file, (percent) => patchUpload(id, { percent }))
        .then((res) => {
          // Короче 6 секунд - только мягкое предупреждение, загрузку не блокируем.
          if (isShortBacking((res as { durationSec?: number | null } | undefined)?.durationSec)) setNotice(t.backings.short);
          setUploadList((prev) => {
            const gone = prev.find((u) => u.id === id);
            if (gone) URL.revokeObjectURL(gone.previewUrl);
            return prev.filter((u) => u.id !== id);
          });
        })
        .catch(() => {
          patchUpload(id, { status: "error" });
          setError(t.backings.uploadError);
        })
        .finally(() => kickUploads());
    }
  }, [onUpload, t.backings.uploadError, t.backings.short]);

  useEffect(() => () => {
    uploadsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  }, []);

  const addFiles = (list: FileList | File[] | null) => {
    if (!list || list.length === 0) return;
    const split = partitionVideoFiles(Array.from(list));
    let videos = split.videos;
    const messages: string[] = [];
    if (split.rejected.length && !videos.length) {
      setError(t.backings.videoOnly);
      return;
    }
    if (split.rejected.length) messages.push(t.backings.someSkipped(split.rejected.length));
    if (videos.length > BACKING_UPLOAD_MAX) {
      videos = videos.slice(0, BACKING_UPLOAD_MAX);
      messages.push(t.backings.tooMany(BACKING_UPLOAD_MAX));
    }
    setError(messages.join(" ") || null);
    if (!videos.length) return;
    if (backings.length > 0) setOpened(true);
    void validateAndQueue(videos, messages);
  };

  const validateAndQueue = async (candidates: File[], messages: string[]) => {
    // Битый файл (не читается как видео) не загружаем и не сохраняем подложкой.
    const checks = await Promise.all(candidates.map((file) => isReadableVideo(file, probeVideoMetadata)));
    const videos = candidates.filter((_, i) => checks[i]);
    const broken = candidates.filter((_, i) => !checks[i]);
    if (broken.length) {
      setError([...messages, t.backings.broken(broken.map((f) => f.name).join(", "))].join(" "));
    }
    if (!videos.length) return;
    const expanded: File[] = [];
    for (const file of videos) {
      setNotice(splitProgressText({ current: 0, total: 1, kept: 0, skipped: 0 }, lang === "en" ? "en" : "ru"));
      const split = await splitBackingFile(file, remainingParts == null ? {} : { maxParts: remainingParts });
      if (split.split) {
        setNotice(
          splitProgressText(
            { current: split.kept, total: split.planned, kept: split.kept, skipped: split.skipped },
            lang === "en" ? "en" : "ru",
          ) + " " + splitResultText(split, lang === "en" ? "en" : "ru"),
        );
      } else {
        setNotice(null);
      }
      expanded.push(...split.files);
    }
    if (!expanded.length) {
      setError(lang === "en" ? "No free backgrounds left." : "Бесплатные подложки закончились.");
      return;
    }
    const incoming: LocalUpload[] = expanded.map((file) => ({
      id: crypto.randomUUID(),
      file,
      name: file.name,
      previewUrl: URL.createObjectURL(file),
      posterUrl: null,
      percent: 0,
      status: "queued",
    }));
    setUploadList((prev) => [...prev, ...incoming]);
    for (const item of incoming) {
      void captureVideoPoster(item.file).then((poster) => {
        if (poster) patchUpload(item.id, { posterUrl: poster });
      });
    }
    queueMicrotask(() => kickUploads());
  };

  const releasePicker = (remount: boolean) => {
    picking.current = false;
    resetFileInput(fileInput.current);
    setDragging(false);
    restoreOrphanUiLocks();
    if (remount) setPickerEpoch((n) => n + 1);
  };

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    // FileList «живой»: в Chrome после value = "" он пустеет, поэтому сначала копируем файлы.
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    picking.current = false;
    restoreOrphanUiLocks();
    if (!files.length) {
      // Отмена без выбора: часть браузеров шлёт пустой change, поле нужно пересоздать.
      releasePicker(true);
      return;
    }
    addFiles(files);
  };

  const markPicking = () => {
    picking.current = true;
    setWatching(null);
    restoreOrphanUiLocks();
  };

  useEffect(() => {
    const input = fileInput.current;
    if (!input) return;
    return bindFilePickerCancel(input, () => releasePicker(true));
  }, [pickerEpoch, inputId]);

  useEffect(() => {
    const onReturn = () => {
      if (!picking.current) {
        restoreOrphanUiLocks();
        return;
      }
      window.setTimeout(() => {
        if (!picking.current) return;
        const input = fileInput.current;
        // Файл с телефона может прийти позже фокуса: не сбрасываем поле, пока ждём change.
        if (input?.files?.length) return;
        picking.current = false;
        if (input && document.activeElement === input) input.blur();
        restoreOrphanUiLocks();
      }, 800);
    };
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, []);

  useEffect(() => {
    if (watching !== null) return;
    restoreOrphanUiLocks();
  }, [watching]);

  // Кнопка выбора - это <label htmlFor> у видимого только для скринридеров поля:
  // так системное окно открывается и в Chrome, и в Safari на iPhone без click() из кода.
  const onPickerKey = (e: KeyboardEvent<HTMLLabelElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    markPicking();
    fileInput.current?.click();
  };

  const dismissUpload = (id: string) => {
    setUploadList((prev) => {
      const gone = prev.find((u) => u.id === id);
      if (gone) URL.revokeObjectURL(gone.previewUrl);
      const rest = prev.filter((u) => u.id !== id);
      if (!rest.some((u) => u.status === "error")) setError(null);
      return rest;
    });
  };

  const onDragOver = (e: DragEvent) => {
    if (![...e.dataTransfer.types].includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragging(true);
  };

  const onDragLeave = (e: DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDragging(false);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const removeBacking = async (path: string) => {
    if (!onDelete) return;
    setError(null);
    setDeleting(path);
    try {
      const res = await onDelete(path);
      if (!res.ok) setError(res.error ? t.serverError(res.error) : t.backings.deleteError);
    } catch {
      setError(t.backings.deleteError);
    } finally {
      setDeleting(null);
      setConfirmDelete(null);
    }
  };

  const retryUpload = (id: string) => {
    setError(null);
    patchUpload(id, { status: "queued", percent: 0 });
    queueMicrotask(() => kickUploads());
  };

  const watchingOn = watching && "path" in watching && watching.path ? selectedPaths.includes(watching.path) : false;
  const fileInputEl = (
    <input
      key={pickerEpoch}
      ref={fileInput}
      id={inputId}
      type="file"
      tabIndex={-1}
      accept="video/*,.mov,.mp4"
      multiple
      className="sr-only"
      data-testid="backing-file-input"
      onChange={pickFile}
      onClick={markPicking}
    />
  );

  const previewDialog = (
    <Dialog open={watching !== null} onOpenChange={(open) => !open && setWatching(null)}>
      <DialogContent className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10" aria-describedby={undefined}>
        <DialogTitle className="truncate px-1 text-sm font-semibold">
          {t.backings.previewTitle}{watching ? `: ${watching.name}` : ""}
        </DialogTitle>
        <div className="aspect-[9/16] max-h-[64vh] w-full overflow-hidden rounded-md bg-black">
          {watching && (
            <ReadyReelPreview
              src={watching.url}
              poster={("posterUrl" in watching && watching.posterUrl) || undefined}
              autoPlay
              className="object-contain"
            />
          )}
        </div>
        {watching && "path" in watching && watching.path && (
          <Button
            variant={watchingOn ? "outline" : "hero"}
            size="xl"
            className={cabinetCtaClass}
            onClick={() => {
              onToggle(watching.path!);
              setWatching(null);
            }}
          >
            {watchingOn ? t.backings.unpick : (
              <>
                <Check aria-hidden="true" /> {t.backings.use}
              </>
            )}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );

  if (!wizard && (waiting || collapsed)) {
    return (
      <section
        aria-label={t.backings.title}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          "mb-6 w-full min-w-0 max-w-[900px] rounded-xl border bg-card px-3 py-2 sm:px-4",
          dragging ? "border-foreground" : "border-border",
          className,
        )}
      >
        <div className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-x-1.5">
          {waiting ? (
            <div className="flex min-w-0 items-center gap-1.5">
              <LoaderCircle className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-[13px] font-semibold leading-tight">{t.backings.title}</p>
            </div>
          ) : (
            <>
              <button
                type="button"
                aria-expanded={false}
                aria-controls={listId}
                aria-label={t.backings.show}
                onClick={() => setOpened(true)}
                className="flex min-w-0 w-full flex-1 items-center gap-1.5 rounded-md py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {thumb ? <SummaryThumb backing={thumb} /> : null}
                <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight">
                  {useAll ? t.backings.allInUse(backings.length) : t.backings.countLine(backings.length)}
                </span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
              {!hideUpload && (onUploadMore ? (
                <button
                  type="button"
                  onClick={onUploadMore}
                  className={`${cabinetPrimaryPillClass} self-start max-sm:ml-[2.625rem] sm:self-auto`}
                >
                  {t.backings.uploadMore}
                </button>
              ) : (
                <label
                  htmlFor={inputId}
                  role="button"
                  tabIndex={0}
                  onKeyDown={onPickerKey}
                  onPointerDown={markPicking}
                  className={`${cabinetPrimaryPillClass} self-start max-sm:ml-[2.625rem] sm:self-auto`}
                >
                  {t.backings.uploadMore}
                </label>
              ))}
            </>
          )}
        </div>
        {autopilot && (
          <AutopilotStatusIndicator className="mt-2" state={autopilot} onOpen={autopilot.onOpen} />
        )}
        {fileInputEl}
        {previewDialog}
      </section>
    );
  }

  return (
    <section
      aria-label={t.backings.title}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        wizard ? "w-full min-w-0" : "mb-6 w-full min-w-0 max-w-[900px] rounded-xl border bg-card p-3 sm:p-4",
        dragging ? "border-foreground" : "border-border",
        className,
      )}
    >
      {wizard ? (
        <>
          <label htmlFor={inputId} role="button" tabIndex={0} onKeyDown={onPickerKey} onPointerDown={markPicking}
            data-testid="native-backing-upload"
            className={cn("flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed bg-background p-4 text-center",
              dragging ? "border-foreground" : "border-input")}>
            <span className="grid size-11 place-items-center rounded-xl bg-muted"><Upload className="size-5" aria-hidden="true" /></span>
            <strong className="text-sm">{w("Подложки для видео", "Backing clips")}</strong>
            <span className="text-xs text-muted-foreground">{w("Видео сохраняются в твоей библиотеке подложек.", "Clips are saved to your backing library.")}</span>
            <span className="mt-1 rounded-xl border px-4 py-2 text-sm font-semibold">
              {backings.length ? w("Добавить ещё", "Add more") : w("Выбрать видео", "Choose videos")}
            </span>
          </label>
          {(backings.length > 0 || uploads.length > 0) && (
            <div className="mt-4 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{w("Твои подложки", "Your backing clips")}</h3>
              <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium" aria-live="polite">
                {w(`Выбрано: ${selectedPaths.length} из ${backings.length}`, `Selected: ${selectedPaths.length} of ${backings.length}`)}
              </span>
            </div>
          )}
        </>
      ) : <>
      <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-x-3 sm:gap-y-1">
        {backings.length > 0 ? (
          <button
            type="button"
            aria-expanded={true}
            aria-controls={listId}
            aria-label={t.backings.hide}
            onClick={() => {
              setOpened(false);
              setNotice(null);
              if (!uploadFailed) setError(null);
            }}
            className="flex min-w-0 w-full items-center gap-1.5 rounded-md py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-1"
          >
            {thumb ? <SummaryThumb backing={thumb} /> : null}
            <h2 className="min-w-0 flex-1 text-[17px] font-semibold leading-tight">
              {useAll ? t.backings.allInUse(backings.length) : t.backings.countLine(backings.length)}
            </h2>
            <ChevronUp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        ) : (
          <h2 className="text-[17px] font-semibold">{t.backings.title}</h2>
        )}
        <div className="flex min-w-0 items-center justify-between gap-2 pl-[2.625rem] sm:pl-0">
          {backings.length > 0 && (
            <span className="text-[11px] leading-none text-muted-foreground sm:text-xs" aria-live="polite">
              {useAll ? t.backings.allSelected : t.backings.selectedCount(selectedPaths.length)}
            </span>
          )}
          {onUploadMore && (
            <button
              type="button"
              onClick={onUploadMore}
              className={cabinetPrimaryPillClass}
            >
              {t.backings.uploadMore}
            </button>
          )}
        </div>
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{t.backings.hint}</p>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{t.backings.dropHint}</p>
      </>}
      {autopilot && (
        <AutopilotStatusIndicator className="mt-3 border-t border-border pt-3" state={autopilot} onOpen={autopilot.onOpen} />
      )}
      {failed && backings.length === 0 && uploads.length === 0 ? (
        <div className="mt-3" role="alert">
          <p className="text-sm">{t.backings.loadError}</p>
          {onRetry && (
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>{t.backings.retry}</Button>
          )}
        </div>
      ) : (
        <div id={listId} className="-mx-3 mt-3 flex snap-x scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:scroll-px-4 sm:px-4">
          {!wizard && <label
            htmlFor={inputId}
            role="button"
            tabIndex={0}
            onKeyDown={onPickerKey}
            onPointerDown={markPicking}
            className={cn(
              "flex aspect-[9/16] w-[88px] shrink-0 cursor-pointer snap-start flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed bg-background p-1.5 text-center text-[11px] font-semibold leading-tight sm:w-[100px]",
              dragging ? "border-foreground" : "border-input",
            )}
          >
            <Upload className="size-5 text-foreground" aria-hidden="true" />
            {t.backings.uploadNew}
          </label>}
          {uploads.map((item) => (
            <div key={item.id} className="relative w-[88px] shrink-0 snap-start sm:w-[100px]">
              <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg border-2 border-dashed border-input bg-stage">
                {item.posterUrl ? (
                  <img src={item.posterUrl} alt="" className="size-full object-cover" />
                ) : (
                  <BackingThumb backing={{ url: item.previewUrl }} save={false} className="pointer-events-none" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-end gap-1 bg-black/45 p-1.5 text-center">
                  {item.status === "error" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => retryUpload(item.id)}
                        className="flex h-8 w-full items-center justify-center rounded-full bg-white px-1 text-[11px] font-semibold text-foreground"
                      >
                        {t.backings.uploadRetry}
                      </button>
                    </>
                  ) : (
                    <>
                      <LoaderCircle className="size-4 animate-spin text-white" aria-hidden="true" />
                      <span className="text-[11px] font-semibold text-white" role="status">
                        {t.backings.uploading(item.percent)}
                      </span>
                    </>
                  )}
                </div>
              </div>
              {item.status === "error" && (
                <button
                  type="button"
                  aria-label={t.backings.dismissUpload(item.name)}
                  onClick={() => dismissUpload(item.id)}
                  className="absolute right-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ))}
          {loading && backings.length === 0 && uploads.length === 0 && (
            <div className="flex aspect-[9/16] w-[88px] shrink-0 items-center justify-center rounded-lg bg-stage sm:w-[100px]" role="status">
              <LoaderCircle className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          )}
          {backings.map((b) => {
            const on = selectedPaths.includes(b.path);
            const asking = confirmDelete === b.path;
            return (
              <div key={b.path} className="relative w-[88px] shrink-0 snap-start sm:w-[100px]">
                <button
                  type="button"
                  aria-label={t.backings.open(b.name)}
                  onClick={() => setWatching(b)}
                  className={cn(
                    "group relative block aspect-[9/16] w-full overflow-hidden rounded-lg border-2 bg-stage",
                    on ? "border-foreground" : "border-transparent hover:border-input",
                  )}
                >
                  <BackingThumb key={b.url} backing={b} className="pointer-events-none" />
                  <span
                    className="pointer-events-none absolute inset-0 m-auto flex size-9 items-center justify-center rounded-full bg-black/55 text-white transition group-hover:bg-black/70"
                    aria-hidden="true"
                  >
                    <Play className="ml-0.5 size-4 fill-current" />
                  </span>
                  {b.path === lastUsedPath && (
                    <span className="pointer-events-none absolute inset-x-1 bottom-1 truncate rounded-full bg-black/60 px-1 py-0.5 text-center text-[10px] font-semibold text-white">
                      {t.backings.last}
                    </span>
                  )}
                </button>
                {!asking && (
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-disabled={useAll || undefined}
                    aria-label={useAll ? t.backings.pickLocked(b.name) : t.backings.pick(b.name)}
                    onClick={() => {
                      if (!useAll) onToggle(b.path);
                    }}
                    className={cn(
                      "absolute right-1 top-1 flex size-7 items-center justify-center rounded-full border-2",
                      on ? "border-foreground bg-foreground text-background" : "border-white/80 bg-black/45 text-transparent hover:bg-black/60",
                      useAll && "cursor-default opacity-70",
                    )}
                  >
                    <Check className="size-4" aria-hidden="true" />
                  </button>
                )}
                {wizard && <p className="mt-1 truncate text-[11px] text-muted-foreground" title={b.name}>{b.name}</p>}
              {allowDelete && !asking && (
                  <button
                    type="button"
                    aria-label={t.backings.deleteLabel(b.name)}
                    disabled={deleting !== null}
                    onClick={() => setConfirmDelete(b.path)}
                    className="absolute left-1 top-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                )}
                {allowDelete && asking && (
                  <div
                    role="group"
                    aria-label={t.backings.deleteAsk}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-lg bg-black/75 p-1.5 text-center text-[11px] font-semibold leading-tight text-white"
                  >
                    <span>{t.backings.deleteAsk}</span>
                    <button
                      type="button"
                      disabled={deleting !== null}
                      onClick={() => void removeBacking(b.path)}
                      className="flex h-8 w-full items-center justify-center gap-1 rounded-full bg-destructive px-1 text-destructive-foreground disabled:opacity-60"
                    >
                      {deleting === b.path && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                      {t.backings.deleteYes}
                    </button>
                    <button
                      type="button"
                      disabled={deleting !== null}
                      onClick={() => setConfirmDelete(null)}
                      className="h-8 w-full rounded-full bg-white/15 px-1 disabled:opacity-60"
                    >
                      {t.backings.deleteNo}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
      {notice && <p className="mt-2 text-sm text-muted-foreground" role="status">{notice}</p>}
      {empty && !wizard && (
        <div className="mt-3 min-w-0" data-testid="backings-empty-cta">
          <p className="text-[15px] font-semibold leading-snug">{t.backings.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.backings.none}</p>
          <label
            htmlFor={inputId}
            role="button"
            tabIndex={0}
            onKeyDown={onPickerKey}
            onPointerDown={markPicking}
            data-testid="backings-empty-add"
            className="mt-3 inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 py-2 text-center text-[15px] font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
          >
            <Upload className="size-4 shrink-0" aria-hidden="true" />
            {t.backings.emptyAdd}
          </label>
        </div>
      )}

      {/* Примеры подложек живут в этом блоке: без своих подложек - сразу, иначе по кнопке. */}
      {empty || examplesOpen ? (
        <BackingExamples className="mt-4" />
      ) : backings.length > 0 ? (
        <button
          type="button"
          className="mt-2 inline-flex min-h-9 items-center gap-1 text-left text-sm font-semibold text-foreground underline-offset-4 hover:underline"
          aria-expanded={false}
          onClick={() => setExamplesOpen(true)}
        >
          {t.backings.showExamples}
        </button>
      ) : null}

      {fileInputEl}
      {previewDialog}
    </section>
  );
}

/** Контейнер для кабинета: данные из useBackingLibrary. */
export function SharedBackings({
  store,
  className,
  onUploadMore,
  autopilot,
  hideUpload = false,
  wizard = false,
  remainingParts,
}: {
  store: BackingLibrary;
  className?: string | undefined;
  onUploadMore?: (() => void) | undefined;
  autopilot?: (AutopilotPanelState & { onOpen: () => void }) | undefined;
  hideUpload?: boolean | undefined;
  wizard?: boolean | undefined;
  remainingParts?: number | undefined;
}) {
  const t = useT();
  const view = (
    <SharedBackingsView
      backings={store.backings}
      selectedPaths={store.selectedPaths}
      canDelete={store.library}
      loading={!store.loaded}
      failed={store.failed}
      onRetry={() => void store.reload()}
      onToggle={store.toggle}
      onUpload={store.upload}
      onDelete={store.remove}
      className={className}
      onUploadMore={onUploadMore}
      autopilot={autopilot}
      hideUpload={hideUpload}
      wizard={wizard}
      remainingParts={remainingParts}
      useAll={store.useAllBackings}
    />
  );
  if (!store.interrupted.length) return view;
  return (
    <>
      <div
        role="alert"
        data-testid="backings-interrupted"
        className="mb-2 flex min-w-0 items-start gap-2 rounded-lg border border-border bg-card p-3 text-sm"
      >
        <span className="min-w-0 flex-1 break-words">{t.backings.interrupted(store.interrupted.join(", "))}</span>
        <button
          type="button"
          onClick={store.dismissInterrupted}
          aria-label={t.backings.interruptedDismiss}
          className="shrink-0 text-muted-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {view}
    </>
  );
}
