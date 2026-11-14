import { Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { DEMO_REELS, subscriptionPrice } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/** Экран вместо загрузки, когда демо израсходовано и подписки нет. */
export function DemoPaywall({ email, total }: { email: string | null; total: number }) {
  const { lang } = useLang();
  const t = useT();
  return (
    <section className="max-w-[760px]">
      <Eyebrow>{t.demoEnded.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">{t.demoEnded.title}</h1>
      <Lead>{t.demoEnded.lead(DEMO_REELS, subscriptionPrice(lang))}</Lead>
      <PaywallCard email={email} total={total} />
    </section>
  );
}
