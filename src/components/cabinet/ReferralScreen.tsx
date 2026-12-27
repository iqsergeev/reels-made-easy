import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy, Gift, MessageCircle, Share2, Lock } from "lucide-react";
import { SUPPORT_TELEGRAM_URL } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  formatRub,
  REFERRAL_REWARD_PERCENT,
  referralLink,
  referralShareData,
  referralShareMessage,
  type ReferralHistoryItem,
  type ReferralSummary,
} from "@/lib/referral";
import { getReferralHistory, getReferralSummary } from "@/lib/referral.functions";
import { browserDeviceId } from "@/lib/referral-capture";

const card = "rounded-2xl border border-border bg-card p-4 sm:p-5";
const blackBtn =
  "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-5 text-[15px] font-medium text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const greyBtn =
  "inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 text-[15px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Кнопка «Пригласить друга» под тумблером автопилота в боковом меню и в шторке телефона. */
export function InviteFriendButton({
  active,
  onClick,
  className,
  locked,
}: {
  active?: boolean;
  onClick: () => void;
  className?: string;
  /** До распаковки: замок и подсказка, нажатие ведёт в чат (onClick задаёт кабинет). */
  locked?: boolean;
}) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="invite-friend"
      data-locked={locked || undefined}
      aria-label={locked ? `${t.nav.invite}. ${t.nav.lockedHint}` : undefined}
      title={locked ? t.nav.lockedHint : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl border border-border px-3 text-left text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-muted text-foreground" : "bg-card text-foreground hover:bg-muted",
        className,
      )}
    >
      <Gift className="size-[18px] shrink-0" aria-hidden="true" />
      <span className={cn("min-w-0 truncate", locked && "opacity-60")}>{t.nav.invite}</span>
      {locked && <Lock className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden="true" data-testid="invite-friend-lock" />}
    </button>
  );
}

function formatDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(lang === "en" ? "en-GB" : "ru-RU", { day: "numeric", month: "long", year: "numeric" });
}

export type ReferralScreenViewProps = {
  summary: ReferralSummary | null;
  history: ReferralHistoryItem[];
  origin: string;
  loading?: boolean;
  /** navigator.share есть (обычно телефон). Без него «Поделиться» копирует оффер со ссылкой. */
  canShare?: boolean;
};

/** Раздел «Пригласи друга»: ссылка, как работает, статистика и начисления. */
export function ReferralScreenView({ summary, history, origin, loading, canShare }: ReferralScreenViewProps) {
  const t = useT();
  const { lang } = useLang();
  const r = t.referralPage;
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const link = summary ? referralLink(origin, summary.code) : "";
  const percent = summary?.percent ?? REFERRAL_REWARD_PERCENT;
  // С 1.678 продления подписки начисляются всем, поэтому условия всегда с продлениями.
  // Ставка - фактическая ставка блогера из сводки (персональная, если задана).

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("ok");
      window.setTimeout(() => setCopied((c) => (c === "ok" ? null : c)), 2000);
    } catch {
      setCopied("fail");
    }
  };
  const [shareCopied, setShareCopied] = useState<"ok" | "fail" | null>(null);
  const copyOffer = async () => {
    try {
      await navigator.clipboard.writeText(referralShareMessage(r.shareText, link));
      setShareCopied("ok");
      window.setTimeout(() => setShareCopied((c) => (c === "ok" ? null : c)), 3000);
    } catch {
      setShareCopied("fail");
    }
  };
  const share = async () => {
    const data = referralShareData(r.shareText, link);
    const supported =
      canShare &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (typeof navigator.canShare !== "function" || navigator.canShare(data));
    if (!supported) return copyOffer();
    try {
      await navigator.share(data);
    } catch (e) {
      // Закрыли окно «Поделиться» - ничего не делаем; другая ошибка - копируем оффер.
      if (e instanceof Error && e.name === "AbortError") return;
      await copyOffer();
    }
  };

  const stats: [string, string, string][] = summary
    ? [
        ["clicks", r.clicks, String(summary.clicks)],
        ["invited", r.invited, String(summary.invited)],
        ["paid", r.paid, String(summary.paid)],
        ["hold", r.hold, formatRub(summary.hold)],
        ["available", r.available, formatRub(summary.available)],
        ["earned", r.earned, formatRub(summary.earned)],
        ...(summary.review > 0 ? ([["review", r.review, formatRub(summary.review)]] as [string, string, string][]) : []),
      ]
    : [];

  return (
    <div data-testid="referral-screen" className="max-w-[720px] pb-24">
      <h1 className="text-[32px] leading-tight">{r.title}</h1>

      {loading && !summary ? (
        <p className="mt-5 text-[15px] text-muted-foreground">{r.loading}</p>
      ) : !summary ? (
        <p className="mt-5 text-[15px] text-muted-foreground" data-testid="referral-unavailable">{r.unavailable}</p>
      ) : (
        <>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{r.leadRecurring(percent)}</p>

          <section className={cn("mt-5", card)} aria-label={r.linkLabel}>
            <label htmlFor="referral-link" className="text-[13px] font-medium text-muted-foreground">
              {r.linkLabel}
            </label>
            <input
              id="referral-link"
              readOnly
              value={link}
              data-testid="referral-link"
              onFocus={(e) => e.currentTarget.select()}
              className="mt-2 h-12 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-[16px] text-foreground"
            />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button type="button" className={cn(blackBtn, "w-full sm:w-auto")} onClick={() => void copy()} data-testid="referral-copy">
                {copied === "ok" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
                {copied === "ok" ? r.copied : r.copy}
              </button>
              <button type="button" className={cn(greyBtn, "w-full sm:w-auto")} onClick={() => void share()} data-testid="referral-share">
                <Share2 className="size-4" aria-hidden="true" />
                {r.share}
              </button>
            </div>
            {shareCopied === "ok" && (
              <p role="status" className="mt-2 text-[13px] text-muted-foreground" data-testid="referral-share-copied">
                {r.shareCopied}
              </p>
            )}
            {(copied === "fail" || shareCopied === "fail") && (
              <p role="alert" className="mt-2 text-[13px] text-destructive">
                {r.copyFailed}
              </p>
            )}
          </section>

          <section className={cn("mt-4", card)} aria-label={r.howTitle}>
            <h2 className="text-[15px] font-semibold">{r.howTitle}</h2>
            <ol className="mt-3 flex flex-col gap-2 text-[14px] text-muted-foreground">
              {r.howRecurring(percent).map((line, i) => (
                <li key={line} className="flex gap-3">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-[12px] font-bold text-foreground">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{line}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="mt-6" aria-label={r.statsTitle}>
            <h2 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{r.statsTitle}</h2>
            <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="referral-stats">
              {stats.map(([id, label, value]) => (
                <div key={id} data-stat={id} className="min-w-0 rounded-2xl border border-border bg-card p-3">
                  <dt className="text-[12px] text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-[18px] font-semibold text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
            <div className={cn("mt-2", card)} data-testid="referral-balance-note">
              <p className="text-[14px] text-muted-foreground">{r.payoutNote}</p>
              <a
                href={SUPPORT_TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="referral-contact-admin"
                className={cn(greyBtn, "mt-3 w-full sm:w-auto")}
              >
                <MessageCircle className="size-4" aria-hidden="true" />
                {r.contactAdmin}
              </a>
            </div>
          </section>

          <section className="mt-6 mb-8" aria-label={r.historyTitle}>
            <h2 className="px-1 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{r.historyTitle}</h2>
            {history.length === 0 ? (
              <p className={cn("mt-2 text-[14px] text-muted-foreground", card)} data-testid="referral-history-empty">
                {r.historyEmpty}
              </p>
            ) : (
              <ul className={cn(card, "mt-2 divide-y divide-border p-0 sm:p-0")} data-testid="referral-history">
                {history.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-medium">{h.friend}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {formatDate(h.at, lang)} · {h.recurring ? r.renewal : r.firstPayment}
                        {h.payment > 0 ? ` ${formatRub(h.payment)}` : ""}
                      </p>
                      <p className="text-[12px] text-muted-foreground" data-status={h.status} data-testid="referral-status">
                        {h.status === "hold"
                          ? r.status.hold(h.holdUntil ? formatDate(h.holdUntil, lang) : "")
                          : r.status[h.status]}
                      </p>
                    </div>
                    <span className={cn("shrink-0 text-[15px] font-semibold", h.status === "reversed" && "text-muted-foreground line-through")}>
                      +{formatRub(Math.abs(h.amount))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** Раздел кабинета ?section=referral: грузит сводку (код создаётся при первом открытии) и начисления. */
export function ReferralScreen() {
  const loadSummary = useServerFn(getReferralSummary);
  const loadHistory = useServerFn(getReferralHistory);
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [history, setHistory] = useState<ReferralHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
    let alive = true;
    void Promise.all([loadSummary({ data: { device: browserDeviceId() } }).catch(() => null), loadHistory().catch(() => [] as ReferralHistoryItem[])]).then(([s, h]) => {
      if (!alive) return;
      setSummary(s);
      setHistory(h);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [loadSummary, loadHistory]);

  return (
    <ReferralScreenView
      summary={summary}
      history={history}
      origin={typeof window === "undefined" ? "" : window.location.origin}
      loading={loading}
      canShare={canShare}
    />
  );
}
