import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Gift } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { profileAnchor } from "@/lib/profile-sections";
import { formatRub, referralLink, type ReferralSummary } from "@/lib/referral";
import { getReferralSummary } from "@/lib/referral.functions";

const card = "rounded-lg border border-border bg-card p-4 sm:p-5";

/** Сам блок: ссылка с копированием, приглашённые, оплатившие и начисленный баланс. */
export function ReferralCardView({ summary, origin }: { summary: ReferralSummary; origin: string }) {
  const t = useT();
  const link = referralLink(origin, summary.code);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  const stats: [string, string][] = [
    [t.profile.referralInvited, String(summary.invited)],
    [t.profile.referralPaid, String(summary.paid)],
    [t.profile.referralBalance, formatRub(summary.balance)],
  ];

  return (
    <section id={profileAnchor("referral")} aria-label={t.profile.referralTitle} className="mb-8 max-w-[720px] scroll-mt-20">
      <h3 className="text-[17px] font-semibold">{t.profile.referralTitle}</h3>
      <div className={`mt-3 text-sm ${card}`}>
        <p className="flex items-start gap-2 text-muted-foreground">
          <Gift className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
          {t.profile.referralLead}
        </p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            readOnly
            value={link}
            aria-label={t.profile.referralTitle}
            onFocus={(e) => e.currentTarget.select()}
            className="h-12 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-[15px] text-foreground"
          />
          <Button type="button" size="lg" className="h-12 w-full sm:w-auto" onClick={() => void copy()}>
            {copied === "ok" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied === "ok" ? t.profile.referralCopied : t.profile.referralCopy}
          </Button>
        </div>
        {copied === "fail" && (
          <p role="alert" className="mt-2 text-[13px] text-destructive">
            {t.profile.referralCopyFailed}
          </p>
        )}
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-md bg-muted/50 p-3">
              <dt className="text-[12px] text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-[17px] font-semibold text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[13px] text-muted-foreground">{t.profile.referralPayout}</p>
      </div>
    </section>
  );
}

/**
 * «Реферальная ссылка» в «Профиле». По умолчанию скрыта у всех: показываем,
 * только если для пользователя включён флаг (public.referrers, миграция 0023).
 */
export function ReferralCard() {
  const load = useServerFn(getReferralSummary);
  const [summary, setSummary] = useState<ReferralSummary | null>(null);

  useEffect(() => {
    let alive = true;
    void load()
      .then((s) => {
        if (alive) setSummary(s);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [load]);

  if (!summary) return null;
  return <ReferralCardView summary={summary} origin={window.location.origin} />;
}
