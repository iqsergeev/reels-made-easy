import { Lock, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { DEMO_REELS, SUBSCRIPTION_PRICE } from "@/lib/plan";
import { reelWord } from "@/lib/cabinet-content";

/** Плашка «демо закончилось» с кнопкой следующей партии.
 *  Без подписки кнопка ведёт к оплате, с подпиской — к загрузке подложек. */
export function DemoEndedCard({
  paymentRequired,
  onNext,
}: {
  paymentRequired: boolean;
  onNext: () => void;
}) {
  function next() {
    if (!paymentRequired) {
      onNext();
      return;
    }
    document.getElementById("paywall")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section
      aria-label="Демо закончилось"
      className="mt-7 max-w-[760px] rounded-xl border border-border bg-card p-6"
    >
      <div className="flex items-center gap-2 text-brand">
        {paymentRequired ? (
          <Lock className="size-4" aria-hidden="true" />
        ) : (
          <Sparkles className="size-4" aria-hidden="true" />
        )}
        <Eyebrow>{paymentRequired ? "Демо закончилось" : "Подписка активна"}</Eyebrow>
      </div>
      <h2 className="mt-2 text-[22px] leading-tight">
        {paymentRequired
          ? `${DEMO_REELS} бесплатных ${reelWord(DEMO_REELS)} готовы`
          : "Можно собирать следующую партию"}
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {paymentRequired
          ? `Бесплатное демо — одна партия. Следующая собирается по подписке: ${SUBSCRIPTION_PRICE} в месяц, ролики целиком и без водяного знака, публикация в аккаунт.`
          : "Загрузи новые подложки — соберём партию целиком и без водяного знака."}
      </p>
      <Button
        variant="hero"
        size="xl"
        className="mt-5 h-auto min-h-14 w-full max-w-full whitespace-normal break-words px-4 py-3 text-center leading-snug sm:w-auto sm:px-8"
        onClick={next}
      >
        {paymentRequired
          ? `Создать следующую партию — ${SUBSCRIPTION_PRICE}/мес`
          : "Создать следующую партию"}
      </Button>
    </section>
  );
}

/** Экран вместо загрузки, когда демо израсходовано и подписки нет. */
export function DemoPaywall({ email, total }: { email: string | null; total: number }) {
  return (
    <section className="max-w-[760px]">
      <Eyebrow>Демо закончилось</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">Следующая партия — по подписке</h1>
      <Lead>
        Бесплатная партия ({DEMO_REELS} {reelWord(DEMO_REELS)} с водяным знаком) уже собрана. Оформи
        подписку за {SUBSCRIPTION_PRICE} в месяц — и сразу загружай новые подложки. Доступ откроется
        автоматически после оплаты.
      </Lead>
      <PaywallCard email={email} total={total} />
    </section>
  );
}
