import { Eyebrow } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { useT } from "@/lib/cabinet-i18n";

/** Экран вместо загрузки, когда демо израсходовано и подписки нет. */
export function DemoPaywall({ email, total }: { email: string | null; total: number }) {
  const t = useT();
  return (
    <section className="max-w-[760px]">
      <Eyebrow>{t.demoEnded.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">{t.demoEnded.title}</h1>
      <PaywallCard email={email} total={total} />
    </section>
  );
}
