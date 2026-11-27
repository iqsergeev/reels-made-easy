import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOwnerTestUser, nextChatEpoch, ownerOnboardingResetPatch, processingBatchIds, testSubscriptionExpiresAt } from "./owner-test";
import { isMissingRelation } from "./reach-section";

const BUCKETS = ["reel-source-videos", "reel-ready-videos", "reel-posters"] as const;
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
      return { ok: false as const, error: "Не удалось прочитать сборки." };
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
      return { ok: false as const, error: "Не удалось удалить сборки." };
    }

    // «Твои подложки» (0021) указывают на файлы, которые сброс удаляет ниже: без этого
    // остаются строки без файлов. Таблицы может не быть - тогда пропускаем.
    const { error: backingsError } = await db.from("user_backings").delete().eq("user_id", userId);
    if (backingsError && !isMissingRelation(backingsError)) {
      console.error("owner reset: delete backings failed", backingsError.message);
      return { ok: false as const, error: "Не удалось удалить подложки." };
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
          error: "Сборки удалены, но файлы удалить не удалось. Повтори сброс.",
        };
      }
    }

    const { error: profileError } = await db
      .from("profiles")
      .update({
        niche: null,
        niche_subtype: null,
        code_word: null,
        subscription_status: "demo",
        subscription_expires_at: null,
      })
      .eq("user_id", userId);
    if (profileError) {
      console.error("owner reset: profile reset failed", profileError.message);
      return { ok: false as const, error: "Сборки удалены, но профиль не сброшен." };
    }

    // Чат (онбординг, help_turns, флаги интро/апсейла, счётчики) - отдельно:
    // раньше сброс его не трогал, и после «Режима теста» лента оставалась как была.
    const chatCleared = await resetOwnerOnboardingChat(db, userId);
    if (!chatCleared) {
      return { ok: false as const, error: "Профиль сброшен, но чат очистить не удалось. Повтори сброс." };
    }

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


/** Очищает чат только этого пользователя. Таблицы может не быть - тогда пропускаем. */
async function resetOwnerOnboardingChat(
  // Тот же админ-клиент, что и в сбросе выше; узкий тип не навязываем.
  db: typeof import("@/integrations/supabase/client.server") extends { supabaseAdmin: infer C } ? C : never,
  userId: string,
): Promise<boolean> {
  const table = db.from("onboarding_chats" as never);
  const { data, error } = await table.select("chat_epoch").eq("user_id", userId).maybeSingle();
  if (error) {
    if (isMissingRelation(error) || isMissingColumn(error)) {
      // Нет таблицы или колонки epoch: пробуем очистить известные поля без epoch.
      if (isMissingRelation(error)) return true;
      const { error: fallback } = await table.update({
        state: {},
        help_turns: [],
        completed_at: null,
        ai_calls: 0,
        ai_calls_day: null,
        headlines_used: 0,
        updated_at: new Date().toISOString(),
      } as never).eq("user_id", userId);
      if (fallback && !isMissingRelation(fallback) && !isMissingColumn(fallback)) {
        console.error("owner reset: chat fallback failed", fallback.message);
        return false;
      }
      return true;
    }
    console.error("owner reset: chat read failed", error.message);
    return false;
  }
  if (!data) return true;
  const epoch = nextChatEpoch((data as { chat_epoch?: unknown }).chat_epoch);
  const { error: upd } = await table
    .update({
      ...ownerOnboardingResetPatch(epoch),
      updated_at: new Date().toISOString(),
    } as never)
    .eq("user_id", userId);
  if (upd) {
    console.error("owner reset: chat clear failed", upd.message);
    return false;
  }
  return true;
}

function isMissingColumn(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  return /column .* does not exist/i.test(error.message ?? "");
}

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
