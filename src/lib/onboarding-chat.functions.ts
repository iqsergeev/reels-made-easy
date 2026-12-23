/**
 * Онбординг-чат: состояние хранится на сервере (onboarding_chats, миграция 0045),
 * поэтому чат продолжается с того же места на любом устройстве.
 * Каждый ход - onboardingChatAct: сервер сам читает ссылки, определяет направление
 * и пишет результаты; браузер присылает только ответы человека.
 */
import { keepAlive } from "./keep-alive.server";
import { loadOkiHistoryFor, syncActiveConversation } from "./oki-conversations.server";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { NICHE_IDS } from "./cabinet-content";
import { isMissingRelation } from "./reach-section";
import { hasActiveSubscription } from "./subscription";
import {
  ONB_AI_CALLS_PER_DAY,
  ONB_ANSWER_MAX,
  ONB_REFINE_MAX,
  ONB_START,
  ONB_STEPS,
  ONB_TEXT_STEPS,
  applyOnboardingTier,
  onbBrief,
  onbReduce,
  parseLinks,
  parseOnboardingState,
  type OnbState,
} from "./onboarding-chat";
import { isCasualChat, isHelpIntent, isIdentityQuestion } from "./cabinet-help";
import { dailyLimitMessage, type LimitLang } from "./daily-limit";
import {
  cleanHelpTurn,
  parseHelpTurns,
  rewriteReplyText,
  upsertHelpTurn,
  type StoredHelpTurn,
} from "./chat-help-turns";

export type OnboardingChatResult =
  | {
      ok: true;
      available: boolean;
      state: OnbState;
      completedAt: string | null;
      /** Вопросы помощнику и разговор в чате, по времени. */
      helpTurns?: StoredHelpTurn[];
      /** Ответ в ленте на «rewrite». */
      reply?: string;
    }
  | { ok: false; error: string; code?: "limit" | "no_links" | "failed"; state?: OnbState };

type Row = {
  state: unknown;
  completed_at: string | null;
  ai_calls: number;
  ai_calls_day: string | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Сколько подложек у человека (для шага подложек экспресс-распаковки). */
export async function countBackings(userId: string): Promise<number> {
  const db = await admin();
  const { count, error } = await db
    .from("user_backings")
    .select("user_id", { count: "exact", head: true })
    .eq("user_id", userId);
  return error ? 0 : (count ?? 0);
}

async function isPaidUser(userId: string): Promise<boolean> {
  const db = await admin();
  const { data, error } = await db
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.error("onboarding subscription read failed", error.message);
    return false;
  }
  const row = data as {
    subscription_status: string;
    subscription_expires_at: string | null;
  } | null;
  return hasActiveSubscription(row);
}

function paidOnlyError(en: boolean): string {
  return en
    ? "Full knowledge base about you is available with a subscription."
    : "Полная база знаний о тебе доступна с подпиской.";
}

async function loadRow(userId: string): Promise<{ row: Row | null; missing: boolean }> {
  const db = await admin();
  const { data, error } = await db
    .from("onboarding_chats" as never)
    .select("state, completed_at, ai_calls, ai_calls_day")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingRelation(error)) return { row: null, missing: true };
    throw new Error(error.message);
  }
  return { row: (data as Row | null) ?? null, missing: false };
}

async function saveRow(
  userId: string,
  patch: Partial<Omit<Row, "state">> & { state: OnbState; headlines_used?: number },
): Promise<void> {
  const db = await admin();
  const { error } = await db
    .from("onboarding_chats" as never)
    .upsert({ user_id: userId, ...patch, updated_at: new Date().toISOString() } as never, {
      onConflict: "user_id",
    });
  if (error) throw new Error(error.message);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Тот же дневной лимит 15 вызовов, что у генераций в чате: считает вопрос помощника. */
export async function consumeOnboardingAiCall(userId: string, lang: LimitLang = "ru"): Promise<{ ok: true } | { ok: false; error: string; transient?: true }> {
  try {
    const loaded = await loadRow(userId);
    if (loaded.missing) return { ok: false, error: "Чат пока недоступен." };
    const quota = takeAiCall(loaded.row);
    if (!quota.ok)
      return { ok: false, error: dailyLimitMessage("questions", lang) };
    const state = parseOnboardingState(loaded.row?.state);
    // Запись счётчика не держит ответ: уходит в фон (waitUntil), решение по лимиту уже принято по прочитанной строке.
    keepAlive(
      saveRow(userId, {
        state,
        completed_at: loaded.row?.completed_at ?? null,
        ...quota.patch,
      }).catch((e) => console.error("ai quota save failed", e instanceof Error ? e.message : "error")),
    );
    return { ok: true };
  } catch (e) {
    console.error("ai quota failed", e instanceof Error ? e.message : "error");
    return { ok: false, error: "Не получилось проверить лимит. Попробуй ещё раз.", transient: true };
  }
}

/** Дневной лимит разборов ссылок и генераций: true - можно, счётчик уже увеличен в patch. */
function takeAiCall(row: Row | null): {
  ok: boolean;
  patch: Pick<Row, "ai_calls" | "ai_calls_day">;
} {
  const day = today();
  const used = row && row.ai_calls_day === day ? row.ai_calls : 0;
  if (used >= ONB_AI_CALLS_PER_DAY)
    return { ok: false, patch: { ai_calls: used, ai_calls_day: day } };
  return { ok: true, patch: { ai_calls: used + 1, ai_calls_day: day } };
}

/** Состояние чата. available=false - таблицы ещё нет (миграция не применена). */
/** Ходы помощника отдельным запросом: без колонки (миграция 0047 не применена) чат всё равно грузится. */
async function loadHelpTurns(userId: string): Promise<StoredHelpTurn[]> {
  try {
    const db = await admin();
    const { data, error } = await db
      .from("onboarding_chats" as never)
      .select("help_turns")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("help turns load failed", error.message);
      return [];
    }
    return parseHelpTurns((data as { help_turns?: unknown } | null)?.help_turns);
  } catch (e) {
    console.error("help turns load failed", e instanceof Error ? e.message : "error");
    return [];
  }
}

/**
 * Сохранить ход помощника на сервере (то же id - обновление, без дублей).
 * Вызывают и браузер (saveChatHelpTurn), и сам сервер, когда готов ответ:
 * так ответ не теряется, даже если человек перезагрузил страницу посреди ответа.
 */
export async function saveHelpTurnFor(userId: string, raw: unknown): Promise<boolean> {
  const turn = cleanHelpTurn(raw);
  // Зарезервированные ходы разбора не создаём и не перезаписываем произвольным текстом из браузера.
  if (!turn || turn.id.startsWith("analysis-") || (turn.answer?.kind === "text" && turn.answer.cta === "product_reel")) return false;
  // Ссылку на заготовку нельзя добавить общим методом и случайно отправить в Telegram.
  delete turn.workshopDraftId;
  delete turn.podlozhkaState;
  try {
    const db = await admin();
    const { data: row, error } = await db
      .from("onboarding_chats" as never)
      .select("help_turns, chat_epoch")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      // Колонки chat_epoch ещё нет (миграция 0048): пишем как раньше, только help_turns.
      if (/chat_epoch|column .* does not exist/i.test(error.message ?? "")) {
        return await saveHelpTurnLegacy(db, userId, turn);
      }
      throw new Error(error.message);
    }
    const list = upsertHelpTurn(parseHelpTurns((row as { help_turns?: unknown } | null)?.help_turns), turn);
    if (row) {
      const epoch = (row as { chat_epoch?: unknown }).chat_epoch;
      const q = db
        .from("onboarding_chats" as never)
        .update({ help_turns: list } as never)
        .eq("user_id", userId);
      const { data: updated, error: upd } =
        typeof epoch === "number"
          ? await q.eq("chat_epoch", epoch).select("user_id")
          : await q.select("user_id");
      if (upd) throw new Error(upd.message);
      // 0 строк: чат уже сбросили (новый epoch) - старый ход не возвращаем.
      if (!updated?.length) return false;
    } else {
      const { error: ins } = await db
        .from("onboarding_chats" as never)
        .upsert({ user_id: userId, help_turns: list, chat_epoch: 0 } as never, { onConflict: "user_id", ignoreDuplicates: true });
      if (ins) throw new Error(ins.message);
    }
    if (turn.answer) await mirrorTurn(userId, turn);
    await syncActiveConversation(userId, turn);
    return true;
  } catch (e) {
    console.error("help turn save failed", e instanceof Error ? e.message : "error");
    return false;
  }
}


/** Ответ помощника - и в Telegram (если подключён). Ход из Telegram ждём, из веба - в фоне. */
async function mirrorTurn(userId: string, turn: StoredHelpTurn): Promise<void> {
  const work = import("./telegram/notify.server")
    .then((m) => m.mirrorHelpTurn(userId, turn))
    .catch(() => undefined);
  if (turn.id.startsWith("tg-")) await work;
  else void keepAlive(work);
}

/** Запись хода, если колонки chat_epoch ещё нет. */
async function saveHelpTurnLegacy(
  db: Awaited<ReturnType<typeof admin>>,
  userId: string,
  turn: NonNullable<ReturnType<typeof cleanHelpTurn>>,
): Promise<boolean> {
  const { data: row, error } = await db
    .from("onboarding_chats" as never)
    .select("help_turns")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const list = upsertHelpTurn(parseHelpTurns((row as { help_turns?: unknown } | null)?.help_turns), turn);
  if (row) {
    const { error: upd } = await db
      .from("onboarding_chats" as never)
      .update({ help_turns: list } as never)
      .eq("user_id", userId);
    if (upd) throw new Error(upd.message);
  } else {
    const { error: ins } = await db
      .from("onboarding_chats" as never)
      .upsert({ user_id: userId, help_turns: list } as never, { onConflict: "user_id", ignoreDuplicates: true });
    if (ins) throw new Error(ins.message);
  }
  await syncActiveConversation(userId, turn);
  return true;
}

/** Сохранить сообщение человека помощнику и, когда придёт, ответ (тот же id - обновление). */
export const saveChatHelpTurn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ turn: z.unknown() }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => ({
    ok: await saveHelpTurnFor(context.userId, data.turn),
  }));

/** Сохранённые ходы помощника: после перезагрузки дожидаемся ответа, который ещё пишется. */
export const getChatHelpTurns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ conversationId: z.string().uuid().optional() }).parse(d ?? {}))
  .handler(async ({ data, context }): Promise<{ ok: true; helpTurns: StoredHelpTurn[]; conversationId: string | null }> => {
    try {
      return { ok: true, ...(await loadOkiHistoryFor(context.userId, data.conversationId)) };
    } catch {
      // Для явного id отказ безопасен: не подмешиваем историю другого диалога.
      if (data.conversationId) return { ok: true, conversationId: data.conversationId, helpTurns: [] };
      return { ok: true, conversationId: null, helpTurns: await loadHelpTurns(context.userId) };
    }
  });

export const getOnboardingChat = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OnboardingChatResult> => {
    try {
      const [loaded, paid, helpTurns] = await Promise.all([
        loadRow(context.userId),
        isPaidUser(context.userId),
        loadHelpTurns(context.userId),
      ]);
      const { row, missing } = loaded;
      if (missing)
        return {
          ok: true,
          available: false,
          state: applyOnboardingTier({ ...ONB_START }, paid),
          completedAt: null,
        };
      const state = applyOnboardingTier(parseOnboardingState(row?.state), paid);
      return {
        ok: true,
        available: true,
        state,
        completedAt: row?.completed_at ?? null,
        helpTurns,
      };
    } catch (e) {
      console.error("onboarding chat load failed", e instanceof Error ? e.message : e);
      return { ok: false, error: "Не получилось загрузить чат. Попробуй ещё раз.", code: "failed" };
    }
  });

/** Состояние распаковки для Telegram (тот же тариф, что видит кабинет). null - чата нет или ошибка. */
export async function loadOnboardingStateFor(userId: string): Promise<OnbState | null> {
  try {
    const [loaded, paid] = await Promise.all([loadRow(userId), isPaidUser(userId)]);
    if (loaded.missing) return null;
    return applyOnboardingTier(parseOnboardingState(loaded.row?.state), paid);
  } catch (e) {
    console.error("onboarding state load failed", e instanceof Error ? e.message : "error");
    return null;
  }
}

const stepEnum = z.enum(ONB_STEPS);
const textStepEnum = z.enum(ONB_TEXT_STEPS);

const action = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("answer"),
    step: textStepEnum,
    text: z
      .string()
      .trim()
      .min(1)
      .max(ONB_ANSWER_MAX * 2),
  }),
  z.object({ type: z.literal("skip"), step: stepEnum }),
  z.object({ type: z.literal("tone"), tone: z.enum(["ty", "vy"]) }),
  z.object({ type: z.literal("links"), text: z.string().max(1200) }),
  z.object({ type: z.literal("detect") }),
  z.object({ type: z.literal("confirm") }),
  z.object({ type: z.literal("change") }),
  z.object({
    type: z.literal("pick"),
    niche: z.enum(NICHE_IDS),
    subtype: z.string().max(80).default(""),
  }),
  z.object({ type: z.literal("generate") }),
  z.object({ type: z.literal("refine"), text: z.string().trim().min(1).max(ONB_REFINE_MAX) }),
  z.object({
    type: z.literal("rewrite"),
    text: z.string().trim().min(1).max(ONB_REFINE_MAX),
    /** Ход в ленте: сервер сам допишет в него ответ. */
    turn: z
      .object({ id: z.string().max(80), at: z.number(), section: z.string().max(40).optional() })
      .optional(),
  }),
  z.object({ type: z.literal("upsell_shown") }),
  z.object({ type: z.literal("upsell_reels_shown") }),
  z.object({ type: z.literal("refine_ok") }),
  z.object({ type: z.literal("reopen_refine") }),
  z.object({ type: z.literal("goto"), step: stepEnum }),
  z.object({ type: z.literal("complete") }),
  z.object({ type: z.literal("backings_done") }),
  z.object({ type: z.literal("restart") }),
  z.object({ type: z.literal("extend") }),
]);

export type OnboardingChatAction = z.infer<typeof action>;

/** Один ход чата: ответ, пропуск, ссылки, направление, генерация, завершение. */
export const onboardingChatAct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ action, lang: z.enum(["ru", "en"]).default("ru") }).parse(d),
  )
  .handler(({ data, context }): Promise<OnboardingChatResult> =>
    keepAlive(runOnboardingAct({ userId: context.userId, supabase: context.supabase }, data, "web")),
  );

/** Профиль от имени пользователя чата в Telegram: те же проверки (set_profile_*_as, миграция 0051). */
export function profileRpcAs(userId: string): UserDb {
  return {
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const db = await admin();
      const name = fn === "set_profile_niche" ? "set_profile_niche_as" : fn === "set_profile_brief" ? "set_profile_brief_as" : null;
      if (!name) return { error: { message: "Unsupported profile call" } };
      const { error } = await (db as unknown as UserDb).rpc(name, { p_user_id: userId, ...args });
      return { error: error ? { message: error.message } : null };
    },
  };
}

/**
 * Один ход распаковки - общий для веб-чата и Telegram (та же логика, то же состояние).
 * supabase - клиент с правами пользователя (веб) или profileRpcAs (Telegram).
 */
export async function runOnboardingAct(
  context: { userId: string; supabase: unknown },
  data: { action: OnboardingChatAction; lang: "ru" | "en" },
  origin: "web" | "tg",
): Promise<OnboardingChatResult> {
  {
    const en = data.lang === "en";
    const fail = (
      error: string,
      code: "limit" | "no_links" | "failed",
      state?: OnbState,
    ): OnboardingChatResult => ({
      ok: false,
      error,
      code,
      ...(state ? { state } : {}),
    });
    let loaded: { row: Row | null; missing: boolean };
    try {
      loaded = await loadRow(context.userId);
    } catch (e) {
      console.error("onboarding chat load failed", e instanceof Error ? e.message : e);
      return fail(
        en ? "Could not save. Try again." : "Не получилось сохранить. Попробуй ещё раз.",
        "failed",
      );
    }
    if (loaded.missing)
      return fail(en ? "The knowledge base about you is not available yet." : "База знаний о тебе пока недоступна.", "failed");
    const row = loaded.row;
    const paid = await isPaidUser(context.userId);
    let state = applyOnboardingTier(parseOnboardingState(row?.state), paid);
    const before = state;
    const a = data.action;
    let extra: Partial<Omit<Row, "state">> & { headlines_used?: number } = {};
    let rewriteReply: string | undefined;
    let rewriteTurn: unknown = null;

    const paidOnly = new Set([
      "links",
      "detect",
      "confirm",
      "change",
      "pick",
      "refine",
      "refine_ok",
      "reopen_refine",
      "extend",
    ]);

    try {
      if (!paid && paidOnly.has(a.type)) return fail(paidOnlyError(en), "failed", state);
      if (!paid && a.type === "skip") return fail(paidOnlyError(en), "failed", state);
      if (!paid && a.type === "goto" && a.step !== "focus" && a.step !== "results")
        return fail(paidOnlyError(en), "failed", state);
      if (!paid && a.type === "answer" && a.step !== "focus")
        return fail(paidOnlyError(en), "failed", state);
      if (!paid && a.type === "tone") return fail(paidOnlyError(en), "failed", state);

      switch (a.type) {
        case "answer": {
          if (isCasualChat(a.text) || isHelpIntent(a.text) || isIdentityQuestion(a.text)) {
            return fail(
              en
                ? "That is not an answer to the question. Write it in your own words when you are ready."
                : "Это не ответ на вопрос - напиши своими словами, когда будешь готов.",
              "failed",
              state,
            );
          }
          if (!paid && a.step === "focus") {
            const quota = takeAiCall(row);
            if (!quota.ok)
              return fail(
                dailyLimitMessage("generations", en ? "en" : "ru"),
                "limit",
                state,
              );
            extra = { ...quota.patch };
            const { generateFreeOnboarding } = await import("./onboarding-chat.server");
            const pack = await generateFreeOnboarding(a.text, data.lang);
            state = onbReduce(state, { type: "answer", step: "focus", text: a.text, at: new Date().toISOString() });
            state = onbReduce(state, { type: "detected", direction: pack.direction });
            state = onbReduce(state, { type: "confirm" });
            state = onbReduce(state, {
              type: "results",
              results: {
                headlines: [],
                hooks: pack.hooks,
                scripts: [],
                checks: [],
                generatedAt: new Date().toISOString(),
              },
            });
            break;
          }
          state = onbReduce(state, { type: "answer", step: a.step, text: a.text, at: new Date().toISOString() });
          break;
        }
        case "skip":
          state = onbReduce(state, { type: "skip", step: a.step });
          break;
        case "tone":
          state = onbReduce(state, { type: "tone", tone: a.tone });
          break;
        case "links": {
          const links = parseLinks(a.text);
          if (!links.length) {
            return fail(
              en
                ? "I could not find a link. Paste a full address like t.me/channel."
                : "Не нашёл ссылку. Пришли адрес целиком, например t.me/канал.",
              "no_links",
              state,
            );
          }
          const quota = takeAiCall(row);
          if (!quota.ok)
            return fail(
              dailyLimitMessage("breakdowns", en ? "en" : "ru", { skip: true }),
              "limit",
              state,
            );
          extra = { ...quota.patch };
          const { analyzeLinks } = await import("./onboarding-chat.server");
          const report = await analyzeLinks(links, data.lang);
          state = onbReduce(state, { type: "links", links, report });
          break;
        }
        case "detect": {
          if (state.step !== "direction") break;
          const { detectDirection } = await import("./onboarding-chat.server");
          const d = await detectDirection(state);
          state = onbReduce(state, { type: "detected", direction: d });
          break;
        }
        case "confirm":
          state = onbReduce(state, { type: "confirm" });
          break;
        case "change":
          state = onbReduce(state, { type: "change" });
          break;
        case "pick":
          if (isCasualChat(a.subtype) || isHelpIntent(a.subtype) || isIdentityQuestion(a.subtype)) {
            return fail(
              en
                ? "That is not an answer to the question. Write it in your own words when you are ready."
                : "Это не ответ на вопрос - напиши своими словами, когда будешь готов.",
              "failed",
              state,
            );
          }
          state = onbReduce(state, { type: "pick", niche: a.niche, subtype: a.subtype });
          break;
        case "generate": {
          if (state.step !== "results" || !state.direction?.confirmed) break;
          const quota = takeAiCall(row);
          if (!quota.ok)
            return fail(
              dailyLimitMessage("generations", en ? "en" : "ru"),
              "limit",
              state,
            );
          extra = { ...quota.patch };
          if (!paid) {
            const text = state.answers.focus ?? state.answers.who ?? "";
            if (!text) break;
            const { generateFreeOnboarding } = await import("./onboarding-chat.server");
            const pack = await generateFreeOnboarding(text, data.lang);
            state = onbReduce(state, {
              type: "results",
              results: {
                headlines: [],
                hooks: pack.hooks,
                scripts: [],
                checks: [],
                generatedAt: new Date().toISOString(),
              },
            });
            break;
          }
          const { generateOnboardingResults } = await import("./onboarding-chat.server");
          const results = await generateOnboardingResults(state, data.lang, await (await import("./unpack.server")).loadUnpackProfile(context.userId));
          state = onbReduce(state, { type: "results", results });
          break;
        }
        case "extend":
          state = onbReduce(state, { type: "extend" });
          extra = { completed_at: null };
          break;
        case "refine": {
          if (!state.direction?.confirmed) break;
          const quota = takeAiCall(row);
          if (!quota.ok)
            return fail(
              dailyLimitMessage("clarifications", en ? "en" : "ru"),
              "limit",
              state,
            );
          extra = { ...quota.patch };
          const { refineProfile, generateOnboardingResults } =
            await import("./onboarding-chat.server");
          const upd = await refineProfile(state, a.text);
          // Модель не ответила: уточнение всё равно сохраняем - оно уйдёт в контекст генерации.
          state = onbReduce(state, {
            type: "refined",
            text: a.text,
            answers: upd?.answers ?? {},
            direction: upd?.direction ?? null,
          });
          // Тексты уже были - переписываем их под исправленный профиль.
          if (state.results) {
            const results = await generateOnboardingResults(state, data.lang, await (await import("./unpack.server")).loadUnpackProfile(context.userId));
            state = { ...onbReduce(state, { type: "results", results }), step: "refine" };
            extra.headlines_used = 0;
          }
          // Чат уже пройден (уточнение из «Профиля»): профиль обновляем сразу.
          if (state.completedAt) {
            const saved = await saveProfile(context.supabase, state);
            if (!saved)
              return fail(
                en
                  ? "Could not save your profile. Try again."
                  : "Не получилось сохранить профиль. Попробуй ещё раз.",
                "failed",
                state,
              );
          }
          break;
        }
        case "rewrite": {
          // После итогов: переписываем хуки, шаг «Уточнить» не открываем, ответ идёт в ленту внизу.
          if (!state.results || !state.direction?.confirmed)
            return fail(
              en ? "Hooks are not ready yet." : "Хуки ещё не готовы.",
              "failed",
              state,
            );
          const quota = takeAiCall(row);
          if (!quota.ok)
            return fail(
              dailyLimitMessage("any", en ? "en" : "ru"),
              "limit",
              state,
            );
          extra = { ...quota.patch, headlines_used: 0 };
          const server = await import("./onboarding-chat.server");
          if (!paid) {
            const pack = await server.generateFreeOnboarding(a.text, data.lang);
            state = onbReduce(state, { type: "answer", step: "focus", text: a.text, at: new Date().toISOString() });
            state = onbReduce(state, { type: "detected", direction: pack.direction });
            state = onbReduce(state, { type: "confirm" });
            state = onbReduce(state, {
              type: "results",
              results: { headlines: [], hooks: pack.hooks, scripts: [], checks: [], generatedAt: new Date().toISOString() },
            });
          } else {
            const completedAt = state.completedAt;
            const upd = await server.refineProfile(state, a.text);
            state = onbReduce(state, {
              type: "rewritten",
              answers: upd?.answers ?? {},
              direction: upd?.direction ?? null,
            });
            const results = await server.generateOnboardingResults(state, data.lang, await (await import("./unpack.server")).loadUnpackProfile(context.userId));
            state = { ...onbReduce(state, { type: "results", results }), completedAt };
            if (state.completedAt) await saveProfile(context.supabase, state);
          }
          rewriteReply = rewriteReplyText(state.results, data.lang);
          if (a.turn)
            rewriteTurn = {
              id: a.turn.id,
              at: a.turn.at,
              user: a.text,
              ...(a.turn.section ? { section: a.turn.section } : {}),
              answer: { kind: "text", text: rewriteReply },
            };
          break;
        }
        case "upsell_shown":
          // Без ИИ: только отметка, что предложение подписки уже показали.
          state = onbReduce(state, { type: "upsell_shown", at: new Date().toISOString() });
          break;
        case "upsell_reels_shown":
          // После трёх готовых роликов - один раз, только бесплатному.
          if (paid) break;
          state = onbReduce(state, { type: "upsell_reels_shown", at: new Date().toISOString() });
          break;
        case "refine_ok":
          state = onbReduce(state, { type: "refine_ok" });
          break;
        case "reopen_refine":
          state = onbReduce(state, { type: "reopen_refine" });
          break;
        case "goto":
          state = onbReduce(state, { type: "goto", step: a.step });
          extra = { completed_at: null };
          break;
        case "restart":
          state = onbReduce(state, { type: "restart" });
          extra = { completed_at: null };
          break;
        case "backings_done": {
          // Хуки экспресса открываются только когда в кабинете есть хотя бы одна подложка.
          if (state.tier !== "free" || state.step !== "backings") break;
          if ((await countBackings(context.userId)) < 1)
            return fail(
              en
                ? "Upload at least one backing video first."
                : "Сначала загрузи хотя бы одну подложку - видео из галереи.",
              "failed",
              state,
            );
          state = onbReduce(state, { type: "backings_done", at: new Date().toISOString() });
          break;
        }
        case "complete": {
          if (!state.direction?.confirmed || !state.results) break;
          // Экспресс завершается только после подложек.
          if (state.tier === "free" && !state.backingsAt) break;
          const at = new Date().toISOString();
          const saved = await saveProfile(context.supabase, state);
          if (!saved)
            return fail(
              en
                ? "Could not save your profile. Try again."
                : "Не получилось сохранить профиль. Попробуй ещё раз.",
              "failed",
              state,
            );
          state = onbReduce(state, { type: "complete", at });
          extra = { completed_at: at, headlines_used: 0 };
          break;
        }
      }
      await saveRow(context.userId, { state, ...extra });
      if (rewriteTurn) await saveHelpTurnFor(context.userId, rewriteTurn);
      // Дубль в Telegram (если подключён). Из веба - в фоне, ответ браузеру не ждёт.
      const mirror = import("./telegram/notify.server").then((m) =>
        m.mirrorOnboarding(context.userId, before, state, origin),
      );
      if (origin === "tg") await mirror;
      else void keepAlive(mirror.catch(() => undefined));
      return {
        ok: true,
        available: true,
        state,
        completedAt: state.completedAt,
        ...(rewriteReply ? { reply: rewriteReply } : {}),
      };
    } catch (e) {
      console.error("onboarding chat step failed", a.type, e instanceof Error ? e.message : e);
      return fail(
        en ? "Something went wrong. Try again." : "Что-то пошло не так. Попробуй ещё раз.",
        "failed",
        parseOnboardingState(row?.state),
      );
    }
  }
}

type UserDb = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: { message: string } | null }>;
};

/** Направление, подтип и бриф - в профиль, своими правами пользователя (те же функции, что у «Профиля»). */
async function saveProfile(supabase: unknown, state: OnbState): Promise<boolean> {
  const db = supabase as UserDb;
  const d = state.direction!;
  const brief = onbBrief(state);
  const site = state.links[0]?.url ?? "";
  const niche = await db.rpc("set_profile_niche", {
    p_niche: d.niche,
    p_subtype: d.subtype || null,
  });
  if (niche.error) {
    console.error("onboarding save direction failed", niche.error.message);
    return false;
  }
  const res = await db.rpc("set_profile_brief", {
    p_about: brief.about,
    p_site_url: site,
    p_product: brief.product,
    p_audience: brief.audience,
    p_tone: brief.tone,
    p_notes: brief.notes,
  });
  if (res.error) {
    console.error("onboarding save brief failed", res.error.message);
    return false;
  }
  return true;
}
