import { useState, type ReactNode } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  PACKAGING_GOAL_MAX,
  missingPackagingBlocks,
  packagingRunning,
  type AccountPackaging as Report,
  type PackagingState,
} from "@/lib/account-packaging";

const CARD = "min-w-0 rounded-[20px] border border-border bg-card p-5";
const LABEL = "text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground";

function Block({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <article className={cn(CARD, wide && "md:col-span-2")} data-testid="packaging-block">
      <h3 className="text-[17px] font-semibold tracking-tight text-foreground">{title}</h3>
      <div className="mt-2.5 break-words text-[14px] leading-relaxed text-foreground/90">
        {children}
      </div>
    </article>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  if (!v) return null;
  return (
    <p>
      <span className="text-muted-foreground">{k}: </span>
      {v}
    </p>
  );
}

function ReportView({ r }: { r: Report }) {
  return (
    <div
      className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2"
      data-testid="packaging-report"
    >
      {r.priorities.length > 0 && (
        <Block title="Что сделать в первую очередь" wide>
          <ol className="list-decimal space-y-2 pl-5">
            {r.priorities.map((x, i) => (
              <li key={i}>
                <span className="font-medium">{x.step}</span>
                {x.when && <span className="text-muted-foreground"> · {x.when}</span>}
                {x.why && <p className="text-muted-foreground">{x.why}</p>}
              </li>
            ))}
          </ol>
        </Block>
      )}
      {r.positioning && (
        <Block title="Позиционирование">
          <p className="whitespace-pre-wrap">{r.positioning}</p>
        </Block>
      )}
      {r.offer && (
        <Block title="Предложение">
          <p className="whitespace-pre-wrap">{r.offer}</p>
        </Block>
      )}
      {r.segments.length > 0 && (
        <Block title="Сегменты аудитории" wide>
          <div className="grid min-w-0 gap-3 md:grid-cols-3">
            {r.segments.map((x, i) => (
              <div key={i} className="min-w-0 rounded-2xl border border-border p-3">
                <p className="font-medium">{x.name}</p>
                <Line k="Боль" v={x.pain} />
                <Line k="Хочет" v={x.want} />
                <Line k="Основание" v={x.basis || "гипотеза"} />
              </div>
            ))}
          </div>
        </Block>
      )}
      {r.names.length > 0 && (
        <Block title="Варианты имени профиля">
          <ul className="space-y-1.5">
            {r.names.map((x, i) => (
              <li key={i} className="rounded-xl bg-[var(--pill)] px-3 py-1.5">
                {x}
              </li>
            ))}
          </ul>
        </Block>
      )}
      {r.bios.length > 0 && (
        <Block title="Варианты шапки профиля">
          <ul className="space-y-2">
            {r.bios.map((x, i) => (
              <li key={i} className="whitespace-pre-wrap rounded-xl border border-border p-3">
                {x}
              </li>
            ))}
          </ul>
        </Block>
      )}
      {r.highlights.length > 0 && (
        <Block title="Актуальное" wide>
          <div className="space-y-2">
            {r.highlights.map((h, i) => (
              <details
                key={i}
                className="min-w-0 rounded-2xl border border-border p-3"
                open={i === 0}
                data-testid="packaging-highlight"
              >
                <summary className="cursor-pointer font-medium">
                  {h.title}{" "}
                  <span className="font-normal text-muted-foreground">
                    · сторис: {h.stories.length}
                  </span>
                </summary>
                {h.goal && <p className="mt-1.5 text-muted-foreground">{h.goal}</p>}
                <ol className="mt-2 list-decimal space-y-2 pl-5">
                  {h.stories.map((s, j) => (
                    <li key={j}>
                      <p>{s.text}</p>
                      <Line k="Визуал" v={s.visual} />
                      <Line k="Призыв" v={s.cta} />
                    </li>
                  ))}
                </ol>
              </details>
            ))}
          </div>
        </Block>
      )}
      {r.funnel.length > 0 && (
        <Block title="Воронка">
          <ol className="list-decimal space-y-1.5 pl-5">
            {r.funnel.map((x, i) => (
              <li key={i}>
                <span className="font-medium">{x.stage}</span>: {x.action}
              </li>
            ))}
          </ol>
        </Block>
      )}
      {r.rubrics.length > 0 && (
        <Block title="Рубрики и форматы">
          <ul className="space-y-2">
            {r.rubrics.map((x, i) => (
              <li key={i}>
                <p className="font-medium">{x.name}</p>
                <p className="text-muted-foreground">
                  {[x.format, x.frequency].filter(Boolean).join(" · ")}
                </p>
                <Line k="Пример" v={x.example} />
              </li>
            ))}
          </ul>
        </Block>
      )}
      {r.plan.length > 0 && (
        <Block title={"План на " + r.plan.length + " дней"} wide>
          <ol className="divide-y divide-border">
            {r.plan.map((x, i) => (
              <li key={i} className="flex min-w-0 gap-3 py-2">
                <span className="w-14 shrink-0 tabular-nums text-muted-foreground">
                  День {x.day}
                </span>
                <span className="min-w-0">
                  <span className="font-medium">{x.topic}</span>
                  <span className="block text-muted-foreground">
                    {[x.format, x.goal].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Block>
      )}
      {r.tests.length > 0 && (
        <Block title="Проверки гипотез" wide>
          <ol className="list-decimal space-y-3 pl-5">
            {r.tests.map((x, i) => (
              <li key={i}>
                <p className="font-medium">Гипотеза: {x.hypothesis}</p>
                <Line k="Вариант А" v={x.variantA} />
                <Line k="Вариант Б" v={x.variantB} />
                <Line k="Метрика" v={x.metric} />
                <Line k="База сравнения" v={x.baseline} />
              </li>
            ))}
          </ol>
        </Block>
      )}
      {r.questions.length > 0 && (
        <Block title="Что стоит уточнить" wide>
          <ul className="list-disc space-y-1 pl-5">
            {r.questions.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">
            Допиши ответы в поле цели аккаунта и обнови упаковку.
          </p>
        </Block>
      )}
    </div>
  );
}

export function AccountPackaging({
  state,
  onBuild,
}: {
  state: PackagingState | null | undefined;
  onBuild?: ((goal: string) => Promise<{ ok: boolean; error?: string }>) | undefined;
}) {
  const [goal, setGoal] = useState(state?.goal ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const running = packagingRunning(state);
  const report = state?.report ?? null;
  const failed = state?.status === "failed" || (state?.status === "running" && !running);
  const missing = report ? missingPackagingBlocks(report) : [];

  const build = async () => {
    if (!onBuild) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await onBuild(goal.trim());
      if (!r.ok)
        setNote(
          r.error === "cooldown"
            ? "Упаковку только что обновили. Попробуй чуть позже."
            : r.error === "busy"
              ? "Упаковка уже собирается."
              : "Не получилось запустить упаковку. Попробуй ещё раз.",
        );
    } catch {
      setNote("Не получилось запустить упаковку. Попробуй ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8" data-testid="analysis-packaging">
      <h2 className="text-[19px] font-semibold tracking-tight">Упаковка аккаунта</h2>
      <div className={cn(CARD, "mt-3")}>
        <p className={LABEL}>Рекомендации и гипотезы</p>
        <p className="mt-1.5 text-[14px] text-muted-foreground">
          Готовые шаги для оформления и развития этого аккаунта. Это предложения на основе разбора,
          их стоит проверять на своих публикациях.
        </p>
        {report && (
          <p className="mt-2 text-[14px] text-foreground" data-testid="packaging-goal-shown">
            Цель аккаунта: {report.goal || "не указана, упаковка собрана по данным аккаунта"}
          </p>
        )}
        {running ? (
          <p
            className="mt-3 flex items-center gap-2 text-[14px] text-foreground"
            role="status"
            data-testid="packaging-running"
          >
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
            Собираем упаковку. Это займёт пару минут.
          </p>
        ) : (
          onBuild && (
            <div className="mt-3">
              {failed && (
                <p className="mb-2 text-[14px] text-foreground" role="status">
                  Не получилось собрать упаковку. Попробуй ещё раз.
                </p>
              )}
              <label
                htmlFor="packaging-goal"
                className="text-[13px] font-medium text-muted-foreground"
              >
                Цель этого аккаунта
              </label>
              <textarea
                id="packaging-goal"
                value={goal}
                onChange={(e) => setGoal(e.target.value.slice(0, PACKAGING_GOAL_MAX))}
                rows={2}
                maxLength={PACKAGING_GOAL_MAX}
                placeholder="Например: продвигать мой продукт и получать заявки в директ"
                className="mt-1.5 w-full min-w-0 resize-y rounded-2xl border border-border bg-background p-3 text-[15px] outline-none focus:border-foreground"
                data-testid="packaging-goal"
              />
              <Button
                className="mt-2 min-h-10 rounded-full"
                disabled={busy}
                onClick={() => void build()}
                data-testid="packaging-build"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                {report ? "Обновить упаковку" : "Собрать упаковку"}
              </Button>
              {note && (
                <p className="mt-2 text-[14px] text-muted-foreground" role="status">
                  {note}
                </p>
              )}
            </div>
          )
        )}
        {missing.length > 0 && !running && (
          <p className="mt-3 text-[13px] text-muted-foreground" data-testid="packaging-missing">
            Не заполнились блоки: {missing.join(", ")}. Обнови упаковку, чтобы собрать их заново.
          </p>
        )}
      </div>
      {report && <ReportView r={report} />}
    </section>
  );
}
