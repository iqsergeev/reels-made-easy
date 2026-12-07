import { Eyebrow } from "./ChoiceChip";
import { ProfileGate } from "./ProfileGate";
import { useT } from "@/lib/cabinet-i18n";
import { OkiSalesCard } from "./OkiSalesCard";

/**
 * Экран вместо загрузки, когда демо израсходовано и подписки нет.
 * Тарифы и оплата — во вкладке «Настройки профиля», здесь только кнопка туда.
 */
export function DemoPaywall({ onOpenPlan }: { onOpenPlan: () => void }) {
  const t = useT();
  return (
    <section className="max-w-[760px]">
      <Eyebrow>{t.demoEnded.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">{t.demoEnded.title}</h1>
      {/* Упёрся в лимит: OKI спокойно говорит, что дальше, без давления (платным не показывается). */}
      <OkiSalesCard point="limit" onOpenSubscription={onOpenPlan} className="mt-6" />
      <ProfileGate className="mt-6" text={t.profile.planGate} action={t.profile.toPlan} onAction={onOpenPlan} />
    </section>
  );
}
