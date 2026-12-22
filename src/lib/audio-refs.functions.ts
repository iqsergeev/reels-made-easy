import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AudioRefItem } from "./audio-refs";

export type { AudioRefItem };

export const listAudioReferences = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { listUserAudioRefs } = await import("./audio-refs.server");
    const items = await listUserAudioRefs(context.userId);
    return { ok: true as const, items };
  });
