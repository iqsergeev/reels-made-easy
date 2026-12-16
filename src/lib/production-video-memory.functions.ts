import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { videoDraftFromMemory, videoMemoryInput } from "./production-video-memory";

/** Явный запрос заготовки, не запуск модели, сборки, автопилота или списания. */
export const prepareVideoMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => videoMemoryInput.parse(data))
  .handler(async ({ data, context }) => {
    const { loadAuthorContext } = await import("./author-context.server");
    const author = await loadAuthorContext(context.supabase, {
      userId: context.userId,
      accountId: data.source.kind === "author" ? null : data.source.accountId,
      format: data.format,
      purpose: "draft",
      lang: data.lang,
    });
    const draft = author && videoDraftFromMemory(author.facts, data.format, data.brief, data.lang, data.count);
    return draft ? { ok: true as const, ...draft } : { ok: false as const };
  });
