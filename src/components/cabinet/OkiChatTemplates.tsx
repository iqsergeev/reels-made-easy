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
        "mx-auto w-full min-w-0 max-w-[920px] px-4 pb-10 pt-2 text-left sm:px-6",
        className,
      )}
    >
      <div className="border-t border-border/70 pt-6">
        <div className="min-w-0">
          <h2
            id="oki-chat-templates-title"
            className="text-[15px] font-semibold tracking-tight text-foreground sm:text-[16px]"
          >
            {en ? "Ready templates" : "Готовые шаблоны"}
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
            {en
              ? "Pick a video, carousel, or image style - OKI will start working on it right in this chat"
              : "Выбери стиль видео, карусели или картинки - OKI сразу начнёт сборку прямо в этом чате"}
          </p>
        </div>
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
