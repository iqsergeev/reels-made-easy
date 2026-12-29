/** «Разбор аккаунта»: серверные функции кабинета. Доступ - как у OKI (подписка или владелец), проверяет сервер. */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { accountKeyOf } from "./account-analysis";
import type { AccountAnalysisView, ConnectResult, PackagingStartResult, StartResult } from "./account-analysis.server";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const getAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ username: z.string().max(80).nullable().optional(), connectedAccountId: id.nullable().optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<AccountAnalysisView> => {
    const s = await import("./account-analysis.server");
    return s.loadAnalysisView(context.supabase as unknown as SupabaseClient, context.userId, await s.realDeps(), {
      username: data.username, connectedAccountId: data.connectedAccountId,
    });
  });

export const connectAnalysisAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ username: z.string().max(80), origin: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }): Promise<ConnectResult> => {
    const s = await import("./account-analysis.server");
    return s.startConnect(context.userId, await s.realDeps(), data);
  });

export const startAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ bio: z.string().max(4000).nullable().optional(), accountId: id.nullable().optional(), goal: z.string().max(400).nullable().optional() }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<StartResult> => {
    const s = await import("./account-analysis.server");
    return s.startAnalysis(context.userId, await s.realDeps(), { bio: data.bio, accountId: data.accountId, goal: data.goal });
  });

export const startAccountPackaging = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ accountId: id, goal: z.string().max(400) }).parse(d))
  .handler(async ({ data, context }): Promise<PackagingStartResult> => {
    const s = await import("./account-analysis.server");
    return s.startPackaging(context.userId, await s.realDeps(), data);
  });

export const saveAccountBrandProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ accountId: id, text: z.string().max(20_000) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: "too_long" | "bad" | "load" | "subscription" }> => {
    const s = await import("./account-analysis.server");
    if ((await s.realAccess(context.userId)) !== "ok") return { ok: false, error: "subscription" };
    return s.saveBrandProfileText(context.supabase as unknown as SupabaseClient, context.userId, accountKeyOf("instagram", data.accountId), data.text);
  });

/** Ответ и последующая проверка статуса для одного выбранного Instagram в чате. */
export const requestChatAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    accountId: id,
    action: z.enum(["start", "status"]),
    lang: z.enum(["ru", "en"]).default("ru"),
  }).strict())
  .handler(async ({ data, context }): Promise<import("./chat-account-analysis").ChatAccountAnalysis> => {
    const s = await import("./account-analysis.server");
    return s.chatAccountAnalysis(context.supabase as unknown as SupabaseClient, context.userId, await s.realDeps(), data);
  });

/** Фиксируем только уже готовый разбор из проверенной строки. Произвольный текст не принимается. */
export const saveChatAccountAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    conversationId: z.string().uuid(),
    accountId: id,
    analyzedAt: z.string().datetime({ offset: true }),
    id: z.string().regex(/^analysis-\d{13}-[a-z0-9]{6}$/),
    lang: z.enum(["ru", "en"]),
  }).strict())
  .handler(async ({ data, context }): Promise<{ ok: true; text: string } | { ok: false }> => {
    const [{ saveOkiAnalysisTurnFor }, { realDeps }] = await Promise.all([
      import("./oki-conversations.server"), import("./account-analysis.server"),
    ]);
    return saveOkiAnalysisTurnFor(context.supabase as unknown as SupabaseClient, context.userId, await realDeps(), data);
  });
