import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Eye,
  KeyRound,
  MessageCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  DEFAULT_STATS_PERIOD,
  STATS_PERIODS,
  STATS_PLATFORMS,
  deltaPercent,
  stepShare,
  type Funnel,
  type MetricBlock,
  type Pair,
  type StatsPeriod,
} from "@/lib/stats";
import type { GetStatsResult } from "@/lib/stats.functions";

type Loader = (periodDays: StatsPeriod, accountId?: string | null) => Promise<GetStatsResult>;
type StatsAccountsList = Extract<GetStatsResult, { ok: true }>["accounts"];

/**
 * Раздел «Статистика»: три блока (просмотры, кодовые слова, комментарии) со сравнением с прошлым периодом
 * и разбивкой Instagram / TikTok, плюс воронка. Все цифры - одним запросом getStats.
 * Где данных нет (null) - «Нет данных», ничего не придумываем.
 */
export function StatsScreen({
  load,
  adminHints = false,
  onSubscribe,
}: {
  load: Loader;
  adminHints?: boolean;
  onSubscribe?: () => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const [period, setPeriod] = useState<StatsPeriod>(DEFAULT_STATS_PERIOD);
  const [res, setRes] = useState<GetStatsResult | null>(null);
  const [busy, setBusy] = useState(true);
  /** Один аккаунт Instagram или TikTok (0046); null - все вместе. */
  const [account, setAccount] = useState<string | null>(null);
  /** Список аккаунтов из последнего ответа: переключатель не пропадает на время загрузки. */
  const [accounts, setAccounts] = useState<StatsAccountsList>([]);
  const req = useRef(0);

  const fetchStats = useCallback(
    (p: StatsPeriod, acc: string | null) => {
      const id = ++req.current;
      setBusy(true);
      (acc ? load(p, acc) : load(p))
        .then((r) => {
          if (id !== req.current) return;
          setRes(r);
          if (r.ok) setAccounts(r.accounts ?? []);
        })
        .catch(() => {
          if (id === req.current) setRes({ ok: false, error: "load" });
        })
        .finally(() => {
          if (id === req.current) setBusy(false);
        });
    },
    [load],
  );

  useEffect(() => fetchStats(period, account), [fetchStats, period, account]);

  const fmt = (n: number) => n.toLocaleString(lang === "en" ? "en-US" : "ru-RU");
  const data = res && res.ok ? res : null;
  const none = data?.sources.analytics === "none";
  const analyticsOff =
    data &&
    (data.sources.analytics === "not_connected" || data.sources.analytics === "unavailable");
  const inboxOff =
    data && (data.sources.comments === "not_connected" || data.sources.comments === "unavailable");
  const pending = data && !none && data.sources.analytics === "pending";

  return (
    <div className="w-full min-w-0 max-w-[960px]" data-testid="stats-screen">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight">{t.stats.title}</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">{t.stats.lead}</p>
        </div>
        <div
          role="tablist"
          aria-label={t.stats.periodAria}
          className="flex w-full min-w-0 max-w-full flex-wrap gap-1 rounded-full border border-border bg-card p-1 sm:w-auto"
        >
          {STATS_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={p === period}
              onClick={() => setPeriod(p)}
              className={cn(
                "min-h-9 min-w-0 flex-1 cursor-pointer rounded-full px-2.5 text-[13px] font-semibold transition-colors sm:flex-none sm:px-3.5",
                p === period
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.stats.period(p)}
            </button>
          ))}
        </div>
      </div>

      {accounts.length > 1 && (
        <div
          role="tablist"
          aria-label={t.stats.accountsAria}
          className="mt-4 flex w-full min-w-0 max-w-full flex-wrap gap-1.5"
          data-testid="stats-accounts"
        >
          {[{ id: null as string | null, label: t.stats.allAccounts }, ...accounts.map((acc) => ({ id: acc.id as string | null, label: `${acc.platform === "tiktok" ? "TikTok" : "Instagram"} @${acc.username || acc.id}` }))].map((item) => (
            <button
              key={item.id ?? "all"}
              type="button"
              role="tab"
              aria-selected={item.id === account}
              onClick={() => setAccount(item.id)}
              className={cn(
                "min-h-9 max-w-full cursor-pointer whitespace-normal break-words rounded-full border border-border px-3 py-1 text-[13px] font-semibold transition-colors",
                item.id === account
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {res && !res.ok && res.error === "subscription_required" && (
        <div
          className="mt-6 rounded-2xl border border-border bg-card p-5 text-[15px]"
          data-testid="stats-subscription-required"
        >
          <p className="font-semibold text-foreground">{t.stats.paywallTitle}</p>
          <p className="mt-1.5 text-[14px] text-muted-foreground">{t.stats.paywallText}</p>
          {onSubscribe && (
            <Button size="sm" className="mt-4" onClick={onSubscribe} data-testid="stats-subscribe-btn">
              {t.stats.paywallCta}
            </Button>
          )}
        </div>
      )}

      {res && !res.ok && res.error !== "subscription_required" && (
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 text-[15px]">
          <p>{t.stats.loadError}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => fetchStats(period, account)}>
            {t.stats.retry}
          </Button>
        </div>
      )}

      {!res && busy && <p className="mt-6 text-muted-foreground">{t.stats.loading}</p>}

      {data && (
        <div className={cn("transition-opacity", busy && "opacity-60")} aria-busy={busy}>
          {(none || analyticsOff || pending) && (
            <p
              className="mt-5 rounded-2xl border border-border bg-card px-4 py-3 text-[14px] text-muted-foreground"
              data-testid="stats-note"
            >
              {none ? t.stats.nonePublished : pending ? t.stats.pending : t.stats.notConnected}
            </p>
          )}
          {adminHints && (analyticsOff || inboxOff) && (
            <ul
              className="mt-3 space-y-1 text-[13px] text-muted-foreground"
              data-testid="stats-admin-hint"
            >
              {analyticsOff && <li>{t.stats.adminAnalytics}</li>}
              {inboxOff && <li>{t.stats.adminInbox}</li>}
            </ul>
          )}

          <div className="mt-5 grid gap-3 md:grid-cols-3">
            <MetricCard
              icon={Eye}
              title={t.stats.views}
              block={data.views}
              fmt={fmt}
              testId="stats-views"
            />
            <MetricCard
              icon={KeyRound}
              title={t.stats.codeWords}
              block={data.codeWords}
              fmt={fmt}
              testId="stats-codewords"
              {...(inboxOff && !none
                ? { emptyHint: t.stats.codeWordsSoon }
                : {})}
            />
            <MetricCard
              icon={MessageCircle}
              title={t.stats.comments}
              block={data.comments}
              fmt={fmt}
              testId="stats-comments"
            />
          </div>

          <section
            className="mt-3 rounded-2xl border border-border bg-card p-4"
            aria-label={t.stats.posts}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[15px] font-semibold">{t.stats.posts}</h2>
              <Delta pair={data.posts.total} />
            </div>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[14px]">
              <span>
                {t.stats.total}: <b>{fmt(data.posts.total.current ?? 0)}</b>
              </span>
              {STATS_PLATFORMS.map((pl) => (
                <span key={pl} className="text-muted-foreground">
                  {t.stats[pl]}:{" "}
                  <b className="text-foreground">{fmt(data.posts.byPlatform[pl].current ?? 0)}</b>
                </span>
              ))}
            </div>
          </section>

          <section
            className="mt-3 rounded-2xl border border-border bg-card p-4"
            data-testid="stats-funnel"
          >
            <h2 className="text-[15px] font-semibold">{t.stats.funnelTitle}</h2>
            <div className="mt-3 grid gap-4 md:grid-cols-3">
              {(["total", ...STATS_PLATFORMS] as const).map((key) => (
                <FunnelColumn
                  key={key}
                  title={key === "total" ? t.stats.total : t.stats[key]}
                  funnel={data.funnel[key]}
                  fmt={fmt}
                />
              ))}
            </div>
            <p className="mt-3 text-[12px] text-muted-foreground">{t.stats.watchedHint}</p>
          </section>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[12px] text-muted-foreground">
            <span className="min-w-0 break-words">
              {data.syncedAt
                ? t.stats.syncedAt(
                    new Date(data.syncedAt).toLocaleString(lang === "en" ? "en-US" : "ru-RU", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  )
                : ""}
            </span>
            <button
              type="button"
              onClick={() => fetchStats(period, account)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-2 hover:text-foreground"
            >
              <RefreshCw className={cn("size-3.5", busy && "animate-spin")} aria-hidden="true" />
              {t.stats.retry}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  function Delta({ pair }: { pair: Pair }) {
    const days = data?.periodDays ?? period;
    const d = deltaPercent(pair.current, pair.previous);
    if (d === null) {
      // Процент не посчитать: прошлый период пустой (0) или цифр за него нет - так и пишем.
      if (pair.current === null) return null;
      return (
        <span className="min-w-0 break-words text-[12px] text-muted-foreground" data-testid="stats-compare">
          {pair.previous === null ? t.stats.prevNone(days) : t.stats.prevZero(days)}
        </span>
      );
    }
    const up = d >= 0;
    const Icon = up ? ArrowUpRight : ArrowDownRight;
    return (
      <span
        className={cn(
          "inline-flex max-w-full flex-wrap items-center gap-0.5 text-[12px] font-semibold",
          up ? "text-foreground" : "text-muted-foreground",
        )}
      >
        <Icon className="size-3.5" aria-hidden="true" />
        {up ? "+" : ""}
        {d}%{" "}
        <span className="font-normal text-muted-foreground" data-testid="stats-compare">
          {t.stats.vsPrev(days, fmt(pair.previous ?? 0))}
        </span>
      </span>
    );
  }

  function MetricCard({
    icon: Icon,
    title,
    block,
    fmt,
    testId,
    emptyLabel,
    emptyHint,
  }: {
    icon: typeof Eye;
    title: string;
    block: MetricBlock;
    fmt: (n: number) => string;
    testId: string;
    emptyLabel?: string;
    emptyHint?: string;
  }) {
    const cur = block.total.current;
    return (
      <section
        className="rounded-2xl border border-border bg-card p-4"
        data-testid={testId}
        aria-label={title}
      >
        <div className="flex items-center gap-2 text-[14px] font-semibold text-muted-foreground">
          <Icon className="size-4" aria-hidden="true" />
          {title}
        </div>
        <div className="mt-2 break-words text-[clamp(1.25rem,8vw,1.875rem)] font-bold leading-tight">
          {cur === null ? (
            <span className="text-[20px] text-muted-foreground">
              {emptyLabel ?? t.stats.noData}
            </span>
          ) : (
            fmt(cur)
          )}
        </div>
        <div className="mt-2 min-h-5">
          {cur !== null ? (
            <Delta pair={block.total} />
          ) : emptyHint ? (
            <span className="text-[12px] text-muted-foreground">{emptyHint}</span>
          ) : null}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-[13px]">
          {STATS_PLATFORMS.map((pl) => {
            const v = block.byPlatform[pl].current;
            const d = deltaPercent(v, block.byPlatform[pl].previous);
            return (
              <div key={pl} className="min-w-0">
                <dt className="text-muted-foreground">{t.stats[pl]}</dt>
                <dd className="break-words font-semibold">
                  {v === null ? (
                    <span className="font-normal text-muted-foreground">{t.stats.noData}</span>
                  ) : (
                    fmt(v)
                  )}
                  {d !== null && (
                    <span
                      className={cn(
                        "ml-1 text-[11px]",
                        d >= 0 ? "text-foreground" : "text-muted-foreground",
                      )}
                    >
                      {d >= 0 ? "+" : ""}
                      {d}%
                    </span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
    );
  }

  function FunnelColumn({
    title,
    funnel,
    fmt,
  }: {
    title: string;
    funnel: Funnel;
    fmt: (n: number) => string;
  }) {
    const steps: Array<{ label: string; value: number | null }> = [
      { label: t.stats.funnelViews, value: funnel.views },
      { label: t.stats.funnelWatched, value: funnel.watched },
      { label: t.stats.funnelCodeWords, value: funnel.codeWords },
      { label: t.stats.funnelComments, value: funnel.comments },
    ];
    return (
      <div className="min-w-0">
        <h3 className="text-[13px] font-semibold text-muted-foreground">{title}</h3>
        <ol className="mt-2 space-y-2">
          {steps.map((s, i) => {
            const share = i === 0 ? null : stepShare(s.value, funnel.views);
            const width = i === 0 ? (s.value ? 100 : 0) : (share ?? 0);
            return (
              <li key={s.label}>
                <div className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span className="min-w-0 break-words">{s.label}</span>
                  <span className="shrink-0 font-semibold">
                    {s.value === null ? (
                      <span className="font-normal text-muted-foreground">{t.stats.noData}</span>
                    ) : (
                      fmt(s.value)
                    )}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-foreground/80"
                    style={{ width: `${Math.min(100, width)}%` }}
                  />
                </div>
                {share !== null && (
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {t.stats.funnelShare(share)}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    );
  }
}
