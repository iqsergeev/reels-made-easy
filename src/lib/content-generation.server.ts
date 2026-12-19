/**
 * «Мой контент» (1.400): реальная генерация на сервере.
 * Защита от трат, пока нет баланса кредитов:
 *  - только с активной подпиской (как OKI: подписка или админ), проверка на сервере;
 *  - не больше GENERATION_DAILY_CAP генераций на человека в сутки (по Москве).
 * Готовый файл сразу копируем в своё хранилище (бакет generated-content, миграция 0085).
 */
import { createKieTask, getKieTask, isKieConfigured, type KieTaskBody } from "./kie-client.server";

/** Сколько генераций в сутки на человека (картинка из «4 шт» - это 4). */
export const GENERATION_DAILY_CAP = 10;
export const GENERATED_BUCKET = "generated-content";
/** Сколько ждём провайдера, потом считаем генерацию неудачной. */
const MAX_WAIT_MS = 45 * 60_000;

export type GenerationBlock = "subscription" | "not_configured";

export type GenerationGateDeps = {
  isPaid: (userId: string) => Promise<boolean>;
  isAdmin: (userId: string) => Promise<boolean>;
  isConfigured: () => boolean;
};

const realDeps: GenerationGateDeps = {
  isPaid: async (userId) => {
    const { loadUnpackPaid } = await import("./unpack.server");
    return loadUnpackPaid(userId);
  },
  isAdmin: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadUserFeatures } = await import("./user-features");
      return (await loadUserFeatures(supabaseAdmin, userId)).admin;
    } catch {
      return false;
    }
  },
  isConfigured: isKieConfigured,
};

/** null - можно генерировать; иначе причина отказа (провайдер не вызывается). */
export async function checkGenerationAccess(userId: string, deps: GenerationGateDeps = realDeps): Promise<GenerationBlock | null> {
  if (!deps.isConfigured()) return "not_configured";
  if (await deps.isAdmin(userId)) return null;
  return (await deps.isPaid(userId)) ? null : "subscription";
}

/** Начало текущих суток по Москве (UTC+3) в ISO. */
export function moscowDayStart(now = Date.now()): string {
  const msk = now + 3 * 3600_000;
  const dayStart = msk - (msk % 86_400_000) - 3 * 3600_000;
  return new Date(dayStart).toISOString();
}

/** Сколько ещё можно сегодня: used - уже запущено сегодня, want - сколько просят. */
export function capAllows(used: number, want: number, cap = GENERATION_DAILY_CAP): boolean {
  return used + want <= cap;
}

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
async function admin(): Promise<Admin> {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin;
}

export async function countGenerationsToday(userId: string): Promise<number> {
  const db = await admin();
  const { count, error } = await db
    .from("generated_content")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .not("task_id" as never, "is", null)
    .gte("created_at", moscowDayStart());
  if (error) throw new Error("count failed");
  return count ?? 0;
}

const STORAGE_PREFIX = "storage://chat-attachments/";

/**
 * Референс из панели -> ссылка, которую провайдер скачает.
 * Свои вложения (storage://chat-attachments/<uid>/...) подписываем на сутки; готовые картинки из «Моего контента»
 * приходят подписанной ссылкой нашего хранилища. Чужое не пропускаем.
 */
export async function resolveRefUrl(ref: string, userId: string): Promise<string | null> {
  const db = await admin();
  if (ref.startsWith(STORAGE_PREFIX)) {
    const path = ref.slice(STORAGE_PREFIX.length);
    if (!path.startsWith(`${userId}/`) || path.includes("..")) return null;
    const { data } = await db.storage.from("chat-attachments").createSignedUrl(path, 86_400);
    return data?.signedUrl ?? null;
  }
  const base = (process.env["SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  if (base && ref.startsWith(`${base}/storage/v1/object/sign/${GENERATED_BUCKET}/${userId}/`)) return ref;
  return null;
}

export { createKieTask };
export type { KieTaskBody };

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

const inFlight = new Set<string>();

type PendingRow = { id: string; user_id: string; kind: string; task_id: string | null; status: string; created_at: string };

/**
 * Один шаг: спросить провайдера о задаче; готово - скачать файл и положить в своё хранилище.
 * Возвращает true, если строка больше не ждёт (готово или ошибка).
 */
export async function refreshGeneration(row: PendingRow): Promise<boolean> {
  if (!row.task_id || (row.status !== "processing" && row.status !== "queued")) return true;
  // Видео с аватаром (модуль HeyGen) опрашивает avatar-video.server.ts, не этот провайдер.
  if (row.task_id.startsWith("heygen:")) return true;
  if (inFlight.has(row.id)) return false;
  inFlight.add(row.id);
  const db = await admin();
  try {
    const st = await getKieTask(row.task_id);
    if (st.state === "pending") {
      if (Date.now() - Date.parse(row.created_at) > MAX_WAIT_MS) {
        await db.from("generated_content").update({ status: "failed", error: "timeout" } as never).eq("id", row.id);
        return true;
      }
      return false;
    }
    if (st.state === "fail") {
      console.error("generation failed", row.id, st.message);
      await db.from("generated_content").update({ status: "failed", error: st.message.slice(0, 300) } as never).eq("id", row.id);
      return true;
    }
    const res = await fetch(st.urls[0]!, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`download ${res.status}`);
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim();
    const isVideo = row.kind === "video" || row.kind === "avatar";
    const ext = EXT_BY_TYPE[type] ?? (isVideo ? "mp4" : "jpg");
    const contentType = EXT_BY_TYPE[type] ? type : isVideo ? "video/mp4" : "image/jpeg";
    let buf = new Uint8Array(await res.arrayBuffer());
    if (row.kind === "avatar") {
      const { maybeBurnExpertCaptions } = await import("./expert-video.server");
      buf = new Uint8Array(await maybeBurnExpertCaptions(row, buf));
    }
    const path = `${row.user_id}/${row.id}.${ext}`;
    const up = await db.storage.from(GENERATED_BUCKET).upload(path, buf, { contentType, upsert: true });
    if (up.error) throw new Error(`upload ${up.error.message}`);
    await db
      .from("generated_content")
      .update({ status: "ready", file_path: path, finished_at: new Date().toISOString() } as never)
      .eq("id", row.id);
    return true;
  } catch (e) {
    console.error("generation refresh error", row.id, e instanceof Error ? e.message : "unknown");
    return false;
  } finally {
    inFlight.delete(row.id);
  }
}

/** Фоновый опрос в процессе сервера: 4 с, потом реже, до MAX_WAIT_MS. После перезапуска досматривает список. */
export function pollInBackground(row: PendingRow): void {
  let delay = 4000;
  const tick = async () => {
    const done = await refreshGeneration(row).catch(() => false);
    if (done || Date.now() - Date.parse(row.created_at) > MAX_WAIT_MS + 60_000) return;
    delay = Math.min(15_000, Math.round(delay * 1.3));
    setTimeout(() => void tick(), delay);
  };
  setTimeout(() => void tick(), delay);
}

/** Подписанные ссылки на готовые файлы (на 7 дней). */
export async function signGenerated(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const db = await admin();
  const { data } = await db.storage.from(GENERATED_BUCKET).createSignedUrls(paths, 7 * 86_400);
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}
