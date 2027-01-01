/**
 * «Мой контент» (1.400): реальная генерация на сервере.
 * Защита от трат, пока нет баланса кредитов:
 *  - только с активной подпиской (как OKI: подписка или админ), проверка на сервере;
 *  - суточного потолка генераций нет, ограничение только балансом кредитов.
 * Готовый файл сразу копируем в своё хранилище (бакет generated-content, миграция 0085).
 */
import { createKieTask, getKieTask, isKieConfigured, type KieTaskBody } from "./kie-client.server";
import {
  PROVIDER_PARAM,
  PROVIDER_TASK_ID_PARAM,
  getRoutedTask,
  isAnyGenerationProviderConfigured,
  routeAndCreateTask,
} from "./providers/generation-router.server";

export const GENERATED_BUCKET = "generated-content";
/** Сколько ждём провайдера по умолчанию, потом считаем генерацию неудачной. */
export const MAX_WAIT_MS = 45 * 60_000;
/** Для длинных роликов Happy One (25-60 сек) даём больше времени на очередь и рендер. */
export const LONG_HAPPYONE_WAIT_MS = 60 * 60_000;
/** Порог для однократной диагностической записи в лог о затянувшейся генерации. */
export const LONG_WAIT_NOTICE_MS = 20 * 60_000;

export function generationMaxWaitMs(row: { model?: string | null; params?: unknown }): number {
  const model = row.model ?? "";
  if (model === "happywan" || model === "happywan-prime") {
    const p =
      row.params && typeof row.params === "object" && !Array.isArray(row.params)
        ? (row.params as Record<string, unknown>)
        : null;
    const dur = Number(p?.["duration"]);
    if (Number.isFinite(dur) && dur >= 25) return LONG_HAPPYONE_WAIT_MS;
  }
  return MAX_WAIT_MS;
}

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
  isConfigured: () => isAnyGenerationProviderConfigured() || isKieConfigured(),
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
  const signedPrefix = `${base}/storage/v1/object/sign/${GENERATED_BUCKET}/`;
  if (base && ref.startsWith(`${signedPrefix}${userId}/`)) {
    // Сохранённая ссылка могла истечь («Сгенерировать заново»): подписываем путь заново.
    const path = decodeURIComponent(ref.slice(signedPrefix.length).split("?")[0] ?? "");
    if (!path.startsWith(`${userId}/`) || path.includes("..")) return null;
    const { data } = await db.storage.from(GENERATED_BUCKET).createSignedUrl(path, 86_400);
    return data?.signedUrl ?? ref;
  }
  return null;
}

export { createKieTask, routeAndCreateTask, getRoutedTask, PROVIDER_PARAM, PROVIDER_TASK_ID_PARAM };
export type { KieTaskBody };

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};

const inFlight = new Set<string>();
const slowLogged = new Set<string>();


export const CREDITS_CHARGED_PARAM = "_credits_charged";
export const CREDITS_REFUNDED_PARAM = "_credits_refunded";

export type RefundFn = (userId: string, amount: number, reason: string) => Promise<{ ok: boolean; balance?: number }>;

/**
 * Атомарно переводит незавершённую запись generated_content в статус failed
 * и идемпотентно возвращает списанные кредиты строго один раз.
 */
export async function markFailedAndRefund(
  db: Pick<Admin, "from">,
  row: { id: string; user_id: string },
  errorMessage: string,
  refundFn?: RefundFn,
): Promise<{ failed: boolean; refunded: number }> {
  const { data: current } = await db
    .from("generated_content")
    .select("status, params")
    .eq("id", row.id)
    .maybeSingle();
  const cur = current as { status?: string; params?: unknown } | null;
  if (!cur || (cur.status !== "queued" && cur.status !== "processing")) {
    return { failed: false, refunded: 0 };
  }
  const baseParams =
    cur.params && typeof cur.params === "object" && !Array.isArray(cur.params)
      ? { ...(cur.params as Record<string, unknown>) }
      : {};
  const rawCharged = Number(baseParams[CREDITS_CHARGED_PARAM]);
  const charged = Number.isInteger(rawCharged) && rawCharged > 0 ? rawCharged : 0;
  const alreadyRefunded = baseParams[CREDITS_REFUNDED_PARAM] === true;
  const shouldRefund = charged > 0 && !alreadyRefunded;
  const nextParams = shouldRefund ? { ...baseParams, [CREDITS_REFUNDED_PARAM]: true } : baseParams;

  const { data: updated, error: upErr } = await db
    .from("generated_content")
    .update({ status: "failed", error: errorMessage.slice(0, 300), params: nextParams } as never)
    .eq("id", row.id)
    .in("status", ["queued", "processing"])
    .select("id");
  if (upErr || !updated || updated.length === 0) {
    return { failed: false, refunded: 0 };
  }

  if (shouldRefund) {
    const doRefund: RefundFn =
      refundFn ??
      (async (uid, amt, reason) => {
        const { refundCredits } = await import("./credits.server");
        return refundCredits(db as never, uid, amt, reason);
      });
    const res = await doRefund(row.user_id, charged, `content_refund:${row.id}`).catch(() => ({ ok: false }));
    if (!res.ok) {
      console.error("generation credit refund failed", row.id, charged);
      return { failed: true, refunded: 0 };
    }
    return { failed: true, refunded: charged };
  }

  return { failed: true, refunded: 0 };
}

export type PendingRow = {
  id: string;
  user_id: string;
  kind: string;
  model?: string | null;
  params?: unknown;
  task_id: string | null;
  status: string;
  created_at: string;
};

export type RefreshGenerationDeps = {
  getTask?: typeof getKieTask;
  getDb?: () => Promise<Admin>;
  now?: () => number;
  markFailed?: typeof markFailedAndRefund;
};

/**
 * Один шаг: спросить провайдера о задаче; готово - скачать файл и положить в своё хранилище.
 * Возвращает true, если строка больше не ждёт (готово или ошибка).
 */
export async function refreshGeneration(row: PendingRow, deps?: RefreshGenerationDeps): Promise<boolean> {
  if (!row.task_id || (row.status !== "processing" && row.status !== "queued")) return true;
  // Видео с аватаром (модуль HeyGen) опрашивает avatar-video.server.ts, не этот провайдер.
  if (row.task_id.startsWith("heygen:")) return true;
  if (inFlight.has(row.id)) return false;
  inFlight.add(row.id);
  const getTaskFn = deps?.getTask ?? ((taskId: string) => getRoutedTask(taskId, row.params));
  const nowFn = deps?.now ?? Date.now;
  const markFailedFn = deps?.markFailed ?? markFailedAndRefund;
  const db = deps?.getDb ? await deps.getDb() : await admin();
  try {
    const st = await getTaskFn(row.task_id);
    const maxWaitMs = generationMaxWaitMs(row);
    if (st.state === "pending") {
      const elapsed = nowFn() - Date.parse(row.created_at);
      if (elapsed > maxWaitMs) {
        console.warn("generation timeout", row.id, row.model ?? row.kind, Math.round(elapsed / 60_000) + "m");
        slowLogged.delete(row.id);
        await markFailedFn(db, row, "timeout");
        return true;
      }
      if (elapsed >= LONG_WAIT_NOTICE_MS && !slowLogged.has(row.id)) {
        slowLogged.add(row.id);
        console.warn("generation slow", row.id, row.model ?? row.kind, Math.round(elapsed / 60_000) + "m");
      }
      return false;
    }
    if (st.state === "fail") {
      console.error("generation failed", row.id, st.message);
      slowLogged.delete(row.id);
      await markFailedFn(db, row, st.message);
      return true;
    }
    slowLogged.delete(row.id);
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
    if (isVideo && ext === "mp4") {
      const { ensureMp4Faststart } = await import("./mp4-faststart.server");
      buf = new Uint8Array(await ensureMp4Faststart(buf));
      // Скрытые метки происхождения генератора (C2PA, AIGC, теги) убираем после faststart:
      // повторный прогон ffmpeg мог бы снова записать имя кодировщика.
      const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
      buf = new Uint8Array(stripVideoMetadataBytes(buf, "generated:" + row.id));
    }
    if (!isVideo && (row.kind === "image" || row.kind === "carousel")) {
      // XR-META-019: у сгенерированных картинок остаются C2PA / Content Credentials (trainedAlgorithmicMedia).
      const { stripImageMetadataBytes } = await import("./image-metadata-strip");
      buf = new Uint8Array(stripImageMetadataBytes(buf, "generated-image:" + row.id));
    }
    const path = `${row.user_id}/${row.id}.${ext}`;
    const up = await db.storage.from(GENERATED_BUCKET).upload(path, buf, { contentType, upsert: true });
    if (up.error) throw new Error(`upload ${up.error.message}`);
    if (isVideo || row.kind === "image") {
      const { saveGeneratedPosterFromBuffer } = await import("./content-poster.server");
      await saveGeneratedPosterFromBuffer(row.user_id, row.id, buf, ext).catch(() => undefined);
    }
    const { data: readyRows } = await db
      .from("generated_content")
      .update({ status: "ready", file_path: path, finished_at: new Date().toISOString() } as never)
      .eq("id", row.id)
      .in("status", ["queued", "processing"])
      .select("id");
    // Видео готово: пуш и дубль в Telegram - один раз на видео, в фоне.
    if (isVideo && readyRows && readyRows.length > 0) {
      const { notifyVideoReadyInBackground } = await import("./video-ready-notify.server");
      notifyVideoReadyInBackground(row.user_id, "gen:" + row.id);
    }
    return true;
  } catch (e) {
    console.error("generation refresh error", row.id, e instanceof Error ? e.message : "unknown");
    return false;
  } finally {
    inFlight.delete(row.id);
    // Сборка своего аватара продолжается на сервере, даже если страница закрыта.
    const job = !deps && row.params && typeof row.params === "object" ? (row.params as Record<string, unknown>)["_avatar_job"] : undefined;
    if (typeof job === "string") {
      void import("./avatar-creation.server").then((m) => m.watchAvatarCreation(job)).catch(() => undefined);
    }
  }
}

/** Фоновый опрос в процессе сервера: 4 с, потом реже, до порога модели. После перезапуска досматривает список. */
export function pollInBackground(row: PendingRow): void {
  let delay = 4000;
  const maxWaitMs = generationMaxWaitMs(row);
  const tick = async () => {
    const done = await refreshGeneration(row).catch(() => false);
    if (done || Date.now() - Date.parse(row.created_at) > maxWaitMs + 60_000) return;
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
