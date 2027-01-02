import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";

export function OverlayPreviewDialog({
  title,
  videoUrl,
  previewUrl,
  duration,
  onClose,
  onRefresh,
  onSelect,
  onDuration,
  children,
}: {
  title: string;
  videoUrl: string | null | undefined;
  previewUrl?: string | null | undefined;
  duration?: number | null | undefined;
  onClose: () => void;
  onRefresh?: (() => Promise<string | null>) | undefined;
  onSelect?: (() => void) | undefined;
  onDuration?: ((d: number) => void) | undefined;
  children?: ReactNode;
}) {
  const [source, setSource] = useState<string | null>(videoUrl ?? null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actual, setActual] = useState<number | null>(duration ?? null);
  const retried = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const refresh = async () => {
    if (!onRefresh) {
      setFailed(true);
      return;
    }
    setRefreshing(true);
    try {
      const next = await onRefresh();
      if (!alive.current) return;
      if (next) {
        setSource(next);
        setFailed(false);
      } else setFailed(true);
    } catch {
      if (alive.current) setFailed(true);
    } finally {
      if (alive.current) setRefreshing(false);
    }
  };

  useEffect(() => {
    if (!videoUrl && onRefresh && !retried.current) {
      retried.current = true;
      void refresh();
    }
    // Refresh only when the dialog opens without a link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const url = source ? resolveBrowserVideoUrl(source) : null;
  const poster = previewUrl ? resolveBrowserStorageUrl(previewUrl) : null;
  const image = Boolean(source && source.startsWith("data:image/"));

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        data-testid="overlay-preview-dialog"
        className="max-h-[94dvh] w-[min(calc(100vw-1.5rem),560px)] max-w-none gap-3 overflow-y-auto rounded-3xl border-border bg-card p-4 text-foreground sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 pr-8">
          <DialogTitle className="truncate text-[17px] font-semibold">Просмотр подложки</DialogTitle>
          <DialogDescription className="mt-1 truncate text-sm text-muted-foreground">
            {title}
            {actual ? " · " + String(Math.round(actual * 10) / 10) + " сек" : ""}
          </DialogDescription>
        </div>
        <div className="relative flex min-h-[240px] w-full items-center justify-center overflow-hidden rounded-2xl bg-black">
          {url && !failed && !image ? (
            <video
              key={url}
              src={url}
              poster={poster ?? undefined}
              controls
              playsInline
              autoPlay
              preload="metadata"
              data-testid="overlay-preview-video"
              className="max-h-[72dvh] w-full object-contain"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) {
                  setActual(d);
                  onDuration?.(d);
                }
              }}
              onError={() => {
                if (!retried.current && onRefresh) {
                  retried.current = true;
                  void refresh();
                } else setFailed(true);
              }}
            />
          ) : (
            <div className="flex flex-col items-center gap-3 p-5 text-center text-sm text-white">
              {poster ? <img src={poster} alt="" className="max-h-[40dvh] rounded-xl object-contain" /> : null}
              <p role="status">
                {refreshing ? "Загружаю видео..." : "Не получилось открыть видео. Проверь соединение и попробуй ещё раз."}
              </p>
              {!refreshing && onRefresh ? (
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="cursor-pointer rounded-full border border-white/30 bg-[var(--pill)] px-4 py-2 text-foreground"
                >
                  Повторить
                </button>
              ) : null}
            </div>
          )}
          {children}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {source ? (
            <a
              href={url ?? source}
              download={title}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center rounded-full border border-border px-4 text-sm text-foreground hover:bg-accent"
            >
              Открыть файл
            </a>
          ) : null}
          {onSelect ? (
            <button
              type="button"
              onClick={() => {
                onSelect();
                onClose();
              }}
              className="h-10 cursor-pointer rounded-full bg-foreground px-4 text-sm font-semibold text-background"
            >
              Выбрать
            </button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
