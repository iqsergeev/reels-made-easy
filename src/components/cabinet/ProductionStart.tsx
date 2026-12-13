import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Film, GalleryHorizontal, Image as ImageIcon, Lock, Play, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { isWorkshopProductActive, type WorkshopProduct } from "@/lib/workshop-products";
import type { ContentModelGroup } from "@/lib/content-models";
import { ContentGenerationPanel } from "./ContentGenerationPanel";
import { ImageStudio } from "./ImageStudio";
import { MyContentHeader, type MyContentTab } from "./MyContentTabs";
import { CarouselEditor } from "./CarouselEditor";
import { VideoStudio } from "./VideoStudio";
import { isCarouselBackground } from "@/lib/carousel";
import { WhatCreateIcon, WhatCreateThinIcon, useWhatCreateIconVariant, type WhatCreateIconVariant } from "./WhatCreateIcons";

/** Виды во вкладке «Производство» (1.438, вариант 1). */
export const PRODUCTION_KINDS = ["expert", "backing", "images", "neural", "carousels"] as const;
export type ProductionKind = (typeof PRODUCTION_KINDS)[number];

/**
 * Редактор «Видео с нейросетями» открыт (1.443): лента с карточкой генерации видео (VideoStudio).
 * Проверка платности и админа остаётся на сервере генерации.
 */
export const NEURAL_EDITOR_ENABLED = true;

/** Вид → продукт «Цеха»: доступность берём из workshop-products. «Картинки» открываются редактором с панелью генерации. */
const KIND_PRODUCT: Partial<Record<ProductionKind, WorkshopProduct>> = {
  expert: "expert",
  backing: "backing",
};

/** Редактор «Карусели» (1.441): дизайнерская карусель без платной генерации. */
export const CAROUSEL_EDITOR_ENABLED = true;

/** Виды, у которых есть свой редактор с нижней панелью генерации. */
export const EDITOR_KINDS = ["images", "neural", "carousels"] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];
const EDITOR_GROUPS: Record<"images" | "neural", readonly ContentModelGroup[]> = { images: ["image"], neural: ["video"] };

export function isProductionKindOpen(kind: ProductionKind): boolean {
  if (kind === "neural") return NEURAL_EDITOR_ENABLED;
  if (kind === "carousels") return CAROUSEL_EDITOR_ENABLED;
  const product = KIND_PRODUCT[kind];
  return product ? isWorkshopProductActive(product) : true;
}

const ICONS: Record<ProductionKind, LucideIcon> = {
  expert: UserRound,
  backing: Film,
  images: ImageIcon,
  neural: Sparkles,
  carousels: GalleryHorizontal,
};

function Silhouette({ className }: { className?: string }) {
  return (
    <span className={cn("absolute bottom-0 left-1/2 flex -translate-x-1/2 flex-col items-center", className)} aria-hidden="true">
      <span className="size-7 rounded-full bg-slate-950/70 lg:size-9" />
      <span className="-mt-0.5 h-6 w-16 rounded-t-[999px] bg-slate-950/70 lg:h-9 lg:w-24" />
    </span>
  );
}

/** Пример-превью вида: нарисован стилями, без картинок из сети. */
function KindExample({ kind }: { kind: ProductionKind }) {
  const t = useT();
  const k = t.myContent.kinds;
  if (kind === "expert")
    return (
      <span className="relative block size-full overflow-hidden bg-gradient-to-b from-slate-500 to-slate-800">
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-900">
          <span className="size-1.5 rounded-full bg-red-500" aria-hidden="true" />
          {t.myContent.typeAvatar}
        </span>
        <Silhouette />
        <span className="absolute inset-x-2 bottom-1.5 rounded bg-slate-950/60 px-1 py-0.5 text-center text-[8px] font-semibold leading-tight text-white lg:text-[10px]">
          {k.exampleExpert}
        </span>
      </span>
    );
  if (kind === "backing")
    return (
      <span className="relative block size-full overflow-hidden bg-gradient-to-b from-sky-700 to-slate-900">
        <Silhouette />
        <span className="absolute inset-x-3 top-1.5 rounded bg-white px-1 py-0.5 text-center text-[8px] font-bold leading-tight text-slate-950 lg:top-4 lg:text-[10px]">
          {k.exampleBacking}
        </span>
      </span>
    );
  if (kind === "images")
    return (
      <span className="grid size-full grid-cols-2 gap-1 bg-card p-1" aria-hidden="true">
        {["from-sky-700 to-slate-700", "from-emerald-600 to-teal-800", "from-slate-500 to-slate-700", "from-sky-200 to-slate-400"].map((g) => (
          <span key={g} className={cn("relative flex items-center justify-center rounded-md bg-gradient-to-br", g)}>
            <span className="h-2 w-3/5 rounded-sm bg-white" />
          </span>
        ))}
      </span>
    );
  if (kind === "neural")
    return (
      <span className="relative block size-full overflow-hidden bg-gradient-to-b from-teal-600 to-slate-900">
        <span className="absolute -bottom-6 -left-4 h-16 w-[140%] rounded-[50%] bg-teal-900/60" aria-hidden="true" />
        <span className="absolute -bottom-10 left-6 h-16 w-[140%] rounded-[50%] bg-slate-950/50" aria-hidden="true" />
        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-slate-950/60 px-1.5 py-0.5 text-[9px] font-semibold text-white">
          <Sparkles className="size-2.5" aria-hidden="true" />
          {k.exampleNeural}
        </span>
        <span className="absolute left-1/2 top-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-slate-900">
          <Play className="size-3.5" aria-hidden="true" />
        </span>
      </span>
    );
  return (
    <span className="relative flex size-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-200 to-slate-400 dark:from-slate-700 dark:to-slate-900">
      <span className="absolute h-[70%] w-[52%] translate-x-2 -translate-y-0.5 rotate-6 rounded-md bg-emerald-700/80" aria-hidden="true" />
      <span className="relative flex h-[74%] w-[52%] flex-col items-center justify-center rounded-md bg-sky-900 px-1 shadow">
        <span className="rounded-sm bg-white px-1 py-0.5 text-center text-[8px] font-bold leading-tight text-slate-950">{k.exampleCarousel}</span>
        <span className="mt-1.5 flex gap-0.5" aria-hidden="true">
          <span className="size-1 rounded-full bg-white" />
          <span className="size-1 rounded-full bg-white/50" />
          <span className="size-1 rounded-full bg-white/50" />
        </span>
      </span>
    </span>
  );
}

/**
 * «Что создаём?»: пять видов сеткой. Телефон - две колонки, «Карусели» широкой карточкой во всю ширину;
 * компьютер - один ряд из пяти. Закрытые виды - с замком «Скоро», по нажатию подсказка.
 */
export function ProductionKindsGrid({
  onPick,
  waiting = 0,
}: {
  onPick: (kind: ProductionKind) => void;
  /** Сколько роликов «Видео с подложкой» ждут проверки. */
  waiting?: number;
}) {
  const t = useT();
  const c = t.myContent;
  const p = t.workshopProducts;
  const iconVar = useWhatCreateIconVariant();
  const thin: "virale-list" | "virale-line" | "virale-art" | null =
    iconVar === "virale-list" || iconVar === "virale-line" || iconVar === "virale-art" ? iconVar : null;
  return (
    <section className="mt-5 min-w-0 max-lg:mt-3" aria-labelledby="production-kinds-title" data-testid="production-kinds" data-wcicons={iconVar ?? undefined}>
      <h2 id="production-kinds-title" className="text-[18px] font-bold leading-tight lg:text-[22px]">
        {c.createTitle}
      </h2>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground lg:text-[14px]">{c.createLead}</p>
      <ul className={cn("mt-2.5 grid grid-cols-2 gap-2 lg:mt-4 lg:grid-cols-5 lg:gap-3", thin === "virale-list" && "max-lg:flex max-lg:flex-col max-lg:gap-1.5")}>
        {PRODUCTION_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          const open = isProductionKindOpen(kind);
          const wide = kind === "carousels";
          const info = c.kinds[kind];
          return (
            <li key={kind} className={cn("min-w-0", wide && "col-span-2 lg:col-span-1")}>
              <button
                type="button"
                data-testid={"production-kind-" + kind}
                data-locked={open ? undefined : "true"}
                aria-label={open ? info.title : p.lockedAria(info.title)}
                onClick={() => {
                  if (open) onPick(kind);
                  else toast(p.lockedToast, { id: "workshop-product-locked" });
                }}
                className={cn(
                  "group flex size-full min-w-0 cursor-pointer gap-1.5 rounded-2xl border border-border bg-card p-1.5 text-left lg:gap-2 lg:p-2 transition-colors hover:border-foreground/30",
                  wide ? "flex-row items-center max-lg:gap-3 lg:flex-col lg:items-stretch" : "flex-col",
                  thin === "virale-list" && "max-lg:flex-row max-lg:items-center max-lg:gap-3 max-lg:rounded-xl max-lg:px-2.5 max-lg:py-2.5",
                  thin === "virale-line" && "max-lg:relative max-lg:gap-1 max-lg:p-2.5",
                  thin === "virale-art" && "max-lg:flex-col max-lg:items-stretch max-lg:gap-2 max-lg:p-1.5",
                )}
              >
                {iconVar && !thin && <WhatCreateIcon kind={kind} variant={iconVar as Exclude<WhatCreateIconVariant, "virale-list" | "virale-line" | "virale-art">} />}
                {(thin === "virale-list" || thin === "virale-art") && <WhatCreateThinIcon kind={kind} variant={thin} />}
                <span
                  className={cn(
                    "relative block shrink-0 overflow-hidden rounded-xl bg-muted",
                    iconVar && "max-lg:hidden",
                    wide ? "h-[60px] w-[84px] lg:h-auto lg:w-full lg:aspect-square" : "h-[64px] w-full lg:h-auto lg:aspect-square",
                  )}
                >
                  <KindExample kind={kind} />
                  {!open && (
                    <span className={cn("absolute right-1.5 top-1.5 inline-flex items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-semibold text-foreground", wide && "max-lg:hidden")}>
                      <Lock className="size-2.5" aria-hidden="true" />
                      {c.soon}
                    </span>
                  )}
                </span>
                <span className={cn("block min-w-0 px-0.5 pb-0.5", thin === "virale-list" && "max-lg:flex-1 max-lg:px-0 max-lg:pb-0")}>
                  {/* virale-line: значок стоит в строке заголовка */}
                  <span className={cn("flex min-w-0 items-start gap-1.5 text-[13px] font-semibold leading-tight lg:text-[14px]", thin === "virale-line" && "max-lg:items-center max-lg:gap-[7px] max-lg:text-[14px]", thin === "virale-list" && "max-lg:items-center max-lg:text-[14px]")}>
                    {thin === "virale-line" && <WhatCreateThinIcon kind={kind} variant={thin} />}
                    <Icon className={cn("mt-px size-3.5 shrink-0 lg:size-4", iconVar && "max-lg:hidden")} aria-hidden="true" />
                    <span className="min-w-0">{info.title}</span>
                    {(wide || iconVar) && !open && (
                      <span className={cn("ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold lg:hidden", !wide && !iconVar && "max-lg:hidden", thin === "virale-line" && !wide && "max-lg:absolute max-lg:bottom-2 max-lg:right-2 max-lg:px-1.5")}>
                        <Lock className="size-2.5" aria-hidden="true" />
                        {c.soon}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-muted-foreground lg:mt-1 lg:line-clamp-3 lg:text-[12px]">{info.body}</span>
                  {kind === "backing" && waiting > 0 && (
                    <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold" data-testid="production-kind-waiting">
                      {p.waiting(waiting)}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Вкладка «Производство» (1.438): пилюли «Производство | Готовый контент» и «Что создаём?» с пятью видами.
 * Панели генерации на этом экране нет (1.439): она открывается только в редакторе вида.
 */
export function ProductionStart({
  readyItems,
  waiting,
  onPickKind,
  onPickTab,
  onOpenMediaplan,
}: {
  /** Сколько подтверждённых роликов в готовом контенте (без генераций). */
  readyItems: number;
  waiting?: number;
  onPickKind: (kind: ProductionKind) => void;
  onPickTab: (tab: MyContentTab) => void;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const [generated, setGenerated] = useState<GeneratedItem[]>([]);
  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) setGenerated(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const visible = useMemo(() => generated.filter((g) => !g.hidden && !isCarouselBackground(g)), [generated]);
  return (
    <div className="w-full min-w-0" data-testid="production-tab">
      <MyContentHeader active="production" onPick={onPickTab} readyCount={readyItems + visible.length} onOpenMediaplan={onOpenMediaplan} />
      <ProductionKindsGrid onPick={onPickKind} waiting={waiting ?? 0} />
    </div>
  );
}

/**
 * Редактор вида (1.439): шапка «← Картинки» / «← Видео с нейросетями» и нижняя панель генерации
 * только с моделями этого вида. Готовое попадает в «Готовый контент» - туда ведёт onCreated.
 */
export function ProductionEditor({
  kind,
  onBack,
  onCreated,
  onOpenChat,
}: {
  kind: EditorKind;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
}) {
  const t = useT();
  // «Картинки» (1.442): лента с карточкой генерации, результат прямо в ленте.
  if (kind === "images")
    return (
      <div className="flex min-h-[calc(100dvh-9rem)] w-full min-w-0 flex-col max-lg:min-h-[calc(100dvh-7rem)]" data-testid="production-editor-images">
        <ProductionFlowHeader title={t.myContent.kinds.images.title} onBack={onBack} />
        <ImageStudio />
      </div>
    );
  return <NeuralEditor kind={kind} onBack={onBack} onCreated={onCreated} onOpenChat={onOpenChat} />;
}

function NeuralEditor({
  kind,
  onBack,
  onCreated,
  onOpenChat,
}: {
  kind: EditorKind;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
}) {
  const t = useT();
  const [generated, setGenerated] = useState<GeneratedItem[]>([]);
  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) setGenerated(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const visible = useMemo(() => generated.filter((g) => !g.hidden && !isCarouselBackground(g)), [generated]);
  return (
    <div className="flex min-h-[calc(100dvh-9rem)] w-full min-w-0 flex-col max-lg:min-h-[calc(100dvh-7rem)]" data-testid={"production-editor-" + kind}>
      <ProductionFlowHeader title={t.myContent.kinds[kind].title} onBack={onBack} />
      {kind === "carousels" ? (
        <CarouselEditor onOpenReady={onCreated} />
      ) : kind === "neural" ? (
        <VideoStudio />
      ) : (
      <ContentGenerationPanel key={kind} groups={EDITOR_GROUPS[kind]} onCreated={onCreated} onOpenChat={onOpenChat} galleryImages={visible} />
      )}
    </div>
  );
}

/** Шапка открытого вида: «← Видео с подложкой», ниже «Производство». Кнопка назад возвращает к выбору видов. */
export function ProductionFlowHeader({ title, onBack, waiting = 0 }: { title: string; onBack: () => void; waiting?: number }) {
  const t = useT();
  const c = t.myContent;
  return (
    <div className="mb-5 flex min-w-0 items-center gap-2" data-testid="production-flow-header">
      <button
        type="button"
        onClick={onBack}
        aria-label={c.backToKinds}
        title={c.backToKinds}
        className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border hover:border-foreground/40"
        data-testid="production-flow-back"
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="text-[20px] font-bold leading-tight lg:text-[28px]">{title}</h1>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
          {c.production}
          {waiting > 0 && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground" data-testid="workshop-product-waiting-backing">
              {t.workshopProducts.waiting(waiting)}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
