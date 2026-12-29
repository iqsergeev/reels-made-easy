/** «Кодовые слова»: серверные функции кабинета. Писать в keyword_bots может только сервер (админ-клиент после проверки владельца). */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  COMMENT_REPLIES_MAX,
  DM_TEXT_MAX,
  EXTRA_DELAY_MAX,
  EXTRA_DELAY_MIN,
  KEYWORDS_MAX,
  LINK_TITLE_MAX,
  POSTS_MAX,
  cleanReplies,
  mergeKeywords,
  parsePeriod,
  validateKeywordBotDraft,
  withLiveAccountName,
  type KeywordBot,
  type KeywordBotDraft,
  type KeywordBotDraftError,
  type KeywordBotFunnel,
  type KeywordBotLog,
  type KeywordBotPlatform,
  type KeywordBotSummary,
} from "./keyword-bots";
import type { KeywordBotPost, KeywordBotRow } from "./keyword-bots.server";

export type KeywordBotAccount = { platform: KeywordBotPlatform; id: string; username: string };

export type ListKeywordBotsResult =
  | { ok: true; bots: KeywordBot[]; accounts: KeywordBotAccount[]; workshopWords: string[] }
  | { ok: false; error: "load" | "not_ready" };

const ID = z.string().uuid();

const draftSchema = z.object({
  name: z.string().max(80),
  platform: z.enum(["instagram", "facebook"]),
  accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  accountUsername: z.string().max(120),
  trigger: z.enum(["comment", "dm"]),
  matchAny: z.boolean(),
  keywords: z.array(z.string().max(60)).max(KEYWORDS_MAX),
  exactMatch: z.boolean(),
  useWorkshopWords: z.boolean(),
  postsScope: z.enum(["all", "selected"]),
  postIds: z.array(z.string().regex(/^[A-Za-z0-9_:.-]{1,64}$/)).max(POSTS_MAX),
  checkFollow: z.boolean(),
  followText: z.string().max(640),
  dmText: z.string().max(DM_TEXT_MAX),
  linkUrl: z.string().max(1000),
  linkTitle: z.string().max(LINK_TITLE_MAX),
  commentReplies: z.array(z.string().max(300)).max(COMMENT_REPLIES_MAX),
  reminderEnabled: z.boolean(),
  reminderText: z.string().max(640),
  extraEnabled: z.boolean(),
  extraText: z.string().max(640),
  extraDelayMinutes: z.number().int().min(EXTRA_DELAY_MIN).max(EXTRA_DELAY_MAX),
  isActive: z.boolean(),
});

function missingTable(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    ["PGRST205", "42P01"].includes(error.code ?? "") ||
    /keyword_bots|could not find the table/i.test(error.message ?? "")
  );
}

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

/** Подключённые аккаунты Instagram (все) и страница Facebook. */
async function loadAccounts(db: SupabaseClient, userId: string): Promise<KeywordBotAccount[]> {
  const { loadSocialAccounts } = await import("./social-accounts.server");
  const [{ items }, { data }] = await Promise.all([
    loadSocialAccounts(db, userId),
    db.from("profiles")
      .select("zernio_facebook_account_id, facebook_page_name")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const out: KeywordBotAccount[] = items
    .filter((i) => i.platform === "instagram")
    .map((i) => ({ platform: "instagram" as const, id: i.id, username: i.username }));
  const fb = data as {
    zernio_facebook_account_id?: string | null;
    facebook_page_name?: string | null;
  } | null;
  if (fb?.zernio_facebook_account_id)
    out.push({
      platform: "facebook",
      id: fb.zernio_facebook_account_id,
      username: fb.facebook_page_name ?? "",
    });
  return out;
}

async function ownBot(
  db: SupabaseClient,
  userId: string,
  id: string,
): Promise<KeywordBotRow | null> {
  const { BOT_COLUMNS } = await import("./keyword-bots.server");
  const { data } = await db
    .from("keyword_bots")
    .select(BOT_COLUMNS)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  return (data as unknown as KeywordBotRow | null) ?? null;
}

export const listKeywordBots = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ListKeywordBotsResult> => {
    const db = await admin();
    const { BOT_COLUMNS, loadWorkshopWords, toKeywordBot } = await import("./keyword-bots.server");
    // The rules and editor load from our own database. No integration calls or writes on page entry.
    const [{ data, error }, accounts, workshopWords] = await Promise.all([
      db.from("keyword_bots")
        .select(BOT_COLUMNS)
        .eq("user_id", context.userId)
        .order("created_at", { ascending: true }),
      loadAccounts(db, context.userId),
      loadWorkshopWords(db, context.userId),
    ]);
    if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "load" };
    const bots = ((data ?? []) as unknown as KeywordBotRow[]).map((row) =>
      withLiveAccountName(toKeywordBot(row, null), accounts),
    );
    return { ok: true, bots, accounts, workshopWords };
  });

export type KeywordBotSummaryEntry = { id: string; summary: KeywordBotSummary };

/** Read-only, best-effort counters. Never wait for these before showing the rules. */
export const keywordBotSummaries = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ ids: z.array(ID).max(30) }).parse(d))
  .handler(async ({ data, context }): Promise<KeywordBotSummaryEntry[]> => {
    if (!data.ids.length) return [];
    const db = await admin();
    const { data: rows, error } = await db
      .from("keyword_bots")
      .select("id, zernio_automation_ids")
      .eq("user_id", context.userId)
      .in("id", data.ids);
    if (error) return [];
    const synced = ((rows ?? []) as Array<{
      id: string;
      zernio_automation_ids: string[] | null;
    }>).filter((row) => row.zernio_automation_ids?.length);
    if (!synced.length) return [];
    const [{ zernioKeyOf }, { automationStats, summaryFromStats }] = await Promise.all([
      import("./zernio-key.server"),
      import("./keyword-bots.server"),
    ]);
    const key = await zernioKeyOf(context.userId);
    if (!key) return [];
    // One deadline for the batch, including each sequential GET for a rule with selected posts.
    const signal = AbortSignal.timeout(8_000);
    const results = await Promise.all(synced.map(async (row) => {
      const stats = await automationStats(key, row.zernio_automation_ids ?? [], signal);
      return stats ? { id: row.id, summary: summaryFromStats(stats) } : null;
    }));
    return results.filter((entry) => entry !== null);
  });

export type SaveKeywordBotResult =
  | { ok: true; bot: KeywordBot }
  | {
      ok: false;
      error: KeywordBotDraftError | "account_not_connected" | "not_found" | "save" | "not_ready";
    };

export const saveKeywordBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID.nullable(), draft: draftSchema }).parse(d))
  .handler(async ({ data, context }): Promise<SaveKeywordBotResult> => {
    const draft: KeywordBotDraft = {
      ...data.draft,
      keywords: mergeKeywords(data.draft.keywords),
      commentReplies: cleanReplies(data.draft.commentReplies),
    };
    const invalid = validateKeywordBotDraft(draft);
    if (invalid) return { ok: false, error: invalid };
    const db = await admin();
    const accounts = await loadAccounts(db, context.userId);
    const account = accounts.find((a) => a.id === draft.accountId && a.platform === draft.platform);
    if (!account) return { ok: false, error: "account_not_connected" };
    draft.accountUsername = account.username;
    const { BOT_COLUMNS, draftToRow, loadWorkshopWords, saveAndSync, toKeywordBot } =
      await import("./keyword-bots.server");
    const values = { ...draftToRow(draft), updated_at: new Date().toISOString() };
    let row: KeywordBotRow | null = null;
    let previous: KeywordBotRow | null = null;
    if (data.id) {
      previous = await ownBot(db, context.userId, data.id);
      if (!previous) return { ok: false, error: "not_found" };
      const { data: updated, error } = await db
        .from("keyword_bots")
        .update(values)
        .eq("id", data.id)
        .eq("user_id", context.userId)
        .select(BOT_COLUMNS)
        .single();
      if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "save" };
      row = updated as unknown as KeywordBotRow;
    } else {
      const { count } = await db
        .from("keyword_bots")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId);
      if ((count ?? 0) >= 30) return { ok: false, error: "save" };
      const { data: created, error } = await db
        .from("keyword_bots")
        .insert({ ...values, user_id: context.userId })
        .select(BOT_COLUMNS)
        .single();
      if (error) return { ok: false, error: missingTable(error) ? "not_ready" : "save" };
      row = created as unknown as KeywordBotRow;
    }
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    const { ensureUserProfile } = await import("./zernio.server");
    const words = await loadWorkshopWords(db, context.userId);
    const synced = await saveAndSync({
      admin: db,
      key,
      userId: context.userId,
      row,
      workshopWords: words,
      profileId: () => ensureUserProfile(key ?? "", context.userId),
      previousAccountId: previous?.zernio_account_id,
      unbindPost: previous?.posts_scope === "selected" && row.posts_scope === "all",
    });
    return { ok: true, bot: toKeywordBot(synced, null) };
  });

/** Reconnect the latest saved rule, not a possibly outdated form snapshot. */
export const retryKeywordBotSync = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID }).parse(d))
  .handler(async ({ data, context }): Promise<SaveKeywordBotResult> => {
    const db = await admin();
    const row = await ownBot(db, context.userId, data.id);
    if (!row) return { ok: false, error: "not_found" };
    const [{ zernioKeyOf }, { loadWorkshopWords, saveAndSync, toKeywordBot }, { ensureUserProfile }] =
      await Promise.all([
        import("./zernio-key.server"),
        import("./keyword-bots.server"),
        import("./zernio.server"),
      ]);
    if (!row.is_active || !row.sync_error)
      return { ok: true, bot: withLiveAccountName(toKeywordBot(row, null), await loadAccounts(db, context.userId)) };
    const [key, words, accounts] = await Promise.all([
      zernioKeyOf(context.userId),
      loadWorkshopWords(db, context.userId),
      loadAccounts(db, context.userId),
    ]);
    if (!accounts.some((a) => a.id === row.zernio_account_id && a.platform === row.platform))
      return { ok: false, error: "account_not_connected" };
    const synced = await saveAndSync({
      admin: db,
      key,
      userId: context.userId,
      row,
      workshopWords: words,
      profileId: () => ensureUserProfile(key ?? "", context.userId),
    });
    return { ok: true, bot: withLiveAccountName(toKeywordBot(synced, null), accounts) };
  });

export const setKeywordBotActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID, active: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const db = await admin();
    const row = await ownBot(db, context.userId, data.id);
    if (!row) return { ok: false, error: "not_found" };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    const { setZernioActive } = await import("./keyword-bots.server");
    const err =
      key && row.zernio_automation_ids.length
        ? await setZernioActive(key, row.zernio_automation_ids, data.active)
        : null;
    if (err) return { ok: false, error: err };
    await db
      .from("keyword_bots")
      .update({ is_active: data.active, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("user_id", context.userId);
    return { ok: true };
  });

export const duplicateKeywordBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID, copySuffix: z.string().max(20) }).parse(d))
  .handler(async ({ data, context }): Promise<SaveKeywordBotResult> => {
    const db = await admin();
    const row = await ownBot(db, context.userId, data.id);
    if (!row) return { ok: false, error: "not_found" };
    // Без подключённого аккаунта Instagram или Facebook бота не создать.
    const accounts = await loadAccounts(db, context.userId);
    if (!accounts.length) return { ok: false, error: "account_not_connected" };
    const { BOT_COLUMNS, draftToRow, rowToDraft, toKeywordBot } =
      await import("./keyword-bots.server");
    // Копия выключена и без автоматизаций: включишь - создадим в Zernio.
    const draft = {
      ...withLiveAccountName(rowToDraft(row), accounts),
      name: `${row.name || ""} ${data.copySuffix}`.trim().slice(0, 80),
      isActive: false,
    };
    const { data: created, error } = await db
      .from("keyword_bots")
      .insert({ ...draftToRow(draft), user_id: context.userId })
      .select(BOT_COLUMNS)
      .single();
    if (error || !created) return { ok: false, error: "save" };
    return { ok: true, bot: toKeywordBot(created as unknown as KeywordBotRow, null) };
  });

export const deleteKeywordBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const db = await admin();
    const row = await ownBot(db, context.userId, data.id);
    if (!row) return { ok: false, error: "not_found" };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    const { deleteZernioAutomations } = await import("./keyword-bots.server");
    const err =
      key && row.zernio_automation_ids.length
        ? await deleteZernioAutomations(key, row.zernio_automation_ids)
        : null;
    if (err) return { ok: false, error: err };
    await db.from("keyword_bots").delete().eq("id", row.id).eq("user_id", context.userId);
    return { ok: true };
  });

export type KeywordBotStatsResult =
  | ({ ok: true; truncated: boolean; contacts: KeywordBotLog[] } & KeywordBotFunnel)
  | { ok: false; error: string };

/** Статистика и контакты бота за период (7 / 30 / 0 = всё время). */
export const keywordBotStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: ID, period: z.number().int() }).parse(d))
  .handler(async ({ data, context }): Promise<KeywordBotStatsResult> => {
    const db = await admin();
    const row = await ownBot(db, context.userId, data.id);
    if (!row) return { ok: false, error: "not_found" };
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    const { automationLogs } = await import("./keyword-bots.server");
    const { buildFunnel } = await import("./keyword-bots");
    if (!row.zernio_automation_ids.length)
      return {
        ok: true,
        truncated: false,
        contacts: [],
        ...buildFunnel([], parsePeriod(data.period), new Date()),
      };
    if (!key) return { ok: false, error: "unavailable" };
    const res = await automationLogs(key, row.zernio_automation_ids);
    if (!res) return { ok: false, error: "unavailable" };
    const now = new Date();
    const period = parsePeriod(data.period);
    const from = period ? now.getTime() - period * 86400_000 : -Infinity;
    return {
      ok: true,
      truncated: res.truncated,
      contacts: res.logs.filter((l) => Date.parse(l.createdAt) >= from).slice(0, 200),
      ...buildFunnel(res.logs, period, now),
    };
  });

export const keywordBotPosts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).parse(d),
  )
  .handler(
    async ({ data, context }): Promise<{ ok: true; posts: KeywordBotPost[] } | { ok: false }> => {
      const db = await admin();
      const accounts = await loadAccounts(db, context.userId);
      if (!accounts.some((a) => a.id === data.accountId)) return { ok: false };
      const { zernioKeyOf } = await import("./zernio-key.server");
      const key = await zernioKeyOf(context.userId);
      if (!key) return { ok: false };
      const { accountPosts } = await import("./keyword-bots.server");
      const posts = await accountPosts(key, data.accountId);
      return posts ? { ok: true, posts } : { ok: false };
    },
  );

/** Слова, на которые сейчас отвечают включённые боты (метка «бот» на карточках «Календаря»). */
export const keywordBotWords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ words: string[]; any: boolean }> => {
    const db = await admin();
    const { data, error } = await db
      .from("keyword_bots")
      .select("synced_keywords, match_any, is_active")
      .eq("user_id", context.userId)
      .eq("is_active", true);
    if (error || !data) return { words: [], any: false };
    const rows = data as Array<{ synced_keywords: string[] | null; match_any: boolean }>;
    return {
      words: mergeKeywords(...rows.map((r) => r.synced_keywords ?? [])),
      any: rows.some((r) => r.match_any),
    };
  });
