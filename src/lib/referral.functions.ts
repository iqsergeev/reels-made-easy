import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  normalizeRefCode,
  parseReferralHistory,
  parseReferralSummary,
  type ReferralHistoryItem,
  type ReferralSummary,
} from "./referral";
import { REFERRAL_CONFIG } from "./referral-config";

/** Ошибка «функции ещё нет» (миграция 0087 не применена) - тихо, как будто ссылки нет. */
function missingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? "");
}

/** Хеши IP запроса и устройства (сам IP и id устройства в базу не попадают). */
async function fingerprint(device?: string | null): Promise<{ ip: string; device: string }> {
  const { referralFingerprint } = await import("./referral-fingerprint.server");
  return referralFingerprint(device);
}

const deviceSchema = z.string().max(64).regex(/^[a-z0-9-]*$/i).optional().nullable();

/**
 * Привязка нового аккаунта к коду из реферальной ссылки. Все проверки
 * (новый аккаунт, не сам себя, лимиты с IP и устройства) - в claim_referral_v2().
 */
export const claimReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ code: z.string().max(64), device: deviceSchema }).parse(d))
  .handler(async ({ data, context }): Promise<{ status: string }> => {
    const code = normalizeRefCode(data.code);
    if (!code) return { status: "bad_code" };
    const fp = await fingerprint(data.device);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const c = REFERRAL_CONFIG;
    const { data: status, error } = await supabaseAdmin.rpc("claim_referral_v2", {
      p_uid: context.userId,
      p_code: code,
      p_ip_hash: fp.ip,
      p_device_hash: fp.device,
      p_max_age_days: c.claimAccountMaxAgeDays,
      p_max_per_ip: c.maxSignupsPerIpPerDay,
      p_max_per_device: c.maxSignupsPerDevicePerDay,
      p_max_per_referrer: c.maxSignupsPerReferrerPerDay,
    });
    if (error) {
      if (!missingFunction(error)) console.error("claim referral failed", error.code ?? "");
      return { status: "unavailable" };
    }
    // Реферал реально привязан - сообщаем пригласившему (по его настройкам уведомлений, без дублей).
    if (status === "claimed") {
      try {
        const { notifyReferralSignupInBackground } = await import("./notifications.server");
        notifyReferralSignupInBackground(context.userId);
      } catch {
        console.error("referral signup notify failed");
      }
    }
    return { status: typeof status === "string" ? status : "unavailable" };
  });

/** Ссылка и статистика для раздела «Пригласи друга». Код создаётся при первом открытии; null - ссылка выключена. */
export const getReferralSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ device: deviceSchema }).optional().parse(d))
  .handler(async ({ data, context }): Promise<ReferralSummary | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Отпечаток блогера: потом узнаем его второй аккаунт с того же устройства.
    const fp = await fingerprint(data?.device);
    await supabaseAdmin
      .rpc("referral_touch_fingerprint", { p_uid: context.userId, p_ip_hash: fp.ip, p_device_hash: fp.device })
      .then(() => undefined, () => undefined);
    const { data: rows, error } = await supabaseAdmin.rpc("referral_summary_v2", { p_uid: context.userId });
    if (error) {
      if (!missingFunction(error)) console.error("referral summary failed", error.code ?? "");
      return null;
    }
    return parseReferralSummary(rows);
  });

/** Журнал начислений блогера (дата, сумма, статус, маскированная почта друга). */
export const getReferralHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ReferralHistoryItem[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("referral_history_v2", { p_uid: context.userId });
    if (error) {
      if (!missingFunction(error)) console.error("referral history failed", error.code ?? "");
      return [];
    }
    return parseReferralHistory(data);
  });

/**
 * Переход по реферальной ссылке: +1 к счётчику пригласившего. Без входа (заходят с лендинга).
 * Один раз на IP и код за сутки, не больше REFERRAL_CONFIG.maxClicksPerIpPerHour с одного IP.
 */
export const trackReferralClick = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ code: z.string().max(64) }).parse(d))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const code = normalizeRefCode(data.code);
    if (!code) return { ok: false };
    const fp = await fingerprint(null);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: ok, error } = await supabaseAdmin.rpc("track_referral_click_v2", {
      p_code: code,
      p_ip_hash: fp.ip,
      p_max_per_hour: REFERRAL_CONFIG.maxClicksPerIpPerHour,
    });
    if (error) {
      if (!missingFunction(error)) console.error("referral click failed", error.code ?? "");
      return { ok: false };
    }
    return { ok: ok === true };
  });
