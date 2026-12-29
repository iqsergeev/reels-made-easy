import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AVATAR_MAX_PHOTOS, type AvatarCreation } from "./avatar-creation";

export const getAvatarCreationOffer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { avatarCreationOffer } = await import("./avatar-creation.server");
    return avatarCreationOffer(context.userId);
  });

export const getAvatarCreation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ creation: AvatarCreation | null }> => {
    const { latestAvatarCreation } = await import("./avatar-creation.server");
    return { creation: await latestAvatarCreation(context.userId).catch(() => null) };
  });

const startSchema = z.object({
  requestId: z.string().uuid(),
  name: z.string().min(1).max(160),
  traits: z.string().max(1200).optional(),
  photos: z.array(z.string().min(1).max(500)).min(1).max(AVATAR_MAX_PHOTOS),
  voice: z.string().min(1).max(500),
  confirmedCost: z.number().int().positive(),
  lang: z.enum(["ru", "en"]),
});

/** Запуск только после подтверждения показанной стоимости. */
export const startAvatarCreationFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => startSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { startAvatarCreation } = await import("./avatar-creation.server");
    return startAvatarCreation(context.userId, data).catch(() => ({
      ok: false as const,
      error: "failed" as const,
    }));
  });
