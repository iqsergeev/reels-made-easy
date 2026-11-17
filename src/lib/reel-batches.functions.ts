import { funnelCopyKey, isFunnelSourcePath } from "./funnel-clean";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import { CODE_WORD_MAX, CODE_WORD_REWARD_MAX, HOOK_TEXT_MAX, hookForVideo, normalizeCodeWord, optionalReward } from "./hook-text";
import { UPLOAD_MAX } from "./upload-limits";
import { IMAGE_TYPES } from "./upload-queue";
import { REACH_SOURCE_BUCKET } from "./reach-section";
import { pathsNeedingCopy, sourceCopyPath } from "./source-reuse";
import {
  COUNTED_BATCH_STATUSES,
  DEMO_LIMIT_MESSAGE,
  canAcceptDemoAssets,
  canCreateBatch,
  demoAssetsOverflowMessage,
  isDemoLimitError,
  remainingDemoVideos,
  usedVideosFromBatches,
} from "./demo-limit";

const inputSchema = z.object({
  assets: z
    .array(
      z.object({
        path: z.string().min(1).max(700),
        name: z.string().min(1).max(255),
        size: z
          .number()
          .int()
          .positive()
          .max(500 * 1024 * 1024),
        /** Видео или фото (JPG, PNG, WebP): воркер делает из фото ролик. */
        contentType: z
          .string()
          .max(100)
          .refine((t) => t.startsWith("video/") || (IMAGE_TYPES as readonly string[]).includes(t), "Unsupported type"),
        /** Хук, который человек утвердил на экране предпросмотра. */
        hookText: z.string().trim().min(1).max(HOOK_TEXT_MAX).optional(),
        /** Кодовое слово этого ролика, если выбрано. Без слова призыв в подпись не попадает. */
        codeWord: z.string().trim().min(1).max(CODE_WORD_MAX * 2).optional(),
        /** Что получит подписчик за слово (оффер в подписи). Колонка — миграция 0018. */
        codeWordReward: z.string().trim().max(CODE_WORD_REWARD_MAX * 2).optional(),
      }),
    )
    .min(1)
    .max(UPLOAD_MAX),
  niche: z.enum(["expert", "beauty", "realty", "auto", "fitness", "food"]).nullable(),
  lang: z.enum(["ru", "en"]),
});

export const createReelBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data, context }) => {
    if (data.assets.some((asset) => !asset.path.startsWith(`${context.userId}/`))) {
      return { ok: false as const, error: "Не удалось подтвердить владельца загруженных видео." };
    }

    // Демо-лимит: без подписки — до трёх подложек суммарно, можно несколькими партиями.
    // Ту же проверку делают триггеры в базе (миграция 0012).
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    const active = hasActiveSubscription(profile);
    if (!active) {
      const { data: counted, error: countError } = await context.supabase
        .from("reel_batches")
        .select("source_count, status")
        .eq("user_id", context.userId)
        .in("status", [...COUNTED_BATCH_STATUSES]);
      if (countError) {
        console.error("count reel batches failed", countError);
        return { ok: false as const, error: "Не удалось проверить тариф. Попробуй ещё раз." };
      }
      const usedVideos = usedVideosFromBatches(counted);
      if (!canCreateBatch({ active, usedVideos })) {
        return { ok: false as const, paymentRequired: true as const, error: DEMO_LIMIT_MESSAGE };
      }
      const remaining = remainingDemoVideos(usedVideos);
      if (!canAcceptDemoAssets({ usedVideos, incoming: data.assets.length })) {
        return { ok: false as const, error: demoAssetsOverflowMessage(remaining) };
      }
    }

    const { data: batch, error: batchError } = await context.supabase
      .from("reel_batches")
      .insert({ user_id: context.userId, source_count: data.assets.length, status: "queued", niche: data.niche, lang: data.lang })
      .select("id")
      .single();
    if (isDemoLimitError(batchError)) {
      return { ok: false as const, paymentRequired: true as const, error: DEMO_LIMIT_MESSAGE };
    }
    if (batchError || !batch) {
      console.error("create reel batch failed", batchError);
      return {
        ok: false as const,
        error: "Не удалось поставить ролики в очередь. Попробуй ещё раз.",
      };
    }

    // Подложка уже была в ролике: object_path уникален, поэтому берём копию файла.
    const { data: usedRows, error: usedError } = await context.supabase
      .from("reel_batch_assets")
      .select("object_path")
      .in("object_path", data.assets.map((asset) => asset.path));
    if (usedError) console.error("read used sources failed", usedError);
    const needCopy = pathsNeedingCopy(
      data.assets.map((asset) => asset.path),
      (usedRows ?? []).map((row) => row.object_path),
    );
    const bucket = context.supabase.storage.from(REACH_SOURCE_BUCKET);
    const copies: string[] = [];
    const objectPaths: string[] = [];
    for (const [i, asset] of data.assets.entries()) {
      if (!needCopy.has(i)) {
        objectPaths.push(asset.path);
        continue;
      }
      // Копия подложки из воронки сохраняет метку: первая сборка воронки - без водяного знака.
      const copyPath = isFunnelSourcePath(context.userId, asset.path)
        ? sourceCopyPath(context.userId, asset.name, funnelCopyKey())
        : sourceCopyPath(context.userId, asset.name);
      const { error: copyError } = await bucket.copy(asset.path, copyPath);
      if (copyError) {
        console.error("gallery source copy failed", copyError);
        if (copies.length) await bucket.remove(copies);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        await supabaseAdmin.from("reel_batches").delete().eq("id", batch.id).eq("user_id", context.userId);
        return { ok: false as const, error: "Не нашли одну из подложек. Загрузи её ещё раз." };
      }
      copies.push(copyPath);
      objectPaths.push(copyPath);
    }

    const rows = data.assets.map((asset, i) => ({
      batch_id: batch.id,
      object_path: objectPaths[i]!,
      file_name: asset.name,
      file_size: asset.size,
      content_type: asset.contentType,
      ...(asset.hookText ? { hook_text: hookForVideo(asset.hookText) } : {}),
      ...(asset.codeWord ? { code_word: normalizeCodeWord(asset.codeWord) } : {}),
      ...(optionalReward(asset.codeWordReward) ? { code_word_reward: optionalReward(asset.codeWordReward) } : {}),
    }));
    let { error: assetsError } = await context.supabase.from("reel_batch_assets").insert(rows);
    if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "code_word_reward" in row)) {
      // Миграция 0018 ещё не применена: партию создаём без оффера, поле в кабинете будет недоступно.
      console.error("reel_batch_assets.code_word_reward missing, retrying without rewards");
      ({ error: assetsError } = await context.supabase
        .from("reel_batch_assets")
        .insert(rows.map(({ code_word_reward: _skip, ...row }) => row)));
    }
    if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "code_word" in row)) {
      // Миграция 0013 ещё не применена: слово уже есть в утверждённых хуках, без колонки обойдёмся.
      console.error("reel_batch_assets.code_word missing, retrying without code words");
      ({ error: assetsError } = await context.supabase
        .from("reel_batch_assets")
        .insert(rows.map(({ code_word: _skip, ...row }) => row)));
    }
    if (assetsError && isMissingColumn(assetsError) && rows.some((row) => "hook_text" in row)) {
      // Миграция 0008 ещё не применена: собираем без утверждённых хуков, воркер возьмёт заготовки.
      console.error("reel_batch_assets.hook_text missing, retrying without hooks");
      ({ error: assetsError } = await context.supabase
        .from("reel_batch_assets")
        .insert(rows.map(({ batch_id, object_path, file_name, file_size, content_type }) => ({ batch_id, object_path, file_name, file_size, content_type }))));
    }
    if (assetsError) {
      console.error("create reel batch assets failed", assetsError);
      // Пустая партия не должна съедать демо: удаляем её, чтобы можно было повторить.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("reel_batches").delete().eq("id", batch.id).eq("user_id", context.userId);
      if (copies.length) await bucket.remove(copies);
      return {
        ok: false as const,
        error: "Видео загружены, но не удалось начать сборку. Попробуй ещё раз.",
      };
    }
    // Загруженные видео сохраняются в «Ваши подложки» для «Охватных» (0021; без таблицы - ничего).
    const { rememberBackings } = await import("./user-backings.server");
    await rememberBackings(context.supabase, context.userId, data.assets);
    return { ok: true as const, id: batch.id };
  });

/** Колонки нет в базе (PostgREST PGRST204 / Postgres 42703). */
export function isMissingColumn(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === "PGRST204" || error.code === "42703" || /column .* does not exist|Could not find the .* column/i.test(error.message ?? "");
}

/** RPC ещё нет в базе (PostgREST PGRST202 / Postgres 42883). */
export function isMissingRpc(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === "PGRST202" || error.code === "42883" || /function .* does not exist|Could not find the function/i.test(error.message ?? "");
}

/** Таблицы ещё нет в базе (PostgREST PGRST205 / Postgres 42P01). */
export function isMissingRelation(error: { code?: string | null; message?: string | null }): boolean {
  return error.code === "PGRST205" || error.code === "42P01" || /relation .* does not exist|Could not find the table/i.test(error.message ?? "");
}
