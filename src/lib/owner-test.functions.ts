import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOwnerTestUser, processingBatchIds, testSubscriptionExpiresAt } from "./owner-test";

const BUCKETS = ["reel-source-videos", "reel-ready-videos"] as const;
const FORBIDDEN = { ok: false as const, forbidden: true as const, error: "Доступ запрещён." };

type AuthContext = {
  supabase: {
    auth: { getUser: (jwt: string) => Promise<{ data: { user: unknown }; error: unknown }> };
  };
  userId: string;
};

/**
 * Владелец ли тот, кто вызвал функцию. Пользователя по токену из заголовка
 * проверяет сам Supabase Auth (getUser), почта и её подтверждение берутся оттуда,
 * а не из запроса. Если нет — ответ 403. Админ-клиент используется только после.
 */
async function verifyOwner(context: AuthContext): Promise<boolean> {
  const token =
    getRequest()
      ?.headers.get("authorization")
      ?.replace(/^Bearer /, "") ?? "";
  if (!token) return false;
  const { data, error } = await context.supabase.auth.getUser(token);
  const user = data.user as {
    id?: string;
    email?: string | null;
    email_confirmed_at?: string | null;
  } | null;
  const ok = !error && !!user && user.id === context.userId && isOwnerTestUser(user);
  if (!ok) setResponseStatus(403);
  return ok;
}

/** Все объекты в папке пользователя (вместе с вложенными папками). */
async function listUserObjects(
  bucket: {
    list: (
      path: string,
      opts: { limit: number; offset: number },
    ) => Promise<{ data: { name: string; id: string | null }[] | null; error: unknown }>;
  },
  prefix: string,
): Promise<string[]> {
  const out: string[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await bucket.list(prefix, { limit: pageSize, offset });
    if (error) throw new Error("Storage list failed");
    for (const item of data ?? []) {
      const path = `${prefix}/${item.name}`;
      // У папок в Storage нет id.
      if (item.id === null) out.push(...(await listUserObjects(bucket, path)));
      else out.push(path);
    }
    if ((data?.length ?? 0) < pageSize) break;
  }
  return out;
}

/**
 * «Режим теста»: кабинет владельца возвращается к состоянию до первой партии.
 * Удаляет партии (с подложками и роликами по каскаду), файлы в обоих бакетах,
 * нишу и кодовое слово и выключает подписку. Если воркер сейчас монтирует партию,
 * без force отвечает предупреждением.
 */
export const ownerResetCabinet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ force: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await verifyOwner(context))) return FORBIDDEN;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;

    const { data: batches, error: listError } = await db
      .from("reel_batches")
      .select("id, status")
      .eq("user_id", userId);
    if (listError) {
      console.error("owner reset: list batches failed", listError.message);
      return { ok: false as const, error: "Не удалось прочитать партии." };
    }
    const processing = processingBatchIds(batches ?? []);
    if (processing.length && !data.force) {
      return { ok: false as const, processing: processing.length, error: "Идёт монтаж." };
    }

    // Сначала строки: воркер, который монтирует удалённую партию, получит отказ при
    // завершении (complete_reel_batch вернёт false). Подложки и ролики — по каскаду.
    const { error: delError } = await db.from("reel_batches").delete().eq("user_id", userId);
    if (delError) {
      console.error("owner reset: delete batches failed", delError.message);
      return { ok: false as const, error: "Не удалось удалить партии." };
    }

    let removedFiles = 0;
    for (const name of BUCKETS) {
      const bucket = db.storage.from(name);
      try {
        const paths = await listUserObjects(bucket, userId);
        for (let i = 0; i < paths.length; i += 100) {
          const { error } = await bucket.remove(paths.slice(i, i + 100));
          if (error) throw new Error("Storage remove failed");
        }
        removedFiles += paths.length;
      } catch (e) {
        console.error(
          "owner reset: storage cleanup failed",
          name,
          e instanceof Error ? e.message : e,
        );
        return {
          ok: false as const,
          error: "Партии удалены, но файлы удалить не удалось. Повтори сброс.",
        };
      }
    }

    const { error: profileError } = await db
      .from("profiles")
      .update({
        niche: null,
        code_word: null,
        subscription_status: "demo",
        subscription_expires_at: null,
      })
      .eq("user_id", userId);
    if (profileError) {
      console.error("owner reset: profile reset failed", profileError.message);
      return { ok: false as const, error: "Партии удалены, но профиль не сброшен." };
    }
    // Колонки аддона есть только после 0015 — отдельный апдейт, чтобы сброс работал и до миграции.
    const { error: autopostError } = await db
      .from("profiles")
      .update({ autopost_status: "none", autopost_expires_at: null })
      .eq("user_id", userId);
    if (autopostError) console.error("owner reset: autopost reset skipped", autopostError.message);

    console.info("owner test reset", {
      batches: batches?.length ?? 0,
      files: removedFiles,
      processing: processing.length,
    });
    return {
      ok: true as const,
      batches: batches?.length ?? 0,
      files: removedFiles,
      processingSkipped: processing.length,
    };
  });

/**
 * «Активировать подписку» для теста: те же поля профиля, что пишет вебхук lava.top
 * (apply_lava_subscription) — status active и срок +30 дней. Поля lava_* не трогаем,
 * чтобы настоящий вебхук потом применился как обычно. Выключение — status demo.
 */
export const ownerSetTestSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await verifyOwner(context))) return FORBIDDEN;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const patch = data.active
      ? { subscription_status: "active", subscription_expires_at: testSubscriptionExpiresAt() }
      : { subscription_status: "demo", subscription_expires_at: null };
    const { data: rows, error } = await db
      .from("profiles")
      .upsert({ user_id: context.userId, ...patch }, { onConflict: "user_id" })
      .select("subscription_status, subscription_expires_at");
    if (error || !rows?.length) {
      console.error("owner test subscription failed", error?.message);
      return { ok: false as const, error: "Не удалось изменить подписку." };
    }
    console.info("owner test subscription", { active: data.active });
    return {
      ok: true as const,
      active: data.active,
      expiresAt: rows[0]?.subscription_expires_at ?? null,
    };
  });

/**
 * «Включить автопубликацию» для теста: те же поля, что позже будет писать вебхук
 * аддона 590 ₽. До появления оферты в lava.top это единственный способ проверить
 * публикацию в Zernio по слотам календаря. Выключение — status none.
 */
export const ownerSetTestAutopost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!(await verifyOwner(context))) return FORBIDDEN;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const patch = data.active
      ? { autopost_status: "active", autopost_expires_at: testSubscriptionExpiresAt() }
      : { autopost_status: "none", autopost_expires_at: null };
    const { data: rows, error } = await db
      .from("profiles")
      .update(patch)
      .eq("user_id", context.userId)
      .select("autopost_status, autopost_expires_at");
    if (error || !rows?.length) {
      console.error("owner test autopost failed", error?.message);
      return { ok: false as const, error: "Не удалось изменить автопубликацию." };
    }
    console.info("owner test autopost", { active: data.active });
    return {
      ok: true as const,
      active: data.active,
      expiresAt: rows[0]?.autopost_expires_at ?? null,
    };
  });
