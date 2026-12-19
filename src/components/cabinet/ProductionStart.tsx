import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Link2, Lock } from "lucide-react";
import { toast } from "sonner";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import { isWorkshopProductActive, type WorkshopProduct } from "@/lib/workshop-products";
import type { ContentModelGroup } from "@/lib/content-models";
import { ContentGenerationPanel } from "./ContentGenerationPanel";
import { ImageStudio } from "./ImageStudio";
import { MyContentHeader, type MyContentTab } from "./MyContentTabs";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { CarouselEditor } from "./CarouselEditor";
import { VideoStudio } from "./VideoStudio";
import { OPEN_REEL_LINK_FLAG } from "./ReelLinkToPrompt";
import { isCarouselBackground } from "@/lib/carousel";
import { Teleprompter } from "./Teleprompter";
import { ProductionKindLineArt } from "./ProductionKindLineArt";
import {
  ProductionHubGalleries,
  type HubTemplateKind,
  type ProductionTemplatePick,
} from "./ProductionTemplateHub";
import type { ChatAccount } from "@/lib/chat-account";
import { BasicUpgradeHint, FreeBackingCounter } from "./FreeBackingCounter";
import { OkiFreeStart } from "./OkiFreeStart";

export type { ProductionTemplatePick };

/** Виды во вкладке «Контент-завод» («Что создаём?»). */
export const PRODUCTION_KINDS = [
  "backing",
  "teleprompter",
  "expert",
  "images",
  "neural",
  "carousels",
] as const;
export type ProductionKind = (typeof PRODUCTION_KINDS)[number];

/** Верхний ряд: быстрые кнопки-инструменты. */
export const TOP_PRODUCTION_KINDS = ["backing", "teleprompter", "expert"] as const;

/** Средний ряд: раскрывающиеся карточки с шаблонами прямо на экране. */
export const EXPANDABLE_PRODUCTION_KINDS: readonly HubTemplateKind[] = ["images", "neural", "carousels"] as const;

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

export function isProductionKindOpen(kind: ProductionKind, legacyAccess = false, yapingAccess = false): boolean {
  if (kind === "teleprompter") return legacyAccess || yapingAccess;
  if (kind !== "backing" && !legacyAccess) return false;
  if (kind === "neural") return NEURAL_EDITOR_ENABLED;
  if (kind === "carousels") return CAROUSEL_EDITOR_ENABLED;
  const product = KIND_PRODUCT[kind];
  return product ? isWorkshopProductActive(product) : true;
}

const TILE_ACCENTS: Record<ProductionKind, string> = {
  backing: "text-foreground",
  images: "text-foreground",
  neural: "text-foreground",
  carousels: "text-foreground",
  teleprompter: "text-foreground",
  expert: "text-muted-foreground",
};

function KindStatus({ open }: { open: boolean }) {
  const t = useT();
  return (
    <span
      className="inline-flex w-fit rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-semibold text-foreground"
      data-testid={open ? "production-status-ready" : "production-status-soon"}
    >
      {open ? t.myContent.kindReady : t.myContent.soon}
    </span>
  );
}

/**
 * «Что создаём?» во вкладке «Контент-завод»:
 * 1) Верхний ряд: быстрые карточки «Видео с подложкой», «Яппинг», «Экспертное видео».
 * 2) Средний ряд: раскрывающиеся карточки «Картинки», «Видео с нейросетями», «Карусели» с быстрыми превью.
 * 3) Нижний блок: три полноценные витрины шаблонов (Видео с нейросетями, Карусели, Картинки) с «Хочу такое же».
 */
export function ProductionKindsGrid({
  onPick,
  onPickTemplate,
  waiting = 0,
  legacyAccess = false,
  yapingAccess = false,
  freeTier = false,
}: {
  legacyAccess?: boolean;
  yapingAccess?: boolean;
  freeTier?: boolean;
  onPick: (kind: ProductionKind) => void;
  onPickTemplate?: ((pick: ProductionTemplatePick) => void) | undefined;
  /** Сколько роликов «Видео с подложкой» ждут проверки. */
  waiting?: number;
}) {
  const t = useT();
  const { lang } = useLang();
  const c = t.myContent;
  const p = t.workshopProducts;
  const handleOpenStudio = (kind: HubTemplateKind) => {
    if (isProductionKindOpen(kind, legacyAccess, yapingAccess)) onPick(kind);
    else toast(t.myContent.soon, { id: "workshop-product-locked" });
  };

  const handleUseTemplate = (pick: ProductionTemplatePick) => {
    if (!isProductionKindOpen(pick.kind, legacyAccess, yapingAccess)) {
      toast(t.myContent.soon, { id: "workshop-product-locked" });
      return;
    }
    if (onPickTemplate) onPickTemplate(pick);
    else onPick(pick.kind);
  };

  return (
    <section className="mt-5 min-w-0 max-lg:mt-3" aria-labelledby="production-kinds-title" data-testid="production-kinds">
      <h2 id="production-kinds-title" className="text-[18px] font-bold leading-tight lg:text-[22px]">
        {c.createTitle}
      </h2>
      <p className="mt-1 text-[12px] leading-snug text-muted-foreground lg:text-[14px]">{c.createLead}</p>

      {/* Быстрая полоса: повторить ролик по ссылке на Instagram Reels */}
      <button
        type="button"
        data-testid="production-reel-link-banner"
        onClick={() => {
          if (!isProductionKindOpen("neural", legacyAccess, yapingAccess)) {
            toast(t.myContent.soon, { id: "workshop-product-locked" });
            return;
          }
          try {
            window.sessionStorage.setItem(OPEN_REEL_LINK_FLAG, "1");
          } catch {
            /* приватный режим */
          }
          onPick("neural");
        }}
        className="mt-3 flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[18px] border border-border bg-card px-3.5 py-2.5 text-left transition-colors hover:border-foreground/30 hover:bg-muted/40"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-[var(--pill)] text-foreground">
            <Link2 className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[13.5px] font-semibold leading-tight text-foreground">
              Повторить ролик по ссылке
            </span>
            <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">
              Вставь ссылку на Instagram Reels - разберём кадры и соберём промпт для видео с твоим лицом
            </span>
          </span>
        </span>
        <span className="shrink-0 rounded-full border border-border bg-[var(--pill)] px-2.5 py-1 text-[11.5px] font-semibold text-foreground">
          Разобрать
        </span>
      </button>

      {/* 1. Верхний ряд: Видео с подложкой, Яппинг, Экспертное видео */}
      <ul
        data-testid="production-kinds-top"
        className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:mt-4 lg:gap-3"
      >
        {TOP_PRODUCTION_KINDS.map((kind) => {
          const open = isProductionKindOpen(kind, legacyAccess, yapingAccess);
          const info = c.kinds[kind];
          const upcomingYaping = kind === "teleprompter" && (yapingAccess || !legacyAccess);
          const title = upcomingYaping ? t.subscriptionPage.launch.yaping : info.title;
          const body = upcomingYaping ? t.subscriptionPage.launch.yapingDescription : info.body;
          return (
            <li key={kind} className="min-w-0">
              <button
                type="button"
                data-testid={"production-kind-" + kind}
                data-locked={open ? undefined : "true"}
                title={body}
                aria-description={body}
                aria-disabled={!open || undefined}
                aria-label={open ? title : p.lockedAria(title)}
                onClick={() => {
                  if (open) onPick(kind);
                  else toast(t.myContent.soon, { id: "workshop-product-locked" });
                }}
                className="group relative flex size-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[22px] border border-border bg-card p-3.5 text-left transition-colors hover:border-foreground/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="block min-w-0 text-[15px] font-semibold leading-tight break-words">
                    {title}
                  </span>
                  <span className="line-clamp-2 text-[12px] leading-snug text-muted-foreground">
                    {body}
                  </span>
                  <KindStatus open={open} />
                  {kind === "backing" && waiting > 0 && (
                    <span className="mt-0.5 inline-flex w-fit rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold" data-testid="production-kind-waiting">
                      {p.waiting(waiting)}
                    </span>
                  )}
                </span>
                <span className="relative block shrink-0">
                  <ProductionKindLineArt kind={kind} className={TILE_ACCENTS[kind]} />
                  {!open && (
                    <span className="absolute right-0 bottom-0 inline-flex items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                      <Lock className="size-2.5" aria-hidden="true" />
                      {freeTier ? "По подписке" : t.myContent.soon}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* 2. Средний ряд: кликабельные карточки Картинки, Видео с нейросетями, Карусели */}
      <ul
        data-testid="production-kinds-expandable"
        className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:mt-3 lg:gap-3"
      >
        {EXPANDABLE_PRODUCTION_KINDS.map((kind) => {
          const open = isProductionKindOpen(kind, legacyAccess, yapingAccess);
          const info = c.kinds[kind];
          return (
            <li key={kind} className="min-w-0">
              <button
                type="button"
                data-testid={"production-kind-" + kind}
                data-locked={open ? undefined : "true"}
                title={info.body}
                aria-description={info.body}
                aria-disabled={!open || undefined}
                aria-label={open ? info.title : p.lockedAria(info.title)}
                onClick={() => {
                  if (!open) {
                    toast(t.myContent.soon, { id: "workshop-product-locked" });
                    return;
                  }
                  onPick(kind);
                }}
                className="group relative flex size-full min-w-0 cursor-pointer flex-col gap-2 rounded-[22px] border border-border bg-card p-3.5 text-left transition-colors hover:border-foreground/30 hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="flex w-full min-w-0 items-start justify-between gap-2">
                  <span className="block min-w-0 flex-1">
                    <span className="block min-w-0 text-[15px] font-semibold leading-tight break-words">
                      {info.title}
                    </span>
                    <span className="mt-1 block line-clamp-2 text-[12px] leading-snug text-muted-foreground">
                      {info.body}
                    </span>
                    <span className="mt-1">
                      <KindStatus open={open} />
                    </span>
                  </span>
                </span>
                <span className="relative mt-auto block w-full shrink-0">
                  <ProductionKindLineArt kind={kind} className={TILE_ACCENTS[kind]} />
                  {!open && (
                    <span className="absolute right-0 bottom-0 inline-flex items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                      <Lock className="size-2.5" aria-hidden="true" />
                      {freeTier ? "По подписке" : t.myContent.soon}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {/* 3. Нижний блок: три полноценные витрины шаблонов */}
      <ProductionHubGalleries
        lang={lang === "en" ? "en" : "ru"}
        onOpenStudio={handleOpenStudio}
        onUseTemplate={handleUseTemplate}
      />
    </section>
  );
}

/**
 * Вкладка «Контент-завод» в разделе «Студия»: пилюли «Контент-завод | Мой контент» и «Что создаём?» с шаблонами.
 */
export function ProductionStart({
  readyItems,
  waiting,
  onPickKind,
  onPickTemplate,
  onPickTab,
  onOpenMediaplan,
  legacyAccess = false,
  yapingAccess = false,
  freeRemaining,
  basicPlan = false,
  onOpenPlan,
}: {
  legacyAccess?: boolean;
  yapingAccess?: boolean;
  freeRemaining?: number | undefined;
  basicPlan?: boolean;
  onOpenPlan?: (() => void) | undefined;
  /** Сколько подтверждённых роликов в готовом контенте (без генераций). */
  readyItems: number;
  waiting?: number;
  onPickKind: (kind: ProductionKind) => void;
  onPickTemplate?: ((pick: ProductionTemplatePick) => void) | undefined;
  onPickTab: (tab: MyContentTab) => void;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  // Список из памяти вкладки (его же показывает «Мой контент»): счётчик на пилюле не меняется при переходе.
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
      {typeof freeRemaining === "number" && onOpenPlan && (
        <>
          <OkiFreeStart remaining={freeRemaining} onOpenPlan={onOpenPlan} className="mt-4" />
          <FreeBackingCounter remaining={freeRemaining} onOpenPlan={onOpenPlan} />
        </>
      )}
      {basicPlan && <BasicUpgradeHint />}
      <ProductionKindsGrid
        onPick={onPickKind}
        onPickTemplate={onPickTemplate}
        waiting={waiting ?? 0}
        legacyAccess={legacyAccess}
        yapingAccess={yapingAccess}
        freeTier={typeof freeRemaining === "number"}
      />
    </div>
  );
}

/**
 * Редактор вида: шапка «← Картинки» / «← Видео с нейросетями» / «← Карусели» и соответствующая студия.
 * Если пришли через «Хочу такое же», initialTemplate только предзаполняет поле ввода и настройки (без автоотправки).
 */
export function ProductionEditor({
  kind,
  onBack,
  onCreated,
  onOpenChat,
  authorAccounts = [],
  yapingAccess = false,
  videoChatId = null,
  onVideoChatIdChange,
  initialTemplate = null,
}: {
  kind: EditorKind;
  yapingAccess?: boolean;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
  authorAccounts?: readonly ChatAccount[];
  videoChatId?: string | null;
  onVideoChatIdChange?: (id: string | null) => void;
  initialTemplate?: ProductionTemplatePick | null;
}) {
  const t = useT();
  if (kind === "teleprompter")
    return (
      <div className="w-full min-w-0" data-testid="production-editor-teleprompter">
        <ProductionFlowHeader title={yapingAccess ? t.subscriptionPage.launch.yaping : t.myContent.kinds.teleprompter.title} onBack={onBack} />
        {yapingAccess ? <Teleprompter mode="yaping" onOpenContent={onCreated} /> : <Teleprompter />}
      </div>
    );
  if (kind === "images")
    return (
      <div className="flex min-h-[calc(100dvh-9rem)] w-full min-w-0 flex-col max-lg:min-h-[calc(100dvh-7rem)]" data-testid="production-editor-images">
        <ProductionFlowHeader title={t.myContent.kinds.images.title} onBack={onBack} />
        <ImageStudio
          authorAccounts={authorAccounts}
          initialTemplate={initialTemplate?.kind === "images" ? initialTemplate.template : null}
        />
      </div>
    );
  return (
    <NeuralEditor
      kind={kind}
      onBack={onBack}
      onCreated={onCreated}
      onOpenChat={onOpenChat}
      authorAccounts={authorAccounts}
      videoChatId={videoChatId}
      onVideoChatIdChange={onVideoChatIdChange}
      initialTemplate={initialTemplate}
    />
  );
}

function NeuralEditor({
  kind,
  onBack,
  onCreated,
  onOpenChat,
  authorAccounts,
  videoChatId,
  onVideoChatIdChange,
  initialTemplate,
}: {
  kind: Exclude<EditorKind, "teleprompter">;
  onBack: () => void;
  onCreated: () => void;
  onOpenChat: () => void;
  authorAccounts: readonly ChatAccount[];
  videoChatId: string | null;
  onVideoChatIdChange?: ((id: string | null) => void) | undefined;
  initialTemplate: ProductionTemplatePick | null;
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
        <CarouselEditor
          onOpenReady={onCreated}
          authorAccounts={authorAccounts}
          initialTemplate={initialTemplate?.kind === "carousels" ? initialTemplate.template : null}
        />
      ) : kind === "neural" ? (
        <VideoStudio
          authorAccounts={authorAccounts}
          conversationId={videoChatId}
          onConversationIdChange={onVideoChatIdChange}
          initialTemplate={initialTemplate?.kind === "neural" ? initialTemplate.template : null}
          onCreated={onCreated}
        />
      ) : (
        <ContentGenerationPanel key={kind} groups={EDITOR_GROUPS[kind]} onCreated={onCreated} onOpenChat={onOpenChat} galleryImages={visible} />
      )}
    </div>
  );
}

/** Шапка открытого вида: «Назад», путь «Контент-завод / текущий экран». Кнопка назад возвращает к выбору видов. */
export function ProductionFlowHeader({ title, onBack, waiting = 0 }: { title: string; onBack: () => void; waiting?: number }) {
  const t = useT();
  const c = t.myContent;
  return (
    <div
      className="sticky top-0 z-20 mb-5 flex min-w-0 items-center gap-2 bg-background/95 py-2 backdrop-blur-sm"
      data-testid="production-flow-header"
    >
      <button
        type="button"
        onClick={onBack}
        aria-label={c.backToKinds}
        title={c.backToKinds}
        className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold hover:border-foreground/40"
        data-testid="production-flow-back"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {c.back}
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] text-muted-foreground" data-testid="production-flow-crumb">
          {c.production} / {title}
        </p>
        <h1 className="text-[20px] font-bold leading-tight lg:text-[28px]">{title}</h1>
        {waiting > 0 && (
          <p className="mt-0.5">
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground" data-testid="workshop-product-waiting-backing">
              {t.workshopProducts.waiting(waiting)}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
