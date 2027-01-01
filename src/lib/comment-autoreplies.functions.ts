/**
 * Серверные функции кабинета для раздела «Автоответы на комментарии».
 */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  COMMENT_AUTOREPLY_CREDITS,
  COMMENT_AUTOREPLY_DAILY_LIMIT_MAX,
  COMMENT_AUTOREPLY_DAILY_LIMIT_MIN,
  COMMENT_AUTOREPLY_IGNORE_WORDS_MAX,
  clampDailyLimit,
  normalizeIgnoreWords,
  type CommentAutoreplyLogItem,
  type CommentAutoreplySetting,
} from "./comment-autoreplies";

export type ListCommentAutorepliesResult =
  | {
      ok: true;
      settings: CommentAutoreplySetting[];
      logs: CommentAutoreplyLogItem[];
      repliedTodayByAccount: Record<string, number>;
      creditsPerReply: number;
    }
  | { ok: false; error: "load" | "not_ready" };

export type SaveCommentAutoreplyResult =
  | { ok: true; setting: CommentAutoreplySetting }
  | { ok: false; error: "save" | "not_ready" };

export type PreviewCommentAutoreplyResult =
  | { ok: true; reply: string }
  | { ok: false; error: "preview" };

const saveSchema = z.object({
  accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  accountUsername: z.string().max(120),
  enabled: z.boolean(),
  tone: z.enum(["auto", "friendly", "expert", "humorous"]),
  askQuestion: z.boolean(),
  ignoreWords: z.array(z.string().max(60)).max(COMMENT_AUTOREPLY_IGNORE_WORDS_MAX),
  dailyLimit: z
    .number()
    .int()
    .min(COMMENT_AUTOREPLY_DAILY_LIMIT_MIN)
    .max(COMMENT_AUTOREPLY_DAILY_LIMIT_MAX),
});

const previewSchema = z.object({
  accountUsername: z.string().max(120),
  tone: z.enum(["auto", "friendly", "expert", "humorous"]),
  askQuestion: z.boolean(),
  postCaption: z.string().max(500).optional(),
  commentText: z.string().trim().min(1).max(500),
});

export const listCommentAutoreplies = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ListCommentAutorepliesResult> => {
    const [{ supabaseAdmin: rawAdmin }, { loadLinkedAccounts, missingTable }, srv] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./social-disconnect.server"),
      import("./comment-autoreplies.server"),
    ]);

    const supabaseAdmin = rawAdmin as unknown as SupabaseClient;
    const linked = await loadLinkedAccounts(supabaseAdmin, context.userId);
    const igAccounts = linked
      .filter((a) => a.platform === "instagram")
      .map((a) => ({ id: a.id, username: a.username }));

    const [settingsRes, logsRes] = await Promise.all([
      supabaseAdmin
        .from("comment_autoreply_settings")
        .select("*")
        .eq("user_id", context.userId),
      supabaseAdmin
        .from("comment_autoreply_logs")
        .select("*")
        .eq("user_id", context.userId)
        .in("status", ["sent", "pending", "skipped", "failed"])
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (settingsRes.error) {
      if (missingTable(settingsRes.error)) return { ok: false, error: "not_ready" };
      return { ok: false, error: "load" };
    }

    const settings = srv.mergeSettingsWithAccounts(
      igAccounts,
      (settingsRes.data ?? []) as unknown as import("./comment-autoreplies.server").SettingRow[],
    );

    const logs = logsRes.error
      ? []
      : ((logsRes.data ?? []) as unknown as import("./comment-autoreplies.server").LogRow[]).map(
          srv.rowToLogItem,
        );

    const todayCountsEntries = await Promise.all(
      igAccounts.map(
        async (a) =>
          [a.id, await srv.countRepliedToday(supabaseAdmin, context.userId, a.id)] as const,
      ),
    );

    return {
      ok: true,
      settings,
      logs,
      repliedTodayByAccount: Object.fromEntries(todayCountsEntries),
      creditsPerReply: COMMENT_AUTOREPLY_CREDITS,
    };
  });

export const saveCommentAutoreplySetting = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(saveSchema)
  .handler(async ({ data, context }): Promise<SaveCommentAutoreplyResult> => {
    const [{ supabaseAdmin: rawAdmin }, { missingTable }, srv] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./social-disconnect.server"),
      import("./comment-autoreplies.server"),
    ]);

    const supabaseAdmin = rawAdmin as unknown as SupabaseClient;
    const { data: prev, error: prevErr } = await supabaseAdmin
      .from("comment_autoreply_settings")
      .select("enabled, enabled_at")
      .eq("user_id", context.userId)
      .eq("zernio_account_id", data.accountId)
      .maybeSingle();

    if (prevErr && missingTable(prevErr)) return { ok: false, error: "not_ready" };

    const nowIso = new Date().toISOString();
    const prevRow = prev as { enabled?: boolean; enabled_at?: string | null } | null;
    const enabledAt = data.enabled
      ? prevRow?.enabled
        ? (prevRow.enabled_at ?? nowIso)
        : nowIso
      : (prevRow?.enabled_at ?? null);

    const payload = {
      user_id: context.userId,
      zernio_account_id: data.accountId,
      platform: "instagram",
      account_username: data.accountUsername.replace(/^@/, "").slice(0, 120),
      enabled: data.enabled,
      enabled_at: enabledAt,
      paused_reason: data.enabled ? null : "manual",
      tone: data.tone,
      ask_question: data.askQuestion,
      ignore_words: normalizeIgnoreWords(data.ignoreWords),
      daily_limit: clampDailyLimit(data.dailyLimit),
      updated_at: nowIso,
    };

    const { data: saved, error } = await supabaseAdmin
      .from("comment_autoreply_settings")
      .upsert(payload, { onConflict: "user_id,zernio_account_id" })
      .select("*")
      .single();

    if (error || !saved) {
      if (missingTable(error)) return { ok: false, error: "not_ready" };
      return { ok: false, error: "save" };
    }

    return {
      ok: true,
      setting: srv.rowToSetting(saved as unknown as import("./comment-autoreplies.server").SettingRow),
    };
  });

export const previewCommentAutoreply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(previewSchema)
  .handler(async ({ data, context }): Promise<PreviewCommentAutoreplyResult> => {
    const [{ supabaseAdmin: rawAdmin }, srv] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./comment-autoreplies.server"),
    ]);
    const supabaseAdmin = rawAdmin as unknown as SupabaseClient;
    try {
      const reply = await srv.previewCommentAutoreplyForUser(supabaseAdmin, context.userId, data);
      if (!reply) return { ok: false, error: "preview" };
      return { ok: true, reply };
    } catch {
      return { ok: false, error: "preview" };
    }
  });
