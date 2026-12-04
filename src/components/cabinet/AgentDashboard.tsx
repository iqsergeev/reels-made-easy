import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  AGENT_POLL_MS,
  AGENT_TASK_COLUMNS,
  countTasks,
  formatMsk,
  groupTasks,
  latestUpdate,
  prLabel,
  tasksFromRows,
  type AgentTask,
} from "@/lib/agent-tasks";

const DONE_SHOWN = 8;

function Counter({
  label,
  value,
  tone,
  testId,
  wide,
}: {
  label: string;
  value: number;
  tone?: string;
  testId: string;
  /** На телефоне первые два счётчика шире: 2 + 3 в два ряда без одинокой карточки. */
  wide?: boolean;
}) {
  return (
    <div
      className={cn("min-w-0 rounded-2xl border border-border bg-card px-3 py-3 sm:col-span-1", wide ? "col-span-3" : "col-span-2")}
      data-testid={testId}
    >
      <div className={cn("text-[26px] font-semibold leading-none", tone)}>{value}</div>
      <div className="mt-1.5 text-[13px] leading-tight text-muted-foreground">{label}</div>
    </div>
  );
}

function Block({
  title,
  count,
  testId,
  children,
}: {
  title: string;
  count: number;
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-7 min-w-0" data-testid={testId} aria-label={title}>
      <h2 className="flex items-baseline gap-2 text-[20px] leading-tight">
        {title}
        <span className="text-[14px] font-normal text-muted-foreground">{count}</span>
      </h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-2xl border border-dashed border-border px-4 py-3 text-[14px] text-muted-foreground">
      {children}
    </p>
  );
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="mt-3 flex min-w-0 items-center gap-3">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-peach transition-[width] duration-500"
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="w-10 shrink-0 text-right text-[13px] font-semibold tabular-nums">{value}%</span>
    </div>
  );
}

function WorkCard({ task }: { task: AgentTask }) {
  return (
    <li
      className="min-w-0 rounded-2xl border border-border bg-card p-4"
      data-testid={`agent-task-${task.key}`}
    >
      <h3 className="break-words text-[16px] font-semibold leading-snug">{task.title}</h3>
      {task.status === "in_progress" && <ProgressBar value={task.progress} />}
      {task.currentStep && (
        <p className="mt-3 break-words text-[14px] leading-relaxed">
          <span className="text-muted-foreground">Сейчас: </span>
          {task.currentStep}
        </p>
      )}
      {task.remaining && (
        <p className="mt-2 break-words text-[14px] leading-relaxed">
          <span className="text-muted-foreground">Осталось: </span>
          {task.remaining}
        </p>
      )}
      {task.nextSteps.length > 0 && (
        <div className="mt-2 text-[14px] leading-relaxed">
          <span className="text-muted-foreground">Дальше:</span>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            {task.nextSteps.map((s, i) => (
              <li key={`${i}-${s}`} className="break-words">
                {s}
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}

function PrLink({ url }: { url: string }) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium underline underline-offset-2 hover:opacity-80"
    >
      {prLabel(url)}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/**
 * Раздел «Работа агента» (1.175, только админ): задачи ассистента, остаток по каждой, очередь,
 * что ждёт владельца и что сделано. Таблицу agent_tasks читает сам браузер: RLS отдаёт строки
 * только админу, остальные получают пустой ответ. Живёт без перезагрузки: Realtime + опрос раз в 15 с.
 */
export function AgentDashboard() {
  const [tasks, setTasks] = useState<AgentTask[] | null>(null);
  const [error, setError] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const [showAllDone, setShowAllDone] = useState(false);
  const req = useRef(0);

  const load = useCallback(async () => {
    const id = ++req.current;
    try {
      const { data, error: err } = await supabase
        .from("agent_tasks")
        .select(AGENT_TASK_COLUMNS)
        .order("sort", { ascending: true });
      if (id !== req.current) return;
      if (err) throw err;
      setTasks(tasksFromRows(data));
      setCheckedAt(Date.now());
      setError(false);
    } catch {
      if (id === req.current) setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const poll = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") void load();
    }, AGENT_POLL_MS);
    const channel = supabase
      .channel("agent-tasks-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "agent_tasks" }, () => void load())
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => {
      clearInterval(poll);
      req.current += 1;
      void supabase.removeChannel(channel);
    };
  }, [load]);

  const groups = groupTasks(tasks ?? []);
  const counts = countTasks(tasks ?? []);
  const updated = latestUpdate(tasks ?? []);
  const doneShown = showAllDone ? groups.done : groups.done.slice(0, DONE_SHOWN);

  return (
    <div className="w-full min-w-0 max-w-[960px]" data-testid="agent-dashboard">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight">Работа агента</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">
            Что делается сейчас, что осталось и что ждёт тебя. Страница обновляется сама.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} aria-label="Обновить сейчас">
          <RefreshCw className="size-4" aria-hidden />
          Обновить
        </Button>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground" data-testid="agent-updated">
        <span
          className={cn("inline-block size-2 rounded-full", live ? "bg-emerald-500" : "bg-muted-foreground/50")}
          aria-hidden
        />
        <span>{live ? "Онлайн" : "Проверка раз в 15 секунд"}</span>
        <span>·</span>
        <span>Последнее изменение: {formatMsk(updated)}</span>
        {checkedAt && (
          <>
            <span>·</span>
            <span>Проверено: {formatMsk(checkedAt, true)}</span>
          </>
        )}
      </p>

      {error && (
        <div className="mt-5 rounded-2xl border border-border bg-card p-4 text-[15px]" role="alert">
          <p>Не получилось загрузить задачи.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void load()}>
            Повторить
          </Button>
        </div>
      )}

      {!tasks && !error && <p className="mt-6 text-muted-foreground">Загружаем…</p>}

      {tasks && (
        <>
          <div className="mt-5 grid grid-cols-6 gap-2.5 sm:grid-cols-5" data-testid="agent-counters">
            <Counter wide testId="agent-count-in_progress" label="В работе" value={counts.in_progress} />
            <Counter wide testId="agent-count-remaining" label="Не доделано" value={counts.remaining} />
            <Counter testId="agent-count-queued" label="В очереди" value={counts.queued} />
            <Counter testId="agent-count-waiting_owner" label="Ждёт тебя" value={counts.waiting_owner} tone="text-brand" />
            <Counter testId="agent-count-done" label="Сделано" value={counts.done} />
          </div>

          <Block title="Сейчас в работе" count={counts.in_progress} testId="agent-block-in_progress">
            {groups.in_progress.length ? (
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {groups.in_progress.map((t) => (
                  <WorkCard key={t.key} task={t} />
                ))}
              </ul>
            ) : (
              <Empty>Сейчас ничего не делается.</Empty>
            )}
          </Block>

          {groups.remaining.length > 0 && (
            <Block title="Не доделано" count={counts.remaining} testId="agent-block-remaining">
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {groups.remaining.map((t) => (
                  <WorkCard key={t.key} task={t} />
                ))}
              </ul>
            </Block>
          )}

          <Block title="Очередь следующих шагов" count={counts.queued} testId="agent-block-queued">
            {groups.queued.length ? (
              <ol className="mt-3 space-y-2">
                {groups.queued.map((t, i) => (
                  <li
                    key={t.key}
                    className="flex min-w-0 gap-3 rounded-2xl border border-border bg-card px-4 py-3"
                    data-testid={`agent-task-${t.key}`}
                  >
                    <span className="mt-0.5 w-5 shrink-0 text-[14px] font-semibold tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="break-words text-[15px] font-medium leading-snug">{t.title}</p>
                      {(t.currentStep || t.remaining) && (
                        <p className="mt-1 break-words text-[14px] text-muted-foreground">
                          {t.currentStep || t.remaining}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty>Очередь пуста.</Empty>
            )}
          </Block>

          <Block title="Ждёт тебя" count={counts.waiting_owner} testId="agent-block-waiting_owner">
            {groups.waiting_owner.length ? (
              <ul className="mt-3 grid gap-2.5 md:grid-cols-2">
                {groups.waiting_owner.map((t) => (
                  <li
                    key={t.key}
                    className="min-w-0 rounded-2xl border border-border bg-card p-4"
                    data-testid={`agent-task-${t.key}`}
                  >
                    <h3 className="break-words text-[15px] font-semibold leading-snug">{t.title}</h3>
                    {t.ownerAction && (
                      <p className="mt-1.5 break-words text-[14px] leading-relaxed text-muted-foreground">
                        {t.ownerAction}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>От тебя сейчас ничего не нужно.</Empty>
            )}
          </Block>

          <Block title="Сделано" count={counts.done} testId="agent-block-done">
            {groups.done.length ? (
              <>
                <ul className="mt-3 space-y-2">
                  {doneShown.map((t) => (
                    <li
                      key={t.key}
                      className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1 rounded-2xl border border-border bg-card px-4 py-3"
                      data-testid={`agent-task-${t.key}`}
                    >
                      <div className="min-w-0 flex-1 basis-56">
                        <p className="break-words text-[15px] font-medium leading-snug">{t.title}</p>
                        {t.remaining && (
                          <p className="mt-1 break-words text-[14px] text-muted-foreground">{t.remaining}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
                        {t.version && (
                          <span className="rounded-full bg-muted px-2.5 py-0.5 text-[12px] font-semibold">
                            {t.version}
                          </span>
                        )}
                        <PrLink url={t.prUrl} />
                      </div>
                    </li>
                  ))}
                </ul>
                {groups.done.length > DONE_SHOWN && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setShowAllDone((v) => !v)}
                  >
                    {showAllDone ? "Свернуть" : `Показать все (${groups.done.length})`}
                  </Button>
                )}
              </>
            ) : (
              <Empty>Пока ничего.</Empty>
            )}
          </Block>
        </>
      )}
    </div>
  );
}
