import { useNavigate } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { currentEmail, signOut } from "@/lib/auth";
import { useT } from "@/lib/cabinet-i18n";
import { useEffect, useState } from "react";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";
import { AutopilotMusicSettings } from "./AutopilotMusicSettings";
import { ReelsModeToggle } from "./ReelsModeToggle";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { Button } from "@/components/ui/button";

/**
 * Раздел «Профиль»: почта и аватар-инициалы, статус подписки, краткая сводка
 * соцсетей, выход, режим Reels и музыка автопилота - те же переключатели
 * и то же сохранение, что в панели автопилота.
 */
export function CabinetProfile({
  email,
  plan,
  subscriptionExpiresAt,
  accounts,
  onOpenSocials,
  onOpenPlan,
}: {
  email: string | null;
  plan: "active" | "demo";
  subscriptionExpiresAt?: string | null;
  accounts: HandleAccount[];
  onOpenSocials: () => void;
  onOpenPlan: () => void;
}) {
  const t = useT();
  const navigate = useNavigate();
  const [shownEmail, setShownEmail] = useState(email);
  useEffect(() => {
    if (email) {
      setShownEmail(email);
      return;
    }
    let alive = true;
    void currentEmail().then((value) => {
      if (alive) setShownEmail(value);
    });
    return () => {
      alive = false;
    };
  }, [email]);

  const initials = shownEmail ? shownEmail.slice(0, 2).toUpperCase() : "-";

  async function onSignOut() {
    await signOut();
    void navigate({ to: "/" });
  }

  return (
    <div data-testid="cabinet-profile" className="mx-auto w-full max-w-[760px]">
      <h1 className="text-[32px] leading-tight">{t.profile.title}</h1>

      <section className="mt-6 rounded-2xl border border-border bg-card p-4" data-testid="profile-account-card">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-[13px] font-bold" aria-hidden="true">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{shownEmail ?? t.account.loading}</p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {plan === "active" ? t.profile.planActive : t.profile.planDemo}
            </p>
          </div>
        </div>
        {plan === "active" && subscriptionExpiresAt ? (
          <SubscriptionUntil expiresAt={subscriptionExpiresAt} onRenew={onOpenPlan} className="mt-3" />
        ) : (
          <Button type="button" variant="outline" className="mt-3 h-10 w-full rounded-xl" onClick={onOpenPlan}>
            {t.profile.toPlan}
          </Button>
        )}
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-4" data-testid="profile-socials-summary" aria-label={t.profile.socialsSummary}>
        <h2 className="text-[15px] font-semibold">{t.profile.socialsSummary}</h2>
        {accounts.length ? (
          <div className="mt-3">
            <AccountHandleList accounts={accounts} />
          </div>
        ) : (
          <p className="mt-2 text-[13px] text-muted-foreground">{t.profile.socialsEmpty}</p>
        )}
        <button
          type="button"
          onClick={onOpenSocials}
          className="mt-3 inline-flex h-10 items-center rounded-xl border border-border px-3 text-[13px] font-medium hover:bg-muted"
        >
          {t.profile.openSocials}
        </button>
      </section>

      <section className="mt-5 rounded-2xl border border-border bg-card p-4" data-testid="profile-reels-music">
        <ReelsModeToggle idPrefix="profile" />
        <AutopilotMusicSettings className="mt-3 border-t border-border pt-3" />
      </section>

      <button
        type="button"
        onClick={() => void onSignOut()}
        data-testid="profile-sign-out"
        className="mt-5 inline-flex h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-[14px] font-medium text-destructive hover:bg-muted"
      >
        <LogOut className="size-4" aria-hidden="true" />
        {t.account.signOut}
      </button>
    </div>
  );
}
