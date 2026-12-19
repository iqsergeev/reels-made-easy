import { useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";
import { listGeneratedContent, type GeneratedItem } from "@/lib/content.functions";
import type { ContentModelGroup } from "@/lib/content-models";
import { ContentGenerationPanel } from "./ContentGenerationPanel";
import { ImageStudio } from "./ImageStudio";
import { MyContentHeader, type MyContentTab } from "./MyContentTabs";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { CarouselEditor } from "./CarouselEditor";
import { VideoStudio } from "./VideoStudio";
import { isCarouselBackground } from "@/lib/carousel";
import { Teleprompter } from "./Teleprompter";
import { ExpertVideoStudio } from "./ExpertVideoStudio";
import type { ChatAccount } from "@/lib/chat-account";
import { BasicUpgradeHint, FreeBackingCounter } from "./FreeBackingCounter";
import { OkiFreeStart } from "./OkiFreeStart";
import {
  ProductionFlowHeader,
  ProductionKindsGrid,
  type EditorKind,
  type ProductionKind,
  type ProductionTemplatePick,
} from "./ProductionKindsGrid";

export type { ProductionTemplatePick, ProductionKind, EditorKind };
export {
  PRODUCTION_KINDS,
  TOP_PRODUCTION_KINDS,
  EXPANDABLE_PRODUCTION_KINDS,
  NEURAL_EDITOR_ENABLED,
  CAROUSEL_EDITOR_ENABLED,
  EDITOR_KINDS,
  isEditorKind,
  isProductionKindOpen,
  ProductionKindsGrid,
  ProductionFlowHeader,
} from "./ProductionKindsGrid";

const EDITOR_GROUPS: Record<"images" | "neural", readonly ContentModelGroup[]> = { images: ["image"], neural: ["video"] };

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
  if (kind === "expert")
    return (
      <div className="w-full min-w-0" data-testid="production-editor-expert">
        <ProductionFlowHeader title={t.myContent.kinds.expert.title} onBack={onBack} />
        <ExpertVideoStudio onCreated={onCreated} />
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
  kind: Exclude<EditorKind, "teleprompter" | "expert">;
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
