/**
 * Ролики, которые человек собирает прямо в чате («Создать видео» под хуком).
 * Список живёт в localStorage по id пользователя: после перезагрузки карточки
 * роликов возвращаются в чат. Храним только поставленные в очередь (с batchId) -
 * незаконченный выбор подложки после перезагрузки не нужен.
 */
export type ChatJobStage = "pick" | "uploading" | "queueing" | "queued" | "error" | "payment";

export type ChatJob = {
  key: string;
  hook: string;
  caption: string;
  stage: ChatJobStage;
  batchId?: string | undefined;
  percent?: number | undefined;
  error?: string | undefined;
  /** Когда заказ появился в ленте - для единого хронологического порядка. */
  createdAt?: number | undefined;
};

/** Время заказа: явное createdAt или префикс ключа `${Date.now()}-…`. */
export function jobCreatedAt(job: Pick<ChatJob, "key" | "createdAt">): number {
  if (typeof job.createdAt === "number" && Number.isFinite(job.createdAt)) return job.createdAt;
  const n = Number(String(job.key).split("-")[0]);
  return Number.isFinite(n) ? n : 0;
}

/** Сколько роликов чата помним. */
export const CHAT_JOBS_MAX = 20;

export function chatJobsKey(userId: string): string {
  return `hr-chat-jobs:${userId}`;
}

type KV = Pick<Storage, "getItem" | "setItem">;

export function readChatJobs(storage: KV | null | undefined, userId: string | null): ChatJob[] {
  if (!storage || !userId) return [];
  try {
    const raw = storage.getItem(chatJobsKey(userId));
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (j): j is { key: string; hook: string; caption?: string; batchId: string } =>
          Boolean(j) &&
          typeof j === "object" &&
          typeof (j as ChatJob).key === "string" &&
          typeof (j as ChatJob).hook === "string" &&
          typeof (j as ChatJob).batchId === "string",
      )
      .slice(-CHAT_JOBS_MAX)
      .map((j) => ({
        key: j.key,
        hook: j.hook,
        caption: typeof j.caption === "string" ? j.caption : "",
        stage: "queued" as const,
        batchId: j.batchId,
        createdAt: jobCreatedAt(j as ChatJob),
      }));
  } catch {
    return [];
  }
}

export function writeChatJobs(storage: KV | null | undefined, userId: string | null, jobs: readonly ChatJob[]): void {
  if (!storage || !userId) return;
  try {
    const keep = jobs
      .filter((j) => j.batchId)
      .slice(-CHAT_JOBS_MAX)
      .map(({ key, hook, caption, batchId }) => ({ key, hook, caption, batchId }));
    storage.setItem(chatJobsKey(userId), JSON.stringify(keep));
  } catch {
    // приватный режим: ролики просто не переживут перезагрузку чата
  }
}

/** Новый ролик из хука: сначала выбор подложки. */
export function newChatJob(hook: { text: string; caption: string }, now = Date.now()): ChatJob {
  return { key: `${now}-${Math.random().toString(36).slice(2, 8)}`, hook: hook.text, caption: hook.caption, stage: "pick", createdAt: now };
}
