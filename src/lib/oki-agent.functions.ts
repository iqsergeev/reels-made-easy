/**
 * Агентный режим OKI («Оки, настрой всё»): серверные функции для чата.
 * Доступ как у чата OKI: без подписки - заглушка подписки (модель не зовём), без кредитов - карточка «Кредиты закончились».
 * Ходы агента с моделью списывают кредиты так же, как ответ OKI (oki-billing.server.ts, вид oki_agent в журнале).
 * Действия (разбор, генерации, медиаплан) выполняются только по «Да, запускай» - см. oki-agent.server.ts.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { keepAlive } from "./keep-alive.server";
import type { AgentSession } from "./oki-agent";
import type { HelpBilling } from "./cabinet-help";
import type { OkiBlock } from "./oki-gate";

export type OkiAgentResult =
  | { ok: true; session: AgentSession | null; billing?: HelpBilling }
  | {
      ok: false;
      error: "not_ready" | "load" | "save" | "blocked";
      blocked?: OkiBlock;
      account?: HelpBilling;
    };

const inputSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("start"), text: z.string().trim().max(2000).optional() }),
  z.object({ op: z.literal("message"), text: z.string().trim().min(1).max(2000) }),
  z.object({
    op: z.literal("confirm"),
    id: z.string().min(1).max(80),
    /** Одноразовый ключ карточки (AgentPending.token): без него или с чужим ключом запуск не проходит. */
    token: z.string().min(1).max(40).optional(),
  }),
  z.object({ op: z.literal("change"), id: z.string().min(1).max(80) }),
  z.object({ op: z.literal("pause") }),
  z.object({ op: z.literal("resume") }),
  z.object({ op: z.literal("reset") }),
]);

export type OkiAgentInput = z.infer<typeof inputSchema>;

/** Текущая сессия (лента, шаг, ожидающее действие); нет таблицы - not_ready. */
export const getOkiAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OkiAgentResult> => {
    const { realAgentDeps } = await import("./oki-agent.server");
    const res = await realAgentDeps(context.supabase as never).load(context.userId);
    return res.ok ? { ok: true, session: res.session } : { ok: false, error: res.error };
  });

export const okiAgentAct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => inputSchema.parse(d))
  .handler(async ({ data, context }): Promise<OkiAgentResult> =>
    keepAlive(runAgentFor(context.supabase as never, context.userId, data)),
  );

/** Ход агента от имени человека: проверки доступа и кредитов, ход, списание за вызовы модели. */
export async function runAgentFor(
  sb: never,
  userId: string,
  input: OkiAgentInput,
): Promise<OkiAgentResult> {
  const agent = await import("./oki-agent.server");
  const deps = agent.realAgentDeps(sb);
  // Пауза и сброс модель не зовут: доступны всегда.
  if (input.op === "pause" || input.op === "reset") {
    const res = await agent.runAgent(userId, input, deps);
    return res.ok ? { ok: true, session: res.session } : { ok: false, error: res.error };
  }
  const { checkOkiAccess } = await import("./oki-gate.server");
  const blocked = await checkOkiAccess(userId);
  if (blocked) return { ok: false, error: "blocked", blocked };
  const billing = await import("./oki-billing.server");
  const gate = await billing.okiCreditsGate(userId);
  if (!gate.ok) return { ok: false, error: "blocked", blocked: "no_credits", account: gate.info };
  const { collectAiUsage } = await import("./ai-usage.server");
  const { result, calls, scope } = await collectAiUsage(() => agent.runAgent(userId, input, deps));
  const info = calls.length
    ? await billing.chargeAiUsage({
        userId,
        calls,
        admin: gate.admin,
        billableKinds: ["oki-agent"],
        kind: "oki_agent",
        scope,
        account: gate.account ?? null,
      })
    : null;
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, session: result.session, ...(info ? { billing: info } : {}) };
}
