import { cn } from "@/lib/utils";
import {
  isOkiTemplateKindLocked,
  type OkiSubscriptionTier,
} from "@/lib/oki-plan-access";
import {
  ProductionHubGalleries,
  type HubTemplateKind,
  type ProductionTemplatePick,
} from "./ProductionTemplateHub";

/**
 * Витрины шаблонов (видео с нейросетями, карусели, картинки) внизу нового чата OKI,
 * сразу под карточками сценариев. Любой выбор запускается прямо в чате OKI,
 * а закрытые по подписке шаблоны ведут в раздел подписки.
 */
export function OkiChatTemplates({
  lang,
  tier = "full",
  onUseTemplate,
  onCreateFromScratch,
  onLockedClick,
  className,
}: {
  lang: "ru" | "en";
  tier?: OkiSubscriptionTier;
  onUseTemplate: (pick: ProductionTemplatePick) => void;
  onCreateFromScratch: (kind: HubTemplateKind) => void;
  onLockedClick?: (kind: HubTemplateKind) => void;
  className?: string;
}) {
  const en = lang === "en";
  const lockedKinds: Record<HubTemplateKind, boolean> = {
    neural: isOkiTemplateKindLocked("neural", tier),
    carousels: isOkiTemplateKindLocked("carousels", tier),
    images: isOkiTemplateKindLocked("images", tier),
  };

  return (
    <section
      aria-labelledby="oki-chat-templates-title"
      data-testid="oki-chat-templates"
      data-subscription-tier={tier}
      className={cn(
        "w-full min-w-0 px-4 pb-10 pt-0 text-left sm:px-6 lg:px-8 [&_.hub-gallery-head]:mx-auto [&_.hub-gallery-head]:w-full [&_.hub-gallery-head]:max-w-[760px]",
        className,
      )}
    >
      <div className="pt-4 [&>[data-testid=production-hub-galleries]]:mt-0 [&>[data-testid=production-hub-galleries]]:lg:mt-0">
        <h2 id="oki-chat-templates-title" className="sr-only">
          {en ? "Templates" : "Шаблоны"}
        </h2>
        <ProductionHubGalleries
          lang={lang}
          onOpenStudio={onCreateFromScratch}
          onUseTemplate={onUseTemplate}
          lockedKinds={lockedKinds}
          onLockedClick={onLockedClick}
        />
      </div>
    </section>
  );
}
