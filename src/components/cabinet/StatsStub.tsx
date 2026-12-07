import type { ReactNode } from "react";
import { Hourglass } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/**
 * «Статистика» пока в разработке: раздел открывается как обычно, а поверх содержимого -
 * полупрозрачная серая плашка (содержимое просвечивает сквозь лёгкий blur). Плашка лежит
 * внутри колонки контента (relative-обёртка), меню не перекрывает; клики по цифрам под ней не проходят.
 */
export function StatsStub({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="relative min-w-0" data-testid="stats-stub">
      <div aria-hidden="true" inert className="pointer-events-none select-none">
        {children}
      </div>
      <div className="absolute inset-0 z-10 rounded-2xl bg-background/60 backdrop-blur-[3px]">
        <div className="sticky top-[30vh] flex justify-center px-4 pt-[12vh]">
          <div
            role="status"
            className="flex max-w-full items-center gap-3 rounded-2xl border border-border bg-muted/90 px-5 py-4 text-center text-[15px] font-semibold text-foreground shadow-sm sm:text-base"
            data-testid="stats-stub-note"
          >
            <Hourglass className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0">{t.stats.stubTitle}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
