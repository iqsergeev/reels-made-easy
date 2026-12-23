/**
 * Исходящие в Telegram: всё, что появляется в чате кабинета, дублируется в личку с ботом.
 * Без TELEGRAM_BOT_TOKEN или без привязки - ничего не делаем (и в базу не ходим лишний раз).
 * Ошибки Telegram никогда не ломают веб-чат: всё ловим здесь.
 */
import { ru } from "../cabinet-i18n/ru";
import type { CabinetDict } from "../cabinet-i18n";
import type { StoredHelpTurn } from "../chat-help-turns";
import type { OnbState, OnbStep } from "../onboarding-chat";
import { DEMO_VIDEOS } from "../demo-limit";
import { hasActiveSubscription } from "../subscription";
import { createTelegramApi, sendTgMessage, sendTgVideo, type TelegramApi } from "./api.server";
import { telegramConfig } from "./config.server";
import { moscowDateKey } from "../calendar-slots";
import { nextStep, type NextStep } from "../next-step";
import {
  assistantMessage,
  cabinetUrl,
  directionLabel,
  helpAnswerMessage,
  resultsMessage,
  stepMessage,
  upsellReelsMessage,
  type TgMessage,
} from "./format";
import {
  adminDb,
  claimOutbox,
  linkByUser,
  releaseOutbox,
  setBlocked,
  type TgDb,
  type TgLink,
} from "./store.server";

const T: CabinetDict = ru;
/** Ход помощника, начатый в Telegram: своё сообщение человеку не повторяем. */
export const TG_TURN_PREFIX = "tg-";
export const WEB_ECHO_PREFIX = "Ты на сайте: ";

export type Outgoing =
  | { kind: "text"; msg: TgMessage }
  | { kind: "video"; url: string; caption: string; fallback: TgMessage };

type Ctx = { db: TgDb; api: TelegramApi; link: TgLink };

async function context(userId: string): Promise<Ctx | null> {
  const cfg = telegramConfig();
  if (!cfg) return null;
  const db = await adminDb();
  const link = await linkByUser(db, userId);
  if (!link || link.blocked) return null;
  return { db, api: createTelegramApi(cfg.token), link };
}

/** Отправить по порядку. key - один раз на пользователя (повтор не уйдёт). */
export async function deliver(ctx: Ctx, items: Outgoing[], key?: string): Promise<boolean> {
  if (!items.length) return false;
  if (key && !(await claimOutbox(ctx.db, ctx.link.userId, key))) return false;
  for (const item of items) {
    let res =
      item.kind === "text"
        ? await sendTgMessage(ctx.api, ctx.link.chatId, item.msg)
        : await sendTgVideo(
            ctx.api,
            ctx.link.chatId,
            item.url,
            item.caption,
            item.fallback.buttons,
          );
    if (!res.ok && !res.blocked && item.kind === "video")
      res = await sendTgMessage(ctx.api, ctx.link.chatId, item.fallback);
    if (!res.ok) {
      if (res.blocked) await setBlocked(ctx.db, ctx.link.userId, true);
      else if (key) await releaseOutbox(ctx.db, ctx.link.userId, key);
      return false;
    }
  }
  return true;
}

async function safely(label: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (e) {
    console.error(`telegram ${label} failed`, e instanceof Error ? e.name : "error");
  }
}

/** Ход помощника с ответом: из веба - «Ты на сайте: …» и ответ, из Telegram - только ответ. */
export function helpTurnItems(turn: StoredHelpTurn): Outgoing[] {
  if (!turn.answer) return [];
  const items: Outgoing[] = [];
  if (!turn.id.startsWith(TG_TURN_PREFIX))
    items.push({ kind: "text", msg: { text: `${WEB_ECHO_PREFIX}${turn.user}` } });
  items.push({ kind: "text", msg: helpAnswerMessage(turn.answer) });
  return items;
}

export async function mirrorHelpTurn(userId: string, turn: StoredHelpTurn): Promise<void> {
  if (!turn.answer) return;
  await safely("mirror turn", async () => {
    const ctx = await context(userId);
    if (ctx) await deliver(ctx, helpTurnItems(turn), `turn:${turn.id}`);
  });
}

/** Ответ человека на шаг - как в ленте кабинета. */
export function answerText(state: OnbState, s: OnbStep): string {
  const C = T.onboardingChat;
  if (state.skipped.includes(s)) return C.skipped;
  switch (s) {
    case "links":
      return state.links.length ? state.links.map((l) => l.url).join("\n") : C.links.none;
    case "tone":
      return state.answers.tone ? C.toneAnswer[state.answers.tone] : "";
    case "direction":
      return state.direction?.source === "user" ? C.chips.no : C.chips.yes;
    case "direction_pick":
      return state.direction ? directionLabel(T, state.direction) : "";
    case "refine":
      return state.refineDone ? C.chips.allRight : "";
    case "results":
    case "backings":
      return "";
    default:
      return state.answers[s] ?? "";
  }
}

/** Что изменилось в распаковке: ответ (если из веба), итоги, следующий вопрос, предложение подписки. */
export function onboardingItems(
  prev: OnbState,
  next: OnbState,
  origin: "web" | "tg",
): { items: Outgoing[]; upsell: boolean } {
  const items: Outgoing[] = [];
  const stepChanged = prev.step !== next.step;
  if (origin === "web" && stepChanged) {
    const a = answerText(next, prev.step);
    if (a) items.push({ kind: "text", msg: { text: `${WEB_ECHO_PREFIX}${a}` } });
  }
  // Экспресс: хуки готовы сразу после направления, но показываем их только после подложек.
  const freshResults =
    next.results &&
    next.step === "results" &&
    (next.results.generatedAt !== prev.results?.generatedAt || prev.step === "backings");
  if (freshResults) {
    const r = resultsMessage(T, next);
    if (r) items.push({ kind: "text", msg: r });
  }
  if (stepChanged && next.step !== "results")
    items.push({ kind: "text", msg: stepMessage(T, next) });
  return { items, upsell: !prev.upsellReelsAt && Boolean(next.upsellReelsAt) };
}

export async function mirrorOnboarding(
  userId: string,
  prev: OnbState,
  next: OnbState,
  origin: "web" | "tg",
): Promise<void> {
  await safely("mirror onboarding", async () => {
    const { items, upsell } = onboardingItems(prev, next, origin);
    if (!items.length && !upsell) return;
    const ctx = await context(userId);
    if (!ctx) return;
    if (items.length) await deliver(ctx, items);
    // Предложение подписки - один раз (его же может отправить и готовая сборка).
    if (upsell) await deliver(ctx, [{ kind: "text", msg: upsellReelsMessage(T) }], "upsell-reels");
    // Распаковка только что завершена - сразу следующее задание (подложки, ролик…).
    if (!prev.completedAt && next.completedAt) await sendNextTask(ctx);
  });
}

/** Следующее задание по состоянию аккаунта - помощник ведёт сам. */
export function nextTaskMessage(step: NextStep): TgMessage {
  const msg = assistantMessage(step.text);
  return msg.buttons?.length
    ? msg
    : { ...msg, buttons: [[{ text: "Открыть кабинет", url: cabinetUrl("chat") }]] };
}

async function sendNextTask(ctx: Ctx): Promise<void> {
  const { loadAccountFacts } = await import("../next-step.server");
  const facts = await loadAccountFacts(ctx.link.userId);
  if (!facts) return;
  const step = nextStep(facts);
  await deliver(ctx, [{ kind: "text", msg: nextTaskMessage(step) }]);
}

/** Отдельное сообщение (ошибка шага, ответ без хода) - только если чат привязан. */
export async function sendToUser(userId: string, msg: TgMessage): Promise<void> {
  await safely("send", async () => {
    const ctx = await context(userId);
    if (ctx) await deliver(ctx, [{ kind: "text", msg }]);
  });
}

type OutputRow = { id: string; hook_text: string | null; object_path: string; sequence: number };

/** Сборка готова: ролики видео (по подписанной ссылке на час), не получилось - текст и кнопка в кабинет. */
export async function notifyBatchReady(batchId: string): Promise<void> {
  await safely("batch ready", async () => {
    const cfg = telegramConfig();
    if (!cfg) return;
    const db = await adminDb();
    const { data: batch } = await db
      .from("reel_batches")
      .select("id, user_id, kind, status")
      .eq("id", batchId)
      .maybeSingle();
    if (!batch || batch["status"] !== "ready" || batch["kind"] === "cuts") return;
    const userId = String(batch["user_id"]);
    const link = await linkByUser(db, userId);
    if (!link || link.blocked) return;
    const ctx: Ctx = { db, api: createTelegramApi(cfg.token), link };
    const { data: rows } = await db
      .from("reel_batch_outputs")
      .select("id, hook_text, object_path, sequence")
      .eq("batch_id", batchId);
    const outputs = ((rows ?? []) as unknown as OutputRow[]).sort(
      (a, b) => a.sequence - b.sequence,
    );
    if (!outputs.length) return;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const signed = await supabaseAdmin.storage.from("reel-ready-videos").createSignedUrls(
      outputs.map((o) => o.object_path),
      3600,
    );
    const urlByPath = new Map(
      (signed.data ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]),
    );
    const open = [[{ text: "Открыть в кабинете", url: cabinetUrl("content") }]];
    for (const o of outputs) {
      const url = urlByPath.get(o.object_path);
      const hook = (o.hook_text ?? "").trim();
      const fallback: TgMessage = {
        text: hook ? `Ролик готов: ${hook}` : "Ролик готов",
        buttons: open,
      };
      const item: Outgoing = url
        ? { kind: "video", url, caption: hook, fallback }
        : { kind: "text", msg: fallback };
      await deliver(ctx, [item], `video:${o.id}`);
    }
    await maybeUpsellReels(ctx);
    if (outputs.length) await sendNextTask(ctx);
  });
}

/** Бесплатный и уже три готовых ролика - один раз предложение подписки (как в чате кабинета). */
async function maybeUpsellReels(ctx: Ctx): Promise<void> {
  const { data: profile } = await ctx.db
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", ctx.link.userId)
    .maybeSingle();
  if (hasActiveSubscription(profile as never)) return;
  const { data: batches } = await ctx.db
    .from("reel_batches")
    .select("id, kind")
    .eq("user_id", ctx.link.userId)
    .eq("status", "ready");
  const ids = (batches ?? []).filter((b) => b["kind"] !== "cuts").map((b) => String(b["id"]));
  if (!ids.length) return;
  let ready = 0;
  for (const id of ids.slice(0, 50)) {
    const { data } = await ctx.db.from("reel_batch_outputs").select("id").eq("batch_id", id);
    ready += (data ?? []).length;
    if (ready >= DEMO_VIDEOS) break;
  }
  if (ready >= DEMO_VIDEOS)
    await deliver(ctx, [{ kind: "text", msg: upsellReelsMessage(T) }], "upsell-reels");
}

/**
 * Разовое (не чаще раза в московские сутки) предупреждение в Telegram,
 * когда автопилот хотел собрать ролики на завтра, но в библиотеке нет подложек.
 */
export async function notifyAutopilotLowSupply(
  userId: string,
  args: { backingsCount: number; tomorrowReady: number; tomorrowNeeded: number },
  now = new Date(),
): Promise<boolean> {
  let sent = false;
  await safely("autopilot low supply", async () => {
    const ctx = await context(userId);
    if (!ctx) return;
    const key = `autopilot-low-supply:${moscowDateKey(now)}`;
    const text =
      args.backingsCount <= 0
        ? "Автопилот ждёт подложки - в библиотеке их сейчас 0, поэтому новые ролики не собираются. Пришли сюда короткое видео (6-10 сек) или добавь подложки в кабинете, и автопилот продолжит работу."
        : `Автопилот: подложек осталось ${args.backingsCount} (на завтра готово ${args.tomorrowReady} из ${args.tomorrowNeeded}). Пришли сюда ещё коротких видео или добавь подложки в кабинете, чтобы публикации не остановились.`;
    sent = await deliver(
      ctx,
      [
        {
          kind: "text",
          msg: {
            text,
            buttons: [[{ text: "Открыть кабинет", url: cabinetUrl("mediaplan") }]],
          },
        },
      ],
      key,
    );
  });
  return sent;
}
