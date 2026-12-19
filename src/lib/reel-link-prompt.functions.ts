/**
 * Серверные функции «Повторить ролик по ссылке» (MVP):
 * - analyzeReelLinkFn: принимает ссылку Instagram Reels или загруженный mp4, возвращает разбор + промпт.
 * - getReelLinkCapabilitiesFn: проверяет, подключён ли ключ HeyGen в «Модулях».
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_MP4_UPLOAD_BYTES } from "./reel-link-prompt";

export const getReelLinkCapabilitiesFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ loadModuleKey }, { CONTENT_GENERATION_LIVE }] = await Promise.all([
      import("./module-keys.server"),
      import("./kie-client.server"),
    ]);
    const heygenKey = await loadModuleKey(context.userId, "heygen").catch(() => null);
    return {
      ok: true as const,
      heygenConnected: Boolean(heygenKey),
      live: CONTENT_GENERATION_LIVE,
    };
  });

export const analyzeReelLinkFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        url: z.string().trim().max(500).optional(),
        mp4Base64: z.string().max(Math.ceil(MAX_MP4_UPLOAD_BYTES * 1.4)).optional(),
        targetModel: z.string().max(40).optional(),
        styleReferenceConsent: z.literal(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { canUseLegacyProduction } = await import("./production-launch.server");
    if (!(await canUseLegacyProduction(context.userId))) {
      return { ok: false as const, error: "later" as const };
    }
    const { checkGenerationAccess } = await import("./content-generation.server");
    const block = await checkGenerationAccess(context.userId);
    if (block) return { ok: false as const, error: block };

    let mp4Buffer: Buffer | undefined;
    if (data.mp4Base64) {
      const stripped = data.mp4Base64.replace(/^data:[^;]+;base64,/i, "");
      mp4Buffer = Buffer.from(stripped, "base64");
      if (mp4Buffer.length > MAX_MP4_UPLOAD_BYTES) {
        return { ok: false as const, error: "file_too_large" as const };
      }
    }

    const { analyzeReelLink } = await import("./reel-link-prompt.server");
    return analyzeReelLink({
      userId: context.userId,
      url: data.url,
      mp4Buffer,
      targetModel: data.targetModel,
    });
  });
