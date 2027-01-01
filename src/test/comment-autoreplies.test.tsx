import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  COMMENT_AUTOREPLY_CREDITS,
  COMMENT_AUTOREPLY_JITTER_MAX_MS,
  COMMENT_AUTOREPLY_JITTER_MIN_MS,
  buildAutoreplySystemPrompt,
  computeJitterMs,
  defaultCommentAutoreplySetting,
  evaluateCommentForAutoreply,
  isSpamOrAbuseComment,
  matchesActiveKeywordBot,
  matchesIgnoreWords,
  normalizeIgnoreWords,
  sanitizeAutoreplyText,
  type CommentAutoreplySetting,
  type IncomingComment,
  type KeywordBotMatcher,
} from "@/lib/comment-autoreplies";
import {
  parseCommentWebhookEvent,
  processPendingAutoreplies,
} from "@/lib/comment-autoreplies.server";
import { CommentAutorepliesSection } from "@/components/cabinet/keyword-bots/CommentAutorepliesSection";
import { LangProvider } from "@/lib/i18n";

vi.mock("sonner", () => ({ toast: vi.fn() }));

afterEach(cleanup);

function makeSetting(over: Partial<CommentAutoreplySetting> = {}): CommentAutoreplySetting {
  return {
    ...defaultCommentAutoreplySetting({ id: "acc_1", username: "alex.sergeev_live" }),
    enabled: true,
    enabledAt: "2027-01-01T12:00:00.000Z",
    ...over,
  };
}

function makeComment(over: Partial<IncomingComment> = {}): IncomingComment {
  return {
    accountId: "acc_1",
    platform: "instagram",
    postId: "post_1",
    commentId: "cmt_1",
    authorUsername: "viewer_anna",
    isOwner: false,
    text: "Крутой ролик, а сколько времени занимает монтаж?",
    createdAt: "2027-01-01T12:05:00.000Z",
    ...over,
  };
}

describe("comment-autoreplies: отбор и пропуски", () => {
  it("пропускает, если автоответы выключены или комментарий уже обработан", () => {
    expect(
      evaluateCommentForAutoreply({
        comment: makeComment(),
        setting: makeSetting({ enabled: false }),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "disabled" });

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment(),
        setting: makeSetting(),
        activeKeywordBots: [],
        repliedTodayCount: 0,
        alreadyProcessed: true,
      }),
    ).toEqual({ action: "skip", reason: "duplicate" });
  });

  it("пропускает собственные комментарии аккаунта (по isOwner и по нику)", () => {
    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ isOwner: true }),
        setting: makeSetting(),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "own_comment" });

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ authorUsername: "@Alex.Sergeev_Live" }),
        setting: makeSetting(),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "own_comment" });
  });

  it("не отвечает на комментарии старше момента включения (без backfill)", () => {
    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ createdAt: "2027-01-01T11:59:59.000Z" }),
        setting: makeSetting({ enabledAt: "2027-01-01T12:00:00.000Z" }),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "older_than_enabled" });

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ createdAt: "2027-01-01T12:00:01.000Z" }),
        setting: makeSetting({ enabledAt: "2027-01-01T12:00:00.000Z" }),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "reply" });
  });

  it("отдаёт приоритет активным ботам на кодовые слова", () => {
    const bots: KeywordBotMatcher[] = [
      {
        accountId: "acc_1",
        trigger: "comment",
        isActive: true,
        postsScope: "all",
        postIds: [],
        matchAny: false,
        exactMatch: false,
        keywords: ["ГАЙД", "ХОЧУ"],
      },
    ];
    expect(matchesActiveKeywordBot("Привет, хочу гайд!", "post_1", bots)).toBe(true);
    expect(matchesActiveKeywordBot("Очень полезно, спасибо!", "post_1", bots)).toBe(false);

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ text: "Хочу получить гайд" }),
        setting: makeSetting(),
        activeKeywordBots: bots,
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "keyword_bot" });

    // Для бота с postsScope=selected другой пост не блокируется
    const scopedBot: KeywordBotMatcher[] = [
      { ...bots[0]!, postsScope: "selected", postIds: ["other_post"] },
    ];
    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ text: "Хочу", postId: "post_1" }),
        setting: makeSetting(),
        activeKeywordBots: scopedBot,
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "reply" });
  });

  it("отсеивает спам, ссылки и оскорбления", () => {
    expect(isSpamOrAbuseComment("Заходи на https://promo.example.com")).toBe(true);
    expect(isSpamOrAbuseComment("Переходи в t.me/free_crypto")).toBe(true);
    expect(isSpamOrAbuseComment("Взаимная подписка и лайк на лайк")).toBe(true);
    expect(isSpamOrAbuseComment("Ты урод, иди на х")).toBe(true);
    expect(isSpamOrAbuseComment("Спасибо за разбор, очень понятно!")).toBe(false);

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ text: "Смотри мой сайт promo.ru" }),
        setting: makeSetting(),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "spam_or_abuse" });
  });

  it("учитывает слова-исключения и дневной лимит", () => {
    const words = normalizeIgnoreWords("Реклама, сотрудничество; реклама\nбартер");
    expect(words).toEqual(["реклама", "сотрудничество", "бартер"]);
    expect(matchesIgnoreWords("Пишу по поводу сотрудничества", words)).toBe(false);
    expect(matchesIgnoreWords("Интересует реклама в сторис", words)).toBe(true);

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment({ text: "Привет, интересует реклама" }),
        setting: makeSetting({ ignoreWords: words }),
        activeKeywordBots: [],
        repliedTodayCount: 0,
      }),
    ).toEqual({ action: "skip", reason: "ignore_word" });

    expect(
      evaluateCommentForAutoreply({
        comment: makeComment(),
        setting: makeSetting({ dailyLimit: 10 }),
        activeKeywordBots: [],
        repliedTodayCount: 10,
      }),
    ).toEqual({ action: "skip", reason: "daily_limit" });
  });

  it("чистит длинные тире и держит jitter в заданных пределах", () => {
    expect(sanitizeAutoreplyText("«Привет — отличный вопрос!»")).toBe("Привет - отличный вопрос!");
    expect(computeJitterMs(0)).toBe(COMMENT_AUTOREPLY_JITTER_MIN_MS);
    expect(computeJitterMs(1)).toBe(COMMENT_AUTOREPLY_JITTER_MAX_MS);

    const prompt = buildAutoreplySystemPrompt({
      tone: "friendly",
      askQuestion: true,
      authorContext: "Ниша: автосервис",
      accountUsername: "auto_pro",
    });
    expect(prompt).toContain("НИКОГДА не выдумывай факты");
    expect(prompt).toContain("короткое тире");
  });

  it("разбирает вебхук comment.received в старом и новом форматах", () => {
    const legacy = parseCommentWebhookEvent({
      event: "comment.received",
      account: { id: "acc_1", platform: "instagram" },
      post: { platformPostId: "ig_post_9", caption: "Новый ролик", url: "https://instagram.com/p/1" },
      comment: {
        id: "ig_cmt_42",
        text: "Супер!",
        author: { username: "olga", isOwner: false },
        createdAt: "2027-01-01T15:00:00Z",
      },
    });
    expect(legacy).toMatchObject({
      accountId: "acc_1",
      platform: "instagram",
      postId: "ig_post_9",
      commentId: "ig_cmt_42",
      authorUsername: "olga",
      text: "Супер!",
    });

    const std = parseCommentWebhookEvent({
      type: "comment.received",
      data: {
        object: {
          accountId: "acc_2",
          platform: "instagram",
          postId: "ig_post_10",
          commentId: "ig_cmt_99",
          message: "Классная идея",
          author: { username: "ivan" },
        },
      },
    });
    expect(std).toMatchObject({
      accountId: "acc_2",
      postId: "ig_post_10",
      commentId: "ig_cmt_99",
      text: "Классная идея",
    });

    expect(parseCommentWebhookEvent({ event: "account.connected" })).toBeNull();
  });
});

/** Минимальный in-memory mock SupabaseClient для проверки воркера и списания кредитов. */
function makeMockDb(initial: {
  setting: Record<string, unknown>;
  log: Record<string, unknown>;
}) {
  const state = {
    setting: { ...initial.setting },
    log: { ...initial.log },
    settingUpdates: [] as Array<Record<string, unknown>>,
    logUpdates: [] as Array<Record<string, unknown>>,
  };

  const makeChain = (table: string) => {
    let isUpdate = false;
    let updatePatch: Record<string, unknown> = {};
    let isHeadCount = false;

    const chain: Record<string, unknown> = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) {
        if (opts?.head) isHeadCount = true;
        return chain;
      },
      update(patch: Record<string, unknown>) {
        isUpdate = true;
        updatePatch = patch;
        return chain;
      },
      eq() {
        return chain;
      },
      lte() {
        return chain;
      },
      gte() {
        return chain;
      },
      order() {
        return chain;
      },
      limit() {
        if (table === "comment_autoreply_logs") {
          return Promise.resolve({ data: [state.log], error: null });
        }
        return Promise.resolve({ data: [], error: null });
      },
      maybeSingle() {
        if (table === "comment_autoreply_settings") {
          return Promise.resolve({ data: state.setting, error: null });
        }
        if (table === "profiles") {
          return Promise.resolve({ data: { niche: "Маркетинг", brief: {} }, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve: (val: unknown) => void) {
        if (isUpdate) {
          if (table === "comment_autoreply_settings") {
            state.settingUpdates.push(updatePatch);
            state.setting = { ...state.setting, ...updatePatch };
          } else if (table === "comment_autoreply_logs") {
            state.logUpdates.push(updatePatch);
            state.log = { ...state.log, ...updatePatch };
          }
          return resolve({ data: null, error: null });
        }
        if (isHeadCount) {
          return resolve({ count: 0, error: null });
        }
        return resolve({ data: [], error: null });
      },
    };
    return chain;
  };

  return {
    state,
    db: { from: (table: string) => makeChain(table) } as unknown as import("@supabase/supabase-js").SupabaseClient,
  };
}

describe("comment-autoreplies: воркер, списание кредитов и пауза", () => {
  const baseSetting = {
    id: "set_1",
    user_id: "admin_user_1",
    zernio_account_id: "acc_1",
    platform: "instagram",
    account_username: "alex.sergeev_live",
    enabled: true,
    enabled_at: "2027-01-01T10:00:00.000Z",
    paused_reason: null,
    tone: "auto",
    ask_question: true,
    ignore_words: [],
    daily_limit: 30,
    last_polled_at: null,
    created_at: "2027-01-01T10:00:00.000Z",
    updated_at: "2027-01-01T10:00:00.000Z",
  };

  const baseLog = {
    id: "log_1",
    user_id: "admin_user_1",
    zernio_account_id: "acc_1",
    platform: "instagram",
    post_id: "post_1",
    post_caption: "Первый ролик в 2027",
    post_url: "https://instagram.com/reel/abc",
    comment_id: "cmt_100",
    commenter_username: "maria",
    comment_text: "Очень круто, с Новым годом!",
    comment_created_at: "2027-01-01T12:00:00.000Z",
    reply_text: null,
    reply_comment_id: null,
    status: "pending",
    skip_reason: null,
    credits_charged: 0,
    scheduled_for: "2027-01-01T12:01:00.000Z",
    replied_at: null,
    created_at: "2027-01-01T12:00:05.000Z",
  };

  it("списывает 1 кредит (включая админов) и отправляет ответ с Idempotency-Key", async () => {
    const { db, state } = makeMockDb({ setting: baseSetting, log: baseLog });
    const debit = vi.fn(async () => ({ ok: true as const, balance: 2499 }));
    const refund = vi.fn(async () => ({ ok: true as const, balance: 2500 }));
    const postReply = vi.fn(async () => ({ ok: true as const, replyId: "ig_reply_1" }));

    const res = await processPendingAutoreplies(db, {
      now: new Date("2027-01-01T12:05:00.000Z"),
      resolveKey: async () => "test-key",
      generateReply: async () => "Спасибо, Мария! А ты уже сняла первый ролик в этом году?",
      debit,
      refund,
      postReply,
    });

    expect(res).toEqual({ processed: 1, sent: 1, skipped: 0, failed: 0, pausedNoCredits: 0 });
    expect(debit).toHaveBeenCalledWith(
      db,
      "admin_user_1",
      COMMENT_AUTOREPLY_CREDITS,
      "comment_autoreply:cmt_100",
    );
    expect(refund).not.toHaveBeenCalled();
    expect(postReply).toHaveBeenCalledTimes(1);
    expect(state.log["status"]).toBe("sent");
    expect(state.log["credits_charged"]).toBe(1);
  });

  it("при нехватке кредитов ставит автоответы на паузу и ничего не отправляет", async () => {
    const { db, state } = makeMockDb({ setting: baseSetting, log: baseLog });
    const debit = vi.fn(async () => ({ ok: false as const, reason: "insufficient" as const }));
    const postReply = vi.fn(async () => ({ ok: true as const, replyId: "never" }));

    const res = await processPendingAutoreplies(db, {
      now: new Date("2027-01-01T12:05:00.000Z"),
      resolveKey: async () => "test-key",
      generateReply: async () => "Спасибо!",
      debit,
      postReply,
    });

    expect(res).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0, pausedNoCredits: 1 });
    expect(postReply).not.toHaveBeenCalled();
    expect(state.setting["enabled"]).toBe(false);
    expect(state.setting["paused_reason"]).toBe("no_credits");
    expect(state.log["status"]).toBe("skipped");
    expect(state.log["skip_reason"]).toBe("no_credits");
  });

  it("при сбое отправки возвращает списанный кредит", async () => {
    const { db, state } = makeMockDb({ setting: baseSetting, log: baseLog });
    const debit = vi.fn(async () => ({ ok: true as const, balance: 99 }));
    const refund = vi.fn(async () => ({ ok: true as const, balance: 100 }));
    const postReply = vi.fn(async () => ({ ok: false as const, status: 502, error: "upstream" }));

    const res = await processPendingAutoreplies(db, {
      now: new Date("2027-01-01T12:05:00.000Z"),
      resolveKey: async () => "test-key",
      generateReply: async () => "Спасибо!",
      debit,
      refund,
      postReply,
    });

    expect(res).toEqual({ processed: 1, sent: 0, skipped: 0, failed: 1, pausedNoCredits: 0 });
    expect(refund).toHaveBeenCalledWith(
      db,
      "admin_user_1",
      COMMENT_AUTOREPLY_CREDITS,
      "comment_autoreply_refund:cmt_100",
    );
    expect(state.log["status"]).toBe("failed");
  });
});

describe("CommentAutorepliesSection UI", () => {
  it("показывает настройки аккаунта, уведомление о паузе без кредитов и журнал ответов", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CommentAutorepliesSection
          api={{
            list: async () => ({
              ok: true,
              creditsPerReply: 1,
              repliedTodayByAccount: { acc_1: 4 },
              settings: [
                makeSetting({
                  enabled: false,
                  pausedReason: "no_credits",
                }),
              ],
              logs: [
                {
                  id: "l1",
                  accountId: "acc_1",
                  postId: "p1",
                  postCaption: "Новогодний рилс",
                  postUrl: "https://instagram.com/reel/1",
                  commentId: "c1",
                  commenterUsername: "dmitry",
                  commentText: "Отличный ролик!",
                  replyText: "Спасибо! А ты уже пробовал Япинг?",
                  status: "sent",
                  skipReason: null,
                  creditsCharged: 1,
                  repliedAt: "2027-01-01T15:00:00.000Z",
                  createdAt: "2027-01-01T14:59:00.000Z",
                },
              ],
            }),
            save: async () => ({ ok: true, setting: makeSetting() }),
            preview: async () => ({ ok: true, reply: "Пример ответа" }),
          }}
        />
      </LangProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("comment-autoreplies-section")).toBeTruthy();
    });
    expect(screen.getByTestId("autoreply-no-credits-note")).toBeTruthy();
    expect(screen.getByTestId("autoreply-logs-list")).toBeTruthy();
    expect(screen.getByText("Отличный ролик!")).toBeTruthy();
    expect(screen.getByText("Спасибо! А ты уже пробовал Япинг?")).toBeTruthy();
  });
});
