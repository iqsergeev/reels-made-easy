import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hasActiveSubscription } from "./subscription";
import {
  COUNTED_BATCH_STATUSES,
  DEMO_LIMIT_MESSAGE,
  canCreateBatch,
  isDemoLimitError,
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
        contentType: z.string().startsWith("video/").max(100),
      }),
    )
    .min(1)
    .max(50),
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

    // Демо-лимит: без подписки — только одна партия. Ту же проверку делает триггер в базе.
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("subscription_status, subscription_expires_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    const active = hasActiveSubscription(profile);
    if (!active) {
      const { count, error: countError } = await context.supabase
        .from("reel_batches")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId)
        .in("status", [...COUNTED_BATCH_STATUSES]);
      if (countError) {
        console.error("count reel batches failed", countError);
        return { ok: false as const, error: "Не удалось проверить тариф. Попробуй ещё раз." };
      }
      if (!canCreateBatch({ active, usedBatches: count ?? 0 })) {
        return { ok: false as const, paymentRequired: true as const, error: DEMO_LIMIT_MESSAGE };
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
        error: "Не удалось поставить партию в очередь. Попробуй ещё раз.",
      };
    }

    const { error: assetsError } = await context.supabase.from("reel_batch_assets").insert(
      data.assets.map((asset) => ({
        batch_id: batch.id,
        object_path: asset.path,
        file_name: asset.name,
        file_size: asset.size,
        content_type: asset.contentType,
      })),
    );
    if (assetsError) {
      console.error("create reel batch assets failed", assetsError);
      // Пустая партия не должна съедать демо: удаляем её, чтобы можно было повторить.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("reel_batches").delete().eq("id", batch.id).eq("user_id", context.userId);
      return {
        ok: false as const,
        error: "Видео загружены, но не удалось создать партию. Попробуй ещё раз.",
      };
    }
    return { ok: true as const, id: batch.id };
  });
