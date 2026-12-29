/**
 * «Кодовые слова» на сервере: строки public.keyword_bots (миграция 0053) и автоматизации Zernio
 * «комментарий -> директ» (POST/PATCH/DELETE /v1/comment-automations). Ключ Zernio - только тут.
 * Отправку ссылки, проверку подписки, ответы в комментариях и счётчики делает сам Zernio;
 * напоминание и допсообщение шлёт runKeywordBotFollowups (вызывается вместе с пополнением автопилота).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveZernioKey, type ZernioKeySourceFn } from "./zernio-key";
import {
  buildFunnel,
  buildZernioAutomations,
  effectiveKeywords,
  followupsDue,
  keywordLogReason,
  mergeKeywords,
  summaryFromStats,
  type KeywordBot,
  type KeywordBotDraft,
  type KeywordBotFunnel,
  type KeywordBotLog,
  type KeywordBotPeriod,
  type ZernioAutomationStats,
} from "./keyword-bots";

const BASE = "https://zernio.com/api/v1";

export type KeywordBotRow = {
  id: string;
  user_id: string;
  name: string;
  platform: "instagram" | "facebook";
  zernio_account_id: string;
  account_username: string | null;
  trigger: "comment" | "dm";
  match_any: boolean;
  keywords: string[];
  exact_match: boolean;
  use_workshop_words: boolean;
  posts_scope: "all" | "selected";
  post_ids: string[];
  check_follow: boolean;
  follow_text: string;
  dm_text: string;
  link_url: string;
  link_title: string;
  comment_replies: string[];
  reminder_enabled: boolean;
  reminder_text: string;
  extra_enabled: boolean;
  extra_text: string;
  extra_delay_minutes: number;
  is_active: boolean;
  zernio_automation_ids: string[];
  synced_keywords: string[];
  sync_error: string | null;
  created_at: string;
};

export const BOT_COLUMNS =
  "id, user_id, name, platform, zernio_account_id, account_username, trigger, match_any, keywords, exact_match, use_workshop_words, posts_scope, post_ids, check_follow, follow_text, dm_text, link_url, link_title, comment_replies, reminder_enabled, reminder_text, extra_enabled, extra_text, extra_delay_minutes, is_active, zernio_automation_ids, synced_keywords, sync_error, created_at";

export function rowToDraft(r: KeywordBotRow): KeywordBotDraft {
  return {
    name: r.name,
    platform: r.platform,
    accountId: r.zernio_account_id,
    accountUsername: r.account_username ?? "",
    trigger: r.trigger,
    matchAny: r.match_any,
    keywords: r.keywords ?? [],
    exactMatch: r.exact_match,
    useWorkshopWords: r.use_workshop_words,
    postsScope: r.posts_scope,
    postIds: r.post_ids ?? [],
    checkFollow: r.check_follow,
    followText: r.follow_text,
    dmText: r.dm_text,
    linkUrl: r.link_url,
    linkTitle: r.link_title,
    commentReplies: r.comment_replies ?? [],
    reminderEnabled: r.reminder_enabled,
    reminderText: r.reminder_text,
    extraEnabled: r.extra_enabled,
    extraText: r.extra_text,
    extraDelayMinutes: r.extra_delay_minutes,
    isActive: r.is_active,
  };
}

export function draftToRow(
  d: KeywordBotDraft,
): Omit<
  KeywordBotRow,
  "id" | "user_id" | "zernio_automation_ids" | "synced_keywords" | "sync_error" | "created_at"
> {
  return {
    name: d.name.slice(0, 80),
    platform: d.platform,
    zernio_account_id: d.accountId,
    account_username: d.accountUsername || null,
    trigger: d.trigger,
    match_any: d.matchAny,
    keywords: d.keywords,
    exact_match: d.exactMatch,
    use_workshop_words: d.useWorkshopWords,
    posts_scope: d.postsScope,
    post_ids: d.postsScope === "selected" ? d.postIds : [],
    check_follow: d.checkFollow,
    follow_text: d.followText,
    dm_text: d.dmText,
    link_url: d.linkUrl.trim(),
    link_title: d.linkTitle.trim(),
    comment_replies: d.commentReplies,
    reminder_enabled: d.reminderEnabled,
    reminder_text: d.reminderText,
    extra_enabled: d.extraEnabled,
    extra_text: d.extraText,
    extra_delay_minutes: d.extraDelayMinutes,
    is_active: d.isActive,
  };
}

type ZernioResult = { status: number; body: Record<string, unknown> };

async function zernio(key: string, path: string, init?: RequestInit): Promise<ZernioResult> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      signal: init?.signal ?? AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, body };
  } catch {
    return { status: 0, body: {} };
  }
}

/** Короткий код ошибки Zernio для интерфейса (без текста ответа и ключей). */
export function syncErrorCode(r: ZernioResult): string {
  if (r.status === 0) return "unavailable";
  if (r.status === 401) return "unauthorized";
  const rawCode = typeof r.body["code"] === "string" ? (r.body["code"] as string) : "";
  const text = typeof r.body["error"] === "string" ? (r.body["error"] as string) : "";
  // Нет Inbox только когда Zernio прямо это говорит (INBOX_REQUIRED / «Inbox ... required»),
  // а не на любой 402/403: это может быть ключ без группы messages или неоплаченное пространство.
  if (rawCode.toUpperCase() === "INBOX_REQUIRED" || /inbox[^.]*required/i.test(text))
    return "inbox_addon";
  if (rawCode === "insufficient_permissions") return "key_permissions";
  if (r.status === 402) return "billing_required";
  if (r.status === 404) return "not_found";
  if (r.status === 409) return "post_taken";
  if (r.status === 429) return "rate_limited";
  if (r.status >= 500) return "unavailable";
  return (rawCode || `http_${r.status}`).replace(/[^a-z0-9_]/gi, "").slice(0, 60) || "error";
}

/** Синхронизировать бота с Zernio: PATCH существующих автоматизаций, недостающие создать, лишние удалить. */
export async function syncBotToZernio(
  key: string,
  bot: KeywordBotDraft & { id: string },
  existingIds: readonly string[],
  opts: { profileId: string; keywords: string[]; unbindPost?: boolean },
): Promise<{ ids: string[]; error: string | null }> {
  const bodies = buildZernioAutomations(bot, opts);
  const ids: string[] = [];
  let error: string | null = null;
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i]!;
    const existing = existingIds[i];
    if (existing) {
      const { profileId: _p, accountId: _a, ...patch } = body;
      // Без явного null автоматизация осталась бы привязана к прежней публикации.
      if (opts.unbindPost && !("platformPostId" in patch)) patch["platformPostId"] = null;
      const r = await zernio(key, `/comment-automations/${encodeURIComponent(existing)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      if (r.status >= 200 && r.status < 300) {
        ids.push(existing);
        continue;
      }
      if (r.status !== 404) {
        ids.push(existing);
        error ??= syncErrorCode(r);
        continue;
      }
    }
    const r = await zernio(key, "/comment-automations", {
      method: "POST",
      headers: { "Idempotency-Key": `kw-${bot.id}-${i}-${Date.now()}` },
      body: JSON.stringify(body),
    });
    const created = r.body["automation"] as { id?: string; _id?: string } | undefined;
    const id = created?.id ?? created?._id ?? "";
    if (r.status >= 200 && r.status < 300 && id) ids.push(id);
    else error ??= syncErrorCode(r);
  }
  for (const stale of existingIds.slice(bodies.length)) {
    await zernio(key, `/comment-automations/${encodeURIComponent(stale)}`, { method: "DELETE" });
  }
  return { ids, error };
}

/** Аккаунт, к которому сейчас привязана автоматизация в сервисе. */
async function boundAccountId(key: string, id: string): Promise<string | null> {
  const r = await zernio(key, `/comment-automations/${encodeURIComponent(id)}`);
  if (r.status !== 200) return null;
  const a = (r.body["automation"] ?? r.body) as { accountId?: unknown };
  const v = a.accountId;
  if (typeof v === "string") return v;
  if (v && typeof v === "object") {
    const o = v as { _id?: unknown; id?: unknown };
    const inner = o._id ?? o.id;
    return typeof inner === "string" ? inner : null;
  }
  return null;
}

export async function setZernioActive(
  key: string,
  ids: readonly string[],
  active: boolean,
): Promise<string | null> {
  let error: string | null = null;
  for (const id of ids) {
    const r = await zernio(key, `/comment-automations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ isActive: active }),
    });
    if (r.status < 200 || r.status >= 300) error ??= syncErrorCode(r);
  }
  return error;
}

export async function deleteZernioAutomations(
  key: string,
  ids: readonly string[],
): Promise<string | null> {
  let error: string | null = null;
  for (const id of ids) {
    const r = await zernio(key, `/comment-automations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if ((r.status < 200 || r.status >= 300) && r.status !== 404) error ??= syncErrorCode(r);
  }
  return error;
}

export async function automationStats(
  key: string,
  ids: readonly string[],
  signal: AbortSignal,
): Promise<ZernioAutomationStats[] | null> {
  const out: ZernioAutomationStats[] = [];
  for (const id of ids) {
    if (signal.aborted) return null;
    const r = await zernio(key, `/comment-automations/${encodeURIComponent(id)}`, { signal });
    if (r.status !== 200) return null;
    const a =
      (r.body["automation"] as { stats?: ZernioAutomationStats } | undefined) ??
      (r.body as { stats?: ZernioAutomationStats });
    out.push(a.stats ?? {});
  }
  return out;
}

function toLog(raw: Record<string, unknown>): KeywordBotLog | null {
  const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : null);
  const id = s("id") ?? s("_id");
  const createdAt = s("createdAt");
  if (!id || !createdAt) return null;
  const rawStatus = s("status");
  const status = (["pending", "sent", "failed", "skipped", "gated"].includes(rawStatus ?? "")
    ? rawStatus
    : "pending") as KeywordBotLog["status"];
  return {
    id,
    commenterId: s("commenterId") ?? "",
    commenterUsername: s("commenterUsername"),
    commenterName: s("commenterName"),
    commentText: s("commentText"),
    source: s("source"),
    status,
    reason: keywordLogReason(
      status,
      [s("error"), typeof raw["platformError"] === "object" && raw["platformError"] ? JSON.stringify(raw["platformError"]) : null, raw["privateReplyConsumed"] === true ? "consumed" : null]
        .filter(Boolean)
        .join(" "),
    ),
    audienceOutcome: s("audienceOutcome"),
    clickedAt: s("clickedAt"),
    createdAt,
  };
}

/** Журнал автоматизаций бота, новые сверху, не больше maxPerAutomation записей на каждую. */
export async function automationLogs(
  key: string,
  ids: readonly string[],
  maxPerAutomation = 500,
): Promise<{ logs: KeywordBotLog[]; truncated: boolean } | null> {
  const logs: KeywordBotLog[] = [];
  let truncated = false;
  for (const id of ids) {
    for (let skip = 0; skip < maxPerAutomation; skip += 100) {
      const r = await zernio(
        key,
        `/comment-automations/${encodeURIComponent(id)}/logs?limit=100&skip=${skip}`,
      );
      if (r.status !== 200) return null;
      const page = ((r.body["logs"] as Array<Record<string, unknown>> | undefined) ?? [])
        .map(toLog)
        .filter((l): l is KeywordBotLog => Boolean(l));
      logs.push(...page);
      const more = Boolean((r.body["pagination"] as { hasMore?: boolean } | undefined)?.hasMore);
      if (!more) break;
      if (skip + 100 >= maxPerAutomation) truncated = true;
    }
  }
  logs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { logs, truncated };
}

export type KeywordBotPost = {
  id: string;
  caption: string;
  thumbnailUrl: string | null;
  url: string | null;
  publishedAt: string | null;
};

/** Последние публикации аккаунта для «Выбранные публикации» (id публикации в соцсети). */
export async function accountPosts(
  key: string,
  accountId: string,
): Promise<KeywordBotPost[] | null> {
  const q = new URLSearchParams({ accountId, limit: "24", sortBy: "date", order: "desc" });
  const r = await zernio(key, `/analytics?${q.toString()}`);
  if (r.status !== 200) return null;
  const posts = (r.body["posts"] as Array<Record<string, unknown>> | undefined) ?? [];
  const out: KeywordBotPost[] = [];
  for (const p of posts) {
    const platforms = (p["platformAnalytics"] as Array<Record<string, unknown>> | undefined) ?? [];
    const own = platforms.find((x) => x["accountId"] === accountId) ?? platforms[0];
    const id =
      (own?.["platformPostId"] as string | undefined) ??
      (p["platformPostId"] as string | undefined) ??
      "";
    if (!id || out.some((o) => o.id === id)) continue;
    out.push({
      id: String(id).slice(0, 64),
      caption: typeof p["content"] === "string" ? (p["content"] as string).slice(0, 140) : "",
      thumbnailUrl: typeof p["thumbnailUrl"] === "string" ? (p["thumbnailUrl"] as string) : null,
      url:
        typeof (own?.["platformPostUrl"] ?? p["platformPostUrl"]) === "string"
          ? ((own?.["platformPostUrl"] ?? p["platformPostUrl"]) as string)
          : null,
      publishedAt: typeof p["publishedAt"] === "string" ? (p["publishedAt"] as string) : null,
    });
  }
  return out;
}

/** Кодовые слова цеха: общее слово профиля, слова заготовок и слова собранных роликов за 60 дней. */
export async function loadWorkshopWords(
  admin: SupabaseClient,
  userId: string,
  now = new Date(),
): Promise<string[]> {
  const words: string[] = [];
  const { data: profile } = await admin
    .from("profiles")
    .select("code_word, code_word_mode")
    .eq("user_id", userId)
    .maybeSingle();
  const p = profile as { code_word?: string | null; code_word_mode?: string | null } | null;
  if (p?.code_word && p.code_word_mode !== "none") words.push(p.code_word);
  const since = new Date(now.getTime() - 60 * 86400_000).toISOString();
  // Заготовки «Цеха»: слово появляется здесь сразу, как его вписали (и до сборки ролика).
  const { data: drafts } = await admin
    .from("workshop_drafts")
    .select("code_word, created_at")
    .eq("user_id", userId)
    .neq("code_word", "")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(100);
  for (const d of (drafts ?? []) as Array<{ code_word: string | null }>)
    if (d.code_word) words.push(d.code_word);
  const { data: batches } = await admin
    .from("reel_batches")
    .select("id")
    .eq("user_id", userId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(30);
  const ids = ((batches ?? []) as Array<{ id: string }>).map((b) => b.id);
  if (ids.length) {
    const { data: assets } = await admin
      .from("reel_batch_assets")
      .select("code_word, created_at")
      .in("batch_id", ids)
      .order("created_at", { ascending: false })
      .limit(200);
    for (const a of (assets ?? []) as Array<{ code_word: string | null }>)
      if (a.code_word) words.push(a.code_word);
  }
  return mergeKeywords(words);
}

export function sameWords(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((w) => b.includes(w));
}

export function toKeywordBot(r: KeywordBotRow, summary: KeywordBot["summary"]): KeywordBot {
  return {
    ...rowToDraft(r),
    id: r.id,
    createdAt: r.created_at,
    liveKeywords: r.synced_keywords ?? [],
    syncError: r.sync_error,
    synced: (r.zernio_automation_ids ?? []).length > 0 && !r.sync_error,
    summary,
  };
}

/** Сохранить и синхронизировать: строка получает id автоматизаций, слова и код ошибки. */
export async function saveAndSync(params: {
  admin: SupabaseClient;
  key: string | undefined;
  userId: string;
  row: KeywordBotRow;
  workshopWords: string[];
  profileId: () => Promise<string>;
  /** Прежний аккаунт автоматизации: при смене аккаунта старые правила удаляются и создаются заново. */
  previousAccountId?: string | undefined;
  /** Раньше автоматизация была на выбранных публикациях, теперь на всех. */
  unbindPost?: boolean | undefined;
}): Promise<KeywordBotRow> {
  const { admin, key, row } = params;
  const draft = rowToDraft(row);
  const keywords = effectiveKeywords(draft, params.workshopWords);
  let ids = row.zernio_automation_ids ?? [];
  let error: string | null = null;
  if (!key) error = "unavailable";
  else {
    try {
      const profileId = await params.profileId();
      if (ids.length) {
        const bound =
          params.previousAccountId && params.previousAccountId !== row.zernio_account_id
            ? params.previousAccountId
            : row.sync_error
              ? await boundAccountId(key, ids[0]!)
              : null;
        if (bound && bound !== row.zernio_account_id) {
          const removed = await deleteZernioAutomations(key, ids);
          if (removed) throw new Error("rebind");
          ids = [];
        }
      }
      const res = await syncBotToZernio(key, { ...draft, id: row.id }, ids, {
        profileId,
        keywords,
        unbindPost: params.unbindPost === true,
      });
      ids = res.ids;
      error = res.error;
    } catch {
      error = "unavailable";
    }
  }
  const patch = {
    zernio_automation_ids: ids,
    synced_keywords: keywords,
    sync_error: error,
    updated_at: new Date().toISOString(),
  };
  await admin.from("keyword_bots").update(patch).eq("id", row.id).eq("user_id", params.userId);
  return { ...row, ...patch };
}

export async function botFunnel(
  key: string,
  ids: readonly string[],
  period: KeywordBotPeriod,
  now: Date,
): Promise<(KeywordBotFunnel & { truncated: boolean }) | null> {
  const res = await automationLogs(key, ids);
  if (!res) return null;
  return { ...buildFunnel(res.logs, period, now), truncated: res.truncated };
}

/** Найти разговор с человеком в директе аккаунта (participantId = id из журнала). */
export async function findConversation(
  key: string,
  accountId: string,
  participantId: string,
): Promise<string | null> {
  const q = new URLSearchParams({ accountId, limit: "100" });
  const r = await zernio(key, `/inbox/conversations?${q.toString()}`);
  if (r.status !== 200) return null;
  const list = (r.body["data"] as Array<{ id?: string; participantId?: string }> | undefined) ?? [];
  return list.find((c) => c.participantId === participantId)?.id ?? null;
}

export type FollowupReport = {
  bots: number;
  sent: number;
  failed: number;
  skipped: number;
  resynced: number;
};

/**
 * Напоминания (ссылку не открыли за 10 минут) и допсообщения (через заданную задержку)
 * по активным ботам всех людей. Одна отправка на запись журнала и вид (keyword_bot_followups).
 * Заодно подтягивает новые кодовые слова цеха в Zernio (use_workshop_words).
 */
/**
 * Слова «Цеха» изменились (заготовку добавили, поправили, удалили): боты с галкой «слова из цеха»
 * сразу получают новый список. Не бросает ошибок - правка заготовки от этого не должна ломаться.
 */
export async function resyncWorkshopBots(admin: SupabaseClient, userId: string): Promise<number> {
  try {
    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(userId, admin);
    if (!key) return 0;
    const { data } = await admin
      .from("keyword_bots")
      .select(BOT_COLUMNS)
      .eq("user_id", userId)
      .eq("is_active", true)
      .eq("use_workshop_words", true)
      .eq("match_any", false)
      .limit(20);
    const rows = (data ?? []) as unknown as KeywordBotRow[];
    if (!rows.length) return 0;
    const words = await loadWorkshopWords(admin, userId);
    const { ensureUserProfile } = await import("./zernio.server");
    let n = 0;
    for (const row of rows) {
      const next = effectiveKeywords(rowToDraft(row), words);
      if (sameWords(next, row.synced_keywords ?? [])) continue;
      await saveAndSync({
        admin,
        key,
        userId,
        row,
        workshopWords: words,
        profileId: () => ensureUserProfile(key, userId),
      });
      n += 1;
    }
    return n;
  } catch (e) {
    console.error("workshop bots resync failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return 0;
  }
}

/** Подтягивает актуальное имя аккаунта по его стабильному ID. */
export async function syncKeywordBotAccountName(admin: SupabaseClient, row: KeywordBotRow): Promise<void> {
  if (row.platform !== "instagram") return;
  try {
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const { items } = await loadSocialAccounts(admin, row.user_id);
    const live = items.find((a) => a.id === row.zernio_account_id && a.platform === "instagram");
    if (!live?.username || live.username === row.account_username) return;
    await admin
      .from("keyword_bots")
      .update({ account_username: live.username })
      .eq("id", row.id)
      .eq("user_id", row.user_id);
    row.account_username = live.username;
  } catch {
    /* имя обновится в следующий проход */
  }
}

export async function runKeywordBotFollowups(
  admin: SupabaseClient,
  keySource: string | undefined | ZernioKeySourceFn,
  now = new Date(),
): Promise<FollowupReport> {
  const report: FollowupReport = { bots: 0, sent: 0, failed: 0, skipped: 0, resynced: 0 };
  if (!keySource) return report;
  const { data, error } = await admin
    .from("keyword_bots")
    .select(BOT_COLUMNS)
    .eq("is_active", true)
    .limit(200);
  if (error || !data) return report;
  const { ensureUserProfile } = await import("./zernio.server");
  for (const row of data as unknown as KeywordBotRow[]) {
    report.bots += 1;
    // Ключ Zernio этого человека; нет ключа - бот пропущен (без падения).
    const key = await resolveZernioKey(keySource, row.user_id);
    if (!key) {
      report.skipped += 1;
      continue;
    }
    try {
      await syncKeywordBotAccountName(admin, row);
      if (row.use_workshop_words && !row.match_any) {
        const words = await loadWorkshopWords(admin, row.user_id, now);
        const next = effectiveKeywords(rowToDraft(row), words);
        if (!sameWords(next, row.synced_keywords ?? [])) {
          await saveAndSync({
            admin,
            key,
            userId: row.user_id,
            row,
            workshopWords: words,
            profileId: () => ensureUserProfile(key, row.user_id),
          });
          report.resynced += 1;
        }
      }
      if (!row.reminder_enabled && !row.extra_enabled) continue;
      if (!(row.zernio_automation_ids ?? []).length) continue;
      const res = await automationLogs(key, row.zernio_automation_ids, 200);
      if (!res) continue;
      const fresh = res.logs.filter((l) => now.getTime() - Date.parse(l.createdAt) < 24 * 3600_000);
      if (!fresh.length) continue;
      const { data: doneRows } = await admin
        .from("keyword_bot_followups")
        .select("log_id, kind")
        .eq("bot_id", row.id)
        .in(
          "log_id",
          fresh.map((l) => l.id),
        );
      const done = new Set(
        ((doneRows ?? []) as Array<{ log_id: string; kind: string }>).map(
          (d) => `${d.log_id}:${d.kind}`,
        ),
      );
      for (const due of followupsDue(rowToDraft(row), fresh, done, now)) {
        let status: "sent" | "failed" | "skipped" = "skipped";
        let err: string | null = null;
        if (!due.consent) err = "no_consent";
        else {
          const conversationId = await findConversation(
            key,
            row.zernio_account_id,
            due.commenterId,
          );
          if (!conversationId) err = "no_conversation";
          else {
            const text = due.kind === "reminder" ? row.reminder_text : row.extra_text;
            const r = await zernio(
              key,
              `/inbox/conversations/${encodeURIComponent(conversationId)}/messages`,
              {
                method: "POST",
                headers: { "Idempotency-Key": `kw-${row.id}-${due.logId}-${due.kind}` },
                body: JSON.stringify({
                  accountId: row.zernio_account_id,
                  message: text,
                  ...(due.kind === "reminder" && row.link_url
                    ? {
                        buttons: [
                          { type: "url", title: row.link_title || "Открыть", url: row.link_url },
                        ],
                      }
                    : {}),
                }),
              },
            );
            if (r.status >= 200 && r.status < 300) status = "sent";
            else {
              status = "failed";
              err = syncErrorCode(r);
            }
          }
        }
        await admin
          .from("keyword_bot_followups")
          .upsert(
            { bot_id: row.id, log_id: due.logId, kind: due.kind, status, error: err },
            { onConflict: "bot_id,log_id,kind", ignoreDuplicates: true },
          );
        report[status] += 1;
      }
    } catch (e) {
      console.error(
        "keyword bot followups failed",
        e instanceof Error ? e.message.slice(0, 120) : "unknown",
      );
    }
  }
  return report;
}

export { summaryFromStats };
