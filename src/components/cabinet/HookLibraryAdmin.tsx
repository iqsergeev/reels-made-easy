import { useCallback, useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  getHookLibraryOverview,
  moderateHookMechanism,
  setHookLibraryEnabled,
  type HookJobAdminItem,
  type HookMechanismAdminItem,
  type HookNicheStat,
} from "@/lib/hook-library-admin.functions";

const STATUS_LABEL: Record<string, string> = {
  approved: "Одобрен",
  pending_review: "На проверке",
  rejected: "Отклонён",
  stale: "Устарел",
  archived: "В архиве",
};

const EVIDENCE_LABEL: Record<string, string> = {
  multi_source: "Несколько источников",
  single_source: "Один источник",
  editorial: "Редакционный",
  insufficient: "Мало данных",
};

/**
 * Админ-панель -> «Хуки OKI»: выборочная проверка библиотеки хуков,
 * переключатель флага включения и список фоновых заданий.
 */
export function HookLibraryAdmin() {
  const [enabled, setEnabled] = useState(false);
  const [nicheStats, setNicheStats] = useState<HookNicheStat[]>([]);
  const [items, setItems] = useState<HookMechanismAdminItem[]>([]);
  const [jobs, setJobs] = useState<HookJobAdminItem[]>([]);
  const [nicheSlug, setNicheSlug] = useState("all");
  const [status, setStatus] = useState<"all" | "approved" | "pending_review" | "rejected" | "stale" | "archived">("approved");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getHookLibraryOverview({ data: { nicheSlug, status, limit: 50 } });
      if (!res.ok) {
        setError("Не удалось загрузить библиотеку хуков.");
        return;
      }
      setEnabled(res.enabled);
      setNicheStats(res.nicheStats);
      setItems(res.items);
      setJobs(res.jobs);
    } catch {
      setError("Ошибка загрузки данных.");
    } finally {
      setLoading(false);
    }
  }, [nicheSlug, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const onToggle = async (next: boolean) => {
    setBusyId("flag");
    const res = await setHookLibraryEnabled({ data: { enabled: next } }).catch(() => ({ ok: false as const }));
    setBusyId(null);
    if (res.ok) setEnabled(res.enabled);
  };

  const onModerate = async (id: string, nextStatus: "approved" | "rejected" | "archived") => {
    setBusyId(id);
    const res = await moderateHookMechanism({ data: { mechanismId: id, status: nextStatus } }).catch(() => ({ ok: false as const }));
    setBusyId(null);
    if (res.ok) void load();
  };

  const totalApproved = nicheStats.reduce((s, n) => s + n.approved, 0);

  return (
    <section className="min-w-0 space-y-5" data-testid="admin-hook-library">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-4 rounded-2xl border border-border bg-card p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Отраслевая библиотека хуков OKI</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Всего одобрено механизмов: {totalApproved}. Записи попадают в базу после автопроверки, здесь ты можешь
            выборочно просмотреть и отклонить любую запись.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">{enabled ? "Включена для всех" : "Выключена"}</span>
          <Switch
            checked={enabled}
            disabled={busyId === "flag"}
            onCheckedChange={(v) => void onToggle(v)}
            aria-label="Включить библиотеку хуков OKI"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {nicheStats
          .filter((n) => n.status === "active" || n.approved > 0)
          .map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setNicheSlug(nicheSlug === n.slug ? "all" : n.slug)}
              className={
                "min-w-0 rounded-xl border p-3 text-left transition " +
                (nicheSlug === n.slug
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground hover:border-muted-foreground")
              }
            >
              <div className="truncate text-xs font-semibold">{n.name_ru}</div>
              <div className="mt-1 text-lg font-bold">{n.approved}</div>
              <div className="text-[11px] opacity-75">отклонено: {n.rejected}</div>
            </button>
          ))}
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {(["approved", "rejected", "pending_review", "archived", "all"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatus(st)}
            className={
              "rounded-full border px-3 py-1 text-xs font-medium " +
              (status === st
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground")
            }
          >
            {st === "all" ? "Все" : STATUS_LABEL[st] ?? st}
          </button>
        ))}
        {nicheSlug !== "all" && (
          <button
            type="button"
            onClick={() => setNicheSlug("all")}
            className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground"
          >
            Сбросить нишу
          </button>
        )}
      </div>

      {error && <p className="text-sm text-muted-foreground">{error}</p>}
      {loading ? (
        <p className="text-sm text-muted-foreground">Загружаю записи...</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="min-w-0 rounded-2xl border border-border bg-card p-4">
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{item.niche_name}</span>
                    <span>-</span>
                    <span>{STATUS_LABEL[item.status] ?? item.status}</span>
                    <span>-</span>
                    <span>{EVIDENCE_LABEL[item.evidence_level] ?? item.evidence_level}</span>
                    <span>-</span>
                    <span>Оценка: {item.quality_score}</span>
                    {item.views != null && (
                      <>
                        <span>-</span>
                        <span>Просмотры источника: {item.views.toLocaleString("ru-RU")}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 text-sm font-semibold">{item.name}</h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {item.status !== "approved" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => void onModerate(item.id, "approved")}
                    >
                      Одобрить
                    </Button>
                  )}
                  {item.status !== "rejected" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => void onModerate(item.id, "rejected")}
                    >
                      Отклонить
                    </Button>
                  )}
                  {item.status !== "archived" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === item.id}
                      onClick={() => void onModerate(item.id, "archived")}
                    >
                      В архив
                    </Button>
                  )}
                </div>
              </div>
              <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                <div>
                  <span className="font-medium text-foreground">Короткий шаблон: </span>
                  {item.short_template}
                </div>
                <div>
                  <span className="font-medium text-foreground">Длинный шаблон: </span>
                  {item.long_template}
                </div>
                <div>
                  <span className="font-medium text-foreground">Аудитория и триггер: </span>
                  {item.target_audience} - {item.trigger}
                </div>
                {item.source_url && (
                  <div className="truncate">
                    <span className="font-medium text-foreground">Источник: </span>
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline underline-offset-2"
                    >
                      {item.source_url}
                    </a>
                  </div>
                )}
              </dl>
            </article>
          ))}
          {items.length === 0 && <p className="text-sm text-muted-foreground">Записей с таким фильтром пока нет.</p>}
        </div>
      )}

      {jobs.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-4">
          <h3 className="text-sm font-semibold">Фоновые задания пополнения</h3>
          <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            {jobs.map((j) => (
              <div key={j.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-1.5">
                <span>
                  {j.niche_name} ({j.language}) - {j.status}
                </span>
                <span>
                  одобрено {j.approved_count}/{j.target_count} - кредиты: {j.spent_collection_credits}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
