import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Download, LoaderCircle, Lock, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceChip, Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import { DemoEndedCard } from "./DemoEnded";
import { PERIODS, reelWord, type Period, type PeriodId } from "@/lib/cabinet-content";
import { publishOutputs, type CabinetOutput } from "@/lib/cabinet.functions";
import { type Plan } from "@/lib/plan";

const STATUS: Record<string, string> = {
  published: "Опубликован",
  scheduled: "Запланирован",
  failed: "Не опубликован",
};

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
  paymentRequired,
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
  /** Демо израсходовано, подписки нет: следующая партия только после оплаты. */
  paymentRequired: boolean;
  /** «Создать ещё»: открыть загрузку новой партии. */
  onNewBatch: () => void;
}) {
  const demo = plan !== "active";
  const publish = useServerFn(publishOutputs);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function run(ids: string[], key: string, mode: "now" | "schedule") {
    setBusy(key);
    setMessage("");
    try {
      const res = await publish({ data: { batchId, outputIds: ids, mode, periodDays: period.days as 7 | 14 | 30 } });
      if (!res.ok) setMessage(res.error);
      else if (res.failed) setMessage(`Не получилось отправить ${res.failed} ${reelWord(res.failed)}. Попробуй ещё раз.`);
      else setMessage(mode === "now" ? "Отправили на публикацию." : `Разложили по расписанию на ${period.short}.`);
      onChanged();
    } catch {
      setMessage("Не получилось отправить. Попробуй ещё раз.");
    } finally {
      setBusy(null);
    }
  }

  const pending = outputs.filter((o) => o.publishStatus !== "published" && o.publishStatus !== "scheduled");

  return (
    <>
      <Eyebrow>{demo ? "Демо-партия" : "Партия готова"}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">
        {outputs.length} {reelWord(outputs.length)} готовы
      </h1>
      <Lead>
        {demo
          ? `Это демо: ${outputs.length} из ${totalOutputs} с водяным знаком. Полная партия без знака и публикация — по подписке.`
          : `Ниша «${nicheLabel}». Скачай ролики или опубликуй их в подключённый аккаунт.`}
      </Lead>

      {!demo && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <span className="text-sm text-muted-foreground">Расписание на:</span>
            {PERIODS.map((p) => (
              <ChoiceChip
                key={p.id}
                active={p.id === period.id}
                onClick={() => onPeriod(p.id)}
                className="h-11 rounded-full px-5 text-sm"
              >
                {p.label}
              </ChoiceChip>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              variant="hero"
              size="xl"
              disabled={!pending.length || busy !== null}
              onClick={() => run(pending.map((o) => o.id), "all", "schedule")}
            >
              {busy === "all" && <LoaderCircle className="animate-spin" />}
              Опубликовать все по расписанию
            </Button>
            <Button variant="outline" size="xl" onClick={onNewBatch}>
              Собрать следующую партию
            </Button>
          </div>
        </>
      )}
      {message && <p className="mt-3 text-sm text-muted-foreground" role="status">{message}</p>}

      {demo && outputs.length > 0 && (
        <p className="mt-6 flex items-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          Скачать ролики можно уже сейчас. Публикация через календарь откроется после оплаты.
        </p>
      )}
      {outputs.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground" role="status">
          Партия собрана, но ролики не загрузились. Нажми «Обновить» или обнови страницу.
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
                  Превью не загрузилось. Обнови страницу.
                </div>
              )}
              {demo && (
                <span className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-xs font-bold uppercase tracking-wider text-white/70">
                  Хитрые Reels · демо
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 px-1 text-xs font-semibold text-brand">
              <CheckCircle2 className="size-3.5" aria-hidden="true" /> Готово
            </div>
            <div className="px-1 text-sm font-medium leading-snug">{o.hook}</div>
            {STATUS[o.publishStatus] && (
              <div className="px-1 text-xs text-muted-foreground">
                {STATUS[o.publishStatus]}
                {o.scheduledFor && o.publishStatus === "scheduled"
                  ? ` · ${new Date(o.scheduledFor).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="flex-1">
                <a href={o.downloadUrl || o.url} download={`reel-${o.sequence}.mp4`} target="_blank" rel="noreferrer">
                  <Download /> Скачать
                </a>
              </Button>
              {!demo && o.publishStatus !== "published" && o.publishStatus !== "scheduled" && (
                <Button
                  size="sm"
                  className="flex-1"
                  disabled={busy !== null}
                  onClick={() => run([o.id], o.id, "now")}
                >
                  {busy === o.id ? <LoaderCircle className="animate-spin" /> : <Send />} Опубликовать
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
                  <Lock aria-hidden="true" /> Опубликовать через календарь
                </Button>
              )}
            </div>
            {demo && (
              <p id={`lock-${o.id}`} className="px-1 text-[11px] leading-snug text-muted-foreground">
                Откроется после оплаты подписки
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Следующий шаг после демо — оплата. */}
      {demo && <DemoEndedCard paymentRequired={paymentRequired} onNext={onNewBatch} />}
      {demo && <PaywallCard email={email} total={totalOutputs} />}
    </>
  );
}
