import { Sparkles } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { uploadLimits } from "@/lib/upload-limits";
import type { ReachBacking } from "@/lib/reach-section.functions";
import type { UploadedClip } from "./StartStep";
import { AutopilotStatusIndicator } from "./AutopilotStatusIndicator";
import type { AutopilotPanelState } from "./AutopilotPanel";

export type GalleryHooksAutopilot = Pick<
  AutopilotPanelState,
  "enabled" | "available" | "locked" | "tomorrowReady" | "tomorrowNeeded" | "busy"
> & {
  onEnable: () => void;
  onOpen: () => void;
};

/**
 * Строка направления в самом верху «Цеха» (вкладка роликов с заголовками): видна всегда,
 * при любом состоянии подложек, заготовок и сборки. «Изменить направление» открывает окно «Направление» (DirectionDialog).
 */
export function NicheLine({
  nicheLabel,
  hasNiche,
  onOpenNiche,
}: {
  nicheLabel: string;
  hasNiche: boolean;
  onOpenNiche: () => void;
}) {
  const t = useT();
  return (
    <p className="mb-4 min-w-0 max-w-[900px] break-words text-sm" data-testid="niche-line">
      {hasNiche ? t.gallery.nicheHint(nicheLabel) : t.gallery.nicheNone}{" "}
      <button type="button" onClick={onOpenNiche} className="font-semibold text-brand underline-offset-4 hover:underline">
        {t.gallery.nicheChange}
      </button>
    </p>
  );
}

/**
 * Вкладка «Ролики с заголовками»: вверху «Студии» подсказка про нишу
 * и выбор из двух действий - включить автопилот или «Создать видео».
 * Подложки берём из общего блока «Ваши подложки» ниже (выбранные галочкой),
 * дальше - прежний экран хуков и сборка.
 */
export function GalleryHooksStep({
  nicheLabel,
  hasNiche,
  selected,
  demoRemaining,
  onOpenNiche,
  onApply,
  autopilot,
  hideNiche = false,
}: {
  /** Направление уже показано строкой NicheLine сверху «Цеха» - здесь не дублируем. */
  hideNiche?: boolean;
  nicheLabel: string;
  hasNiche: boolean;
  /** Выбранные подложки по порядку выбора. */
  selected: readonly ReachBacking[];
  /** Демо: сколько роликов ещё можно собрать (undefined - подписка). */
  demoRemaining?: number | undefined;
  onOpenNiche: () => void;
  onApply: (clips: UploadedClip[]) => void;
  /** Если автопилот доступен: кнопка включения или индикатор «Автопилот включён». */
  autopilot?: GalleryHooksAutopilot | undefined;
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
    <section
      aria-label={t.gallery.title}
      data-testid="studio-choice"
      className="mb-6 max-w-[760px] rounded-2xl border border-border bg-card p-4"
    >
      {!hideNiche && (
        <p className="mb-2 text-sm">
          {hasNiche ? t.gallery.nicheHint(nicheLabel) : t.gallery.nicheNone}{" "}
          <button type="button" onClick={onOpenNiche} className="font-semibold text-brand underline-offset-4 hover:underline">
            {t.gallery.nicheChange}
          </button>
        </p>
      )}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {taken.length ? t.gallery.picked(taken.length) : t.gallery.needPick}
        {over ? ` ${t.gallery.overLimit(limits.max)}` : ""}
      </p>
      {/* data-sticky-cta: пока этот блок на экране, плашку «Оформить подписку» не дублируем снизу. */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center" data-sticky-cta="">
        {autopilot?.available &&
          (autopilot.locked ? (
            // Закрыт: кнопки «Включить» нет, только статус и подсказка, что откроет автопилот.
            <div className="min-w-0" data-testid="gallery-autopilot-locked">
              <AutopilotStatusIndicator state={autopilot} onOpen={autopilot.onOpen} />
              <p className="text-[13px] leading-snug text-muted-foreground">{t.backings.autopilotLockedHint}</p>
            </div>
          ) : autopilot.enabled ? (
            <AutopilotStatusIndicator state={autopilot} onOpen={autopilot.onOpen} />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="xl"
              className={`sm:w-auto ${cabinetCtaClass}`}
              disabled={autopilot.busy}
              onClick={autopilot.onEnable}
            >
              {t.backings.enableAutopilot}
            </Button>
          ))}
        <Button
          type="button"
          variant="hero"
          size="xl"
          className={`sm:w-auto ${cabinetCtaClass}`}
          disabled={!taken.length}
          onClick={apply}
        >
          <Sparkles aria-hidden="true" />
          {t.gallery.apply}
        </Button>
      </div>
    </section>
  );
}
