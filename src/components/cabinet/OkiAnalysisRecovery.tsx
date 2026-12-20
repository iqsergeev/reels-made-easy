import { useId, useState } from "react";
import type { ChatAnalysisLang } from "@/lib/chat-account-analysis";
import { okiAnalysisPlanHelp, type OkiAnalysisPlanCatalog } from "@/lib/oki-analysis-plan-help";

const secondary =
  "inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-full px-3 text-left text-[13px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function OkiAnalysisRecovery({
  lang,
  active,
  onDescribe,
  onSubscriptionViewChange,
  catalog,
}: {
  lang: ChatAnalysisLang;
  active: boolean;
  onDescribe: () => void;
  /** Уведомляет чат, что внутри открыта карточка подписок, чтобы скрыть отвлекающие кнопки ниже. */
  onSubscriptionViewChange?: ((open: boolean) => void) | undefined;
  /** No future offers are supplied by the existing production cabinet. */
  catalog?: OkiAnalysisPlanCatalog;
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const en = lang === "en";
  const helpLabel = en ? "Help me choose" : "Помочь выбрать";
  const plansLabel = en ? "See subscriptions" : "Посмотреть подписки";
  const help = expanded ? okiAnalysisPlanHelp(lang, active, catalog) : null;

  const setOpen = (next: boolean) => {
    setExpanded(next);
    onSubscriptionViewChange?.(next);
  };

  return (
    <div className="min-w-0 pl-5" data-testid="oki-analysis-recovery">
      <button
        type="button"
        onClick={onDescribe}
        data-testid="oki-guidance-action"
        className="chat-glass-chip inline-flex min-h-11 max-w-full cursor-pointer items-center rounded-full px-4 text-left text-sm font-medium hover:bg-[var(--glass-fill-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {en ? "Describe your product" : "Рассказать о продукте"}
      </button>
      <div
        className="mt-1 flex min-w-0 flex-wrap gap-x-1"
        role="group"
        aria-label={en ? "Subscription information" : "Информация о подписке"}
      >
        <button
          type="button"
          className={secondary}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setOpen(!expanded)}
        >
          {plansLabel}
        </button>
        <button
          type="button"
          className={secondary}
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setOpen(!expanded)}
        >
          {helpLabel}
        </button>
      </div>
      <div
        id={id}
        role="region"
        aria-label={helpLabel}
        hidden={!expanded}
        data-testid="oki-inline-subscription"
        className="my-1 min-w-0 max-w-[540px] space-y-3 break-words rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-fill)] px-3.5 py-3 text-[16px] leading-relaxed backdrop-blur-md"
      >
        {help && (
          <>
            <p>{help.intro}</p>
            {help.offers.length > 0 && (
              <dl className="space-y-2">
                {help.offers.map((offer) => (
                  <div key={offer.id}>
                    <dt className="font-medium">
                      {offer.label}
                      {offer.price && (
                        <>
                          {" "}
                          · <span className="whitespace-nowrap">{offer.price}</span>
                        </>
                      )}
                    </dt>
                    <dd className="text-muted-foreground">{offer.details}</dd>
                  </div>
                ))}
              </dl>
            )}
          </>
        )}
      </div>
    </div>
  );
}
