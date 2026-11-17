import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizeRefCode, parseReferralSummary, type ReferralSummary } from "./referral";

/** Ошибка «функции ещё нет» (миграция 0023 не применена) - тихо, как будто ссылки нет. */
function missingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? "");
}

/**
 * Привязка нового аккаунта к коду из реферальной ссылки. Все проверки
 * (новый аккаунт, не сам себя, код включён, один раз) - в claim_referral().
 */
export const claimReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().max(64) }).parse(d))
  .handler(async ({ data, context }): Promise<{ status: string }> => {
    const code = normalizeRefCode(data.code);
    if (!code) return { status: "bad_code" };
    const { data: status, error } = await context.supabase.rpc("claim_referral", { p_code: code });
    if (error) {
      if (!missingFunction(error)) console.error("claim referral failed", error.code ?? "");
      return { status: "unavailable" };
    }
    return { status: typeof status === "string" ? status : "unavailable" };
  });

/** Реферальная ссылка и статистика для «Профиля». null - ссылка выключена (у всех по умолчанию). */
export const getReferralSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReferralSummary | null> => {
    const { data, error } = await context.supabase.rpc("referral_summary");
    if (error) {
      if (!missingFunction(error)) console.error("referral summary failed", error.code ?? "");
      return null;
    }
    return parseReferralSummary(data);
  });
