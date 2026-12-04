/**
 * «Работа агента» (1.175, только админ): задачи ассистента из таблицы agent_tasks (миграция 0058).
 * Строки пишет владелец базы (upsert по key), кабинет их только читает: RLS отдаёт таблицу админу.
 */

export const AGENT_STATUSES = ["in_progress", "remaining", "queued", "waiting_owner", "done"] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number];

export type AgentTask = {
  key: string;
  title: string;
  status: AgentStatus;
  /** 0-100, грубая оценка. */
  progress: number;
  currentStep: string;
  remaining: string;
  nextSteps: string[];
  ownerAction: string;
  version: string;
  prUrl: string;
  updatedAt: string;
  sort: number;
};

/** Колонки, которые читает кабинет. */
export const AGENT_TASK_COLUMNS =
  "key, title, status, progress, current_step, remaining, next_steps, owner_action, version, pr_url, sort, updated_at";

export const AGENT_POLL_MS = 15000;

function text(v: unknown, max = 800): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Строка из базы -> задача. Мусорные строки (нет ключа, названия или неизвестный статус) отбрасываем. */
export function taskFromRow(raw: unknown): AgentTask | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const key = text(r["key"], 80);
  const title = text(r["title"], 200);
  const status = r["status"];
  if (!key || !title || !(AGENT_STATUSES as readonly unknown[]).includes(status)) return null;
  const progress = Number(r["progress"]);
  const next = Array.isArray(r["next_steps"]) ? r["next_steps"] : [];
  const url = text(r["pr_url"], 300);
  const sort = Number(r["sort"]);
  return {
    key,
    title,
    status: status as AgentStatus,
    progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : 0,
    currentStep: text(r["current_step"], 400),
    remaining: text(r["remaining"]),
    nextSteps: next.map((s) => text(s, 300)).filter(Boolean).slice(0, 12),
    ownerAction: text(r["owner_action"]),
    version: text(r["version"], 20),
    prUrl: /^https:\/\//.test(url) ? url : "",
    updatedAt: text(r["updated_at"], 40),
    sort: Number.isFinite(sort) ? sort : 100,
  };
}

export function tasksFromRows(rows: unknown): AgentTask[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(taskFromRow).filter((t): t is AgentTask => t !== null);
}

export type AgentGroups = Record<AgentStatus, AgentTask[]>;

/** Раскладка по статусам: внутри - по sort, потом по названию (у «Сделано» новые выше при равном sort). */
export function groupTasks(tasks: AgentTask[]): AgentGroups {
  const out: AgentGroups = { in_progress: [], remaining: [], queued: [], waiting_owner: [], done: [] };
  for (const t of tasks) out[t.status].push(t);
  for (const status of AGENT_STATUSES) {
    out[status].sort(
      (a, b) =>
        a.sort - b.sort ||
        (status === "done" ? b.updatedAt.localeCompare(a.updatedAt) : 0) ||
        a.title.localeCompare(b.title, "ru"),
    );
  }
  return out;
}

export function countTasks(tasks: AgentTask[]): Record<AgentStatus, number> {
  const out: Record<AgentStatus, number> = { in_progress: 0, remaining: 0, queued: 0, waiting_owner: 0, done: 0 };
  for (const t of tasks) out[t.status] += 1;
  return out;
}

/** Самое свежее updated_at среди задач (ISO) или null. */
export function latestUpdate(tasks: AgentTask[]): string | null {
  let best: string | null = null;
  let bestMs = -Infinity;
  for (const t of tasks) {
    const ms = Date.parse(t.updatedAt);
    if (Number.isFinite(ms) && ms > bestMs) {
      bestMs = ms;
      best = t.updatedAt;
    }
  }
  return best;
}

/** «5 дек., 01:40:12 мск» - время по Москве, где бы ни был браузер. */
export function formatMsk(iso: string | number | Date | null | undefined, withSeconds = false): string {
  if (iso === null || iso === undefined || iso === "") return "-";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "-";
  const s = d.toLocaleString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" as const } : {}),
  });
  return `${s} мск`;
}

/** Подпись ссылки: «PR #284» для .../pull/284, иначе «PR». */
export function prLabel(url: string): string {
  const m = /\/pull\/(\d+)/.exec(url);
  return m ? `PR #${m[1]}` : "PR";
}
