import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { DisconnectedAccount } from "./social-disconnect.server";

/** Отключённые соцсети человека для предупреждения в кабинете. */
export const getDisconnectedSocialAccounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: DisconnectedAccount[] }> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { listDisconnectedForUser, fetchRemoteAccounts } =
        await import("./social-disconnect.server");
      const { zernioKeyOf } = await import("./zernio-key.server");
      const db = supabaseAdmin as unknown as { from(table: string): any }; // eslint-disable-line @typescript-eslint/no-explicit-any
      const key = await zernioKeyOf(context.userId).catch(() => undefined);
      const remote = key ? await fetchRemoteAccounts(key) : null;
      return { items: await listDisconnectedForUser(db, context.userId, remote) };
    } catch {
      return { items: [] };
    }
  });
