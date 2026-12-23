import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DAILY_PLAN_MAX_CARDS,
  DAILY_PLAN_MAX_HOOK,
  DAILY_PLAN_MAX_INSTRUCTION,
  DAILY_PLAN_MAX_TIMING,
  DAILY_PLAN_MAX_TOPIC,
  sanitizeDailyCard,
  todayPlanDateKey,
  type YapingDailyCard,
  type YapingDailyLang,
  type YapingDailyPlan,
} from "./yaping-daily";
import { YAPING_PRESETS } from "./yaping-presets";
import type { DailyCardResult, DailyDeps, DailyPlanResult } from "./yaping-daily.server";

const cardSchema = z.object({
  id: z.string().min(1).max(64),
  topic: z.string().min(1).max(DAILY_PLAN_MAX_TOPIC),
  hook: z.string().min(1).max(DAILY_PLAN_MAX_HOOK),
  timing: z.string().min(1).max(DAILY_PLAN_MAX_TIMING),
  script: z.string().min(1).max(2500),
  done: z.boolean(),
});

type LooseDb = { from(table: string): any };

async function adminDb(): Promise<LooseDb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as LooseDb;
}

async function readStoredPlan(userId: string, dateKey: string, lang: YapingDailyLang): Promise<YapingDailyPlan | null> {
  try {
    const db = await adminDb();
    const res = await db
      .from("yaping_daily_plans")
      .select("plan_date, cards, updated_at")
      .eq("user_id", userId)
      .eq("plan_date", dateKey)
      .maybeSingle();
    if (res?.error || !res?.data) return null;
    const rawCards = Array.isArray(res.data.cards) ? res.data.cards : [];
    const cards: YapingDailyCard[] = [];
    for (let i = 0; i < rawCards.length && cards.length < DAILY_PLAN_MAX_CARDS; i += 1) {
      const card = sanitizeDailyCard(rawCards[i], `stored-${i + 1}`, lang);
      if (card) cards.push(card);
    }
    if (cards.length === 0) return null;
    return {
      dateKey: typeof res.data.plan_date === "string" ? res.data.plan_date : dateKey,
      cards,
      updatedAt: typeof res.data.updated_at === "string" ? res.data.updated_at : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function upsertStoredPlan(userId: string, plan: YapingDailyPlan): Promise<void> {
  try {
    const db = await adminDb();
    await db.from("yaping_daily_plans").upsert(
      {
        user_id: userId,
        plan_date: plan.dateKey,
        cards: plan.cards,
        updated_at: plan.updatedAt,
      },
      { onConflict: "user_id,plan_date" },
    );
  } catch {
    // Таблица может быть ещё не применена миграцией - клиент сохраняет план в localStorage.
  }
}

async function readRecentUserTopics(userId: string): Promise<string[]> {
  const topics: string[] = [];
  try {
    const db = await adminDb();
    const [genRes, outRes] = await Promise.all([
      db
        .from("generated_content")
        .select("prompt, params")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(12)
        .then((r: { data?: unknown[] }) => r.data ?? [], () => []),
      db
        .from("reel_batch_outputs")
        .select("hook_text, caption")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(12)
        .then((r: { data?: unknown[] }) => r.data ?? [], () => []),
    ]);

    for (const row of genRes as { prompt?: unknown; params?: Record<string, unknown> | null }[]) {
      const title = typeof row.params?.["title"] === "string" ? row.params["title"] : "";
      const prompt = typeof row.prompt === "string" ? row.prompt : "";
      const candidate = (title || prompt).replace(/\s+/g, " ").trim().slice(0, 120);
      if (candidate) topics.push(candidate);
    }
    for (const row of outRes as { hook_text?: unknown; caption?: unknown }[]) {
      const hook = typeof row.hook_text === "string" ? row.hook_text : "";
      const cap = typeof row.caption === "string" ? row.caption : "";
      const candidate = (hook || cap).replace(/\s+/g, " ").trim().slice(0, 120);
      if (candidate) topics.push(candidate);
    }
  } catch {
    // non-fatal
  }
  return topics.slice(0, 15);
}

async function readUserMemoryContext(userId: string): Promise<string[]> {
  try {
    const { loadMemoryFacts, loadDerivedMemory } = await import("./oki-memory.server");
    const [facts, derived] = await Promise.all([
      loadMemoryFacts(userId).catch(() => []),
      loadDerivedMemory(userId).catch(() => []),
    ]);
    return [...facts.map((f) => f.text), ...derived].slice(0, 12);
  } catch {
    return [];
  }
}

async function buildDeps(
  context: { userId: string; supabase: any },
  maxTokens: number,
  source: "yaping-daily" | "yaping-replace" | "yaping-revise",
): Promise<DailyDeps> {
  const planEnabled = process.env["YAPING_ENABLED"] === "1";
  const pilotEnabled = process.env["YAPING_PILOT_ENABLED"] === "1";
  const [{ takeDailyPlanSlot }, { readYapingDemoQuota, recordDemoYappingScenario }] = await Promise.all([
    import("./yaping-daily.server"),
    import("./yaping-demo-limit.server"),
  ]);
  const quota = await readYapingDemoQuota(context.userId);
  return {
    enabled: true,
    canUse: async () => true,
    checkDemoLimit: async () => quota.unlimited || quota.allowed,
    onSuccess: async () => {
      if (!quota.unlimited) {
        await recordDemoYappingScenario(context.userId, source);
      }
    },
    readProfile: async () => {
      const result = await context.supabase
        .from("profiles")
        .select("niche, niche_subtype, brief_product, brief_audience, brief_tone, about")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
    readMemoryFacts: () => readUserMemoryContext(context.userId),
    readRecentTopics: () => readRecentUserTopics(context.userId),
    savePlan: (plan) => upsertStoredPlan(context.userId, plan),
    takeSlot: () => takeDailyPlanSlot(context.userId),
    releaseSlot: () => takeDailyPlanSlot.release(context.userId),
    writeJson: async (instructions, input) => {
      const { xaiChatText } = await import("./ai-client.server");
      return xaiChatText({
        userId: context.userId,
        kind: planEnabled || !pilotEnabled ? "yaping" : "yaping-pilot",
        requirePaid: false,
        maxTokens,
        timeoutMs: 45_000,
        messages: [
          { role: "system", content: instructions },
          { role: "user", content: input },
        ],
      });
    },
  };
}

export const loadYapingDailyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ lang: z.enum(["ru", "en"]) }).strict().parse(value))
  .handler(async ({ data, context }): Promise<YapingDailyPlan | null> => {
    return readStoredPlan(context.userId, todayPlanDateKey(), data.lang);
  });

export const saveYapingDailyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z.object({
      dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      cards: z.array(cardSchema).max(DAILY_PLAN_MAX_CARDS),
    }).strict().parse(value),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    await upsertStoredPlan(context.userId, {
      dateKey: data.dateKey,
      cards: data.cards,
      updatedAt: new Date().toISOString(),
    });
    return { ok: true };
  });

export const createYapingDailyPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z
      .object({
        lang: z.enum(["ru", "en"]),
        preset: z.enum(YAPING_PRESETS).optional(),
        count: z.number().int().min(3).max(DAILY_PLAN_MAX_CARDS).optional(),
      })
      .strict()
      .parse(value),
  )
  .handler(async ({ data, context }): Promise<DailyPlanResult> => {
    const maxTokens = data.count && data.count > 10 ? 3600 : 1800;
    const deps = await buildDeps(context, maxTokens, "yaping-daily");
    const { generateDailyPlan } = await import("./yaping-daily.server");
    return generateDailyPlan(data.lang, deps, data.preset ?? "default", data.count);
  });

export const replaceYapingDailyCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z.object({
      lang: z.enum(["ru", "en"]),
      excludeTopics: z.array(z.string().max(DAILY_PLAN_MAX_TOPIC)).max(12),
      preset: z.enum(YAPING_PRESETS).optional(),
    }).strict().parse(value),
  )
  .handler(async ({ data, context }): Promise<DailyCardResult> => {
    const deps = await buildDeps(context, 650, "yaping-replace");
    const { replaceDailyCard } = await import("./yaping-daily.server");
    return replaceDailyCard(data.lang, data.excludeTopics, deps, data.preset ?? "default");
  });

export const reviseYapingDailyCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z.object({
      lang: z.enum(["ru", "en"]),
      card: cardSchema,
      instruction: z.string().min(1).max(DAILY_PLAN_MAX_INSTRUCTION),
    }).strict().parse(value),
  )
  .handler(async ({ data, context }): Promise<DailyCardResult> => {
    const deps = await buildDeps(context, 650, "yaping-revise");
    const { reviseDailyCard } = await import("./yaping-daily.server");
    return reviseDailyCard(data.lang, data.card, data.instruction, deps);
  });
