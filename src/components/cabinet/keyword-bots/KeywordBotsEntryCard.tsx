import { ChevronRight, MessageSquareText } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

/** Карточка «Кодовые слова» в «Соцсетях»: иконка, заголовок, подпись про лид-магниты, стрелка. */
export function KeywordBotsEntryCard({ onOpen }: { onOpen: () => void }) {
  const t = useT().keywordBots;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="keyword-bots-card"
      className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-peach/15 text-brand">
        <MessageSquareText className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{t.cardTitle}</span>
        <span className="mt-0.5 block break-words text-sm text-muted-foreground">{t.cardLead}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}
