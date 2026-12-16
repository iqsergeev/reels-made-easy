import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CreditsSummary } from "./credits";

/** Баланс кредитов текущего пользователя (только чтение для клиента; строку создаёт сервер). */
export const getMyCredits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; credits: CreditsSummary } | { ok: false; hidden?: true }> => {
    try {
      if (process.env["XREELS_BILLING_V2_RELEASE_MODE"] === "sandbox") {
        const { resolveAppBillingRelease } = await import("./billing-v2-release.server");
        const decision = await resolveAppBillingRelease({ userId: context.userId });
        if (decision.kind === "v2" && decision.credits) return { ok: true, credits: decision.credits };
        if (decision.kind !== "legacy") return { ok: false, hidden: true };
      }
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { ensureUserCredits } = await import("./credits.server");
      const credits = await ensureUserCredits(supabaseAdmin as unknown as SupabaseClient, context.userId);
      return { ok: true, credits };
    } catch (e) {
      console.error("getMyCredits", e instanceof Error ? e.message : e);
      return { ok: false };
    }
  });
