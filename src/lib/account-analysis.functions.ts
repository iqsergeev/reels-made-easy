/** «Разбор аккаунта»: серверные функции кабинета. Доступ - как у OKI (подписка или владелец), проверяет сервер. */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountKeyOf } from "./account-analysis";
import type { AccountAnalysisView, StartResult } from "./account-analysis.server";

const accountInput = z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional() });

export const getAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => accountInput.parse(d ?? {}))
  .handler(async ({ data, context }): Promise<AccountAnalysisView> => {
    const s = await import("./account-analysis.server");
    return s.loadAnalysisView(context.supabase as unknown as SupabaseClient, context.userId, await s.realDeps(), data.accountId);
  });

export const startAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => accountInput.parse(d ?? {}))
  .handler(async ({ data, context }): Promise<StartResult> => {
    const s = await import("./account-analysis.server");
    return s.startAnalysis(context.userId, await s.realDeps(), { accountId: data.accountId });
  });

export const saveAccountBrandProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), text: z.string().max(20_000) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: "too_long" | "bad" | "load" | "subscription" }> => {
    const s = await import("./account-analysis.server");
    if ((await s.realAccess(context.userId)) !== "ok") return { ok: false, error: "subscription" };
    return s.saveBrandProfileText(context.supabase as unknown as SupabaseClient, context.userId, accountKeyOf("instagram", data.accountId), data.text);
  });
