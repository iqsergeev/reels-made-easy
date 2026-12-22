import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ImageRefItem } from "./image-refs";

export type { ImageRefItem };

/** Ранее загруженные пользователем картинки - для шторки «Выбери картинку» и выбора по @. */
export const listImageReferences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listUserImageRefs } = await import("./image-refs.server");
    const items = await listUserImageRefs(context.userId);
    return { ok: true as const, items };
  });
