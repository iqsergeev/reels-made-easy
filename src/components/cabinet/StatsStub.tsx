import type { ReactNode } from "react";
import { Hourglass } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Раздел в разработке («Статистика», «В тренде»): сверху плашка «Раздел в разработке. Скоро откроем»,
 * под ней - затемнённое превью содержимого раздела (лёгкий blur, приглушённая прозрачность).
 * Превью неинтерактивное (inert, без кликов), но страница прокручивается, и превью видно целиком.
 * Плашка в потоке страницы, поэтому при прокрутке уходит вверх вместе с содержимым.
 */
export function StatsStub({
  children,
  testId = "stats-stub",
}: {
  children: ReactNode;
  testId?: string;
}) {
  const t = useT();
  return (
    <div className="relative w-full min-w-0" data-testid={testId}>
      <div className="flex justify-center px-1 pb-4 pt-1 sm:pb-5">
        <div
          role="status"
          className="flex max-w-full items-center gap-3 rounded-2xl border border-border bg-muted/90 px-5 py-4 text-center text-[15px] font-semibold text-foreground shadow-sm sm:text-base"
          data-testid={testId + "-note"}
        >
          <Hourglass className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0">{t.stats.stubTitle}</span>
        </div>
      </div>
      <div
        aria-hidden="true"
        inert
        className="pointer-events-none min-w-0 select-none opacity-60 blur-[1.5px]"
        data-testid={testId + "-preview"}
      >
        {children}
      </div>
    </div>
  );
}
