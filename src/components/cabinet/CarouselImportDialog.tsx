import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Images, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { importReadyCarousel } from "@/lib/carousel-import.functions";
import {
  IMPORT_SLIDES_MAX,
  IMPORT_SLIDES_MIN,
  IMPORT_SLIDE_MAX_BYTES,
} from "@/lib/carousel-import-view";

type Slide = { key: string; file: File; url: string };

const COPY = {
  ru: {
    button: "Загрузить карусель",
    title: "Загрузить готовую карусель",
    hint: "Выбери от 2 до 20 слайдов JPG или PNG. Порядок, пропорции и качество сохранятся, кредиты не списываются.",
    pick: "Выбрать слайды",
    add: "Добавить слайды",
    order: "Порядок слайдов можно поменять стрелками.",
    name: "Название (необязательно)",
    caption: "Описание публикации (необязательно)",
    save: "Сохранить в «Мой контент»",
    saving: "Сохраняю...",
    cancel: "Отмена",
    close: "Закрыть",
    remove: "Убрать слайд",
    left: "Сдвинуть влево",
    right: "Сдвинуть вправо",
    tooFew: "Добавь хотя бы 2 слайда.",
    tooMany: "В карусели может быть не больше 20 слайдов.",
    badType: "Подойдут только JPG и PNG.",
    tooBig: "Каждый слайд должен быть не больше 20 МБ.",
    saved: "Карусель сохранена в «Мой контент»",
    dup: "Такая карусель уже есть в «Моём контенте»",
    failed: "Не получилось загрузить карусель. Попробуй ещё раз.",
    count: (n: number) => `Слайдов: ${n}`,
  },
  en: {
    button: "Upload carousel",
    title: "Upload a ready carousel",
    hint: "Pick 2 to 20 JPG or PNG slides. Order, aspect ratio and quality stay the same, no credits are charged.",
    pick: "Choose slides",
    add: "Add slides",
    order: "Use the arrows to change the slide order.",
    name: "Title (optional)",
    caption: "Post caption (optional)",
    save: "Save to My content",
    saving: "Saving...",
    cancel: "Cancel",
    close: "Close",
    remove: "Remove slide",
    left: "Move left",
    right: "Move right",
    tooFew: "Add at least 2 slides.",
    tooMany: "A carousel can have at most 20 slides.",
    badType: "Only JPG and PNG are supported.",
    tooBig: "Each slide must be 20 MB or smaller.",
    saved: "Carousel saved to My content",
    dup: "This carousel is already in My content",
    failed: "Could not upload the carousel. Try again.",
    count: (n: number) => `Slides: ${n}`,
  },
} as const;

export function carouselImportButtonLabel(locale: string): string {
  return COPY[locale.startsWith("en") ? "en" : "ru"].button;
}

export function CarouselImportDialog({
  open,
  locale,
  onClose,
  onImported,
  forMediaplan = false,
}: {
  open: boolean;
  locale: string;
  onClose: () => void;
  onImported: (carouselId: string) => void;
  forMediaplan?: boolean;
}) {
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const [slides, setSlides] = useState<Slide[]>([]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const keyRef = useRef<string>("");

  useEffect(() => {
    if (!open) {
      setSlides((prev) => {
        prev.forEach((s) => URL.revokeObjectURL(s.url));
        return [];
      });
      setTitle("");
      setCaption("");
      setError(null);
      keyRef.current = "";
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open || typeof document === "undefined") return null;

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const next: Slide[] = [];
    let err: string | null = null;
    for (const file of Array.from(list)) {
      const okType =
        file.type === "image/jpeg" ||
        file.type === "image/png" ||
        /\.(jpe?g|png)$/i.test(file.name);
      if (!okType) {
        err = c.badType;
        continue;
      }
      if (file.size > IMPORT_SLIDE_MAX_BYTES) {
        err = c.tooBig;
        continue;
      }
      next.push({ key: `${Date.now()}-${Math.random()}`, file, url: URL.createObjectURL(file) });
    }
    setSlides((prev) => {
      const room = IMPORT_SLIDES_MAX - prev.length;
      if (next.length > room) err = c.tooMany;
      return [...prev, ...next.slice(0, Math.max(0, room))];
    });
    setError(err);
    keyRef.current = "";
    if (inputRef.current) inputRef.current.value = "";
  };

  const move = (i: number, d: number) => {
    setSlides((prev) => {
      const j = i + d;
      if (j < 0 || j >= prev.length) return prev;
      const copy = [...prev];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    });
    keyRef.current = "";
  };

  const remove = (i: number) => {
    setSlides((prev) => {
      const s = prev[i];
      if (s) URL.revokeObjectURL(s.url);
      return prev.filter((_, k) => k !== i);
    });
    keyRef.current = "";
  };

  const submit = async () => {
    if (busy) return;
    if (slides.length < IMPORT_SLIDES_MIN) {
      setError(c.tooFew);
      return;
    }
    setBusy(true);
    setError(null);
    if (!keyRef.current)
      keyRef.current = `cabinet-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const fd = new FormData();
      slides.forEach((s) => fd.append("slides", s.file, s.file.name));
      if (title.trim()) fd.append("title", title.trim());
      if (caption.trim()) fd.append("caption", caption.trim());
      fd.append("idempotencyKey", keyRef.current);
      const res = await importReadyCarousel({ data: fd });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(res.duplicate ? c.dup : c.saved);
      onImported(res.carouselId);
      onClose();
    } catch {
      setError(c.failed);
    } finally {
      setBusy(false);
    }
  };

  const iconBtn =
    "inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15 disabled:cursor-default disabled:opacity-30";

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={c.title}
      data-testid="carousel-import-dialog"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-[640px] flex-col overflow-hidden rounded-t-[20px] border border-white/10 bg-[#111111] text-white sm:rounded-[20px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[18px] font-semibold leading-tight">{c.title}</h2>
            <p className="mt-1 text-[13px] leading-snug text-white/60">{c.hint}</p>
          </div>
          <button
            type="button"
            aria-label={c.close}
            onClick={onClose}
            disabled={busy}
            className={iconBtn}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            multiple
            className="hidden"
            data-testid="carousel-import-input"
            onChange={(e) => addFiles(e.target.files)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy || slides.length >= IMPORT_SLIDES_MAX}
              data-testid="carousel-import-pick"
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-[var(--pill)] px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-white/10 disabled:opacity-50"
            >
              {slides.length ? (
                <Plus className="size-4" aria-hidden="true" />
              ) : (
                <Images className="size-4" aria-hidden="true" />
              )}
              {slides.length ? c.add : c.pick}
            </button>
            <span className="text-[12.5px] text-white/55" data-testid="carousel-import-count">
              {c.count(slides.length)}
            </span>
          </div>

          {slides.length ? (
            <>
              <p className="mt-3 text-[12px] text-white/50">{c.order}</p>
              <ul
                className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4"
                data-testid="carousel-import-slides"
              >
                {slides.map((s, i) => (
                  <li key={s.key} className="min-w-0" data-testid="carousel-import-slide">
                    <div className="relative aspect-[4/5] overflow-hidden rounded-[12px] border border-white/10 bg-black">
                      <img src={s.url} alt="" className="size-full object-contain" />
                      <span className="absolute left-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/75 px-1.5 text-[11px] font-semibold text-white">
                        {i + 1}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-center gap-1">
                      <button
                        type="button"
                        aria-label={c.left}
                        disabled={busy || i === 0}
                        onClick={() => move(i, -1)}
                        className={iconBtn}
                      >
                        <ArrowLeft className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={c.right}
                        disabled={busy || i === slides.length - 1}
                        onClick={() => move(i, 1)}
                        className={iconBtn}
                      >
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={c.remove}
                        disabled={busy}
                        onClick={() => remove(i)}
                        className={iconBtn}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}

          <label className="mt-4 block text-[12.5px] text-white/65">
            {c.name}
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              disabled={busy}
              data-testid="carousel-import-title"
              className="mt-1 h-10 w-full rounded-[12px] border border-white/15 bg-black/40 px-3 text-[14px] text-white outline-none focus:border-white/40"
            />
          </label>
          <label className="mt-3 block text-[12.5px] text-white/65">
            {c.caption}
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={2200}
              rows={3}
              disabled={busy}
              data-testid="carousel-import-caption"
              className="mt-1 w-full resize-none rounded-[12px] border border-white/15 bg-black/40 px-3 py-2 text-[14px] text-white outline-none focus:border-white/40"
            />
          </label>
          {error ? (
            <p
              className="mt-3 text-[13px] text-white/85"
              role="alert"
              data-testid="carousel-import-error"
            >
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-white/10 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="inline-flex h-10 cursor-pointer items-center rounded-full border border-white/15 px-4 text-[13.5px] font-semibold text-white/80 hover:bg-white/5"
          >
            {c.cancel}
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || slides.length < IMPORT_SLIDES_MIN}
            data-testid="carousel-import-submit"
            className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-black transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {busy ? c.saving : forMediaplan ? (locale.startsWith("en") ? "Save and schedule" : "Сохранить и запланировать") : c.save}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
