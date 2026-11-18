import { Sparkles } from "lucide-react";
import { Button, cabinetCtaClass, cabinetStickyBarClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { uploadLimits } from "@/lib/upload-limits";
import type { ReachBacking } from "@/lib/reach-section.functions";
import type { UploadedClip } from "./StartStep";

/**
 * Вкладка «Ролики с заголовками»: только подсказка про нишу и «Наложить хуки».
 * Подложки берём из общего блока «Ваши подложки» над вкладками (выбранные галочкой),
 * дальше - прежний экран хуков и сборка.
 */
export function GalleryHooksStep({
  nicheLabel,
  hasNiche,
  selected,
  demoRemaining,
  onOpenNiche,
  onApply,
}: {
  nicheLabel: string;
  hasNiche: boolean;
  /** Выбранные подложки по порядку выбора. */
  selected: readonly ReachBacking[];
  /** Демо: сколько роликов ещё можно собрать (undefined - подписка). */
  demoRemaining?: number | undefined;
  onOpenNiche: () => void;
  onApply: (clips: UploadedClip[]) => void;
}) {
  const t = useT();
  const limits = uploadLimits({ remaining: demoRemaining });
  const taken = selected.slice(0, limits.max);
  const over = selected.length > limits.max;

  const apply = () => {
    if (!taken.length) return;
    onApply(
      taken.map((b) => ({ path: b.path, name: b.name, size: b.size, contentType: b.contentType, previewUrl: b.url, posterUrl: b.posterUrl })),
    );
  };

  return (
    <section aria-label={t.gallery.title} className="max-w-[760px]">
      <p className="text-sm">
        {hasNiche ? t.gallery.nicheHint(nicheLabel) : t.gallery.nicheNone}{" "}
        <button type="button" onClick={onOpenNiche} className="font-semibold text-brand underline-offset-4 hover:underline">
          {t.gallery.nicheChange}
        </button>
      </p>
      <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
        {taken.length ? t.gallery.picked(taken.length) : t.gallery.needPick}
        {over ? ` ${t.gallery.overLimit(limits.max)}` : ""}
      </p>
      <div className={cabinetStickyBarClass} data-sticky-cta="">
        <Button variant="hero" size="xl" className={`sm:w-auto ${cabinetCtaClass}`} disabled={!taken.length} onClick={apply}>
          <Sparkles aria-hidden="true" />
          {t.gallery.apply}
        </Button>
      </div>
    </section>
  );
}
