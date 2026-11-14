import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Download, LoaderCircle, Lock, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceChip, Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { PERIODS, type Period, type PeriodId } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";
import { publishOutputs, type CabinetOutput } from "@/lib/cabinet.functions";
import { type Plan } from "@/lib/plan";

/** Готовая партия: настоящие ролики текущей партии. В демо сервер отдаёт только три. */
export function BatchReady({
  plan,
  email,
  period,
  onPeriod,
  batchId,
  outputs,
  totalOutputs,
  nicheLabel,
  onChanged,
  onNewBatch,
}: {
  plan: Plan;
  email: string | null;
  period: Period;
  onPeriod: (id: PeriodId) => void;
  batchId: string;
  outputs: CabinetOutput[];
  totalOutputs: number;
  nicheLabel: string;
  onChanged: () => void;
  /** «Создать ещё»: открыть загрузку новой партии. */
  onNewBatch: () => void;
}) {
  const t = useT();
  const STATUS = t.ready.status;
  const demo = plan !== "active";
  const publish = useServerFn(publishOutputs);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function run(ids: string[], key: string, mode: "now" | "schedule") {
    setBusy(key);
    setMessage("");
    try {
      const res = await publish({ data: { batchId, outputIds: ids, mode, periodDays: period.days as 7 | 14 | 30 } });
      if (!res.ok) setMessage(t.serverError(res.error));
      else if (res.failed) setMessage(t.ready.failedSome(res.failed));
      else setMessage(mode === "now" ? t.ready.sentNow : t.ready.scheduled(t.periods[period.id].short));
      onChanged();
    } catch {
      setMessage(t.ready.errSend);
    } finally {
      setBusy(null);
    }
  }

  const pending = outputs.filter((o) => o.publishStatus !== "published" && o.publishStatus !== "scheduled");

  return (
    <>
      <Eyebrow>{demo ? t.ready.eyebrowDemo : t.ready.eyebrow}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">
        {t.ready.title(outputs.length)}
      </h1>
      <Lead>
        {demo
          ? t.ready.leadDemo(outputs.length, totalOutputs)
          : t.ready.lead(nicheLabel)}
      </Lead>

      {!demo && (
        <>
          <div className="mt-5 flex min-w-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
            <span className="text-sm text-muted-foreground">{t.ready.scheduleFor}</span>
            <div className="flex w-full min-w-0 gap-2 sm:w-auto sm:flex-wrap sm:gap-2.5">
              {PERIODS.map((p) => (
                <ChoiceChip
                  key={p.id}
                  active={p.id === period.id}
                  onClick={() => onPeriod(p.id)}
                  className="flex h-11 min-w-0 flex-1 items-center justify-center px-2 text-center text-xs sm:flex-none sm:rounded-full sm:px-5 sm:text-sm"
                >
                  {t.periods[p.id].label}
                </ChoiceChip>
              ))}
            </div>
          </div>
          <div className="mt-5 flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button
              variant="hero"
              size="xl"
              className="h-auto min-h-14 w-full min-w-0 max-w-full whitespace-normal px-4 text-center text-[13px] leading-snug sm:w-auto sm:px-8 sm:text-sm"
              disabled={!pending.length || busy !== null}
              onClick={() => run(pending.map((o) => o.id), "all", "schedule")}
            >
              {busy === "all" && <LoaderCircle className="animate-spin" />}
              {t.ready.publishAll}
            </Button>
            <Button variant="outline" size="xl" className="w-full min-w-0 max-w-full sm:w-auto" onClick={onNewBatch}>
              {t.ready.next}
            </Button>
          </div>
        </>
      )}
      {message && <p className="mt-3 text-sm text-muted-foreground" role="status">{message}</p>}

      {demo && outputs.length > 0 && (
        <p className="mt-6 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          {t.ready.demoLock}
        </p>
      )}
      {outputs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          {t.ready.noOutputs}
        </p>
      )}

      <div className="mt-8 grid max-w-[900px] grid-cols-2 gap-4 sm:grid-cols-3">
        {outputs.map((o) => (
          <div key={o.id} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2">
            <div className="relative aspect-[9/16] overflow-hidden rounded-md bg-muted">
              {o.url ? (
                <video src={o.url} controls playsInline preload="metadata" className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
                  {t.ready.noPreview}
                </div>
              )}
              {o.hook && (
                <span className="pointer-events-none absolute inset-x-[8%] top-1/2 -translate-y-1/2 text-center text-xs font-bold leading-snug text-white">
                  <span className="inline-block rounded-md bg-black/45 px-2 py-1 shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
                    {o.hook}
                  </span>
                </span>
              )}
              {demo && (
                <span className="pointer-events-none absolute inset-x-[8%] bottom-[11%] text-center text-[10px] font-bold uppercase tracking-wider text-white">
                  <span className="inline-block rounded-sm bg-black/40 px-1.5 py-0.5 shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
                    {t.ready.watermark}
                  </span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 px-1 text-xs font-semibold text-brand">
              <CheckCircle2 className="size-3.5" aria-hidden="true" /> {t.ready.done}
            </div>
            <div className="px-1 text-sm font-medium leading-snug">{o.hook}</div>
            {STATUS[o.publishStatus] && (
              <div className="px-1 text-xs text-muted-foreground">
                {STATUS[o.publishStatus]}
                {o.scheduledFor && o.publishStatus === "scheduled"
                  ? ` · ${new Date(o.scheduledFor).toLocaleString(t.locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="flex-1">
                <a href={o.downloadUrl || o.url} download={`reel-${o.sequence}.mp4`} target="_blank" rel="noreferrer">
                  <Download /> {t.ready.download}
                </a>
              </Button>
              {!demo && o.publishStatus !== "published" && o.publishStatus !== "scheduled" && (
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => run([o.id], o.id, "now")}
                >
                  {busy === o.id ? <LoaderCircle className="animate-spin" /> : <Send />} {t.ready.publish}
                </Button>
              )}
              {demo && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-auto min-h-8 w-full basis-full whitespace-normal py-1.5 text-xs"
                  aria-describedby={`lock-${o.id}`}
                  onClick={() =>
                    document.getElementById("paywall")?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                >
                  <Lock aria-hidden="true" /> {t.ready.publishCalendar}
                </Button>
              )}
            </div>
            {demo && (
              <p id={`lock-${o.id}`} className="px-1 text-[11px] leading-snug text-muted-foreground">
                {t.ready.afterPayment}
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Следующий шаг после демо — оплата. */}
      {demo && <PaywallCard email={email} total={totalOutputs} />}
    </>
  );
}
