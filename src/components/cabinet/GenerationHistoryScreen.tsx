import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, History, Loader2 } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { formatCredits } from "@/lib/credits";
import { getMyGenerationHistory } from "@/lib/generation-history.functions";
import {
  historyModelName,
  type HistoryItem,
  type HistoryOp,
  type MonthSummary,
} from "@/lib/generation-history";

export const GENERATION_HISTORY_PAGE_SIZE = 20;

type Dict = ReturnType<typeof useT>["generationHistory"];

export function historyOpLabel(s: Dict, item: Pick<HistoryItem, "op" | "model" | "count">): string {
  const base: Record<HistoryOp, string> = {
    video: s.opVideo,
    image: s.opImage,
    carousel: s.opCarousel,
    avatar: s.opAvatar,
    storyboard: s.opStoryboard,
    oki: s.opOki,
    guide: s.opGuide,
    hooks: s.opHooks,
    yapping: s.opYapping,
    grant: s.opGrant,
    topup: s.opTopup,
    refund: s.opRefund,
    other: s.opOther,
  };
  let label = base[item.op] ?? s.opOther;
  const model = historyModelName(item.model);
  if (model && (item.op === "video" || item.op === "image" || item.op === "avatar"))
    label += " - " + model;
  if (item.op === "image" && item.count > 1) label += " - " + s.pieces(item.count);
  return label;
}

function statusLabel(s: Dict, item: HistoryItem): string {
  switch (item.status) {
    case "processing":
      return s.statusProcessing;
    case "failed": {
      const refunded = typeof item.refundedCredits === "number" && item.refundedCredits > 0 ? item.refundedCredits : 0;
      if (item.failReason === "timeout") {
        return refunded > 0 ? s.statusTimeoutRefunded(formatCredits(refunded), refunded) : s.statusTimeout;
      }
      if (refunded > 0) {
        return s.statusFailedRefunded(formatCredits(refunded), refunded);
      }
      return s.statusFailed;
    }
    case "refund":
      return s.statusRefund;
    case "credited":
      return s.statusCredited;
    default:
      return s.statusDone;
  }
}

function creditsLabel(item: HistoryItem): string {
  if (item.credits === null || item.status === "failed") return "-";
  const v = formatCredits(Math.abs(item.credits));
  return item.credits > 0 ? "+" + v : "-" + v;
}

function formatWhen(iso: string, lang: string): string {
  return new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type GenerationHistoryViewProps = {
  items: HistoryItem[] | null;
  month: MonthSummary | null;
  error?: boolean;
};

/** Экран «История генераций» без загрузки - для тестов и превью. */
export function GenerationHistoryView({ items, month, error }: GenerationHistoryViewProps) {
  const t = useT();
  const { lang } = useLang();
  const s = t.generationHistory;
  const [page, setPage] = useState(0);
  const total = items?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / GENERATION_HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const slice = useMemo(
    () =>
      (items ?? []).slice(
        safePage * GENERATION_HISTORY_PAGE_SIZE,
        (safePage + 1) * GENERATION_HISTORY_PAGE_SIZE,
      ),
    [items, safePage],
  );

  return (
    <div data-testid="generation-history" className="mx-auto w-full min-w-0 max-w-[860px]">
      <div className="flex min-w-0 items-center gap-3">
        <History className="size-6 shrink-0" aria-hidden="true" />
        <h1 className="min-w-0 truncate text-[26px] font-semibold leading-tight sm:text-[32px]">
          {s.title}
        </h1>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{s.lead}</p>

      {error ? (
        <p
          role="alert"
          className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground"
        >
          {s.loadError}
        </p>
      ) : !items || !month ? (
        <p role="status" className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {s.loading}
        </p>
      ) : (
        <>
          <section
            data-testid="generation-history-month"
            className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <h2 className="text-[15px] font-semibold">{s.monthTitle}</h2>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { id: "operations", label: s.operations, value: String(month.operations) },
                { id: "spent", label: s.spent, value: formatCredits(month.spent) },
                { id: "failed", label: s.failed, value: String(month.failed) },
              ].map((c) => (
                <div
                  key={c.id}
                  data-testid={"generation-history-" + c.id}
                  className="min-w-0 rounded-xl bg-muted/60 px-3 py-2.5"
                >
                  <div className="truncate text-[11px] text-muted-foreground sm:text-[12px]">
                    {c.label}
                  </div>
                  <div className="mt-0.5 truncate text-[20px] font-semibold tabular-nums sm:text-[24px]">
                    {c.value}
                  </div>
                </div>
              ))}
            </div>
            {month.byOp.length > 0 && (
              <div
                className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5"
                data-testid="generation-history-by-type"
              >
                <span className="text-[12px] text-muted-foreground">{s.byType}:</span>
                {month.byOp.map((b) => (
                  <span
                    key={b.op}
                    className="max-w-full truncate rounded-full bg-[var(--pill)] px-2.5 py-1 text-[12px] text-foreground"
                  >
                    {historyOpLabel(s, { op: b.op, model: null, count: 1 })} -{" "}
                    {formatCredits(b.spent)}
                  </span>
                ))}
              </div>
            )}
          </section>

          {total === 0 ? (
            <p
              data-testid="generation-history-empty"
              className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground"
            >
              {s.empty}
            </p>
          ) : (
            <>
              {/* Телефон: карточки, без горизонтальной прокрутки. */}
              <ul
                className="mt-5 flex flex-col gap-2 sm:hidden"
                data-testid="generation-history-cards"
              >
                {slice.map((item) => (
                  <li
                    key={item.id}
                    className="min-w-0 rounded-2xl border border-border bg-card p-3.5"
                    data-testid="generation-history-card"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <span className="min-w-0 break-words text-[14px] font-medium">
                        {historyOpLabel(s, item)}
                      </span>
                      <span className="shrink-0 text-[14px] font-semibold tabular-nums">
                        {creditsLabel(item)}
                      </span>
                    </div>
                    <div className="mt-1 flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-0.5 text-[12px] text-muted-foreground">
                      <span className="tabular-nums">{formatWhen(item.at, lang)}</span>
                      <span className="min-w-0 break-words">{statusLabel(s, item)}</span>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Планшет и компьютер: таблица. */}
              <div className="mt-5 hidden overflow-hidden rounded-2xl border border-border bg-card sm:block">
                <table
                  className="w-full table-fixed text-left text-[14px]"
                  data-testid="generation-history-table"
                >
                  <thead className="text-[12px] text-muted-foreground">
                    <tr className="border-b border-border">
                      <th className="w-[22%] px-4 py-3 font-medium">{s.colDate}</th>
                      <th className="px-4 py-3 font-medium">{s.colOp}</th>
                      <th className="w-[26%] px-4 py-3 font-medium">{s.colStatus}</th>
                      <th className="w-[14%] px-4 py-3 text-right font-medium">{s.colCredits}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b border-border last:border-b-0"
                        data-testid="generation-history-row"
                      >
                        <td className="px-4 py-3 tabular-nums text-muted-foreground">
                          {formatWhen(item.at, lang)}
                        </td>
                        <td className="break-words px-4 py-3">{historyOpLabel(s, item)}</td>
                        <td
                          className={cn(
                            "break-words px-4 py-3",
                            item.status === "failed" ? "text-muted-foreground" : "",
                          )}
                        >
                          {statusLabel(s, item)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums">
                          {creditsLabel(item)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {pages > 1 && (
                <nav
                  className="mt-4 flex min-w-0 items-center justify-between gap-2"
                  aria-label={s.title}
                  data-testid="generation-history-pagination"
                >
                  <button
                    type="button"
                    data-testid="generation-history-prev"
                    disabled={safePage === 0}
                    onClick={() => setPage(safePage - 1)}
                    className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border border-border px-3 text-[14px] disabled:cursor-default disabled:opacity-40"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                    {s.prev}
                  </button>
                  <span
                    className="min-w-0 truncate text-[13px] text-muted-foreground"
                    data-testid="generation-history-page"
                  >
                    {s.page(safePage + 1, pages)}
                  </span>
                  <button
                    type="button"
                    data-testid="generation-history-next"
                    disabled={safePage >= pages - 1}
                    onClick={() => setPage(safePage + 1)}
                    className="inline-flex h-10 cursor-pointer items-center gap-1 rounded-xl border border-border px-3 text-[14px] disabled:cursor-default disabled:opacity-40"
                  >
                    {s.next}
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** «История генераций»: загрузка своих операций. */
export function GenerationHistoryScreen() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [month, setMonth] = useState<MonthSummary | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    getMyGenerationHistory()
      .then((res) => {
        if (!alive) return;
        if (res.ok) {
          setItems(res.items);
          setMonth(res.month);
        } else setError(true);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);
  return <GenerationHistoryView items={items} month={month} error={error} />;
}
