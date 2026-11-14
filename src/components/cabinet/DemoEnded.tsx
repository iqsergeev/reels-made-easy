import { Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { DEMO_REELS, SUBSCRIPTION_PRICE } from "@/lib/plan";
import { reelWord } from "@/lib/cabinet-content";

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
