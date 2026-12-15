import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Film, GalleryHorizontal, Image as ImageIcon, Lock, Sparkles, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { isWorkshopProductActive, type WorkshopProduct } from "@/lib/workshop-products";
import type { ContentModelGroup } from "@/lib/content-models";
import { ContentGenerationPanel } from "./ContentGenerationPanel";
import { ImageStudio } from "./ImageStudio";
import { MyContentHeader, type MyContentTab } from "./MyContentTabs";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { CarouselEditor } from "./CarouselEditor";
import { VideoStudio } from "./VideoStudio";
import { isCarouselBackground } from "@/lib/carousel";
import { ProductionKindLineArt } from "./ProductionKindLineArt";

/** Виды во вкладке «Производство» (1.438, вариант 1). */
export const PRODUCTION_KINDS = ["backing", "images", "neural", "carousels", "expert"] as const;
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

const TILE_ACCENTS: Record<ProductionKind, string> = {
  backing: "max-lg:text-sky-700 dark:max-lg:text-sky-300",
  images: "max-lg:text-emerald-700 dark:max-lg:text-emerald-300",
  neural: "max-lg:text-violet-700 dark:max-lg:text-violet-300",
  carousels: "max-lg:text-rose-700 dark:max-lg:text-rose-300",
  expert: "max-lg:text-amber-700 dark:max-lg:text-amber-300",
};

/** «Что создаём?»: одинаковые плитки в две колонки на телефоне, прежние пять карточек на компьютере. */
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
  return (
    <section className="mt-5 min-w-0 max-lg:mt-3" aria-labelledby="production-kinds-title" data-testid="production-kinds">
      <h2 id="production-kinds-title" className="text-[18px] font-bold leading-tight lg:text-[22px]">
        {c.createTitle}
      </h2>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground lg:text-[14px]">{c.createLead}</p>
      <ul data-testid="production-kinds-grid" className="mt-2.5 grid grid-cols-2 gap-2.5 max-lg:auto-rows-fr lg:mt-4 lg:grid-cols-5 lg:gap-3">
        {PRODUCTION_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          const open = isProductionKindOpen(kind);
          const info = c.kinds[kind];
          return (
            <li key={kind} className="min-w-0">
              <button
                type="button"
                data-testid={"production-kind-" + kind}
                data-locked={open ? undefined : "true"}
                aria-label={open ? info.title : p.lockedAria(info.title)}
                onClick={() => {
                  if (open) onPick(kind);
                  else toast(p.lockedToast, { id: "workshop-product-locked" });
                }}
                className="group relative flex size-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-[22px] border border-border bg-card p-3 text-left transition-colors hover:border-foreground/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-lg:min-h-36 lg:gap-2 lg:rounded-2xl lg:p-2"
              >
                <span className="block min-w-0 lg:order-2 lg:px-0.5 lg:pb-0.5">
                  <span className="flex min-w-0 items-start gap-1.5 text-[15px] font-semibold leading-tight lg:text-[14px]">
                    <Icon className="mt-px hidden size-4 shrink-0 lg:block" aria-hidden="true" />
                    <span className="min-w-0 break-words">{info.title}</span>
                  </span>
                  <span className="sr-only lg:not-sr-only lg:mt-1 lg:line-clamp-3 lg:text-[12px] lg:leading-snug lg:text-muted-foreground">{info.body}</span>
                  {kind === "backing" && waiting > 0 && (
                    <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold" data-testid="production-kind-waiting">
                      {p.waiting(waiting)}
                    </span>
                  )}
                </span>
                <span className="relative block w-full shrink-0 max-lg:mt-auto lg:order-1">
                  <ProductionKindLineArt kind={kind} className={TILE_ACCENTS[kind]} />
                  {!open && (
                    <span className="absolute right-0 bottom-0 inline-flex items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-semibold text-foreground lg:top-1.5 lg:right-1.5 lg:bottom-auto">
                      <Lock className="size-2.5" aria-hidden="true" />
                      {c.soon}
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
  // Список из памяти вкладки (его же показывает «Готовый контент»): счётчик на пилюле не меняется при переходе.
  const [generated, setGenerated] = useState<GeneratedItem[]>(() => readGeneratedCache() ?? []);
  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) {
          setGenerated(res.items);
          writeGeneratedCache(res.items.filter((g) => !isCarouselBackground(g)));
        }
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
