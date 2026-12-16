import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  dailyChange,
  readDailyScope,
  type DailyFeed,
  type DailyTargets,
} from "./daily-script-feed";

export const dailyScriptSources = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<DailyTargets | null> => {
    if (process.env["XREELS_DAILY_SCRIPTS_UI"] !== "true") return null;
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const { items } = await loadSocialAccounts(
      context.supabase as unknown as SupabaseClient,
      context.userId,
    );
    return items
      .filter((a) => a.platform === "instagram")
      .map(({ id, username }) => ({ id, username }));
  });

export const getDailyScriptFeed = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => readDailyScope.parse(v))
  .handler(async ({ data, context }): Promise<DailyFeed | null> => {
    if (process.env["XREELS_DAILY_SCRIPTS_UI"] !== "true") return null;
    const { readDailyFeed } = await import("./daily-script-feed.server");
    const { dailyScriptCanaryGate } = await import("./daily-script-canary.server");
    return readDailyFeed(
      context.supabase as unknown as SupabaseClient,
      { userId: context.userId, accountId: data.accountId },
      dailyScriptCanaryGate,
    );
  });

export const setDailyScriptSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => dailyChange.parse(v))
  .handler(async ({ data, context }): Promise<boolean> => {
    if (process.env["XREELS_DAILY_SCRIPTS_UI"] !== "true") return false;
    const { changeDailySettings } = await import("./daily-script-feed.server");
    const { dailyScriptCanaryGate } = await import("./daily-script-canary.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return changeDailySettings(
      context.supabase as unknown as SupabaseClient,
      supabaseAdmin as unknown as SupabaseClient,
      context.userId,
      data,
      dailyScriptCanaryGate,
    );
  });
