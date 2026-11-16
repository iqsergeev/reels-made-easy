import { ChevronRight, CreditCard, Gift, Settings } from "lucide-react";
import { Lead } from "./ChoiceChip";
import { NicheCard } from "./NicheCard";
import { InstagramAccountCard } from "./InstagramAccountCard";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { PaywallCard } from "./PaywallCard";
import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";
import type { Brief } from "@/lib/cabinet-content";
import type { Plan } from "@/lib/plan";

const card = "rounded-lg border border-border bg-card p-4 sm:p-5";
const section = "mb-8 max-w-[720px] scroll-mt-20";

export type ProfileSettingsProps = {
  brief: Brief;
  onBriefChange: (patch: Partial<Brief>) => void;
  onBriefSave: () => void;
  /** Instagram через Zernio: @username или пусто. */
  username: string;
  autopostActive: boolean;
  igBusy?: boolean;
  igError?: "connect" | "disconnect" | null;
  onConnect: () => void;
  onDisconnect: () => void;
  plan: Plan;
  /** Конец оплаченного тарифа (только у платных). */
  subscriptionExpiresAt?: string | null;
  /** «Продлить»: показать оплату в разделе «Тариф». */
  onRenew: () => void;
  /** Платный нажал «Продлить» — показываем карточку оплаты. */
  renewing?: boolean;
  email: string | null;
  /** Сколько роликов в партии по подписке (для карточки оплаты). */
  total: number;
  demoRemaining: number;
  /** Ссылка внизу вкладки: «Настройки аккаунта» (язык, почта, пароль, документы). */
  onOpenAccountSettings?: () => void;
  /** Для скриншотов и тестов. */
  now?: Date;
};

/**
 * Вкладка «Профиль»: только ниша, Instagram, тариф и остаток, реферальная ссылка.
 * Язык, почта, пароль и документы — в «Настройках аккаунта» (CabinetSettings), сюда
 * ведёт только ссылка внизу. «Студия» — сборка роликов, «Календарь» — готовые ролики.
 */
export function ProfileSettings(p: ProfileSettingsProps) {
  const t = useT();
  const active = p.plan === "active";

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>
      <Lead>{t.profile.lead}</Lead>

      <div id={profileAnchor("niche")} className="mt-7 scroll-mt-20">
        <NicheCard brief={p.brief} onChange={p.onBriefChange} onSave={p.onBriefSave} />
      </div>

      <InstagramAccountCard
        username={p.username}
        autopostActive={p.autopostActive}
        busy={p.igBusy ?? false}
        error={p.igError ?? null}
        onConnect={p.onConnect}
        onDisconnect={p.onDisconnect}
      />

      <section id={profileAnchor("plan")} aria-label={t.profile.planTitle} className={section}>
        <h3 className="text-[17px] font-semibold">{t.profile.planTitle}</h3>
        <div className={`mt-3 ${card}`}>
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <CreditCard className="size-4 shrink-0 text-brand" aria-hidden="true" />
            {active ? t.profile.planActive : t.profile.planDemo}
          </div>
          {!active && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t.profile.demoLeft(p.demoRemaining)}
            </p>
          )}
          {active && p.subscriptionExpiresAt && (
            <SubscriptionUntil
              expiresAt={p.subscriptionExpiresAt}
              onRenew={p.onRenew}
              now={p.now}
              className="mt-3"
            />
          )}
        </div>
        {(!active || p.renewing) && <PaywallCard email={p.email} total={p.total} />}
      </section>

      <section
        id={profileAnchor("referral")}
        aria-label={t.profile.referralTitle}
        className={section}
      >
        <h3 className="text-[17px] font-semibold">{t.profile.referralTitle}</h3>
        <div className={`mt-3 flex items-start gap-3 text-sm ${card}`}>
          <Gift className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          <div>
            <span className="mr-2 inline-flex min-h-5 items-center rounded-full bg-peach px-2 text-[11px] font-bold text-peach-foreground">
              {t.studio.soon}
            </span>
            <span className="text-muted-foreground">{t.profile.referralSoon}</span>
          </div>
        </div>
      </section>

      {p.onOpenAccountSettings && (
        <button
          type="button"
          onClick={p.onOpenAccountSettings}
          className={`flex w-full max-w-[720px] cursor-pointer items-center gap-3 text-left transition-colors hover:border-input ${card}`}
        >
          <Settings className="size-5 shrink-0 text-brand" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold">{t.settings.title}</span>
            <span className="block text-sm text-muted-foreground">{t.settings.lead}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    </>
  );
}
