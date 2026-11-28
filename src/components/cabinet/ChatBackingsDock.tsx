import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, LoaderCircle, Paperclip, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { SOURCE_ACCEPT, sourceContentType } from "@/lib/upload-queue";
import type { BackingLibrary } from "./SharedBackings";
import { BackingThumb } from "./BackingThumb";

type UploadState = { name: string; percent: number } | null;

/**
 * Кнопка «Загрузить» слева от поля ввода чата (вместо шестерёнки) со счётчиком подложек.
 * Нет подложек - сразу открывает выбор файла. Есть - разворачивает под полем ленту
 * миниатюр (горизонтальная прокрутка, на компьютере - стрелки) с плиткой «Загрузить ещё».
 * Загрузка - та же, что в «Студии» (useBackingLibrary.upload: обрезка до 10 с, постер, база).
 * Нажатие на миниатюру выбирает подложку для следующего «Создать видео».
 */
export function useChatBackingsDock(store: BackingLibrary, chosen: string | null, onChoose: (path: string | null) => void) {
  const t = useT();
  const D = t.chatFlow.dock;
  const [open, setOpen] = useState(false);
  const [upload, setUpload] = useState<UploadState>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const count = store.backings.length;
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onPointer = (e: PointerEvent) => {
      // На компьютере клик снаружи сворачивает ленту. На телефоне панель занимает много места - только «Свернуть» и скрепка.
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (buttonRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);


  async function onFiles(files: File[]) {
    setResult(null);
    let done = 0;
    for (const file of files) {
      if (!sourceContentType(file)) {
        setResult({ ok: false, text: t.upload.errNotSupported });
        continue;
      }
      setUpload({ name: file.name, percent: 0 });
      try {
        const saved = await store.upload(file, (percent) => setUpload({ name: file.name, percent }));
        done += 1;
        onChoose(saved.path);
        strip.current?.scrollTo({ left: 0, behavior: "smooth" });
      } catch (e) {
        console.error("chat dock upload failed", e);
        setResult({ ok: false, text: t.chatFlow.uploadFailed });
      }
    }
    setUpload(null);
    if (done) {
      setOpen(true);
      setResult({ ok: true, text: D.uploaded(done) });
    }
  }

  const pick = () => input.current?.click();
  const scrollBy = (dx: number) => strip.current?.scrollBy({ left: dx, behavior: "smooth" });

  const button = (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={SOURCE_ACCEPT}
        className="hidden"
        data-testid="dock-input"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) void onFiles(files);
        }}
      />
      <div ref={buttonRef} className="contents">
      <button
        type="button"
        data-testid="dock-toggle"
        aria-label={open ? D.close : count ? D.toggleAria(count) : D.upload}
        aria-expanded={count ? open : undefined}
        aria-pressed={open || undefined}
        title={open ? D.close : D.upload}
        onClick={() => (count ? setOpen((o) => !o) : pick())}
        className={cn(
          "relative mb-0.5 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          open && "bg-foreground text-background hover:bg-foreground hover:text-background",
        )}
      >
        {upload ? <LoaderCircle className="size-5 animate-spin" aria-hidden="true" /> : open ? <X className="size-5" aria-hidden="true" /> : <Paperclip className="size-5" aria-hidden="true" />}
        {count > 0 && (
          <span
            data-testid="dock-count"
            className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-foreground px-1 text-center text-[10px] font-bold leading-[18px] text-background"
          >
            {count}
          </span>
        )}
      </button>
      </div>
    </>
  );

  const status = upload ? (
    <div className="mt-2 flex items-center gap-2 px-1 text-[13px] text-muted-foreground" role="status" data-testid="dock-progress">
      <span className="min-w-0 truncate">{D.uploading(upload.percent)}</span>
      <div className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-foreground transition-[width]" style={{ width: `${Math.max(4, upload.percent)}%` }} />
      </div>
    </div>
  ) : result ? (
    <p role={result.ok ? "status" : "alert"} className={cn("mt-2 px-1 text-[13px]", result.ok ? "text-muted-foreground" : "text-destructive")} data-testid="dock-result">
      {result.text}
    </p>
  ) : null;

  const panel =
    open && count > 0 ? (
      <div ref={panelRef} className="mt-2 rounded-2xl border border-border bg-card p-2" data-testid="dock-panel">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <p className="text-[13px] font-semibold">{D.title(count)}</p>
          <div className="flex items-center gap-1">
            <div className="hidden items-center gap-1 sm:flex">
            <button type="button" aria-label={D.prev} onClick={() => scrollBy(-260)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button type="button" aria-label={D.next} onClick={() => scrollBy(260)} className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
            </div>
            <button
              type="button"
              data-testid="dock-close"
              aria-label={D.close}
              title={D.close}
              onClick={close}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div ref={strip} className="flex snap-x gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]" role="group" aria-label={D.title(count)}>
          <button
            type="button"
            onClick={pick}
            disabled={Boolean(upload)}
            data-testid="dock-upload-more"
            className="flex aspect-[9/16] w-[64px] shrink-0 snap-start cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-[11px] font-medium leading-tight text-muted-foreground transition-colors hover:border-foreground hover:text-foreground disabled:opacity-60"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span className="px-1 text-center">{D.more}</span>
          </button>
          {store.backings.map((bk) => {
            const active = chosen === bk.path;
            return (
              <button
                key={bk.path}
                type="button"
                aria-pressed={active}
                aria-label={t.chatFlow.backingAria(bk.name)}
                onClick={() => onChoose(active ? null : bk.path)}
                data-testid="dock-thumb"
                className={cn(
                  "relative aspect-[9/16] w-[64px] shrink-0 snap-start cursor-pointer overflow-hidden rounded-xl border bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-foreground ring-2 ring-foreground" : "border-border hover:border-foreground",
                )}
              >
                <BackingThumb backing={bk} className="size-full object-cover" />
                {active && (
                  <span className="absolute right-1 top-1 inline-flex size-5 items-center justify-center rounded-full bg-foreground text-background">
                    <Check className="size-3" aria-hidden="true" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-1 px-1 text-[12px] text-muted-foreground">{chosen ? D.chosen : D.hint}</p>
      </div>
    ) : null;

  return {
    button,
    /** Открыть выбор файлов (кнопка «Загрузить подложки» в экспресс-распаковке). */
    pick,
    below:
      panel || status ? (
        <div data-testid="dock-area">
          {panel}
          {status}
        </div>
      ) : null,
  };
}
