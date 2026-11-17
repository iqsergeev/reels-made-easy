import { useT } from "@/lib/cabinet-i18n";

/** «Охватные ролики» для всех, кроме тех, у кого есть доступ (user_features.reach_reels): просто «Скоро». */
export function ReachReelsSoon() {
  const t = useT();
  return (
    <section aria-label={t.studio.reach} className="max-w-[760px]" data-reach-soon="">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[22px] leading-tight">{t.studio.reachSoonTitle}</h2>
        <span className="inline-flex min-h-7 items-center rounded-full bg-peach px-2.5 text-[11px] font-bold text-peach-foreground">
          {t.studio.soon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t.studio.reachSoonBody}</p>
    </section>
  );
}
