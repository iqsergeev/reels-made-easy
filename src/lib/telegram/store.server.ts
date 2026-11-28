/**
 * База для бота (миграция 0051): привязки, одноразовые коды, повторы вебхуков и «уже отправлено».
 * Только сервер (service_role). Без миграции всё тихо считается «не подключено».
 */
import { TELEGRAM_CODE_TTL_MS, hashLinkCode, newLinkCode } from "./link";

type Err = { code?: string | null; message?: string | null } | null;
type Res<T> = { data: T | null; error: Err };
// Таблиц 0051 ещё нет в сгенерированных типах - работаем через узкий интерфейс.
type Q = {
  select(cols: string): Q;
  insert(row: unknown): Q;
  upsert(row: unknown, opts?: unknown): Q;
  update(row: unknown): Q;
  delete(): Q;
  eq(col: string, v: unknown): Q;
  lt(col: string, v: unknown): Q;
  is(col: string, v: unknown): Q;
  maybeSingle(): PromiseLike<Res<Record<string, unknown>>>;
} & PromiseLike<Res<Record<string, unknown>[]>>;
export type TgDb = {
  from(table: string): Q;
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<Res<unknown>>;
};

export async function adminDb(): Promise<TgDb> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as TgDb;
}

export type TgLink = {
  userId: string;
  chatId: number;
  username: string | null;
  firstName: string | null;
  linkedAt: string;
  blocked: boolean;
};

function toLink(row: Record<string, unknown> | null): TgLink | null {
  if (!row) return null;
  const chatId = Number(row["chat_id"]);
  if (!Number.isFinite(chatId)) return null;
  return {
    userId: String(row["user_id"]),
    chatId,
    username: typeof row["tg_username"] === "string" ? row["tg_username"] : null,
    firstName: typeof row["tg_first_name"] === "string" ? row["tg_first_name"] : null,
    linkedAt: String(row["linked_at"] ?? ""),
    blocked: Boolean(row["blocked_at"]),
  };
}

const LINK_COLS = "user_id, chat_id, tg_username, tg_first_name, linked_at, blocked_at";

export async function linkByUser(db: TgDb, userId: string): Promise<TgLink | null> {
  const { data, error } = await db
    .from("telegram_links")
    .select(LINK_COLS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null;
  return toLink(data);
}

export async function linkByChat(db: TgDb, chatId: number): Promise<TgLink | null> {
  const { data, error } = await db
    .from("telegram_links")
    .select(LINK_COLS)
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) return null;
  return toLink(data);
}

/** Новый одноразовый код: в базе только хэш. Старые неиспользованные коды человека удаляем. */
export async function createLinkCode(
  db: TgDb,
  userId: string,
  now = Date.now(),
): Promise<string | null> {
  const code = newLinkCode();
  const hash = await hashLinkCode(code);
  await db.from("telegram_link_codes").delete().eq("user_id", userId).is("used_at", null);
  await db
    .from("telegram_link_codes")
    .delete()
    .lt("expires_at", new Date(now - 24 * 3600_000).toISOString());
  const { error } = await db.from("telegram_link_codes").insert({
    code_hash: hash,
    user_id: userId,
    expires_at: new Date(now + TELEGRAM_CODE_TTL_MS).toISOString(),
  });
  if (error) {
    console.error("telegram link code failed", error.code ?? "");
    return null;
  }
  return code;
}

export async function claimLinkCode(
  db: TgDb,
  code: string,
  chat: { chatId: number; userId: number; username: string | null; firstName: string | null },
): Promise<string | null> {
  const { data, error } = await db.rpc("claim_telegram_link_code", {
    p_code_hash: await hashLinkCode(code),
    p_chat_id: chat.chatId,
    p_tg_user_id: chat.userId,
    p_tg_username: chat.username,
    p_tg_first_name: chat.firstName,
  });
  if (error) {
    console.error("telegram link claim failed", error.code ?? "");
    return null;
  }
  return typeof data === "string" && data ? data : null;
}

export async function unlinkUser(db: TgDb, userId: string): Promise<boolean> {
  const { error } = await db.from("telegram_links").delete().eq("user_id", userId);
  return !error;
}

export async function unlinkChat(db: TgDb, chatId: number): Promise<boolean> {
  const { error } = await db.from("telegram_links").delete().eq("chat_id", chatId);
  return !error;
}

export async function setBlocked(db: TgDb, userId: string, blocked: boolean): Promise<void> {
  await db
    .from("telegram_links")
    .update({
      blocked_at: blocked ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
}

/** true - апдейт новый; false - уже обрабатывали (повтор вебхука). Ошибка базы - обрабатываем (лучше ответить, чем промолчать). */
export async function firstSeenUpdate(db: TgDb, updateId: number): Promise<boolean> {
  const { error } = await db.from("telegram_updates").insert({ update_id: updateId });
  if (error) return error.code !== "23505";
  if (updateId % 50 === 0) {
    await db
      .from("telegram_updates")
      .delete()
      .lt("received_at", new Date(Date.now() - 3 * 86400_000).toISOString());
  }
  return true;
}

/** Забрать ключ «отправлено»: true - ещё не отправляли, можно слать. */
export async function claimOutbox(db: TgDb, userId: string, key: string): Promise<boolean> {
  const { error } = await db
    .from("telegram_outbox")
    .insert({ user_id: userId, key: key.slice(0, 200) });
  if (!error) return true;
  return false;
}

export async function releaseOutbox(db: TgDb, userId: string, key: string): Promise<void> {
  await db.from("telegram_outbox").delete().eq("user_id", userId).eq("key", key.slice(0, 200));
}
