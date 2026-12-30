/** XR-GROWTH-013: серверные функции учёта источника и агрегатного отчёта по воронке. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const short = (n: number) => z.string().max(n).optional().nullable();
const touchSchema = z.object({
  vid: z.string().uuid(),
  landing: short(200),
  referrer_host: short(120),
  utm_source: short(120),
  utm_medium: short(120),
  utm_campaign: short(120),
  utm_content: short(120),
  utm_term: short(120),
  ref: short(64),
  lang: z.enum(["ru", "en"]).optional().nullable(),
  test: z.boolean().optional(),
});
export type FunnelTouchInput = z.infer<typeof touchSchema>;

function missing(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /could not find the function/i.test(error.message ?? "")
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function admin(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function touchArgs(d: FunnelTouchInput) {
  return {
    p_visitor: d.vid,
    p_landing: d.landing ?? null,
    p_referrer_host: d.referrer_host ?? null,
    p_utm_source: d.utm_source ?? null,
    p_utm_medium: d.utm_medium ?? null,
    p_utm_campaign: d.utm_campaign ?? null,
    p_utm_content: d.utm_content ?? null,
    p_utm_term: d.utm_term ?? null,
    p_ref: d.ref ?? null,
    p_lang: d.lang ?? null,
    p_test: d.test === true,
  };
}

/** Первый визит браузера. Без входа. Повтор того же браузера ничего не меняет. */
export const recordFunnelVisit = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => touchSchema.parse(d))
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    const db = await admin();
    const { error } = await db.rpc("funnel_record_visit", touchArgs(data));
    if (error && !missing(error)) console.error("funnel visit failed", error.code ?? "");
    return { ok: !error };
  });

/** Привязка первого визита к аккаунту, один раз. Для старых аккаунтов (старше 2 дней) источник не выдумываем. */
export const bindFunnelAttribution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    touchSchema
      .partial({ vid: true })
      .extend({ lang: z.enum(["ru", "en"]).optional().nullable() })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<{ status: string }> => {
    const db = await admin();
    const { data: u } = await db.auth.admin.getUserById(context.userId);
    const created = u?.user?.created_at ? new Date(u.user.created_at).getTime() : 0;
    if (!created || Date.now() - created > 2 * 86_400_000) return { status: "old_account" };
    const args = touchArgs({
      ...data,
      vid: data.vid ?? "00000000-0000-0000-0000-000000000000",
    } as FunnelTouchInput);
    const { data: status, error } = await db.rpc("funnel_bind_attribution", {
      ...args,
      p_uid: context.userId,
      p_visitor: data.vid ?? null,
    });
    if (error) {
      if (!missing(error)) console.error("funnel bind failed", error.code ?? "");
      return { status: "unavailable" };
    }
    return { status: typeof status === "string" ? status : "unavailable" };
  });

/** Событие пути: просмотр результата. Один раз на пользователя. */
export const recordFunnelEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ event: z.enum(["result_view"]), tool: z.string().max(40).optional().nullable() })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const db = await admin();
    const { error } = await db.rpc("funnel_record_event", {
      p_uid: context.userId,
      p_event: data.event,
      p_tool: data.tool ?? null,
      p_test: false,
    });
    return { ok: !error };
  });

/** Доступ к отчёту: администратор или роль «отчёт по воронке, только чтение». */
export const getFunnelAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ allowed: boolean; admin: boolean }> => {
    const db = await admin();
    const [{ data: allowed }, { data: f }] = await Promise.all([
      db.rpc("funnel_can_view", { p_uid: context.userId }),
      db.from("user_features").select("is_admin").eq("user_id", context.userId).maybeSingle(),
    ]);
    return { allowed: allowed === true, admin: f?.is_admin === true };
  });

/** Агрегатный отчёт, только чтение. */
export const getFunnelReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        from: z.string().max(40).optional().nullable(),
        to: z.string().max(40).optional().nullable(),
        includeTest: z.boolean().optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<{ allowed: boolean; reportJson: string | null }> => {
    const db = await admin();
    const { data: allowed } = await db.rpc("funnel_can_view", { p_uid: context.userId });
    if (allowed !== true) return { allowed: false, reportJson: null };
    const { data: report, error } = await db.rpc("funnel_report", {
      p_from: data.from || null,
      p_to: data.to || null,
      p_include_test: data.includeTest === true,
    });
    if (error) {
      console.error("funnel report failed", error.code ?? "");
      return { allowed: true, reportJson: null };
    }
    return { allowed: true, reportJson: JSON.stringify(report ?? null) };
  });
