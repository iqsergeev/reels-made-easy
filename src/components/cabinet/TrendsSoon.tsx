import { TrendingUp } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/** «В тренде» (1.437): отдельный пункт меню. Трендовые ролики собирает отдельный сервер, пока раздел закрыт - «Скоро». */
export function TrendsSoon() {
  const t = useT();
  const c = t.myContent;
  return (
    <section aria-labelledby="trends-title" className="w-full min-w-0 max-w-[760px]" data-testid="trends-section">
      <div className="flex flex-wrap items-center gap-2">
        <TrendingUp className="size-6 shrink-0" aria-hidden="true" />
        <h1 id="trends-title" className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">
          {c.trendsTitle}
        </h1>
        <span className="inline-flex min-h-7 items-center rounded-full bg-peach px-2.5 text-[11px] font-bold text-peach-foreground">
          {c.soon}
        </span>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{c.trendsBody}</p>
    </section>
  );
}
