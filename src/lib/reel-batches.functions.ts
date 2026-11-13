import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

    const { data: batch, error: batchError } = await context.supabase
      .from("reel_batches")
      .insert({ user_id: context.userId, source_count: data.assets.length, status: "queued", niche: data.niche, lang: data.lang })
      .select("id")
      .single();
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
      return {
        ok: false as const,
        error: "Видео загружены, но не удалось создать партию. Попробуй ещё раз.",
      };
    }
    return { ok: true as const, id: batch.id };
  });
