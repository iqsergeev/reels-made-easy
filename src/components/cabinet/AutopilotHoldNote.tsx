import { PauseCircle } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

/** Почему ролики с датой не выйдут сами: автопилот выключен или ещё закрыт. */
export type AutopilotHold = "off" | "locked";

/** Метка рядом с датой в медиаплане: «Опубликуется после включения автопилота» (и условия, если он закрыт). */
export function AutopilotHoldNote({ hold, className }: { hold: AutopilotHold; className?: string }) {
  const t = useT();
  return (
    <span
      data-testid="mediaplan-hold"
      data-hold={hold}
      className={cn("inline-flex min-w-0 max-w-full flex-col gap-0.5 text-[11px] font-medium leading-snug normal-case tracking-normal text-amber-700 dark:text-amber-400", className)}
    >
      <span className="inline-flex min-w-0 items-center gap-1">
        <PauseCircle className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0">{t.mediaplan.holdLabel}</span>
      </span>
      {hold === "locked" && (
        <span className="pl-[18px] font-normal text-muted-foreground" data-testid="mediaplan-hold-locked">
          {t.backings.autopilotLockedHint}
        </span>
      )}
    </span>
  );
}
