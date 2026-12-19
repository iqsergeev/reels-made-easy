/**
 * Живое приветствие на сервере: собираем контекст (имя, распаковка, ближайшая публикация,
 * прошлые ответы) и просим модель написать короткий ответ. Не успела за ~4 с - запасной вариант из пула.
 * Дневной лимит вопросов чата на приветствие не тратим.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { SMART_FAST, resolveGatewayCall, type GatewayCall } from "./ai-models";
import { callAiModelText } from "./ai-model-call.server";
import type { AccountFacts } from "./next-step";
import {
  acceptGeneratedGreeting,
  cleanFirstName,
  fallbackGreeting,
  greetingLang,
  greetingPrompt,
  moscowDayPart,
  type GreetingContext,
  type GreetingFacts,
  allowDayPartFor,
} from "./chat-greeting";
import { parseHelpTurns } from "./chat-help-turns";
import { formatSlotStamp, moscowDateKey, shiftMoscowDateKey } from "./calendar-slots";
import { isAck, isGreeting } from "./cabinet-help";
import { HUMANIZER_SYSTEM_PROMPT_RU, humanizeRussianText } from "./text-humanizer.server";

export const GREETING_TIMEOUT_MS = 4000;
/** Быстрая модель: короткий ответ за 1-2 с, укладываемся в 4 с вместе с загрузкой контекста. */

const STYLES_RU = [
  "бодро и с азартом, будто рад, что человек написал",
  "спокойно и уверенно, как опытный напарник",
  "с лёгким юмором и самоиронией",
  "коротко и по-деловому, сразу к делу",
  "тепло и по-дружески, как старый знакомый",
  "энергично, с лёгким вызовом - «давай сделаем»",
  "любознательно, с интересом к делу человека",
  "игриво, с неожиданным сравнением или образом",
  "лаконично, одной меткой фразой",
  "заботливо, мягко подталкивая к следующему шагу",
];

async function db(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

async function loadName(userId: string): Promise<string | null> {
  try {
    const d = await db();
    const [p, tg] = await Promise.all([
      d.from("profiles").select("first_name").eq("user_id", userId).maybeSingle(),
      d.from("telegram_links").select("tg_first_name").eq("user_id", userId).maybeSingle(),
    ]);
    return (
      cleanFirstName((p.data as { first_name?: unknown } | null)?.first_name) ??
      cleanFirstName((tg.data as { tg_first_name?: unknown } | null)?.tg_first_name)
    );
  } catch {
    return null;
  }
}

async function loadUnpack(
  userId: string,
  facts: AccountFacts | null,
): Promise<{ unpack: boolean; unpackStarted: boolean }> {
  if (facts?.direction) return { unpack: true, unpackStarted: true };
  try {
    const d = await db();
    const r = await d.from("author_profiles").select("status").eq("user_id", userId).maybeSingle();
    const status = (r.data as { status?: unknown } | null)?.status;
    return { unpack: status === "confirmed", unpackStarted: typeof status === "string" };
  } catch {
    return { unpack: false, unpackStarted: false };
  }
}

async function loadPreviousCasual(userId: string): Promise<string[]> {
  try {
    const d = await db();
    const r = await d
      .from("onboarding_chats")
      .select("help_turns")
      .eq("user_id", userId)
      .maybeSingle();
    const turns = parseHelpTurns((r.data as { help_turns?: unknown } | null)?.help_turns);
    return turns
      .filter((t) => (isGreeting(t.user) || isAck(t.user)) && t.answer && t.answer.kind !== "cards")
      .map((t) => (t.answer && "text" in t.answer ? t.answer.text : ""))
      .filter(Boolean)
      .slice(-6);
  } catch {
    return [];
  }
}

/** Ближайшая будущая публикация: scheduled_for роликов пользователя позже «сейчас». */
async function loadNextPostIso(userId: string, now: Date): Promise<string | null> {
  try {
    const d = await db();
    const b = await d.from("reel_batches").select("id").eq("user_id", userId);
    const ids = ((b.data ?? []) as { id: string }[]).map((x) => x.id);
    if (!ids.length) return null;
    const r = await d
      .from("reel_batch_outputs")
      .select("scheduled_for, publish_status")
      .in("batch_id", ids.slice(0, 200))
      .gt("scheduled_for", now.toISOString())
      .order("scheduled_for", { ascending: true })
      .limit(5);
    const rows = (r.data ?? []) as {
      scheduled_for: string | null;
      publish_status: string | null;
    }[];
    return (
      rows.find((x) => x.scheduled_for && x.publish_status !== "published")?.scheduled_for ?? null
    );
  } catch {
    return null;
  }
}

/** «сегодня, 19:00», «завтра, 8 дек., 19:00», «ср, 10 дек., 12:00». */
export function describeNextPost(iso: string, now: Date, lang: "ru" | "en"): string {
  const stamp = formatSlotStamp(iso, lang === "ru" ? "ru" : "en");
  const today = moscowDateKey(now);
  const day = moscowDateKey(new Date(iso));
  if (day === today)
    return `${lang === "ru" ? "сегодня" : "today"}, ${stamp.split(", ").slice(-1)[0]}`;
  if (day === shiftMoscowDateKey(today, 1))
    return `${lang === "ru" ? "завтра" : "tomorrow"}, ${stamp}`;
  return stamp;
}

async function generateGreeting(
  ctx: GreetingContext,
  budgetMs: number,
  call: GatewayCall = SMART_FAST,
  userId?: string | null,
): Promise<string | null> {
  const style = STYLES_RU[Math.floor(Math.random() * STYLES_RU.length)]!;
  const { instructions: baseInstructions, input } = greetingPrompt(ctx, style);
  const instructions = ctx.lang === "ru" ? `${baseInstructions}\n${HUMANIZER_SYSTEM_PROMPT_RU}` : baseInstructions;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), budgetMs);
  try {
    const text = await Promise.race([
      callAiModelText({ call, instructions, input, maxOutputTokens: 220, signal: ctrl.signal, userId, kind: "chat-greeting", preferOpenAi: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("greeting timeout")), budgetMs + 200),
      ),
    ]);
    return text || null;
  } finally {
    clearTimeout(timer);
  }
}

export type GreetingResult = { text: string; source: "model" | "fallback" };

/**
 * Ответ на короткую реплику. Общий бюджет ~4 с на контекст и модель; всё, что не успело, заменяем пулом.
 */
export async function answerCasual(
  question: string,
  kind: "greeting" | "ack",
  factsPromise: Promise<AccountFacts | null>,
  userId: string,
  now = new Date(),
  modelChoice?: string | null,
  uiLang?: "ru" | "en" | null,
): Promise<GreetingResult> {
  const started = Date.now();
  const lang = greetingLang(question, uiLang);
  const { dayPart, moscowTime } = moscowDayPart(now);
  const withBudget = <T>(p: Promise<T>, fallback: T, ms: number): Promise<T> =>
    Promise.race([
      p.catch(() => fallback),
      new Promise<T>((res) => setTimeout(() => res(fallback), ms)),
    ]);
  const [facts, name, previous, nextIso] = await Promise.all([
    withBudget(factsPromise, null, 1500),
    withBudget(loadName(userId), null, 1500),
    withBudget(loadPreviousCasual(userId), [] as string[], 1500),
    withBudget(loadNextPostIso(userId, now), null, 1500),
  ]);
  const unpack = await withBudget(
    loadUnpack(userId, facts),
    { unpack: Boolean(facts?.direction), unpackStarted: Boolean(facts?.direction) },
    800,
  );
  const gf: GreetingFacts | null = facts
    ? {
        unpack: unpack.unpack,
        unpackStarted: unpack.unpackStarted,
        backings: facts.backings,
        reels: facts.reels,
        toApprove: facts.toApprove ?? 0,
        socials: facts.socials,
        planned: facts.planned,
        published: facts.published,
        keywordBots: facts.keywordBots ?? 0,
      }
    : null;
  const ctx: GreetingContext = {
    lang,
    kind,
    question,
    dayPart,
    moscowTime,
    name,
    facts: gf,
    nextPost: nextIso ? describeNextPost(nextIso, now, lang) : null,
    previous,
    // Время суток - иногда (примерно каждый четвёртый раз) и не два ответа подряд.
    allowDayPart: allowDayPartFor(previous),
  };
  // «Спасибо/ок» - без модели: короткий ответ из пула, чтобы не тратить время и лимиты.
  if (kind === "ack") return { text: fallbackGreeting(ctx), source: "fallback" };
  const left = GREETING_TIMEOUT_MS - (Date.now() - started);
  if (left > 800) {
    try {
      const raw = await generateGreeting(
        ctx,
        left,
        resolveGatewayCall(modelChoice, question, { casual: true }),
        userId,
      );
      const ok = raw ? acceptGeneratedGreeting(raw, ctx) : null;
      if (ok) {
        console.info(
          "[chat-greeting]",
          JSON.stringify({ source: "model", ms: Date.now() - started }),
        );
        return { text: humanizeRussianText(ok) || ok, source: "model" };
      }
      console.info(
        "[chat-greeting]",
        JSON.stringify({
          source: "fallback",
          reason: raw ? "rejected" : "empty",
          ms: Date.now() - started,
        }),
      );
    } catch (e) {
      console.info(
        "[chat-greeting]",
        JSON.stringify({
          source: "fallback",
          reason: e instanceof Error ? e.name : "error",
          ms: Date.now() - started,
        }),
      );
    }
  }
  return { text: fallbackGreeting(ctx), source: "fallback" };
}
