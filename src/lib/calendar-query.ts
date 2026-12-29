/**
 * Выборка медиаплана по владельцу, аккаунту, диапазону scheduled_for и статусу публикации.
 * Не зависит от даты создания ролика и не ограничена последними сборками: читаем все строки постранично.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export const CALENDAR_STATUSES = [
  "none",
  "scheduled",
  "publishing",
  "published",
  "failed",
] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

export type CalendarQuery = {
  /** С даты включительно, ГГГГ-ММ-ДД по Москве. */
  from?: string | undefined;
  /** По дату включительно, ГГГГ-ММ-ДД по Москве. */
  to?: string | undefined;
  /** id или username подключённого аккаунта. */
  account?: string | undefined;
  publishStatus?: readonly string[] | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
};

const PAGE = 500;
const CHUNK = 100;

export function moscowDay(iso: string): string {
  return new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
}

/** Границы диапазона в ISO: [start, end). Москва - UTC+3 круглый год. */
export function moscowRange(from?: string, to?: string): { start?: string; end?: string } {
  const at = (d: string) => Date.parse(d + "T00:00:00+03:00");
  return {
    ...(from ? { start: new Date(at(from)).toISOString() } : {}),
    ...(to ? { end: new Date(at(to) + 86_400_000).toISOString() } : {}),
  };
}

export function chunks<T>(list: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

type Res<T> = { data: T[] | null; error: { code?: string; message?: string } | null };

/** Читает все страницы выборки, пока страница полная. */
export async function readAllPages<T>(
  page: (from: number, to: number) => PromiseLike<Res<T>>,
  size = PAGE,
): Promise<Res<T>> {
  const all: T[] = [];
  for (let from = 0; ; from += size) {
    const res = await page(from, from + size - 1);
    if (res.error) return { data: null, error: res.error };
    const rows = res.data ?? [];
    all.push(...rows);
    if (rows.length < size) return { data: all, error: null };
  }
}

/** Выборка по длинному списку id частями, чтобы не упереться в длину адреса и потолок строк. */
export async function readByChunks<T>(
  ids: readonly string[],
  load: (part: string[], from: number, to: number) => PromiseLike<Res<T>>,
): Promise<Res<T>> {
  const parts = await Promise.all(
    chunks(ids).map((part) => readAllPages<T>((a, b) => load(part, a, b))),
  );
  const failed = parts.find((p) => p.error);
  if (failed) return failed;
  return { data: parts.flatMap((p) => p.data ?? []), error: null };
}

export type ScheduledOutputRow = {
  id: string;
  batch_id: string;
  scheduled_for: string;
  publish_status: string;
  zernio_post_id?: string | null;
};

/** Все ролики пользователя в медиаплане: фильтр по владельцу, scheduled_for и publish_status в самой базе. */
export async function loadScheduledOutputs(
  db: SupabaseClient,
  userId: string,
  q: CalendarQuery = {},
) {
  const { start, end } = moscowRange(q.from, q.to);
  const statuses = (q.publishStatus ?? []).filter((s) => s !== "publishing");
  return readAllPages<ScheduledOutputRow>((a, b) => {
    let query = db
      .from("reel_batch_outputs")
      .select(
        "id, batch_id, scheduled_for, publish_status, zernio_post_id, reel_batches!inner(user_id, status)",
      )
      .eq("reel_batches.user_id", userId)
      .eq("reel_batches.status", "ready")
      .not("scheduled_for", "is", null);
    if (start) query = query.gte("scheduled_for", start);
    if (end) query = query.lt("scheduled_for", end);
    if (q.publishStatus?.length) {
      // «publishing» живёт в статусе по сетям, у самого ролика в это время scheduled.
      const wanted = new Set(statuses);
      if (q.publishStatus.includes("publishing")) wanted.add("scheduled");
      query = query.in("publish_status", [...wanted]);
    }
    return query
      .order("scheduled_for", { ascending: true })
      .order("id", { ascending: true })
      .range(a, b) as unknown as PromiseLike<Res<ScheduledOutputRow>>;
  });
}

/** Все готовые сборки пользователя, от новых к старым. */
export async function loadAllReadyBatches<T>(db: SupabaseClient, userId: string, cols: string) {
  return readAllPages<T>(
    (a, b) =>
      db
        .from("reel_batches")
        .select(cols)
        .eq("user_id", userId)
        .eq("status", "ready")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(a, b) as unknown as PromiseLike<Res<T>>,
  );
}

export type CalendarNetwork = {
  platform: string;
  accountId?: string | null;
  username?: string | null;
  status: string;
  postUrl?: string | null;
  taskId?: string | null;
};

export type CalendarEntryLike = {
  id: string;
  scheduledFor: string;
  publishStatus: string;
  networks?: readonly CalendarNetwork[];
  taskId?: string | null;
};

const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/^@/, "").toLowerCase();

/** Поля публикации верхнего уровня: аккаунт, задание, статус и ссылка на пост. */
export function publicationFields(
  networks: readonly CalendarNetwork[],
  status: string,
  fallbackTask?: string | null,
) {
  const main = networks.find((n) => n.platform === "instagram") ?? networks[0];
  return {
    accountId: main?.accountId ?? null,
    taskId: main?.taskId ?? fallbackTask ?? null,
    status,
    postUrl: main?.postUrl ?? networks.find((n) => n.postUrl)?.postUrl ?? null,
  };
}

/** Фильтр, полный счётчик и страница медиаплана. Без limit отдаём весь найденный список. */
export function calendarPage<T extends CalendarEntryLike>(
  entries: readonly T[],
  q: CalendarQuery = {},
) {
  const account = norm(q.account);
  const statuses = q.publishStatus?.length ? new Set(q.publishStatus) : null;
  const filtered = entries
    .filter((e) => {
      const day = moscowDay(e.scheduledFor);
      if (q.from && day < q.from) return false;
      if (q.to && day > q.to) return false;
      if (statuses && !statuses.has(e.publishStatus)) {
        const nets = e.networks ?? [];
        if (!(statuses.has("publishing") && nets.some((n) => n.status === "publishing")))
          return false;
      }
      if (
        account &&
        !(e.networks ?? []).some(
          (n) => norm(n.accountId) === account || norm(n.username) === account,
        )
      )
        return false;
      return true;
    })
    .sort(
      (a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor) || a.id.localeCompare(b.id),
    );
  const offset = Math.max(0, q.offset ?? 0);
  const items = q.limit ? filtered.slice(offset, offset + q.limit) : filtered.slice(offset);
  const next = offset + items.length;
  return {
    total: filtered.length,
    offset,
    shown: items.length,
    nextOffset: next < filtered.length ? next : null,
    items,
  };
}
