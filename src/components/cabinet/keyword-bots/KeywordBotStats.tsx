import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { KEYWORD_BOT_PERIODS, type KeywordBot, type KeywordBotPeriod } from "@/lib/keyword-bots";
import type { KeywordBotStatsResult } from "@/lib/keyword-bots.functions";
import type { KeywordBotsApi } from "./api";

const LOG_COPY = {
  ru: {
    dm: "Директ",
    comment: "Комментарий",
    reason: {
      duplicate: "Этому человеку ссылка уже отправлялась, повторно не шлём",
      window: "Прошло время, когда соцсеть разрешает ответить",
      permission: "Нет доступа к сообщениям аккаунта, переподключи аккаунт",
      rate: "Соцсеть временно ограничила отправку",
      other: "Соцсеть не приняла сообщение",
    },
  },
  en: {
    dm: "Direct",
    comment: "Comment",
    reason: {
      duplicate: "This person already got the link, it is not sent again",
      window: "The reply window allowed by the network has passed",
      permission: "No access to the account messages, reconnect the account",
      rate: "The network temporarily limited sending",
      other: "The network did not accept the message",
    },
  },
};

export type StatsTab = "analytics" | "contacts";

/** Аналитика бота: период 7/30/всё, воронка «запустили - получили ссылку - открыли», график клиентов; и контакты. */
export function KeywordBotStats({
  bot,
  tab,
  onTab,
  api,
}: {
  bot: KeywordBot;
  tab: StatsTab;
  onTab: (t: StatsTab) => void;
  api: Pick<KeywordBotsApi, "stats">;
}) {
  const t = useT().keywordBots;
  const { lang } = useLang();
  const log = LOG_COPY[lang];
  const [period, setPeriod] = useState<KeywordBotPeriod>(7);
  const [res, setRes] = useState<KeywordBotStatsResult | null>(null);

  useEffect(() => {
    let alive = true;
    setRes(null);
    void api.stats(bot.id, period).then(
      (r) => alive && setRes(r),
      () => alive && setRes({ ok: false, error: "unavailable" }),
    );
    return () => {
      alive = false;
    };
  }, [api, bot.id, period]);

  const periodLabel = (p: KeywordBotPeriod) =>
    p === 7 ? t.period7 : p === 30 ? t.period30 : t.periodAll;

  return (
    <div className="min-w-0" data-testid="keyword-bot-stats">
      <div role="tablist" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(["analytics", "contacts"] as StatsTab[]).map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => onTab(id)}
            className={
              "min-h-10 rounded-lg text-sm font-medium " +
              (tab === id ? "bg-background shadow-sm" : "text-muted-foreground")
            }
          >
            {id === "analytics" ? t.statsTitle : t.contactsTitle}
          </button>
        ))}
      </div>

      <div role="radiogroup" aria-label={t.statsTitle} className="mt-3 flex flex-wrap gap-2">
        {KEYWORD_BOT_PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={period === p}
            onClick={() => setPeriod(p)}
            className={
              "min-h-9 rounded-full border px-3 text-sm " +
              (period === p
                ? "border-foreground bg-muted font-semibold"
                : "border-border text-muted-foreground")
            }
          >
            {periodLabel(p)}
          </button>
        ))}
      </div>

      {!res && (
        <div className="mt-6 flex justify-center text-muted-foreground">
          <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>
      )}
      {res && !res.ok && <p className="mt-6 text-sm text-destructive">{t.statsError}</p>}
      {res && res.ok && tab === "analytics" && <Analytics res={res} />}
      {res && res.ok && tab === "contacts" && (
        <ul
          className="mt-4 flex flex-col divide-y divide-border rounded-2xl border border-border bg-card"
          data-testid="keyword-bot-contacts"
        >
          {res.contacts.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">{t.contactsEmpty}</li>
          )}
          {res.contacts.map((c) => (
            <li key={c.id} className="flex min-w-0 items-center gap-3 p-3">
              <span className="h-8 w-8 shrink-0 rounded-full bg-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {c.commenterUsername ? `@${c.commenterUsername}` : c.commenterName || "-"}
                </div>
                <div className="truncate text-xs text-muted-foreground">{c.commentText || ""}</div>
                <div className="mt-0.5 break-words text-[11px] text-muted-foreground">
                  {[
                    c.source === "dm" ? log.dm : c.source === "comment" ? log.comment : null,
                    new Date(c.createdAt).toLocaleString(lang === "en" ? "en-US" : "ru-RU", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                {c.reason && (
                  <div className="mt-0.5 break-words text-[11px] text-muted-foreground">{log.reason[c.reason]}</div>
                )}
              </div>
              <span className="max-w-[40%] shrink-0 text-right text-xs text-muted-foreground">
                {c.clickedAt ? t.contactStatus.opened : t.contactStatus[c.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Analytics({ res }: { res: Extract<KeywordBotStatsResult, { ok: true }> }) {
  const t = useT().keywordBots;
  const steps = [
    { label: t.funnelStarted, value: res.started },
    { label: t.funnelGotLink, value: res.gotLink },
    { label: t.funnelOpened, value: res.opened },
  ];
  const top = Math.max(1, res.started);
  const max = Math.max(1, ...res.chart.map((c) => c.clients));
  return (
    <div className="mt-4 flex flex-col gap-4">
      <section
        className="rounded-2xl border border-border bg-card p-4"
        data-testid="keyword-bot-funnel"
      >
        {res.started === 0 && <p className="mb-3 text-sm text-muted-foreground">{t.statsEmpty}</p>}
        <ol className="flex flex-col gap-3">
          {steps.map((s, i) => (
            <li key={s.label} className="min-w-0">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{s.label}</span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {s.value}
                  {i > 0 && res.started > 0 ? (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">
                      {Math.round((s.value / top) * 100)}%
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-foreground"
                  style={{ width: `${Math.round((s.value / top) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="text-sm font-semibold">{t.chartTitle}</div>
        <div className="mt-3 flex h-32 min-w-0 items-end gap-[2px]" data-testid="keyword-bot-chart">
          {res.chart.map((c) => (
            <div
              key={c.day}
              title={t.chartDay(c.day.slice(5).split("-").reverse().join("."), c.clients)}
              className="min-w-0 flex-1 rounded-t bg-foreground/80"
              style={{
                height: `${Math.max(c.clients ? 6 : 2, Math.round((c.clients / max) * 100))}%`,
                opacity: c.clients ? 1 : 0.25,
              }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          <span>{res.chart[0]?.day.slice(5).split("-").reverse().join(".")}</span>
          <span>{res.chart.at(-1)?.day.slice(5).split("-").reverse().join(".")}</span>
        </div>
      </section>
      {res.truncated && <p className="text-xs text-muted-foreground">{t.statsTruncated}</p>}
    </div>
  );
}
