import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { videoDraftFromMemory, videoMemoryInput } from "./production-video-memory";

/** Явный запрос заготовки, не запуск модели, сборки, автопилота или списания. */
export const prepareVideoMemory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => videoMemoryInput.parse(data))
  .handler(async ({ data, context }) => {
    const { loadAuthorContext } = await import("./author-context.server");
    const accountId = data.source.kind === "author" ? null : data.source.accountId;
    const req = {
      userId: context.userId,
      accountId,
      format: data.format,
      purpose: "draft" as const,
      lang: data.lang,
    };
    const author = accountId !== null && data.format === "hook"
      ? (await import("./production-text-context.server").then((m) =>
          m.loadRecentProductionInstagramContext(context.supabase, { ...req, accountId })))?.author ?? null
      : await loadAuthorContext(context.supabase, req);
    const draft = author && videoDraftFromMemory(author.facts, data.format, data.brief, data.lang, data.count);
    return draft ? { ok: true as const, ...draft } : { ok: false as const };
  });
