import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  EyeOff,
  FileDown,
  FolderDown,
  Pencil,
  StretchVertical,
  Loader2,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { hasBackgrounds, type AlignH, type AlignV, type BgStatus, type CarouselDoc, type CarouselSlide } from "@/lib/carousel";
import { carouselBackgroundImage, carouselBackgroundStatus } from "@/lib/content.functions";
import {
  SLIDE_H,
  SLIDE_W,
  downloadArchive,
  downloadPdf,
  downloadSlide,
  drawSlide,
  ensureSlideFonts,
  type SlideBg,
  type SlideBgs,
} from "@/lib/carousel-render";

async function bitmapFromDataUrl(url: string): Promise<SlideBg | null> {
  try {
    const blob = await (await fetch(url)).blob();
    if (typeof createImageBitmap === "function") return await createImageBitmap(blob);
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

/**
 * Фоны от нейросети (1.443): опрашиваем статус каждого слайда раз в 4 с, готовые загружаем картинкой.
 * Для дизайнерской карусели ничего не делает.
 */
export function useCarouselBackgrounds(id: string | null, doc: CarouselDoc | null, only?: number): { bgs: SlideBgs; statuses: BgStatus[] } {
  const [statuses, setStatuses] = useState<BgStatus[]>([]);
  const [bgs, setBgs] = useState<(SlideBg | null)[]>([]);
  const loading = useRef(new Set<number>());
  const key = doc && id ? id + ":" + doc.bgIds.join(",") + ":" + String(only) : "";
  useEffect(() => {
    setStatuses([]);
    setBgs([]);
    loading.current = new Set();
    if (!id || !doc || doc.format !== "ai" || !hasBackgrounds(doc)) return;
    let alive = true;
    let timer = 0;
    const tick = async () => {
      const res = await carouselBackgroundStatus({ data: { id } }).catch(() => null);
      if (!alive) return;
      if (res?.ok) {
        setStatuses(res.statuses);
        res.statuses.forEach((st, i) => {
          if (st !== "ready" || loading.current.has(i) || (only !== undefined && i !== only)) return;
          loading.current.add(i);
          void carouselBackgroundImage({ data: { id, index: i } })
            .then(async (img) => {
              const bmp = img.ok ? await bitmapFromDataUrl(img.dataUrl) : null;
              if (alive && bmp) setBgs((list) => {
                const next = list.slice();
                next[i] = bmp;
                return next;
              });
            })
            .catch(() => undefined);
        });
        if (res.statuses.some((st) => st === "processing")) timer = window.setTimeout(() => void tick(), 4000);
      } else timer = window.setTimeout(() => void tick(), 8000);
    };
    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { bgs, statuses };
}

/** Строка прогресса фонов: «Фоны: 3 из 7 готовы». */
export function BgProgress({ statuses }: { statuses: BgStatus[] }) {
  const real = statuses.filter((s) => s !== "none");
  if (!real.length) return null;
  const ready = real.filter((s) => s === "ready").length;
  const failed = real.filter((s) => s === "failed").length;
  const pending = real.length - ready - failed;
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground" data-testid="carousel-bg-progress">
      {pending > 0 ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
      Фоны от нейросети: {ready} из {real.length} готовы
      {failed ? ", " + failed + " не получилось - там дизайнерский фон" : ""}
      {pending > 0 ? ". Обычно около 90 секунд" : ""}
    </p>
  );
}

/** Превью слайда: тот же рисунок, что уходит в файл. scale - доля от 1080x1350. */
export function SlideCanvas({
  doc,
  index,
  scale = 0.5,
  className,
  bg,
  status,
}: {
  doc: CarouselDoc;
  index: number;
  scale?: number;
  className?: string;
  bg?: SlideBg | null | undefined;
  /** Фон ещё рисуется - поверх превью метка «Рисую фон». */
  status?: BgStatus | undefined;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let alive = true;
    const paint = () => {
      const c = ref.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx || !alive) return;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawSlide(ctx, doc, index, bg);
    };
    paint();
    void ensureSlideFonts().then(paint);
    return () => {
      alive = false;
    };
  }, [doc, index, scale, bg]);
  const canvas = (
    <canvas
      ref={ref}
      width={Math.round(SLIDE_W * scale)}
      height={Math.round(SLIDE_H * scale)}
      className={cn("block h-auto w-full rounded-xl", className)}
      style={{ aspectRatio: "4 / 5" }}
      data-testid="carousel-slide-canvas"
      aria-label={doc.slides[index]?.title ?? ""}
      role="img"
    />
  );
  if (status !== "processing") return canvas;
  return (
    <span className="relative block">
      {canvas}
      <span className="absolute inset-x-2 top-2 inline-flex items-center justify-center gap-1 rounded-full bg-background/90 px-2 py-1 text-[11px] font-semibold text-foreground" data-testid="carousel-bg-pending">
        <Loader2 className="size-3 animate-spin" aria-hidden="true" /> Рисую фон
      </span>
    </span>
  );
}

export async function runExport(kind: "archive" | "pdf" | "slide", doc: CarouselDoc, index = 0, bgs: SlideBgs = []) {
  try {
    if (kind === "archive") await downloadArchive(doc, bgs);
    else if (kind === "pdf") await downloadPdf(doc, bgs);
    else await downloadSlide(doc, index, bgs);
  } catch {
    toast.error("Не получилось сохранить файл. Попробуй ещё раз.");
  }
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Подпись скопирована");
  } catch {
    toast.error("Не получилось скопировать");
  }
}

const iconBtn = (on: boolean) =>
  cn(
    "inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border",
    on ? "border-foreground bg-foreground text-background" : "border-border text-foreground hover:border-foreground/40",
  );
const field = "w-full rounded-xl border border-border bg-background px-3 py-2 text-[16px] outline-none focus:border-foreground/50 lg:text-[14px]";

/** «Редактировать слайд»: заголовок, подзаголовок, кнопка, ник, выравнивание, номер. Шрифт и цвета - кнопкой в чате карусели. */
export function SlideEditDialog({
  doc,
  index,
  onClose,
  onSave,
  bgs = [],
}: {
  doc: CarouselDoc;
  index: number | null;
  onClose: () => void;
  onSave: (slide: CarouselSlide, index: number) => Promise<boolean> | boolean;
  bgs?: SlideBgs;
}) {
  const [s, setS] = useState<CarouselSlide | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setS(index === null ? null : (doc.slides[index] ?? null));
  }, [doc, index]);
  const set = (p: Partial<CarouselSlide>) => setS((x) => (x ? { ...x, ...p } : x));
  const preview: CarouselDoc | null = s && index !== null ? { ...doc, slides: doc.slides.map((x, i) => (i === index ? s : x)) } : null;
  return (
    <Dialog open={index !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-24px)] max-w-[440px] overflow-y-auto rounded-2xl p-4" data-testid="carousel-edit-dialog">
        <DialogTitle className="text-[17px] font-bold">Редактировать слайд {index !== null ? index + 1 : ""}</DialogTitle>
        {s && preview && index !== null && (
          <div className="flex min-w-0 flex-col gap-3">
            <div className="mx-auto w-[150px]">
              <SlideCanvas doc={preview} index={index} scale={0.25} bg={bgs[index]} />
            </div>
            <label className="text-[12px] font-semibold text-muted-foreground">
              Заголовок
              <input className={cn(field, "mt-1")} value={s.title} maxLength={140} onChange={(e) => set({ title: e.target.value })} data-testid="carousel-edit-title" />
            </label>
            <label className="text-[12px] font-semibold text-muted-foreground">
              Подзаголовок
              <textarea className={cn(field, "mt-1 min-h-[84px]")} value={s.subtitle} maxLength={400} onChange={(e) => set({ subtitle: e.target.value })} />
            </label>
            <label className="text-[12px] font-semibold text-muted-foreground">
              Текст кнопки
              <input className={cn(field, "mt-1")} value={s.cta} maxLength={40} placeholder="Например, Сохранить" onChange={(e) => set({ cta: e.target.value })} />
              <span className="mt-0.5 block font-normal">Оставь пустым - кнопки не будет</span>
            </label>
            <label className="text-[12px] font-semibold text-muted-foreground">
              Ник
              <input className={cn(field, "mt-1")} value={s.username} maxLength={40} placeholder="@твой_ник" onChange={(e) => set({ username: e.target.value })} />
              <span className="mt-0.5 block font-normal">Оставь пустым - ника не будет</span>
            </label>
            <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
              По вертикали
              <span className="flex gap-1.5">
                {(
                  [
                    ["top", ArrowUpToLine, "Сверху"],
                    ["center", StretchVertical, "По центру"],
                    ["bottom", ArrowDownToLine, "Снизу"],
                  ] as const
                ).map(([v, Icon, label]) => (
                  <button key={v} type="button" aria-label={label} title={label} className={iconBtn(s.alignV === v)} onClick={() => set({ alignV: v as AlignV })}>
                    <Icon className="size-4" aria-hidden="true" />
                  </button>
                ))}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[13px] font-semibold">
              По горизонтали
              <span className="flex gap-1.5">
                {(
                  [
                    ["left", AlignLeft, "Слева"],
                    ["center", AlignCenter, "По центру"],
                    ["right", AlignRight, "Справа"],
                  ] as const
                ).map(([v, Icon, label]) => (
                  <button key={v} type="button" aria-label={label} title={label} className={iconBtn(s.alignH === v)} onClick={() => set({ alignH: v as AlignH })}>
                    <Icon className="size-4" aria-hidden="true" />
                  </button>
                ))}
              </span>
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-2 text-[13px] font-semibold">
              Номер слайда
              <input type="checkbox" className="size-5 accent-current" checked={s.showNumber} onChange={(e) => set({ showNumber: e.target.checked })} />
            </label>
            <p className="text-[12px] text-muted-foreground">Шрифт и цвета меняются кнопкой «Поменяй цвета и шрифт».</p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="h-11 flex-1 cursor-pointer rounded-full border border-border text-[14px] font-semibold">
                Отмена
              </button>
              <button
                type="button"
                disabled={busy}
                data-testid="carousel-edit-save"
                onClick={async () => {
                  setBusy(true);
                  const ok = await onSave(s, index);
                  setBusy(false);
                  if (ok) onClose();
                }}
                className="h-11 flex-1 cursor-pointer rounded-full bg-foreground text-[14px] font-semibold text-background disabled:opacity-60"
              >
                Сохранить
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * Просмотр готовой карусели: почти во весь экран, тёмный размытый фон, слева сведения и кнопки,
 * слайды листаются стрелками, точками, миниатюрами и клавишами ←/→. Закрыть - крестик, Esc или клик по фону.
 */
export function CarouselViewer({
  doc,
  createdText,
  onClose,
  onEdit,
  onHide,
  hidden,
  carouselId = null,
  bgState,
}: {
  /** Фоны уже загружены снаружи (готовый контент) - свой опрос не запускаем. */
  bgState?: { bgs: SlideBgs; statuses: BgStatus[] } | undefined;
  doc: CarouselDoc;
  /** Id карусели: нужен, чтобы подтянуть фоны от нейросети. */
  carouselId?: string | null;
  createdText: string;
  onClose: () => void;
  onEdit?: ((index: number) => void) | undefined;
  onHide?: (() => void) | undefined;
  hidden?: boolean;
}) {
  const [i, setI] = useState(0);
  const n = doc.slides.length;
  const own = useCarouselBackgrounds(bgState ? null : carouselId, doc);
  const { bgs, statuses } = bgState ?? own;
  useEffect(() => {
    if (i > n - 1) setI(Math.max(0, n - 1));
  }, [i, n]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[data-testid="carousel-edit-dialog"]')) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setI((x) => Math.min(n - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [n, onClose]);
  const btn = "inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-3 text-[14px] font-semibold hover:border-foreground/40";
  const arrow = "absolute top-1/2 inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/90 text-foreground shadow disabled:opacity-30";
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-stretch justify-center bg-black/70 p-2 backdrop-blur-md lg:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="carousel-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Карусель"
    >
      <div className="relative flex w-full max-w-[1280px] min-w-0 flex-col overflow-y-auto overflow-x-hidden rounded-2xl bg-background lg:flex-row lg:overflow-hidden">
        <button type="button" onClick={onClose} aria-label="Закрыть" className="absolute right-3 top-3 z-10 inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-background shadow" data-testid="carousel-viewer-close">
          <X className="size-5" aria-hidden="true" />
        </button>
        <aside className="order-2 flex min-w-0 flex-col gap-3 border-border p-4 lg:order-1 lg:w-[300px] lg:shrink-0 lg:overflow-y-auto lg:border-r">
          <p className="text-[13px] text-muted-foreground">{createdText}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
            <dt className="text-muted-foreground">Формат</dt>
            <dd>Карусель, 4:5</dd>
            <dt className="text-muted-foreground">Слайдов</dt>
            <dd>{n}</dd>
            <dt className="text-muted-foreground">Фон</dt>
            <dd>{doc.format === "ai" ? "От нейросети" : "Дизайнерский"}</dd>
          </dl>
          <BgProgress statuses={statuses} />
          {doc.caption && (
            <div className="rounded-xl bg-muted p-3">
              <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-muted-foreground">
                Подпись к посту
                <button type="button" onClick={() => void copyText(doc.caption)} className="inline-flex cursor-pointer items-center gap-1 text-foreground" aria-label="Скопировать подпись">
                  <Copy className="size-3.5" aria-hidden="true" /> Копировать
                </button>
              </div>
              <p className="mt-1 max-h-[160px] overflow-y-auto whitespace-pre-wrap break-words text-[13px]">{doc.caption}</p>
            </div>
          )}
          <div className="mt-auto flex flex-col gap-1.5">
            {onEdit && (
              <button type="button" className={btn} onClick={() => onEdit(i)} data-testid="carousel-viewer-edit">
                <Pencil className="size-4" aria-hidden="true" /> Редактировать слайд
              </button>
            )}
            <button type="button" className={btn} onClick={() => void runExport("slide", doc, i, bgs)} data-testid="carousel-viewer-download-slide">
              <Download className="size-4" aria-hidden="true" /> Скачать слайд
            </button>
            <button type="button" className={btn} onClick={() => void runExport("archive", doc, 0, bgs)}>
              <FolderDown className="size-4" aria-hidden="true" /> Скачать архив
            </button>
            <button type="button" className={btn} onClick={() => void runExport("pdf", doc, 0, bgs)}>
              <FileDown className="size-4" aria-hidden="true" /> Сохранить PDF
            </button>
            {onHide && (
              <button type="button" className={btn} onClick={onHide}>
                <EyeOff className="size-4" aria-hidden="true" /> {hidden ? "Вернуть" : "Скрыть"}
              </button>
            )}
          </div>
        </aside>
        <section className="order-1 flex min-w-0 flex-1 flex-col items-center justify-center gap-3 bg-muted/60 px-3 pb-3 pt-14 lg:order-2 lg:p-6">
          <div className="relative w-full max-w-[min(440px,calc((100dvh-260px)*0.8))] max-lg:max-w-[min(340px,100%)]">
            <SlideCanvas doc={doc} index={i} scale={0.6} bg={bgs[i]} status={statuses[i]} />
            <button type="button" className={cn(arrow, "-left-2 lg:-left-14")} disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Предыдущий слайд">
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button type="button" className={cn(arrow, "-right-2 lg:-right-14")} disabled={i >= n - 1} onClick={() => setI(i + 1)} aria-label="Следующий слайд" data-testid="carousel-viewer-next">
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-[12px] font-semibold text-muted-foreground" data-testid="carousel-viewer-pager">
              {i + 1} / {n}
            </span>
            <span className="flex gap-1">
              {doc.slides.map((_, k) => (
                <button key={k} type="button" aria-label={"Слайд " + (k + 1)} onClick={() => setI(k)} className={cn("h-1.5 cursor-pointer rounded-full", k === i ? "w-5 bg-foreground" : "w-1.5 bg-foreground/30")} />
              ))}
            </span>
          </div>
          <div className="flex max-w-full gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {doc.slides.map((_, k) => (
              <button key={k} type="button" onClick={() => setI(k)} aria-label={"Слайд " + (k + 1)} className={cn("w-11 shrink-0 cursor-pointer rounded-lg border-2", k === i ? "border-foreground" : "border-transparent opacity-70")}>
                <SlideCanvas doc={doc} index={k} scale={0.08} className="rounded-md" bg={bgs[k]} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}

/** Миниатюра обложки в списке «Готового контента»: с фоном от нейросети, если он готов. */
export function CarouselThumb({ id, doc }: { id: string; doc: CarouselDoc }) {
  const { bgs } = useCarouselBackgrounds(id, doc, 0);
  return <SlideCanvas doc={doc} index={0} scale={0.1} className="rounded-lg" bg={bgs[0]} />;
}
