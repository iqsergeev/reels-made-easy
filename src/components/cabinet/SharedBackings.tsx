import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, Play, Trash2, Upload } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/cabinet-i18n";
import { createVideoUpload } from "@/lib/resumable-upload";
import { uploadPercent, videoContentType } from "@/lib/upload-queue";
import { REACH_SOURCE_BUCKET, safeFileName } from "@/lib/reach-section";
import {
  deleteReachBacking,
  getUserBackings,
  saveReachBacking,
  type ReachBacking,
} from "@/lib/reach-section.functions";
import { BackingExamples } from "./BackingExamples";
import { ReadyReelPreview } from "./ReadyReelPreview";

/** «Последняя» - подложка, которая позже всех ушла в ролик. */
export function lastUsedBackingPath(backings: readonly ReachBacking[]): string | undefined {
  return backings.reduce<ReachBacking | null>(
    (best, b) => (b.lastUsedAt && (!best?.lastUsedAt || b.lastUsedAt > best.lastUsedAt) ? b : best),
    null,
  )?.path;
}

export type BackingLibrary = {
  loaded: boolean;
  failed: boolean;
  /** user_backings (0021) есть: подложки можно удалять. */
  library: boolean;
  backings: ReachBacking[];
  /** Выбранные подложки по порядку выбора: из них «Наложить хуки» собирает ролики из галереи. */
  selectedPaths: string[];
  selected: ReachBacking[];
  /** Главная подложка: первая выбранная или «Последняя» - по умолчанию для охватных. */
  primary: ReachBacking | null;
  toggle: (path: string) => void;
  reload: () => Promise<void>;
  upload: (file: File, onProgress: (percent: number) => void) => Promise<ReachBacking>;
  remove: (path: string) => Promise<{ ok: boolean; error?: string }>;
  /** Подложка ушла в ролик: она становится «Последней» и первой в списке. */
  markUsed: (path: string) => void;
};

/**
 * Состояние общего блока «Ваши подложки». Живёт в кабинете над вкладками «Студии»,
 * поэтому выбор один и тот же для «Роликов из галереи» и охватных роликов.
 */
export function useBackingLibrary(enabled: boolean): BackingLibrary {
  const load = useServerFn(getUserBackings);
  const save = useServerFn(saveReachBacking);
  const drop = useServerFn(deleteReachBacking);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [library, setLibrary] = useState(false);
  const [backings, setBackings] = useState<ReachBacking[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const touched = useRef(false);
  const userId = useRef<string | null>(null);
  const backingsRef = useRef<ReachBacking[]>([]);
  backingsRef.current = backings;

  const reload = useCallback(async () => {
    try {
      setFailed(false);
      const res = await load();
      setLibrary(res.library);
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
  }, [load]);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  const upload = useCallback(
    async (file: File, onProgress: (percent: number) => void) => {
      if (!userId.current) {
        const { data: session } = await supabase.auth.getSession();
        userId.current = session.session?.user.id ?? null;
      }
      if (!userId.current) throw new Error("No session");
      const contentType = videoContentType(file) ?? "video/mp4";
      const path = `${userId.current}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
      await createVideoUpload({
        bucket: REACH_SOURCE_BUCKET,
        path,
        file,
        contentType,
        onProgress: (loadedBytes, total) => onProgress(uploadPercent(loadedBytes, total)),
      }).start();
      const saved = { path, name: file.name.slice(0, 255), size: file.size, contentType };
      // Сохраняем в «Ваши подложки». Не вышло - подложка всё равно доступна сейчас
      // и сохранится при сборке ролика.
      try {
        const res = await save({ data: saved });
        if (!res.ok) console.error("save backing failed", res.error);
      } catch (e) {
        console.error("save backing failed", e);
      }
      const next: ReachBacking = { ...saved, url: URL.createObjectURL(file), lastUsedAt: null };
      setBackings((prev) => [next, ...prev.filter((b) => b.path !== next.path)]);
      touched.current = true;
      setSelectedPaths((cur) => [...cur.filter((p) => p !== next.path), next.path]);
      return next;
    },
    [save],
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
  const selected = selectedPaths.map((p) => byPath.get(p)).filter((b): b is ReachBacking => Boolean(b));
  const primary = selected[0] ?? backings.find((b) => b.path === lastUsedBackingPath(backings)) ?? backings[0] ?? null;
  return { loaded, failed, library, backings, selectedPaths, selected, primary, toggle, reload, upload, remove, markUsed };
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
};

/**
 * Общий компактный блок «Ваши подложки» над вкладками «Студии»: загрузка, обложки
 * сохранённых подложек (тап - просмотр в окне), выбор, удаление с подтверждением
 * и примеры подложек. Подложки подходят и к роликам из галереи, и к охватным.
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
}: ViewProps) {
  const t = useT();
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [watching, setWatching] = useState<ReachBacking | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const lastUsedPath = lastUsedBackingPath(backings);
  const allowDelete = canDelete && Boolean(onDelete);
  const empty = !loading && !failed && backings.length === 0;

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!videoContentType(file)) {
      setError(t.backings.videoOnly);
      return;
    }
    setError(null);
    setUploadPct(0);
    try {
      await onUpload(file, setUploadPct);
    } catch {
      setError(t.backings.uploadError);
    } finally {
      setUploadPct(null);
    }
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

  const watchingOn = watching ? selectedPaths.includes(watching.path) : false;

  return (
    <section
      aria-label={t.backings.title}
      className={cn("mb-6 w-full min-w-0 max-w-[900px] rounded-xl border border-border bg-card p-3 sm:p-4", className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[17px] font-semibold">{t.backings.title}</h2>
        {backings.length > 0 && (
          <span className="text-xs text-muted-foreground" aria-live="polite">{t.backings.selectedCount(selectedPaths.length)}</span>
        )}
      </div>
      <p className="mt-1 text-[13px] leading-snug text-muted-foreground">{t.backings.hint}</p>
      {failed && backings.length === 0 ? (
        <div className="mt-3" role="alert">
          <p className="text-sm">{t.backings.loadError}</p>
          {onRetry && (
            <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>{t.backings.retry}</Button>
          )}
        </div>
      ) : (
        <div className="-mx-3 mt-3 flex snap-x scroll-px-3 gap-2.5 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:scroll-px-4 sm:px-4">
          <label
            className={cn(
              "flex aspect-[9/16] w-[88px] shrink-0 cursor-pointer snap-start flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-input bg-background p-1.5 text-center text-[11px] font-semibold leading-tight sm:w-[100px]",
              uploadPct !== null && "pointer-events-none opacity-70",
            )}
          >
            {uploadPct !== null ? (
              <>
                <LoaderCircle className="size-5 animate-spin text-brand" aria-hidden="true" />
                <span role="status">{t.backings.uploading(uploadPct)}</span>
              </>
            ) : (
              <>
                <Upload className="size-5 text-brand" aria-hidden="true" />
                {t.backings.uploadNew}
              </>
            )}
            <input type="file" accept="video/*,.mov,.mp4" className="sr-only" onChange={(e) => void pickFile(e)} disabled={uploadPct !== null} />
          </label>
          {loading && backings.length === 0 && (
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
                    on ? "border-peach" : "border-transparent hover:border-input",
                  )}
                >
                  <ReadyReelPreview key={b.url} src={b.url} controls={false} className="pointer-events-none" />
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
                    aria-label={t.backings.pick(b.name)}
                    onClick={() => onToggle(b.path)}
                    className={cn(
                      "absolute right-1 top-1 flex size-7 items-center justify-center rounded-full border-2",
                      on ? "border-peach bg-peach text-peach-foreground" : "border-white/80 bg-black/45 text-transparent hover:bg-black/60",
                    )}
                  >
                    <Check className="size-4" aria-hidden="true" />
                  </button>
                )}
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
      {empty && <p className="mt-2 text-sm text-muted-foreground">{t.backings.none}</p>}

      {/* Примеры подложек живут в этом блоке: без своих подложек - сразу, иначе по кнопке. */}
      {empty || examplesOpen ? (
        <BackingExamples className="mt-4" />
      ) : (
        <button
          type="button"
          className="mt-2 inline-flex min-h-9 items-center gap-1 text-left text-sm font-semibold text-brand underline-offset-4 hover:underline"
          aria-expanded={false}
          onClick={() => setExamplesOpen(true)}
        >
          {t.backings.showExamples}
        </button>
      )}

      <Dialog open={watching !== null} onOpenChange={(open) => !open && setWatching(null)}>
        <DialogContent className="w-[min(92vw,380px)] max-w-none gap-3 p-3 pt-10" aria-describedby={undefined}>
          <DialogTitle className="truncate px-1 text-sm font-semibold">
            {t.backings.previewTitle}{watching ? `: ${watching.name}` : ""}
          </DialogTitle>
          <div className="aspect-[9/16] max-h-[64vh] w-full overflow-hidden rounded-md bg-black">
            {watching && <ReadyReelPreview src={watching.url} autoPlay className="object-contain" />}
          </div>
          {watching && (
            <Button
              variant={watchingOn ? "outline" : "hero"}
              size="xl"
              className={cabinetCtaClass}
              onClick={() => {
                onToggle(watching.path);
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
    </section>
  );
}

/** Контейнер для кабинета: данные из useBackingLibrary. */
export function SharedBackings({ store, className }: { store: BackingLibrary; className?: string | undefined }) {
  return (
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
    />
  );
}
