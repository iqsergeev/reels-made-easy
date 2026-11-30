import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import type { KeywordBot } from "@/lib/keyword-bots";
import { syncErrorText } from "@/lib/keyword-bots";

/** «Настройка завершена» и «Как протестировать» с другого аккаунта. */
export function KeywordBotDone({ bot, onList }: { bot: KeywordBot; onList: () => void }) {
  const t = useT().keywordBots;
  const word = bot.matchAny ? "" : (bot.liveKeywords[0] ?? bot.keywords[0] ?? "");
  return (
    <div className="min-w-0" data-testid="keyword-bot-done">
      <div className="flex flex-col items-center rounded-2xl border border-border bg-card p-6 text-center">
        <CheckCircle2 className="h-12 w-12 text-emerald-500" aria-hidden="true" />
        <h2 className="mt-3 text-2xl font-semibold">{t.doneTitle}</h2>
        <p className="mt-1 break-words text-sm text-muted-foreground">
          {bot.isActive ? t.doneLead : t.doneLeadOff}
        </p>
        {bot.syncError && (
          <p className="mt-2 break-words text-sm text-muted-foreground">
            {syncErrorText(t, bot.syncError, t.doneSyncWarn)}
          </p>
        )}
      </div>
      <section
        className="mt-4 rounded-2xl border border-border bg-card p-4"
        aria-label={t.testTitle}
      >
        <h3 className="text-base font-semibold">{t.testTitle}</h3>
        <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm">
          <li className="break-words">{t.testStep1}</li>
          <li className="break-words">{t.testStep2(word)}</li>
          <li className="break-words">{t.testStep3}</li>
          <li className="break-words text-muted-foreground">{t.testStep4}</li>
        </ol>
      </section>
      <Button type="button" size="lg" className="mt-4 min-h-12 w-full" onClick={onList}>
        {t.doneToList}
      </Button>
    </div>
  );
}
