import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { USER_AVATAR_LIMITS, USER_AVATAR_MAX_FILES, type UserAvatar } from "./user-avatars";

export type { UserAvatar };

export const listAvatars = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: boolean; items: UserAvatar[] }> => {
    const { listUserAvatars } = await import("./user-avatars.server");
    try {
      return { ok: true, items: await listUserAvatars(context.userId) };
    } catch {
      return { ok: false, items: [] };
    }
  });

/** Паспорт аватара по ID. */
export const getAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { getUserAvatar } = await import("./user-avatars.server");
    const avatar = await getUserAvatar(context.userId, data.id).catch(() => null);
    return avatar ? { ok: true as const, avatar } : { ok: false as const };
  });

/** Файл аватара по ID. */
export const getAvatarFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { resolveAvatarFileRef } = await import("./user-avatars.server");
    const file = await resolveAvatarFileRef(context.userId, data.id).catch(() => null);
    if (!file) return { ok: false as const };
    return {
      ok: true as const,
      file: { id: file.id, avatarId: file.avatarId, kind: file.kind, ref: file.ref },
    };
  });

const saveSchema = z.object({
  id: z.string().uuid().optional(),
  name: z
    .string()
    .min(1)
    .max(USER_AVATAR_LIMITS.name * 2),
  description: z
    .string()
    .max(USER_AVATAR_LIMITS.description * 2)
    .optional(),
  traits: z
    .string()
    .max(USER_AVATAR_LIMITS.traits * 2)
    .optional(),
  files: z
    .array(
      z.object({
        kind: z.enum(["image", "video", "audio"]),
        path: z.string().min(1).max(500),
        name: z.string().max(300).optional(),
      }),
    )
    .max(USER_AVATAR_MAX_FILES),
});

export const saveAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => saveSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { saveUserAvatar } = await import("./user-avatars.server");
    return saveUserAvatar(context.userId, data).catch(() => ({
      ok: false as const,
      error: "failed" as const,
    }));
  });

export const deleteAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { deleteUserAvatar } = await import("./user-avatars.server");
    return { ok: await deleteUserAvatar(context.userId, data.id).catch(() => false) };
  });

export const importAvatarFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ contentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { copyGeneratedToAvatarFile } = await import("./user-avatars.server");
    const file = await copyGeneratedToAvatarFile(context.userId, data.contentId).catch(() => null);
    return file ? { ok: true as const, file } : { ok: false as const };
  });
