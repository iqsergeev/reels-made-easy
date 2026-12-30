/** Чтение и обновление статусов публикации. Синхронизация с Zernio только на сервере. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumn, isMissingRelation } from "./reel-batches.functions";
import {
  aggregatePublishStatus,
  isPendingPublishState,
  publicationsFromZernioPost,
  replacePublications,
  type PlatformPublication,
  type ZernioPost,
} from "./publish-status";
import type { PublishNetwork } from "./publish-targets";

export type PublicationRow = {
  output_id: string;
  platform: string;
  status: string;
  zernio_post_id: string | null;
  post_url: string | null;
  error_message: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  account_id?: string | null;
};

const SELECT_COLS =
  "output_id, platform, status, zernio_post_id, post_url, error_message, scheduled_for, published_at, account_id";

const SYNC_LIMIT = 30;
const SYNC_CONCURRENCY = 4;

function isMissingPublications(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return Boolean(error && (isMissingRelation(error) || isMissingColumn(error)));
}

export function rowToPublication(row: PublicationRow): PlatformPublication | null {
  if (row.platform !== "instagram" && row.platform !== "tiktok" && row.platform !== "facebook") return null;
  const status = row.status;
  const mapped =
    status === "scheduled" || status === "publishing" || status === "published" || status === "failed" || status === "none"
      ? status
      : "none";
  return {
    platform: row.platform,
    status: mapped,
    postUrl: row.post_url,
    error: row.error_message,
    scheduledFor: row.scheduled_for,
    zernioPostId: row.zernio_post_id,
    publishedAt: row.published_at,
    accountId: row.account_id || null,
  };
}

export async function loadPublications(
  db: SupabaseClient,
  outputIds: string[],
): Promise<{ ok: boolean; byOutput: Map<string, PlatformPublication[]> }> {
  const byOutput = new Map<string, PlatformPublication[]>();
  if (!outputIds.length) return { ok: true, byOutput };
  const { data, error } = await db.from("reel_output_publications").select(SELECT_COLS).in("output_id", outputIds);
  if (error) {
    if (!isMissingPublications(error)) console.error("cabinet publications failed", error);
    return { ok: !isMissingPublications(error) ? false : true, byOutput };
  }
  for (const raw of data ?? []) {
    const pub = rowToPublication(raw as PublicationRow);
    if (!pub) continue;
    const list = byOutput.get((raw as PublicationRow).output_id) ?? [];
    list.push(pub);
    byOutput.set((raw as PublicationRow).output_id, list);
  }
  return { ok: true, byOutput };
}

function toUpsertRow(outputId: string, pub: PlatformPublication) {
  return {
    output_id: outputId,
    platform: pub.platform,
    status: pub.status,
    zernio_post_id: pub.zernioPostId ?? null,
    post_url: pub.postUrl ?? null,
    error_message: pub.error ?? null,
    scheduled_for: pub.scheduledFor ?? null,
    published_at: pub.status === "published" ? (pub.publishedAt ?? new Date().toISOString()) : null,
    account_id: pub.accountId ?? "",
    updated_at: new Date().toISOString(),
  };
}

export async function upsertPublications(
  admin: SupabaseClient,
  outputId: string,
  publications: PlatformPublication[],
): Promise<boolean> {
  if (!publications.length) return true;
  const { error } = await admin.from("reel_output_publications").upsert(
    publications.map((pub) => toUpsertRow(outputId, pub)),
    { onConflict: "output_id,platform,account_id" },
  );
  if (error) {
    if (!isMissingPublications(error)) console.error("upsert publications failed", error);
    return false;
  }
  return true;
}

export async function updateOutputPublishStatus(
  admin: SupabaseClient,
  outputId: string,
  publications: PlatformPublication[],
  zernioPostId?: string | null,
) {
  const patch: { publish_status: string; zernio_post_id?: string } = {
    publish_status: aggregatePublishStatus(publications),
  };
  if (zernioPostId) patch.zernio_post_id = zernioPostId;
  const { error } = await admin.from("reel_batch_outputs").update(patch).eq("id", outputId);
  if (error) console.error("update output publish status failed", error);
}

type LegacyPost = { outputId: string; zernioPostId: string; publishStatus: string; scheduledFor?: string | null };

const SYNC_OVERDUE_LIMIT = 80;
/** Через сколько после планового времени публикация считается просроченной и проверяется в первую очередь. */
const SYNC_DUE_GRACE_MS = 2 * 60_000;

export type SyncJob = { outputId: string; postId: string; scheduledFor: string | null };

function scheduledTime(job: SyncJob): number {
  const t = job.scheduledFor ? Date.parse(job.scheduledFor) : Number.NaN;
  return Number.isFinite(t) ? t : Number.POSITIVE_INFINITY;
}

/**
 * Какие посты сверять за один проход. Раньше брались первые 30 в порядке строк таблицы, а после обновлений
 * строки переезжают в конец, поэтому давно не тронутая публикация могла никогда не попадать в сверку и
 * навсегда оставаться «запланированной». Теперь сначала идут просроченные (плановое время уже прошло),
 * от самых старых, затем остальные по ближайшему времени выхода.
 */
export function collectSyncJobs(
  byOutput: Map<string, PlatformPublication[]>,
  legacy: LegacyPost[],
  now: number = Date.now(),
): { outputId: string; postId: string }[] {
  const jobs: SyncJob[] = [];
  const seen = new Set<string>();
  const add = (outputId: string, postId: string, scheduledFor: string | null) => {
    const key = outputId + ":" + postId;
    if (!postId || seen.has(key)) return;
    seen.add(key);
    jobs.push({ outputId, postId, scheduledFor });
  };
  for (const [outputId, pubs] of byOutput) {
    for (const pub of pubs) {
      if (pub.zernioPostId && isPendingPublishState(pub.status)) add(outputId, pub.zernioPostId, pub.scheduledFor ?? null);
    }
  }
  for (const row of legacy) {
    if (!row.zernioPostId) continue;
    const pubs = byOutput.get(row.outputId) ?? [];
    if (!pubs.length && (isPendingPublishState(row.publishStatus) || row.publishStatus === "published" || row.publishStatus === "failed")) {
      add(row.outputId, row.zernioPostId, row.scheduledFor ?? null);
    }
  }
  const ordered = jobs
    .map((job, index) => ({ job, index }))
    .sort((a, b) => scheduledTime(a.job) - scheduledTime(b.job) || a.index - b.index)
    .map((x) => x.job);
  const due = ordered.filter((job) => scheduledTime(job) <= now + SYNC_DUE_GRACE_MS);
  const later = ordered.filter((job) => scheduledTime(job) > now + SYNC_DUE_GRACE_MS);
  const pickedDue = due.slice(0, Math.max(SYNC_LIMIT, Math.min(due.length, SYNC_OVERDUE_LIMIT)));
  const picked = [...pickedDue, ...later.slice(0, Math.max(0, SYNC_LIMIT - pickedDue.length))];
  return picked.map(({ outputId, postId }) => ({ outputId, postId }));
}

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

/**
 * Подтягивает актуальный статус из Zernio для роликов в очереди или в процессе публикации.
 * Вебхука Zernio в проекте нет - обновляем при загрузке кабинета.
 */
export async function syncPendingPublications(p: {
  admin: SupabaseClient;
  key: string;
  byOutput: Map<string, PlatformPublication[]>;
  legacy: LegacyPost[];
  now?: number;
}): Promise<{ byOutput: Map<string, PlatformPublication[]>; changed: boolean }> {
  const jobs = collectSyncJobs(p.byOutput, p.legacy, p.now);
  if (!jobs.length) return { byOutput: p.byOutput, changed: false };
  const { getVideoPost } = await import("./zernio.server");
  const byOutput = new Map(p.byOutput);
  let changed = false;
  await mapPool(jobs, SYNC_CONCURRENCY, async (job) => {
    const post = await getVideoPost(p.key, job.postId);
    if (!post) return;
    const incoming = publicationsFromZernioPost(post);
    if (!incoming.length) return;
    const current = byOutput.get(job.outputId) ?? [];
    // Обновляем только сети этого поста, остальные строки ролика не трогаем.
    const merged = replacePublications(current, incoming);
    const ok = await upsertPublications(p.admin, job.outputId, incoming);
    if (!ok) return;
    await updateOutputPublishStatus(p.admin, job.outputId, merged, job.postId);
    byOutput.set(job.outputId, merged);
    changed = true;
  });
  return { byOutput, changed };
}

export function failedPublicationsForAccounts(
  accounts: { platform: PublishNetwork; id: string }[],
  message: string,
  scheduledFor?: string | null,
): PlatformPublication[] {
  return accounts.map((account) => ({
    platform: account.platform,
    status: "failed" as const,
    error: message,
    scheduledFor: scheduledFor ?? null,
    postUrl: null,
    zernioPostId: null,
    accountId: account.id,
  }));
}

/**
 * Сверка с внешним сервисом для одного человека, вне загрузки кабинета: берём только его ещё не завершённые
 * публикации (запланированные и в процессе) и старые одиночные записи без строк по сетям.
 * Возвращает true, если хоть один статус поменялся.
 */
export async function syncUserPendingPublications(p: {
  db: SupabaseClient;
  admin: SupabaseClient;
  key: string;
}): Promise<boolean> {
  const { data: pendingRows, error: pendingError } = await p.db
    .from("reel_output_publications")
    .select("output_id")
    .in("status", ["scheduled", "publishing"])
    .order("scheduled_for", { ascending: true, nullsFirst: false })
    .limit(SYNC_LIMIT * 4);
  if (pendingError && !isMissingPublications(pendingError)) {
    console.error("publication sync pending failed", pendingError);
    return false;
  }
  const { data: legacyRows, error: legacyError } = await p.db
    .from("reel_batch_outputs")
    .select("id, publish_status, zernio_post_id, scheduled_for")
    .not("zernio_post_id", "is", null)
    .limit(SYNC_LIMIT * 4);
  if (legacyError) {
    if (!isMissingColumn(legacyError)) console.error("publication sync legacy failed", legacyError);
  }
  const legacyList = (legacyRows ?? []) as {
    id: string;
    publish_status: string;
    zernio_post_id: string | null;
    scheduled_for?: string | null;
  }[];
  const ids = [
    ...new Set([
      ...((pendingRows ?? []) as { output_id: string }[]).map((r) => r.output_id),
      ...legacyList.map((r) => r.id),
    ]),
  ];
  if (!ids.length) return false;
  const { byOutput } = await loadPublications(p.db, ids);
  const synced = await syncPendingPublications({
    admin: p.admin,
    key: p.key,
    byOutput,
    legacy: legacyList
      .filter((r) => r.zernio_post_id)
      .map((r) => ({
        outputId: r.id,
        zernioPostId: r.zernio_post_id!,
        publishStatus: r.publish_status,
        scheduledFor: r.scheduled_for ?? null,
      })),
  });
  return synced.changed;
}
