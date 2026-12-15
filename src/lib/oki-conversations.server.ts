/**
 * Несколько чатов OKI: список диалогов, новый диалог, переключение (таблица oki_conversations, миграция 0082).
 *
 * Активный диалог (is_active) хранит свои ходы и в turns, и в onboarding_chats.help_turns:
 * старый путь сохранения (saveHelpTurnFor) пишет в help_turns как раньше, а после записи
 * syncActiveConversation переносит help_turns в активный диалог. При переключении ходы
 * активного диалога сохраняются в его turns, а help_turns заполняется ходами выбранного.
 *
 * Пока миграция 0082 не применена, всё работает как раньше: один чат, available=false.
 */
import { parseHelpTurns, upsertHelpTurn, type StoredHelpTurn } from "./chat-help-turns";
import { isMissingRelation } from "./reach-section";
import { withKeyLock } from "./user-lock";

const TABLE = "oki_conversations";

/** Все операции с диалогами одного человека идут по очереди: без гонки «Новый чат» + «Новый чат» (дубли диалогов). */
const lockKey = (userId: string) => "oki-conversations:" + userId;
const TITLE_MAX = 60;

export type OkiConversationItem = {
  id: string;
  title: string;
  active: boolean;
  updatedAt: number;
};

export type OkiConversationsList = {
  available: boolean;
  activeId: string | null;
  items: OkiConversationItem[];
};

type ConvRow = {
  id: string;
  title: string | null;
  turns: unknown;
  is_default: boolean;
  is_active: boolean;
  updated_at: string;
};

type Db = Awaited<ReturnType<typeof adminDb>>;

let adminImport: Promise<typeof import("@/integrations/supabase/client.server")> | null = null;

async function adminDb() {
  adminImport ??= import("@/integrations/supabase/client.server");
  const { supabaseAdmin } = await adminImport;
  return supabaseAdmin;
}

function missing(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return isMissingRelation(error) || /oki_conversations/i.test(error?.message ?? "");
}

export function conversationTitle(turns: readonly StoredHelpTurn[]): string {
  const first = turns.find((t) => t.user.trim());
  if (!first) return "";
  const text = first.user.replace(/\s+/g, " ").trim();
  return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX - 1).trimEnd()}…` : text;
}

async function readHelpTurns(db: Db, userId: string): Promise<StoredHelpTurn[]> {
  const { data, error } = await db
    .from("onboarding_chats" as never)
    .select("help_turns")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return parseHelpTurns((data as { help_turns?: unknown } | null)?.help_turns);
}

async function writeHelpTurns(db: Db, userId: string, turns: readonly StoredHelpTurn[]): Promise<void> {
  const { data: row, error } = await db
    .from("onboarding_chats" as never)
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (row) {
    const { error: upd } = await db
      .from("onboarding_chats" as never)
      .update({ help_turns: turns } as never)
      .eq("user_id", userId);
    if (upd) throw new Error(upd.message);
  } else {
    const { error: ins } = await db
      .from("onboarding_chats" as never)
      .upsert({ user_id: userId, help_turns: turns } as never, { onConflict: "user_id" });
    if (ins) throw new Error(ins.message);
  }
}

async function listRows(db: Db, userId: string): Promise<ConvRow[] | null> {
  const { data, error } = await db
    .from(TABLE as never)
    .select("id, title, turns, is_default, is_active, updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });
  if (error) {
    if (missing(error)) return null;
    throw new Error(error.message);
  }
  return (data ?? []) as unknown as ConvRow[];
}

/** Рабочее зеркало не хранит ссылки на видео: они принадлежат строго своему диалогу. */
function withWorkshopTurns(text: StoredHelpTurn[], saved: unknown): StoredHelpTurn[] {
  return parseHelpTurns([
    ...text.filter((turn) => !turn.workshopDraftId),
    ...parseHelpTurns(saved).filter((turn) => turn.workshopDraftId),
  ]);
}

export type OkiWorkshopTurn = {
  conversationId: string;
  draftId: string;
  id: string;
  at: number;
  user: string;
};

/** Сохраняем заготовку только в явно указанном диалоге. Без записи в зеркало, ИИ и Telegram. */
export function saveOkiWorkshopTurnFor(userId: string, input: OkiWorkshopTurn): Promise<boolean> {
  return withKeyLock(lockKey(userId), async () => {
    try {
      const db = await adminDb();
      const { data: row, error } = await db
        .from(TABLE as never)
        .select("id,turns,title")
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .maybeSingle();
      if (error || !row) return false;
      const owner = row as Pick<ConvRow, "id" | "turns" | "title">;
      const { data: draft, error: draftError } = await db
        .from("workshop_drafts")
        .select("id")
        .eq("user_id", userId)
        .eq("id", input.draftId)
        .maybeSingle();
      if (draftError || !draft) return false;
      const current = parseHelpTurns(owner.turns);
      const old = current.find((turn) => turn.id === input.id);
      if (old) return old.workshopDraftId === input.draftId;
      const turns = upsertHelpTurn(current, {
        id: input.id,
        at: input.at,
        user: input.user,
        section: "chat",
        answer: { kind: "text", text: "Видео для ролика" },
        workshopDraftId: input.draftId,
      });
      const { data: saved, error: writeError } = await db
        .from(TABLE as never)
        .update({ turns, title: owner.title || conversationTitle(turns), updated_at: new Date().toISOString() } as never)
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .select("id")
        .maybeSingle();
      return !writeError && Boolean(saved);
    } catch {
      return false;
    }
  });
}

/** При явном id никакого перехода к активному или к старому общему чату. */
export function loadOkiHistoryFor(userId: string, conversationId?: string): Promise<{ conversationId: string | null; helpTurns: StoredHelpTurn[] }> {
  return withKeyLock(lockKey(userId), async () => {
    const db = await adminDb();
    if (conversationId) {
      const { data, error } = await db
        .from(TABLE as never)
        .select("id,turns,is_active")
        .eq("user_id", userId)
        .eq("id", conversationId)
        .maybeSingle();
      if (error || !data) return { conversationId, helpTurns: [] };
      const row = data as Pick<ConvRow, "id" | "turns" | "is_active">;
      return { conversationId: row.id, helpTurns: parseHelpTurns(row.turns) };
    }
    const rows = await ensureRows(db, userId);
    const active = rows?.find((row) => row.is_active);
    const help = await readHelpTurns(db, userId);
    return {
      conversationId: active?.id ?? null,
      helpTurns: withWorkshopTurns(help, active?.turns),
    };
  });
}

/**
 * Диалоги пользователя. Если их ещё нет - создаём основной и кладём в него прежнюю переписку
 * (onboarding_chats.help_turns), он же активный. Если активного нет - активным становится основной.
 */
async function ensureRows(db: Db, userId: string): Promise<ConvRow[] | null> {
  let rows = await listRows(db, userId);
  if (rows === null) return null;
  if (!rows.some((r) => r.is_default)) {
    const turns = await readHelpTurns(db, userId);
    // Частичный уникальный индекс (один основной на пользователя): при гонке дубль отсекается, это не ошибка.
    const { error: ins } = await db.from(TABLE as never).insert({
      user_id: userId,
      title: conversationTitle(turns),
      turns,
      is_default: true,
      is_active: !rows.some((r) => r.is_active),
    } as never);
    if (ins && !/duplicate|unique/i.test(ins.message ?? "")) throw new Error(ins.message);
    rows = (await listRows(db, userId)) ?? [];
  }
  if (!rows.some((r) => r.is_active)) {
    const fallback = rows.find((r) => r.is_default) ?? rows[0];
    if (fallback) {
      await db
        .from(TABLE as never)
        .update({ is_active: true } as never)
        .eq("id", fallback.id)
        .eq("user_id", userId);
      rows = (await listRows(db, userId)) ?? [];
    }
  }
  return rows;
}

function toList(rows: ConvRow[] | null): OkiConversationsList {
  if (rows === null) return { available: false, activeId: null, items: [] };
  const active = rows.find((r) => r.is_active) ?? null;
  return {
    available: true,
    activeId: active?.id ?? null,
    items: rows.map((r) => ({
      id: r.id,
      title: (r.title ?? "").trim(),
      active: r.is_active,
      updatedAt: Date.parse(r.updated_at) || 0,
    })),
  };
}

export function listOkiConversationsFor(userId: string): Promise<OkiConversationsList> {
  return withKeyLock(lockKey(userId), () => listOkiConversationsNow(userId));
}

async function listOkiConversationsNow(userId: string): Promise<OkiConversationsList> {
  try {
    const db = await adminDb();
    return toList(await ensureRows(db, userId));
  } catch (e) {
    console.error("oki conversations list failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [] };
  }
}

/** Сохранить help_turns в активный диалог (перед переключением или новым диалогом). */
async function stashActive(db: Db, userId: string, rows: ConvRow[]): Promise<void> {
  const active = rows.find((r) => r.is_active);
  if (!active) return;
  const turns = withWorkshopTurns(await readHelpTurns(db, userId), active.turns);
  const title = (active.title ?? "").trim() || conversationTitle(turns);
  const { error } = await db
    .from(TABLE as never)
    .update({ turns, title } as never)
    .eq("id", active.id)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}

async function setActive(db: Db, userId: string, id: string): Promise<void> {
  const { error: off } = await db
    .from(TABLE as never)
    .update({ is_active: false } as never)
    .eq("user_id", userId)
    .eq("is_active", true);
  if (off) throw new Error(off.message);
  const { error: on } = await db
    .from(TABLE as never)
    // Открытие не считается новой активностью: позиция диалога в списке остаётся прежней.
    .update({ is_active: true } as never)
    .eq("user_id", userId)
    .eq("id", id);
  if (on) throw new Error(on.message);
}

/** «Новый чат»: новый пустой диалог становится активным. Пустой активный диалог не плодим. */
export function createOkiConversationFor(
  userId: string,
): Promise<OkiConversationsList & { created: boolean }> {
  return withKeyLock(lockKey(userId), () => createOkiConversationNow(userId));
}

async function createOkiConversationNow(
  userId: string,
): Promise<OkiConversationsList & { created: boolean }> {
  try {
    const db = await adminDb();
    const rows = await ensureRows(db, userId);
    if (rows === null) return { ...toList(null), created: false };
    const current = await readHelpTurns(db, userId);
    const active = rows.find((r) => r.is_active);
    if (active && current.length === 0 && parseHelpTurns(active.turns).length === 0) {
      return { ...toList(rows), created: false };
    }
    await stashActive(db, userId, rows);
    const { error: off } = await db
      .from(TABLE as never)
      .update({ is_active: false } as never)
      .eq("user_id", userId)
      .eq("is_active", true);
    if (off) throw new Error(off.message);
    const { data, error } = await db
      .from(TABLE as never)
      .insert({ user_id: userId, title: "", turns: [], is_default: false, is_active: true } as never)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    void data;
    await writeHelpTurns(db, userId, []);
    return { ...toList(await listRows(db, userId)), created: true };
  } catch (e) {
    console.error("oki conversation create failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [], created: false };
  }
}

/** Открыть диалог из списка: его история встаёт в ленту, история прежнего сохраняется. */
export function openOkiConversationFor(
  userId: string,
  id: string,
): Promise<OkiConversationsList & { opened: boolean }> {
  return withKeyLock(lockKey(userId), () => openOkiConversationNow(userId, id));
}

async function openOkiConversationNow(
  userId: string,
  id: string,
): Promise<OkiConversationsList & { opened: boolean }> {
  try {
    const db = await adminDb();
    const rows = await ensureRows(db, userId);
    if (rows === null) return { ...toList(null), opened: false };
    const target = rows.find((r) => r.id === id);
    if (!target) return { ...toList(rows), opened: false };
    if (target.is_active) return { ...toList(rows), opened: true };
    await stashActive(db, userId, rows);
    await writeHelpTurns(db, userId, withWorkshopTurns(parseHelpTurns(target.turns), null));
    await setActive(db, userId, id);
    return { ...toList(await listRows(db, userId)), opened: true };
  } catch (e) {
    console.error("oki conversation open failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [], opened: false };
  }
}

/**
 * Удалить диалог (1.479). Только свой: строка ищется и удаляется по id И user_id.
 * - Удалили основной (is_default) - основным становится активный или самый свежий из оставшихся,
 *   иначе ensureRows создал бы новый основной из help_turns и переписка задвоилась бы.
 * - Удалили активный - активным становится самый свежий из оставшихся, его ходы встают в help_turns.
 * - Удалили последний - help_turns очищается, при следующем запросе появится пустой основной диалог.
 */
export function deleteOkiConversationFor(
  userId: string,
  id: string,
): Promise<OkiConversationsList & { deleted: boolean }> {
  return withKeyLock(lockKey(userId), () => deleteOkiConversationNow(userId, id));
}

async function deleteOkiConversationNow(
  userId: string,
  id: string,
): Promise<OkiConversationsList & { deleted: boolean }> {
  try {
    const db = await adminDb();
    const rows = await ensureRows(db, userId);
    if (rows === null) return { ...toList(null), deleted: false };
    const target = rows.find((r) => r.id === id);
    if (!target) return { ...toList(rows), deleted: false };
    const { error } = await db.from(TABLE as never).delete().eq("id", id).eq("user_id", userId);
    if (error) throw new Error(error.message);
    const rest = rows.filter((r) => r.id !== id);
    if (rest.length === 0) {
      await writeHelpTurns(db, userId, []);
      return { ...toList(await ensureRows(db, userId)), deleted: true };
    }
    const next = target.is_active ? rest[0]! : (rest.find((r) => r.is_active) ?? rest[0]!);
    if (target.is_default) {
      const { error: def } = await db
        .from(TABLE as never)
        .update({ is_default: true } as never)
        .eq("id", next.id)
        .eq("user_id", userId);
      if (def) throw new Error(def.message);
    }
    if (target.is_active) {
      await writeHelpTurns(db, userId, withWorkshopTurns(parseHelpTurns(next.turns), null));
      await setActive(db, userId, next.id);
    }
    return { ...toList(await listRows(db, userId)), deleted: true };
  } catch (e) {
    console.error("oki conversation delete failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [], deleted: false };
  }
}

/**
 * После сохранения хода старым путём: перенести help_turns в активный диалог.
 * Если ход (по id) принадлежит другому диалогу - это опоздавший ответ после переключения:
 * обновляем его там и убираем из help_turns, чтобы он не попал в новый диалог.
 */
export function syncActiveConversation(userId: string, turn: StoredHelpTurn): Promise<void> {
  return withKeyLock(lockKey(userId), () => syncActiveConversationNow(userId, turn));
}

async function syncActiveConversationNow(userId: string, turn: StoredHelpTurn): Promise<void> {
  try {
    const db = await adminDb();
    const rows = await ensureRows(db, userId);
    if (rows === null) return;
    const active = rows.find((r) => r.is_active);
    if (!active) return;
    const owner = rows.find(
      (r) => !r.is_active && parseHelpTurns(r.turns).some((t) => t.id === turn.id),
    );
    let help = await readHelpTurns(db, userId);
    if (owner) {
      const updated = upsertHelpTurn(parseHelpTurns(owner.turns), turn);
      await db
        .from(TABLE as never)
        .update({ turns: updated } as never)
        .eq("id", owner.id)
        .eq("user_id", userId);
      const cleaned = help.filter((t) => t.id !== turn.id);
      if (cleaned.length !== help.length) {
        await writeHelpTurns(db, userId, cleaned);
        help = cleaned;
      }
    }
    const turns = withWorkshopTurns(help, active.turns);
    const title = (active.title ?? "").trim() || conversationTitle(turns);
    const { error } = await db
      .from(TABLE as never)
      .update({
        turns,
        title,
        ...(owner ? {} : { updated_at: new Date().toISOString() }),
      } as never)
      .eq("id", active.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("oki conversation sync failed", e instanceof Error ? e.message : "error");
  }
}
