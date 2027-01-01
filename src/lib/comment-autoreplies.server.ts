/**
 * Серверная логика умных автоответов OKI на комментарии в Instagram:
 * приём вебхука comment.received, безопасный фоновый опрос, генерация ответа OKI,
 * списание кредитов (включая админов), возврат при сбое отправки и автопауза при нулевом балансе.
 * Только сервер.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { xaiChatText } from "./ai-client.server";
import { debitCredits, refundCredits } from "./credits.server";
import { loadDerivedMemory, loadMemoryFacts } from "./oki-memory.server";
import { findAccountOwner, missingTable, type DisconnectDb } from "./social-disconnect.server";
import { zernioKeyOf } from "./zernio-key.server";
import {
  COMMENT_AUTOREPLY_CREDITS,
  buildAutoreplySystemPrompt,
  clampDailyLimit,
  computeJitterMs,
  defaultCommentAutoreplySetting,
  evaluateCommentForAutoreply,
  normalizeIgnoreWords,
  sanitizeAutoreplyText,
  type CommentAutoreplyLogItem,
  type CommentAutoreplyLogStatus,
  type CommentAutoreplyPauseReason,
  type CommentAutoreplySetting,
  type CommentAutoreplyTone,
  type CommentSkipReason,
  type IncomingComment,
  type KeywordBotMatcher,
} from "./comment-autoreplies";

const ZERNIO_BASE = "https://zernio.com/api/v1";

export type SettingRow = {
  id: string;
  user_id: string;
  zernio_account_id: string;
  platform: string;
  account_username: string;
  enabled: boolean;
  enabled_at: string | null;
  paused_reason: string | null;
  tone: string;
  ask_question: boolean;
  ignore_words: string[] | null;
  daily_limit: number;
  last_polled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LogRow = {
  id: string;
  user_id: string;
  zernio_account_id: string;
  platform: string;
  post_id: string;
  post_caption: string | null;
  post_url: string | null;
  comment_id: string;
  commenter_username: string | null;
  comment_text: string;
  comment_created_at: string | null;
  reply_text: string | null;
  reply_comment_id: string | null;
  status: string;
  skip_reason: string | null;
  credits_charged: number;
  scheduled_for: string;
  replied_at: string | null;
  created_at: string;
};

const VALID_TONES = new Set<CommentAutoreplyTone>(["auto", "friendly", "expert", "humorous"]);

export function rowToSetting(r: SettingRow): CommentAutoreplySetting {
  const tone = VALID_TONES.has(r.tone as CommentAutoreplyTone)
    ? (r.tone as CommentAutoreplyTone)
    : "auto";
  const paused =
    r.paused_reason === "no_credits" ||
    r.paused_reason === "manual" ||
    r.paused_reason === "account_disconnected"
      ? (r.paused_reason as CommentAutoreplyPauseReason)
      : null;
  return {
    accountId: r.zernio_account_id,
    platform: "instagram",
    accountUsername: r.account_username ?? "",
    enabled: Boolean(r.enabled),
    enabledAt: r.enabled_at ?? null,
    pausedReason: paused,
    tone,
    askQuestion: r.ask_question !== false,
    ignoreWords: Array.isArray(r.ignore_words) ? r.ignore_words : [],
    dailyLimit: clampDailyLimit(r.daily_limit),
  };
}

export function rowToLogItem(r: LogRow): CommentAutoreplyLogItem {
  return {
    id: r.id,
    accountId: r.zernio_account_id,
    postId: r.post_id,
    postCaption: r.post_caption ?? null,
    postUrl: r.post_url ?? null,
    commentId: r.comment_id,
    commenterUsername: r.commenter_username ?? null,
    commentText: r.comment_text,
    replyText: r.reply_text ?? null,
    status: (r.status as CommentAutoreplyLogStatus) || "pending",
    skipReason: (r.skip_reason as CommentSkipReason | null) ?? null,
    creditsCharged: Number(r.credits_charged ?? 0),
    repliedAt: r.replied_at ?? null,
    createdAt: r.created_at,
  };
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export type ParsedCommentWebhookEvent = IncomingComment & {
  profileId: string | null;
};

/**
 * Разбирает событие comment.received (старый формат event+comment и Standard Webhooks type+data.object).
 */
export function parseCommentWebhookEvent(body: unknown): ParsedCommentWebhookEvent | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const name = str(b["event"]) ?? str(b["type"]);
  if (name !== "comment.received") return null;

  const data =
    b["data"] && typeof b["data"] === "object" ? (b["data"] as Record<string, unknown>) : null;
  const obj =
    data?.["object"] && typeof data["object"] === "object"
      ? (data["object"] as Record<string, unknown>)
      : (data ?? b);

  const acc = (obj["account"] ?? b["account"]) as Record<string, unknown> | undefined;
  const post = (obj["post"] ?? b["post"]) as Record<string, unknown> | undefined;
  const comment = (obj["comment"] ?? b["comment"] ?? obj) as Record<string, unknown> | undefined;
  const author = (comment?.["author"] ?? comment?.["from"] ?? obj["author"]) as
    | Record<string, unknown>
    | undefined;

  const accountId =
    str(acc?.["accountId"]) ?? str(acc?.["_id"]) ?? str(acc?.["id"]) ?? str(obj["accountId"]);
  const platform = (
    str(acc?.["platform"]) ??
    str(post?.["platform"]) ??
    str(obj["platform"]) ??
    "instagram"
  ).toLowerCase();
  const postId =
    str(post?.["platformPostId"]) ??
    str(post?.["id"]) ??
    str(post?.["_id"]) ??
    str(comment?.["postId"]) ??
    str(obj["postId"]);
  const commentId =
    str(comment?.["id"]) ??
    str(comment?.["commentId"]) ??
    str(comment?.["platformCommentId"]) ??
    str(obj["commentId"]);
  const text =
    str(comment?.["text"]) ??
    str(comment?.["message"]) ??
    str(obj["text"]) ??
    str(obj["message"]);

  if (!accountId || !postId || !commentId || !text) return null;

  const profRaw = acc?.["profileId"] ?? obj["profileId"];
  const profileId =
    typeof profRaw === "string"
      ? profRaw
      : str((profRaw as Record<string, unknown> | null)?.["_id"]);

  return {
    accountId,
    profileId,
    platform,
    postId,
    postCaption:
      str(post?.["content"]) ??
      str(post?.["caption"]) ??
      str(post?.["title"]) ??
      str(obj["postCaption"]),
    postUrl: str(post?.["url"]) ?? str(post?.["permalink"]) ?? str(obj["postUrl"]),
    commentId,
    authorUsername:
      str(author?.["username"]) ?? str(author?.["name"]) ?? str(comment?.["authorUsername"]),
    isOwner: author?.["isOwner"] === true || comment?.["isOwner"] === true,
    text,
    createdAt:
      str(comment?.["createdAt"]) ??
      str(comment?.["createdTime"]) ??
      str(comment?.["timestamp"]) ??
      str(b["timestamp"]) ??
      str(b["createdAt"]),
  };
}

/** Начало текущих суток по Москве (UTC+3) в ISO-строке для подсчёта дневного лимита. */
export function startOfTodayMskIso(now: Date = new Date()): string {
  const mskMs = now.getTime() + 3 * 3600_000;
  const mskDate = new Date(mskMs);
  mskDate.setUTCHours(0, 0, 0, 0);
  return new Date(mskDate.getTime() - 3 * 3600_000).toISOString();
}

export async function countRepliedToday(
  db: SupabaseClient,
  userId: string,
  accountId: string,
  now: Date = new Date(),
): Promise<number> {
  const since = startOfTodayMskIso(now);
  const { count, error } = await db
    .from("comment_autoreply_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("zernio_account_id", accountId)
    .eq("status", "sent")
    .gte("replied_at", since);
  if (error) return 0;
  return count ?? 0;
}

export async function loadActiveKeywordBotsForAccount(
  db: SupabaseClient,
  userId: string,
  accountId: string,
): Promise<KeywordBotMatcher[]> {
  try {
    const { data, error } = await db
      .from("keyword_bots")
      .select(
        "zernio_account_id, trigger, is_active, posts_scope, post_ids, match_any, exact_match, keywords, synced_keywords",
      )
      .eq("user_id", userId)
      .eq("zernio_account_id", accountId)
      .eq("is_active", true)
      .eq("trigger", "comment");
    if (error || !Array.isArray(data)) return [];
    return data.map((r: Record<string, unknown>) => ({
      accountId: String(r["zernio_account_id"] ?? accountId),
      trigger: "comment" as const,
      isActive: Boolean(r["is_active"]),
      postsScope: r["posts_scope"] === "selected" ? "selected" : "all",
      postIds: Array.isArray(r["post_ids"]) ? (r["post_ids"] as string[]) : [],
      matchAny: Boolean(r["match_any"]),
      exactMatch: Boolean(r["exact_match"]),
      keywords: [
        ...(Array.isArray(r["keywords"]) ? (r["keywords"] as string[]) : []),
        ...(Array.isArray(r["synced_keywords"]) ? (r["synced_keywords"] as string[]) : []),
      ],
    }));
  } catch {
    return [];
  }
}

/** Собирает компактный контекст автора (ниша, оффер, стиль, память OKI) для естественного ответа. */
export async function loadAuthorVoiceContext(
  db: SupabaseClient,
  userId: string,
): Promise<string> {
  const parts: string[] = [];
  try {
    const { data: prof } = await db
      .from("profiles")
      .select("niche, instagram_username, brief")
      .eq("user_id", userId)
      .maybeSingle();
    const p = prof as {
      niche?: string | null;
      instagram_username?: string | null;
      brief?: Record<string, unknown> | null;
    } | null;
    if (p?.niche) parts.push("Ниша: " + p.niche);
    const brief = p?.brief && typeof p.brief === "object" ? p.brief : null;
    if (brief) {
      const fields: Array<[string, string]> = [
        ["product", "Продукт/услуга"],
        ["offer", "Оффер"],
        ["audience", "Аудитория"],
        ["tone", "Стиль общения"],
        ["city", "Город"],
      ];
      for (const [key, label] of fields) {
        const val = brief[key];
        if (typeof val === "string" && val.trim()) {
          parts.push(label + ": " + val.trim().slice(0, 220));
        }
      }
    }
  } catch {
    /* профиль не обязателен */
  }

  try {
    const [facts, derived] = await Promise.all([
      loadMemoryFacts(userId, db as unknown as Parameters<typeof loadMemoryFacts>[1]).catch(() => []),
      loadDerivedMemory(userId, db as unknown as Parameters<typeof loadDerivedMemory>[1]).catch(
        () => [],
      ),
    ]);
    for (const f of facts.slice(0, 8)) {
      if (f.text?.trim()) parts.push("- " + f.text.trim().slice(0, 180));
    }
    for (const d of derived.slice(0, 6)) {
      if (d?.trim()) parts.push("- " + d.trim().slice(0, 180));
    }
  } catch {
    /* память не обязательна */
  }

  return parts.join("\n").slice(0, 1800);
}

/**
 * Принимает входящий комментарий (из вебхука или фонового опроса), проверяет все правила
 * и ставит его в очередь с естественной задержкой (jitter). Идемпотентно по (accountId, commentId).
 */
export async function enqueueIncomingComment(
  db: SupabaseClient,
  event: ParsedCommentWebhookEvent,
  opts?: { now?: Date; random?: () => number },
): Promise<{ queued: boolean; reason?: CommentSkipReason | undefined; logId?: string | undefined }> {
  if (event.platform !== "instagram") {
    return { queued: false, reason: "disabled" };
  }

  const owner = await findAccountOwner(
    db as unknown as DisconnectDb,
    event.accountId,
    event.profileId,
  );
  if (!owner) return { queued: false, reason: "disabled" };

  const { data: settingRow, error: settingErr } = await db
    .from("comment_autoreply_settings")
    .select("*")
    .eq("user_id", owner.userId)
    .eq("zernio_account_id", event.accountId)
    .maybeSingle();

  if (settingErr) {
    if (missingTable(settingErr)) return { queued: false, reason: "disabled" };
    return { queued: false, reason: "error" };
  }
  if (!settingRow) return { queued: false, reason: "disabled" };

  const setting = rowToSetting(settingRow as SettingRow);
  if (!setting.enabled) return { queued: false, reason: "disabled" };

  const { data: existing } = await db
    .from("comment_autoreply_logs")
    .select("id")
    .eq("zernio_account_id", event.accountId)
    .eq("comment_id", event.commentId)
    .maybeSingle();
  if (existing) return { queued: false, reason: "duplicate" };

  const now = opts?.now ?? new Date();
  const [activeBots, repliedToday] = await Promise.all([
    loadActiveKeywordBotsForAccount(db, owner.userId, event.accountId),
    countRepliedToday(db, owner.userId, event.accountId, now),
  ]);

  const decision = evaluateCommentForAutoreply({
    comment: event,
    setting,
    activeKeywordBots: activeBots,
    repliedTodayCount: repliedToday,
    alreadyProcessed: false,
  });

  if (
    decision.action === "skip" &&
    (decision.reason === "own_comment" ||
      decision.reason === "older_than_enabled" ||
      decision.reason === "disabled" ||
      decision.reason === "empty_comment")
  ) {
    return { queued: false, reason: decision.reason };
  }

  const jitterMs = computeJitterMs(opts?.random ? opts.random() : Math.random());
  const scheduledFor = new Date(now.getTime() + jitterMs).toISOString();

  const insertPayload = {
    user_id: owner.userId,
    zernio_account_id: event.accountId,
    platform: "instagram",
    post_id: event.postId,
    post_caption: event.postCaption ? event.postCaption.slice(0, 600) : null,
    post_url: event.postUrl ? event.postUrl.slice(0, 500) : null,
    comment_id: event.commentId,
    commenter_username: event.authorUsername
      ? event.authorUsername.replace(/^@/, "").slice(0, 80)
      : null,
    comment_text: event.text.slice(0, 1000),
    comment_created_at:
      event.createdAt && !Number.isNaN(Date.parse(event.createdAt))
        ? new Date(event.createdAt).toISOString()
        : now.toISOString(),
    status: decision.action === "reply" ? "pending" : "skipped",
    skip_reason: decision.action === "skip" ? decision.reason : null,
    scheduled_for: scheduledFor,
  };

  const { data: inserted, error: insErr } = await db
    .from("comment_autoreply_logs")
    .upsert(insertPayload, { onConflict: "zernio_account_id,comment_id", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();

  if (insErr) {
    console.error("comment_autoreply enqueue failed", insErr.message);
    return { queued: false, reason: "error" };
  }

  if (decision.action === "skip") {
    return { queued: false, reason: decision.reason };
  }
  return { queued: true, logId: (inserted as { id?: string } | null)?.id };
}

export async function generateAutoreplyText(opts: {
  userId: string;
  tone: CommentAutoreplyTone;
  askQuestion: boolean;
  authorContext: string;
  accountUsername: string;
  postCaption?: string | null;
  commentText: string;
  commenterUsername?: string | null;
}): Promise<string> {
  const systemPrompt = buildAutoreplySystemPrompt({
    tone: opts.tone,
    askQuestion: opts.askQuestion,
    authorContext: opts.authorContext,
    accountUsername: opts.accountUsername,
  });

  const userLines = [
    opts.postCaption
      ? "Описание ролика/поста: " + opts.postCaption.slice(0, 500)
      : "Описание ролика/поста: не указано",
    opts.commenterUsername
      ? "Автор комментария: @" + opts.commenterUsername.replace(/^@/, "")
      : "",
    "Комментарий зрителя: " + opts.commentText.slice(0, 500),
  ].filter(Boolean);

  const raw = await xaiChatText({
    userId: opts.userId,
    kind: "comment_autoreply",
    requirePaid: false,
    maxTokens: 160,
    timeoutMs: 20_000,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userLines.join("\n") },
    ],
  });

  return sanitizeAutoreplyText(raw);
}

export async function postCommentReplyToZernio(
  key: string,
  params: {
    postId: string;
    accountId: string;
    commentId: string;
    message: string;
    idempotencyKey: string;
  },
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; replyId: string | null } | { ok: false; status: number; error: string }> {
  try {
    const res = await fetcher(
      ZERNIO_BASE + "/inbox/comments/" + encodeURIComponent(params.postId),
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          "Idempotency-Key": params.idempotencyKey,
        },
        body: JSON.stringify({
          accountId: params.accountId,
          commentId: params.commentId,
          message: params.message,
        }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: String(json["error"] ?? json["message"] ?? "http_" + res.status).slice(0, 200),
      };
    }
    const replyId =
      str(json["id"]) ??
      str(json["commentId"]) ??
      str((json["comment"] as Record<string, unknown> | undefined)?.["id"]);
    return { ok: true, replyId };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      error: e instanceof Error ? e.message.slice(0, 200) : "network",
    };
  }
}

export type WorkerProcessDeps = {
  now?: Date;
  generateReply?: typeof generateAutoreplyText;
  postReply?: typeof postCommentReplyToZernio;
  debit?: typeof debitCredits;
  refund?: typeof refundCredits;
  resolveKey?: (db: SupabaseClient, userId: string) => Promise<string | null>;
};

export type ProcessPendingResult = {
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
  pausedNoCredits: number;
};

/**
 * Обрабатывает очередь готовых к отправке автоответов (scheduled_for <= now).
 * Списывает 1 кредит с любого пользователя (включая админов). При нехватке кредитов
 * ставит автоответы на паузу с paused_reason = 'no_credits'.
 */
export async function processPendingAutoreplies(
  db: SupabaseClient,
  deps: WorkerProcessDeps = {},
): Promise<ProcessPendingResult> {
  const now = deps.now ?? new Date();
  const nowIso = now.toISOString();
  const out: ProcessPendingResult = {
    processed: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    pausedNoCredits: 0,
  };

  const { data: rows, error } = await db
    .from("comment_autoreply_logs")
    .select("*")
    .eq("status", "pending")
    .lte("scheduled_for", nowIso)
    .order("scheduled_for", { ascending: true })
    .limit(15);

  if (error || !Array.isArray(rows) || !rows.length) return out;

  const gen = deps.generateReply ?? generateAutoreplyText;
  const poster = deps.postReply ?? postCommentReplyToZernio;
  const doDebit = deps.debit ?? debitCredits;
  const doRefund = deps.refund ?? refundCredits;
  const getKey =
    deps.resolveKey ??
    (async (_client: SupabaseClient, uid: string) => {
      return (await zernioKeyOf(uid)) ?? null;
    });

  const pausedUsers = new Set<string>();
  const contextCache = new Map<string, string>();

  for (const rawRow of rows as LogRow[]) {
    out.processed += 1;

    if (pausedUsers.has(rawRow.user_id)) {
      await db
        .from("comment_autoreply_logs")
        .update({ status: "skipped", skip_reason: "no_credits" })
        .eq("id", rawRow.id);
      out.skipped += 1;
      continue;
    }

    const { data: settingRow } = await db
      .from("comment_autoreply_settings")
      .select("*")
      .eq("user_id", rawRow.user_id)
      .eq("zernio_account_id", rawRow.zernio_account_id)
      .maybeSingle();

    if (!settingRow || !(settingRow as SettingRow).enabled) {
      await db
        .from("comment_autoreply_logs")
        .update({ status: "skipped", skip_reason: "disabled" })
        .eq("id", rawRow.id);
      out.skipped += 1;
      continue;
    }

    const setting = rowToSetting(settingRow as SettingRow);

    const [activeBots, repliedToday] = await Promise.all([
      loadActiveKeywordBotsForAccount(db, rawRow.user_id, rawRow.zernio_account_id),
      countRepliedToday(db, rawRow.user_id, rawRow.zernio_account_id, now),
    ]);

    const recheck = evaluateCommentForAutoreply({
      comment: {
        accountId: rawRow.zernio_account_id,
        platform: rawRow.platform,
        postId: rawRow.post_id,
        commentId: rawRow.comment_id,
        authorUsername: rawRow.commenter_username,
        text: rawRow.comment_text,
        createdAt: rawRow.comment_created_at,
      },
      setting,
      activeKeywordBots: activeBots,
      repliedTodayCount: repliedToday,
    });

    if (recheck.action === "skip") {
      await db
        .from("comment_autoreply_logs")
        .update({ status: "skipped", skip_reason: recheck.reason })
        .eq("id", rawRow.id);
      out.skipped += 1;
      continue;
    }

    const apiKey = await getKey(db, rawRow.user_id);
    if (!apiKey) {
      await db
        .from("comment_autoreply_logs")
        .update({ status: "failed", skip_reason: "error" })
        .eq("id", rawRow.id);
      out.failed += 1;
      continue;
    }

    let authorContext = contextCache.get(rawRow.user_id);
    if (authorContext === undefined) {
      authorContext = await loadAuthorVoiceContext(db, rawRow.user_id);
      contextCache.set(rawRow.user_id, authorContext);
    }

    let replyText = "";
    try {
      replyText = await gen({
        userId: rawRow.user_id,
        tone: setting.tone,
        askQuestion: setting.askQuestion,
        authorContext,
        accountUsername: setting.accountUsername,
        postCaption: rawRow.post_caption,
        commentText: rawRow.comment_text,
        commenterUsername: rawRow.commenter_username,
      });
    } catch (e) {
      console.error("comment_autoreply generate failed", e instanceof Error ? e.message : "error");
    }

    if (!replyText) {
      await db
        .from("comment_autoreply_logs")
        .update({ status: "failed", skip_reason: "error" })
        .eq("id", rawRow.id);
      out.failed += 1;
      continue;
    }

    // Атомарное списание 1 кредита (для ВСЕХ пользователей, включая админов - is_admin не обходит списание)
    const debit = await doDebit(
      db,
      rawRow.user_id,
      COMMENT_AUTOREPLY_CREDITS,
      "comment_autoreply:" + rawRow.comment_id.slice(0, 80),
    );

    if (!debit.ok) {
      if (debit.reason === "insufficient") {
        pausedUsers.add(rawRow.user_id);
        out.pausedNoCredits += 1;
        await db
          .from("comment_autoreply_settings")
          .update({
            enabled: false,
            paused_reason: "no_credits",
            updated_at: nowIso,
          })
          .eq("user_id", rawRow.user_id)
          .eq("zernio_account_id", rawRow.zernio_account_id);
        await db
          .from("comment_autoreply_logs")
          .update({ status: "skipped", skip_reason: "no_credits" })
          .eq("id", rawRow.id);
        out.skipped += 1;
      } else {
        await db
          .from("comment_autoreply_logs")
          .update({ status: "failed", skip_reason: "error" })
          .eq("id", rawRow.id);
        out.failed += 1;
      }
      continue;
    }

    const idempotencyKey = ("autoreply-" + rawRow.zernio_account_id + "-" + rawRow.comment_id).slice(
      0,
      120,
    );
    const posted = await poster(apiKey, {
      postId: rawRow.post_id,
      accountId: rawRow.zernio_account_id,
      commentId: rawRow.comment_id,
      message: replyText,
      idempotencyKey,
    });

    if (!posted.ok) {
      await doRefund(
        db,
        rawRow.user_id,
        COMMENT_AUTOREPLY_CREDITS,
        "comment_autoreply_refund:" + rawRow.comment_id.slice(0, 80),
      );
      await db
        .from("comment_autoreply_logs")
        .update({ status: "failed", skip_reason: "error" })
        .eq("id", rawRow.id);
      out.failed += 1;
      continue;
    }

    await db
      .from("comment_autoreply_logs")
      .update({
        status: "sent",
        reply_text: replyText,
        reply_comment_id: posted.replyId,
        credits_charged: COMMENT_AUTOREPLY_CREDITS,
        replied_at: new Date().toISOString(),
      })
      .eq("id", rawRow.id);
    out.sent += 1;
  }

  return out;
}

/**
 * Страховочный опрос свежих комментариев для включённых аккаунтов (раз в ~3 минуты),
 * если событие вебхука не дошло.
 */
export async function pollEnabledAccountsForNewComments(
  db: SupabaseClient,
  opts?: { now?: Date; fetcher?: typeof fetch },
): Promise<{ polledAccounts: number; enqueued: number }> {
  const now = opts?.now ?? new Date();
  const fetcher = opts?.fetcher ?? fetch;
  const staleBefore = new Date(now.getTime() - 3 * 60_000).toISOString();

  const { data: settings, error } = await db
    .from("comment_autoreply_settings")
    .select("*")
    .eq("enabled", true)
    .or("last_polled_at.is.null,last_polled_at.lt." + staleBefore)
    .limit(8);

  if (error || !Array.isArray(settings) || !settings.length) {
    return { polledAccounts: 0, enqueued: 0 };
  }

  let polledAccounts = 0;
  let enqueued = 0;

  for (const row of settings as SettingRow[]) {
    polledAccounts += 1;
    await db
      .from("comment_autoreply_settings")
      .update({ last_polled_at: now.toISOString() })
      .eq("id", row.id);

    const userKey = await zernioKeyOf(row.user_id);
    if (!userKey) continue;

    try {
      const q = new URLSearchParams({
        accountId: row.zernio_account_id,
        platform: "instagram",
        minComments: "1",
        sortBy: "date",
        sortOrder: "desc",
        limit: "5",
      });
      const listRes = await fetcher(ZERNIO_BASE + "/inbox/comments?" + q.toString(), {
        headers: { Authorization: "Bearer " + userKey },
        signal: AbortSignal.timeout(10_000),
      });
      if (!listRes.ok) continue;
      const listJson = (await listRes.json().catch(() => ({}))) as Record<string, unknown>;
      const posts = (
        Array.isArray(listJson["data"])
          ? listJson["data"]
          : Array.isArray(listJson["posts"])
            ? listJson["posts"]
            : []
      ) as Array<Record<string, unknown>>;

      for (const p of posts.slice(0, 3)) {
        const postId = str(p["platformPostId"]) ?? str(p["id"]) ?? str(p["_id"]);
        if (!postId) continue;
        const postCaption = str(p["content"]) ?? str(p["caption"]);
        const postUrl = str(p["url"]) ?? str(p["permalink"]);

        const cq = new URLSearchParams({ accountId: row.zernio_account_id, limit: "20" });
        const cRes = await fetcher(
          ZERNIO_BASE + "/inbox/comments/" + encodeURIComponent(postId) + "?" + cq.toString(),
          {
            headers: { Authorization: "Bearer " + userKey },
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!cRes.ok) continue;
        const cJson = (await cRes.json().catch(() => ({}))) as Record<string, unknown>;
        const comments = (Array.isArray(cJson["comments"]) ? cJson["comments"] : []) as Array<
          Record<string, unknown>
        >;
        for (const c of comments) {
          const cid = str(c["id"]);
          const text = str(c["message"]) ?? str(c["text"]);
          if (!cid || !text) continue;
          const from = (c["from"] ?? {}) as Record<string, unknown>;
          const res = await enqueueIncomingComment(
            db,
            {
              accountId: row.zernio_account_id,
              profileId: null,
              platform: "instagram",
              postId,
              postCaption,
              postUrl,
              commentId: cid,
              authorUsername: str(from["username"]) ?? str(from["name"]),
              isOwner: from["isOwner"] === true,
              text,
              createdAt: str(c["createdTime"]) ?? str(c["createdAt"]),
            },
            { now },
          );
          if (res.queued) enqueued += 1;
        }
      }
    } catch {
      /* тихо пропускаем временный сетевой сбой опроса */
    }
  }

  return { polledAccounts, enqueued };
}

/** Сухой прогон (предпросмотр): показывает, как OKI ответит на тестовый комментарий, без отправки в Instagram. */
export async function previewCommentAutoreplyForUser(
  db: SupabaseClient,
  userId: string,
  input: {
    accountUsername: string;
    tone: CommentAutoreplyTone;
    askQuestion: boolean;
    postCaption?: string | undefined;
    commentText: string;
  },
): Promise<string> {
  const authorContext = await loadAuthorVoiceContext(db, userId);
  return generateAutoreplyText({
    userId,
    tone: input.tone,
    askQuestion: input.askQuestion,
    authorContext,
    accountUsername: input.accountUsername,
    postCaption: input.postCaption ?? null,
    commentText: input.commentText,
  });
}

export function mergeSettingsWithAccounts(
  accounts: Array<{ id: string; username: string }>,
  rows: SettingRow[],
): CommentAutoreplySetting[] {
  const byAcc = new Map(rows.map((r) => [r.zernio_account_id, rowToSetting(r)]));
  return accounts.map((acc) => {
    const existing = byAcc.get(acc.id);
    if (existing) {
      return {
        ...existing,
        accountUsername: acc.username || existing.accountUsername,
      };
    }
    return defaultCommentAutoreplySetting(acc);
  });
}

export { normalizeIgnoreWords };
