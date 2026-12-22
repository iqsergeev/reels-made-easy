/**
 * Серверный учёт демо-лимита Яппинга: 5 сценариев на аккаунт в бесплатном демо-доступе.
 * На подписках «Базовый» (1 690 ₽/мес), «Полный доступ» (4 990 ₽/мес) и у владельца - без лимита.
 *
 * События пишутся в уже существующую append-only таблицу oki_usage_ledger (kind = "yaping_demo"),
 * без ломки существующих таблиц. При недоступности БД в локальной/тестовой среде используется
 * безопасный fallback-счётчик в памяти процесса.
 */
import { FREE_YAPPING_SCENARIOS, remainingDemoYapping } from "./demo-limit";
import { hasActiveSubscription, type SubscriptionProfile } from "./subscription";

export const YAPING_DEMO_LEDGER_KIND = "yaping_demo";

export type YapingDemoSource =
  | "oki-yapping"
  | "yaping-single"
  | "yaping-daily"
  | "yaping-replace"
  | "yaping-revise";

export type YapingDemoQuota = {
  unlimited: boolean;
  allowed: boolean;
  used: number;
  limit: number;
  remaining: number;
};

export type YapingDemoLimitDeps = {
  isAdmin: (userId: string) => Promise<boolean>;
  loadProfile: (userId: string) => Promise<SubscriptionProfile | null>;
  countDemoUsage: (userId: string) => Promise<number>;
  insertDemoUsage: (userId: string, source: YapingDemoSource) => Promise<void>;
  now?: number;
};

const memoryFallbackCounts = new Map<string, number>();

export function __resetYapingDemoMemoryFallback(): void {
  memoryFallbackCounts.clear();
}

const realDeps: YapingDemoLimitDeps = {
  isAdmin: async (userId) => {
    try {
      const [{ supabaseAdmin }, { loadUserFeatures }] = await Promise.all([
        import("@/integrations/supabase/client.server"),
        import("./user-features"),
      ]);
      return (await loadUserFeatures(supabaseAdmin, userId)).admin;
    } catch {
      return false;
    }
  },
  loadProfile: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("profiles")
        .select("subscription_status,subscription_expires_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return null;
      return data as SubscriptionProfile | null;
    } catch {
      return null;
    }
  },
  countDemoUsage: async (userId) => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { count, error } = await supabaseAdmin
        .from("oki_usage_ledger" as never)
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("kind", YAPING_DEMO_LEDGER_KIND);
      if (error || typeof count !== "number") {
        return memoryFallbackCounts.get(userId) ?? 0;
      }
      return Math.max(count, memoryFallbackCounts.get(userId) ?? 0);
    } catch {
      return memoryFallbackCounts.get(userId) ?? 0;
    }
  },
  insertDemoUsage: async (userId, source) => {
    const nextMem = (memoryFallbackCounts.get(userId) ?? 0) + 1;
    memoryFallbackCounts.set(userId, nextMem);
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.from("oki_usage_ledger" as never).insert({
        user_id: userId,
        kind: YAPING_DEMO_LEDGER_KIND,
        call_kind: source,
        model: "yaping-demo-counter",
        prompt_tokens: 0,
        completion_tokens: 0,
        cost_usd: 0,
        cost_rub: 0,
        usd_rub_rate: 1,
        markup: 1,
        credits_charged: 0,
        note: "free",
      } as never);
      if (error) {
        console.error("[yaping-demo] ledger insert failed", error.message);
      }
    } catch {
      // Fallback-счётчик в памяти уже обновлён выше.
    }
  },
};

export async function readYapingDemoQuota(
  userId: string,
  deps: YapingDemoLimitDeps = realDeps,
): Promise<YapingDemoQuota> {
  if (!userId) {
    return {
      unlimited: false,
      allowed: false,
      used: FREE_YAPPING_SCENARIOS,
      limit: FREE_YAPPING_SCENARIOS,
      remaining: 0,
    };
  }
  const [admin, profile] = await Promise.all([
    deps.isAdmin(userId).catch(() => false),
    deps.loadProfile(userId).catch(() => null),
  ]);
  const unlimited = admin || hasActiveSubscription(profile, deps.now);
  if (unlimited) {
    return {
      unlimited: true,
      allowed: true,
      used: 0,
      limit: FREE_YAPPING_SCENARIOS,
      remaining: FREE_YAPPING_SCENARIOS,
    };
  }
  const used = Math.max(0, await deps.countDemoUsage(userId).catch(() => 0));
  const remaining = remainingDemoYapping(used);
  return {
    unlimited: false,
    allowed: used < FREE_YAPPING_SCENARIOS,
    used,
    limit: FREE_YAPPING_SCENARIOS,
    remaining,
  };
}

export async function recordDemoYappingScenario(
  userId: string,
  source: YapingDemoSource,
  deps: YapingDemoLimitDeps = realDeps,
): Promise<void> {
  if (!userId) return;
  await deps.insertDemoUsage(userId, source);
}

/**
 * Доступ к записи видео в Яппинге (камера + телесуфлёр):
 * открыт для активной подписки, владельца и в демо-доступе.
 */
export async function canRecordYapingVideo(
  userId: string,
  deps: YapingDemoLimitDeps = realDeps,
): Promise<boolean> {
  if (!userId) return false;
  const quota = await readYapingDemoQuota(userId, deps);
  return quota.unlimited || quota.used <= FREE_YAPPING_SCENARIOS;
}
