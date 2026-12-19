import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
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
import { Teleprompter } from "./Teleprompter";
import { ProductionKindLineArt } from "./ProductionKindLineArt";
import type { ChatAccount } from "@/lib/chat-account";

/** Виды во вкладке «Производство» (1.438, вариант 1). */
export const PRODUCTION_KINDS = [
  "backing",
  "images",
  "neural",
  "carousels",
  "teleprompter",
  "expert",
] as const;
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

/** Виды со своим редактором, отдельно от сборки подложек. */
export const EDITOR_KINDS = ["images", "neural", "carousels", "teleprompter"] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];
export function isEditorKind(kind: string): kind is EditorKind {
  return EDITOR_KINDS.some((editor) => editor === kind);
}
const EDITOR_GROUPS: Record<"images" | "neural", readonly ContentModelGroup[]> = { images: ["image"], neural: ["video"] };

/** Форматы, требующие кредиты из подписки «Полный доступ»: визуально открыты, без полной подписки показывают окно «Нужны кредиты». */
export const CREDIT_PRODUCTION_KINDS = ["images", "neural", "carousels"] as const;
export type CreditProductionKind = (typeof CREDIT_PRODUCTION_KINDS)[number];
export function isCreditProductionKind(kind: ProductionKind): kind is CreditProductionKind {
  return CREDIT_PRODUCTION_KINDS.some((creditKind) => creditKind === kind);
}

export function isProductionKindOpen(kind: ProductionKind, legacyAccess = false, yapingAccess = false): boolean {
  if (kind === "teleprompter") return legacyAccess || yapingAccess;
  if (kind !== "backing" && !legacyAccess) return false;
  if (kind === "neural") return NEURAL_EDITOR_ENABLED;
  if (kind === "carousels") return CAROUSEL_EDITOR_ENABLED;
  const product = KIND_PRODUCT[kind];
  return product ? isWorkshopProductActive(product) : true;
}

const TILE_ACCENTS: Record<ProductionKind, string> = {
  backing: "text-sky-700 dark:text-sky-300",
  images: "text-emerald-700 dark:text-emerald-300",
  neural: "text-brand",
  carousels: "text-rose-700 dark:text-rose-300",
  teleprompter: "text-cyan-700 dark:text-cyan-300",
  expert: "text-muted-foreground",
};

/** «Что создаём?»: единые плитки, две колонки на телефоне и шесть на широком экране. */
export function ProductionKindsGrid({
  onPick,
  onRequireCredits,
  waiting = 0,
  legacyAccess = false,
  yapingAccess = false,
}: {
  legacyAccess?: boolean;
  yapingAccess?: boolean;
  onPick: (kind: ProductionKind) => void;
  onRequireCredits?: ((kind: CreditProductionKind) => void) | undefined;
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
      <ul
        data-testid="production-kinds-grid"
        className="mt-2.5 grid grid-cols-2 gap-2.5 auto-rows-fr lg:mt-4 lg:grid-cols-3 lg:gap-3 xl:grid-cols-6"
      >
        {PRODUCTION_KINDS.map((kind) => {
          const open = isProductionKindOpen(kind, legacyAccess, yapingAccess);
          const creditGated = !open && isCreditProductionKind(kind);
          const laterLocked = !open && !creditGated;
          const info = c.kinds[kind];
          const upcomingYaping = kind === "teleprompter" && (yapingAccess || !legacyAccess);
          const title = upcomingYaping ? t.subscriptionPage.launch.yaping : info.title;
          const body = upcomingYaping ? t.subscriptionPage.launch.yapingDescription : info.body;
          return (
            <li key={kind} className="min-w-0">
              <button
                type="button"
                data-testid={"production-kind-" + kind}
                data-locked={laterLocked ? "true" : undefined}
                data-credit-gated={creditGated ? "true" : undefined}
                title={body}
                aria-description={body}
                aria-disabled={laterLocked || undefined}
                aria-label={laterLocked ? p.lockedAria(title) : title}
                onClick={() => {
                  if (open) onPick(kind);
                  else if (creditGated) onRequireCredits?.(kind);
                  else toast(t.subscriptionPage.launch.later, { id: "workshop-product-locked" });
                }}
                className="group relative flex size-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-[22px] border border-border bg-card p-3 text-left transition-colors hover:border-foreground/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring min-h-36 lg:min-h-32"
              >
                <span className="block min-w-0">
                  <span className="block min-w-0 text-[15px] leading-tight font-semibold break-words lg:text-[14px]">
                    {title}
                  </span>
                  {kind === "backing" && waiting > 0 && (
                    <span className="mt-1 inline-flex rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold" data-testid="production-kind-waiting">
                      {p.waiting(waiting)}
                    </span>
                  )}
                </span>
                <span className="relative mt-auto block w-full shrink-0">
                  <ProductionKindLineArt kind={kind} className={TILE_ACCENTS[kind]} />
                  {laterLocked && (
                    <span className="absolute right-0 bottom-0 inline-flex items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                      <Lock className="size-2.5" aria-hidden="true" />
                      {t.subscriptionPage.launch.later}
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
 * Вкладка «Производство» (1.438): пилюли «Производство | Готовый контент» и «Что создаём?» с выбором вида.
 * Панели генерации на этом экране нет (1.439): она открывается только в редакторе вида.
 */
/** Окно о необходимости кредитов при клике на формат полной подписки без «Полного доступа». */
export function ProductionCreditsDialog({
  open,
  onOpenChange,
  onSubscribe,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubscribe: () => void;
}) {
  const t = useT();
  const m = t.myContent.creditsModal;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[min(92vw,440px)]" data-testid="production-credits-paywall">
        <DialogTitle className="flex items-center gap-2">
          <Lock className="size-5 shrink-0" aria-hidden="true" />
          {m.title}
        </DialogTitle>
        <DialogDescription className="text-[15px]">{m.body}</DialogDescription>
        <Button
          onClick={() => {
            onOpenChange(false);
            onSubscribe();
          }}
          data-testid="production-credits-subscribe"
        >
          {m.cta}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function ProductionStart({
  readyItems,
  waiting,
  onPickKind,
  onRequireCredits,
  onPickTab,
  onOpenMediaplan,
  legacyAccess = false,
  yapingAccess = false,
}: {
  legacyAccess?: boolean;
  yapingAccess?: boolean;
  /** Сколько подтверждённых роликов в готовом контенте (без генераций). */
  readyItems: number;
  waiting?: number;
  onPickKind: (kind: ProductionKind) => void;
  onRequireCredits?: ((kind: CreditProductionKind) => void) | undefined;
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
      <ProductionKindsGrid onPick={onPickKind} onRequireCredits={onRequireCredits} waiting={waiting ?? 0} legacyAccess={legacyAccess} yapingAccess={yapingAccess} />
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
  authorAccounts = [],
  yapingAccess = false,
}: {
  kind: EditorKind;
  yapingAccess?: boolean;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
  authorAccounts?: readonly ChatAccount[];
}) {
  const t = useT();
  if (kind === "teleprompter")
    return (
      <div className="w-full min-w-0" data-testid="production-editor-teleprompter">
        <ProductionFlowHeader title={yapingAccess ? t.subscriptionPage.launch.yaping : t.myContent.kinds.teleprompter.title} onBack={onBack} />
        {yapingAccess ? <Teleprompter mode="yaping" onOpenContent={onCreated} /> : <Teleprompter />}
      </div>
    );
  // «Картинки» (1.442): лента с карточкой генерации, результат прямо в ленте.
  if (kind === "images")
    return (
      <div className="flex min-h-[calc(100dvh-9rem)] w-full min-w-0 flex-col max-lg:min-h-[calc(100dvh-7rem)]" data-testid="production-editor-images">
        <ProductionFlowHeader title={t.myContent.kinds.images.title} onBack={onBack} />
        <ImageStudio authorAccounts={authorAccounts} />
      </div>
    );
  return <NeuralEditor kind={kind} onBack={onBack} onCreated={onCreated} onOpenChat={onOpenChat} authorAccounts={authorAccounts} />;
}

function NeuralEditor({
  kind,
  onBack,
  onCreated,
  onOpenChat,
  authorAccounts,
}: {
  kind: Exclude<EditorKind, "teleprompter">;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
  authorAccounts: readonly ChatAccount[];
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
        <CarouselEditor onOpenReady={onCreated} authorAccounts={authorAccounts} />
      ) : kind === "neural" ? (
        <VideoStudio authorAccounts={authorAccounts} />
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
