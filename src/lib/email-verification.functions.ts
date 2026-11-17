import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isAllowedOrigin } from "./instagram-connect";
import type { EmailStatus } from "./email-verification";

/** Колонки/таблицы ещё нет (миграция 0024 не применена). */
function missing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return ["42703", "42P01", "PGRST204", "PGRST205"].includes(error.code ?? "") || /does not exist|could not find/i.test(error.message ?? "");
}

function claimEmail(claims: unknown): string | null {
  const email = (claims as { email?: unknown } | null)?.email;
  return typeof email === "string" && email ? email : null;
}

/** Статус почты для «Аккаунта»: «Подтверждена» / «Не подтверждена». */
export const getEmailStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ status: EmailStatus }> => {
    const { emailStatus } = await import("./email-verification");
    const { data, error } = await context.supabase
      .from("profiles")
      .select("email_verified_at, email_verified_for")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) {
      if (!missing(error)) console.error("email status failed", error.code ?? "");
      return { status: "unavailable" };
    }
    return { status: emailStatus(data, claimEmail(context.claims)) };
  });

/**
 * «Подтвердить»: одноразовый токен (в базе только SHA-256, срок 24 часа) и письмо.
 * Письмо уходит через встроенную почту Supabase Auth (Lovable Cloud): ссылка входа
 * по почте, которая возвращает на /cabinet?settings=email&verify=<токен>.
 * Токен не попадает в браузер до перехода по ссылке из письма.
 */
export const requestEmailVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ origin: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean; error?: string }> => {
    const { EMAIL_TOKEN_TTL_HOURS, canResend, hashEmailToken, newEmailToken, verifyReturnUrl } = await import(
      "./email-verification"
    );
    if (!isAllowedOrigin(data.origin)) return { ok: false, error: "bad_origin" };
    const email = claimEmail(context.claims);
    if (!email) return { ok: false, error: "no_email" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: recent, error: recentError } = await supabaseAdmin
      .from("email_verification_tokens")
      .select("created_at")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (recentError) {
      if (!missing(recentError)) console.error("email token lookup failed", recentError.code ?? "");
      return { ok: false, error: "unavailable" };
    }
    const allowed = canResend((recent ?? []).map((r) => r.created_at));
    if (allowed !== "ok") return { ok: false, error: allowed };

    // Старые неиспользованные ссылки гасим: работает только последняя.
    await supabaseAdmin
      .from("email_verification_tokens")
      .update({ used_at: new Date().toISOString() })
      .eq("user_id", context.userId)
      .is("used_at", null);

    const token = newEmailToken();
    const now = Date.now();
    const { error: insertError } = await supabaseAdmin.from("email_verification_tokens").insert({
      user_id: context.userId,
      email: email.toLowerCase(),
      token_hash: hashEmailToken(token),
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + EMAIL_TOKEN_TTL_HOURS * 3_600_000).toISOString(),
    });
    if (insertError) {
      console.error("email token insert failed", insertError.code ?? "");
      return { ok: false, error: "unavailable" };
    }

    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return { ok: false, error: "unavailable" };
    const { createClient } = await import("@supabase/supabase-js");
    const mailer = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: "implicit" },
    });
    const { error: sendError } = await mailer.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: verifyReturnUrl(data.origin, token) },
    });
    if (sendError) {
      console.error("verification email failed", sendError.status ?? "");
      return { ok: false, error: /rate/i.test(sendError.message) ? "rate_limit" : "send_failed" };
    }
    return { ok: true };
  });

/** Переход по ссылке из письма: токен одноразовый, свой, не просроченный и на текущую почту. */
export const confirmEmailVerification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ token: z.string().max(100) }).parse(d))
  .handler(async ({ data, context }): Promise<{ status: "verified" | "invalid" | "unavailable" }> => {
    const { hashEmailToken, isEmailToken, sameEmail } = await import("./email-verification");
    if (!isEmailToken(data.token)) return { status: "invalid" };
    const email = claimEmail(context.claims);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const nowIso = new Date().toISOString();
    // Одним запросом: помечаем использованным, только если он свой, не использован и не просрочен.
    const { data: rows, error } = await supabaseAdmin
      .from("email_verification_tokens")
      .update({ used_at: nowIso })
      .eq("token_hash", hashEmailToken(data.token))
      .eq("user_id", context.userId)
      .is("used_at", null)
      .gt("expires_at", nowIso)
      .select("email");
    if (error) {
      if (!missing(error)) console.error("email token confirm failed", error.code ?? "");
      return { status: "unavailable" };
    }
    const row = rows?.[0];
    if (!row || !sameEmail(row.email, email)) return { status: "invalid" };
    const { error: saveError } = await supabaseAdmin
      .from("profiles")
      .update({ email_verified_at: nowIso, email_verified_for: row.email })
      .eq("user_id", context.userId);
    if (saveError) {
      console.error("email verified save failed", saveError.code ?? "");
      return { status: "unavailable" };
    }
    return { status: "verified" };
  });
