/**
 * «Обратная связь» в админ-панели (/admin?tab=feedback, 1.238): что клиенты просят у OKI.
 * Разделы, внутри - темы по убыванию числа упоминаний, цитаты, фильтр по датам и выгрузка в CSV.
 * Данные отдаёт сервер только администратору (user_features.is_admin), клиентам страница недоступна.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { classifyPendingOkiFeedback, getOkiFeedbackReport } from "@/lib/oki-feedback.functions";
import {
  PENDING_ID,
  RATING_ONLY_ID,
  buildFeedbackReport,
  feedbackCsv,
  type ReportCluster,
  type ReportRow,
} from "@/lib/oki-feedback";

type Preset = "7" | "30" | "90" | "all" | "custom";

const DAY = 24 * 60 * 60 * 1000;

function dayStart(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
function dayEnd(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}T23:59:59.999`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}
function ymd(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function FeedbackAdmin() {
  const [preset, setPreset] = useState<Preset>("30");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [clusters, setClusters] = useState<ReportCluster[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const range = useMemo(() => {
    if (preset === "all") return { from: null, to: null };
    if (preset === "custom") return { from: dayStart(from), to: dayEnd(to) };
    return { from: new Date(Date.now() - Number(preset) * DAY).toISOString(), to: null };
  }, [preset, from, to]);

  const load = useCallback(
    async (classify: boolean) => {
      try {
        if (classify) await classifyPendingOkiFeedback().catch(() => null);
        const r = await getOkiFeedbackReport({ data: range });
        if (!r.ok) {
          setState("error");
          return;
        }
        setRows(r.rows);
        setClusters(r.clusters);
        setTruncated(r.truncated);
        setPending(r.pending);
        setState("ok");
      } catch {
        setState("error");
      }
    },
    [range],
  );

  useEffect(() => {
    setState("loading");
    void load(true);
  }, [load]);

  const report = useMemo(() => buildFeedbackReport(rows, clusters), [rows, clusters]);

  const download = () => {
    const blob = new Blob([feedbackCsv(rows, clusters)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `xreels-feedback-${ymd(Date.now())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const presets: { id: Preset; label: string }[] = [
    { id: "7", label: "7 дней" },
    { id: "30", label: "30 дней" },
    { id: "90", label: "90 дней" },
    { id: "all", label: "Всё время" },
    { id: "custom", label: "Свой период" },
  ];

  return (
    <section className="min-w-0 space-y-5" data-testid="admin-feedback">
      <p className="text-sm text-muted-foreground">
        OKI сам иногда спрашивает клиентов, что улучшить. Ответы раскладываются по разделам и темам,
        похожие пожелания сводятся в одну тему со счётчиком. Сверху - то, что называли чаще всего.
      </p>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              if (p.id === "custom" && !from) setFrom(ymd(Date.now() - 30 * DAY));
              setPreset(p.id);
            }}
            aria-pressed={preset === p.id}
            data-testid={`feedback-range-${p.id}`}
            className={cn(
              "min-h-10 cursor-pointer rounded-full border px-3 py-1.5 text-sm font-semibold",
              preset === p.id
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      {preset === "custom" && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            С
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              data-testid="feedback-from"
              className="min-h-10 rounded-md border border-border bg-card px-2 text-[16px]"
            />
          </label>
          <label className="flex items-center gap-2">
            По
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              data-testid="feedback-to"
              className="min-h-10 rounded-md border border-border bg-card px-2 text-[16px]"
            />
          </label>
        </div>
      )}

      {state === "loading" && (
        <p className="text-sm text-muted-foreground" role="status">
          Загружаем…
        </p>
      )}
      {state === "error" && (
        <p className="text-sm text-muted-foreground" role="alert" data-testid="feedback-error">
          Не получилось загрузить сводку. Если таблицы ещё нет, она появится после обновления базы.
        </p>
      )}

      {state === "ok" && (
        <>
          <div className="grid min-w-0 grid-cols-3 gap-2 text-center" data-testid="feedback-totals">
            <Stat label="Ответов" value={String(report.total)} />
            <Stat label="Клиентов" value={String(report.people)} />
            <Stat
              label="Средняя оценка"
              value={report.avgRating == null ? "-" : `${report.avgRating} из 5`}
            />
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={download}
              disabled={rows.length === 0}
              data-testid="feedback-csv"
              className="min-h-10 cursor-pointer rounded-full bg-foreground px-4 py-2 text-sm font-semibold text-background disabled:cursor-not-allowed disabled:opacity-40"
            >
              Скачать CSV
            </button>
            {pending > 0 && (
              <span className="text-sm text-muted-foreground">
                Ещё не разобрано ответов: {pending}
              </span>
            )}
            {truncated && (
              <span className="text-sm text-muted-foreground">
                Показаны последние 5000 ответов, сузь период.
              </span>
            )}
          </div>

          {report.total === 0 && (
            <p className="text-sm text-muted-foreground" data-testid="feedback-empty">
              Пока нет ответов за этот период. OKI спрашивает после первого результата, не чаще раза
              в 5 дней.
            </p>
          )}

          {report.top.length > 0 && (
            <div
              className="min-w-0 rounded-lg border border-border bg-card p-4"
              data-testid="feedback-top"
            >
              <h2 className="text-base font-semibold">Что дорабатывать в первую очередь</h2>
              <ol className="mt-3 space-y-2">
                {report.top.map((c, i) => (
                  <li
                    key={`${c.section}-${c.id}`}
                    className="flex min-w-0 items-start gap-3 text-sm"
                  >
                    <span className="w-5 shrink-0 text-muted-foreground">{i + 1}.</span>
                    <span className="min-w-0 flex-1 break-words">
                      {c.title} <span className="text-muted-foreground">({c.sectionLabel})</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="min-w-0 space-y-3">
            {report.sections.map((s) => {
              const isOpen = open[s.id] ?? false;
              return (
                <div
                  key={s.id}
                  className="min-w-0 rounded-lg border border-border bg-card"
                  data-testid="feedback-section"
                >
                  <button
                    type="button"
                    onClick={() => setOpen((o) => ({ ...o, [s.id]: !isOpen }))}
                    aria-expanded={isOpen}
                    className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 px-4 py-3 text-left"
                  >
                    <span className="min-w-0 flex-1 break-words text-base font-semibold">
                      {s.label}
                    </span>
                    {s.avgRating != null && (
                      <span className="shrink-0 text-sm text-muted-foreground">
                        оценка {s.avgRating}
                      </span>
                    )}
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{s.count}</span>
                  </button>
                  {isOpen && (
                    <ul className="min-w-0 space-y-4 border-t border-border px-4 py-3">
                      {s.clusters.map((c) => (
                        <li key={c.id} className="min-w-0" data-testid="feedback-cluster">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="min-w-0 flex-1 break-words text-sm font-semibold">
                              {c.title}
                            </span>
                            <span
                              className="shrink-0 text-sm font-semibold tabular-nums"
                              data-testid="feedback-count"
                            >
                              {c.count}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[13px] text-muted-foreground">
                            {c.id === RATING_ONLY_ID || c.id === PENDING_ID
                              ? ""
                              : `Клиентов: ${c.people}`}
                            {c.avgRating != null
                              ? `${c.id === RATING_ONLY_ID || c.id === PENDING_ID ? "" : ", "}оценка ${c.avgRating}`
                              : ""}
                          </p>
                          {c.quotes.length > 0 && (
                            <ul className="mt-1.5 space-y-1.5">
                              {c.quotes.map((q, i) => (
                                <li
                                  key={i}
                                  className="min-w-0 break-words border-l-2 border-border pl-3 text-[13px] leading-snug text-foreground/80"
                                >
                                  «{q.text}»{" "}
                                  <span className="text-muted-foreground">- {fmtDate(q.at)}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-2 py-3">
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-[12px] leading-tight text-muted-foreground">{label}</div>
    </div>
  );
}
