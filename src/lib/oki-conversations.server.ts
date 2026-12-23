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
import {
  buildVideoChatPayload,
  isVideoChatTurns,
  parseVideoChatEntries,
  videoChatTitle,
  type VideoChatEntry,
} from "./video-chat-turns";
import { isMissingRelation } from "./reach-section";
import { withKeyLock } from "./user-lock";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisDeps } from "./account-analysis.server";
import { chatAnalysisAnswer, type ChatAnalysisLang } from "./chat-account-analysis";

const TABLE = "oki_conversations";

/** Все операции с диалогами одного человека идут по очереди: без гонки «Новый чат» + «Новый чат» (дубли диалогов). */
const lockKey = (userId: string) => "oki-conversations:" + userId;
const TITLE_MAX = 60;
export const RENAME_TITLE_MAX = 80;

export type OkiConversationKind = "oki" | "video";

export type OkiConversationItem = {
  id: string;
  title: string;
  active: boolean;
  updatedAt: number;
  kind?: OkiConversationKind;
  /** В диалоге ещё нет ни одного сообщения. */
  empty?: boolean;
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

/** Нормализация названия при ручном переименовании: схлопываем пробелы, режем до RENAME_TITLE_MAX. Пустое -> "". */
export function normalizeConversationTitle(raw: string): string {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > RENAME_TITLE_MAX ? text.slice(0, RENAME_TITLE_MAX).trimEnd() : text;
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

/** Видео и разборы живут только в своём диалоге, не в общем зеркале и не в Telegram. */
function withConversationTurns(text: StoredHelpTurn[], saved: unknown): StoredHelpTurn[] {
  const own = parseHelpTurns(saved).filter((turn) => turn.workshopDraftId || turn.analysisAccountId || turn.podlozhkaState);
  const ownIds = new Set(own.map((turn) => turn.id));
  return parseHelpTurns([
    ...text.filter((turn) => !turn.workshopDraftId && !turn.analysisAccountId && !turn.podlozhkaState && !ownIds.has(turn.id)),
    ...own,
  ]);
}

export type OkiAnalysisTurn = {
  conversationId: string;
  accountId: string;
  analyzedAt: string;
  id: string;
  lang: ChatAnalysisLang;
};

/**
 * Сохраняем один готовый разбор. Владелец и версия отчёта проверяются заново через
 * авторизованное чтение статуса. Никаких новых генераций, текста от клиента или fallback на активный чат.
 * Та же очередь, что при переключении чата, синхронизации текста, сохранении ролика и удалении.
 */
export function saveOkiAnalysisTurnFor(
  authDb: SupabaseClient,
  userId: string,
  deps: AnalysisDeps,
  input: OkiAnalysisTurn,
): Promise<{ ok: true; text: string } | { ok: false }> {
  return withKeyLock(lockKey(userId), async () => {
    try {
      const db = await adminDb();
      const { data: row, error } = await db.from(TABLE as never)
        .select("id,turns,title,updated_at").eq("user_id", userId).eq("id", input.conversationId).maybeSingle();
      if (error || !row) return { ok: false };
      const owner = row as Pick<ConvRow, "id" | "turns" | "title" | "updated_at">;
      const revision = owner.updated_at;
      const { chatAccountAnalysis } = await import("./account-analysis.server");
      const report = await chatAccountAnalysis(authDb, userId, deps, {
        action: "status", accountId: input.accountId, lang: input.lang,
      });
      if (report.state !== "ready" || report.accountId !== input.accountId || !report.analyzedAt ||
        report.analyzedAt !== input.analyzedAt) return { ok: false };
      const current = parseHelpTurns(owner.turns);
      const old = current.find((turn) => turn.id === input.id);
      const answer = chatAnalysisAnswer(report.summary, input.lang);
      if (old) {
        return old.analysisAccountId === input.accountId && old.answer?.kind === "text" && old.answer.text === answer.text
          ? { ok: true, text: answer.text } : { ok: false };
      }
      const user = (input.lang === "en" ? "Analyze " : "Разбери ") + (report.username ? "@" + report.username : "Instagram");
      const now = deps.now().getTime();
      const clickedAt = Number(input.id.split("-")[1]);
      const at = clickedAt <= now && clickedAt >= now - 20 * 60_000 ? clickedAt : now;
      const turns = upsertHelpTurn(current, {
        id: input.id, at, section: "chat", user, answer, analysisAccountId: input.accountId,
      });
      if (!turns.some((turn) => turn.id === input.id)) return { ok: false };
      // Вторая защита от устаревшей записи, если одновременно живы старый и новый процессы сайта.
      const { data: saved, error: writeError } = await db.from(TABLE as never)
        .update({ turns, title: owner.title || conversationTitle(turns), updated_at: new Date(now).toISOString() } as never)
        .eq("user_id", userId).eq("id", input.conversationId).eq("updated_at", revision).select("id").maybeSingle();
      return !writeError && saved ? { ok: true, text: answer.text } : { ok: false };
    } catch {
      return { ok: false };
    }
  });
}

export type OkiWorkshopTurn = {
  /** Нет id - создаём новый чат в «Мои чаты» (поток «Видео с подложкой» из нового чата). */
  conversationId?: string | null | undefined;
  /** Заголовок для нового или безымянного чата, например «Видео с подложкой · тема». */
  title?: string | undefined;
  draftId: string;
  id: string;
  at: number;
  user: string;
};

/** Сохраняем заготовку только в явно указанном диалоге. Без записи в зеркало, ИИ и Telegram. */
export type OkiWorkshopTurnResult = { ok: boolean; conversationId: string | null; created: boolean };

export function saveOkiWorkshopTurnFor(userId: string, input: OkiWorkshopTurn): Promise<boolean> {
  return saveOkiWorkshopTurnWithChatFor(userId, input).then((r) => r.ok);
}

/** Сохраняем заготовку в явно указанном диалоге или в новом чате «Мои чаты». Без записи в зеркало, ИИ и Telegram. */
export function saveOkiWorkshopTurnWithChatFor(userId: string, input: OkiWorkshopTurn): Promise<OkiWorkshopTurnResult> {
  const fail: OkiWorkshopTurnResult = { ok: false, conversationId: input.conversationId ?? null, created: false };
  if (input.id.startsWith("analysis-")) return Promise.resolve(fail);
  return withKeyLock(lockKey(userId), async () => {
    try {
      const db = await adminDb();
      const { data: draft, error: draftError } = await db
        .from("workshop_drafts")
        .select("id")
        .eq("user_id", userId)
        .eq("id", input.draftId)
        .maybeSingle();
      if (draftError || !draft) return fail;
      const wantedTitle = (input.title ?? "").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
      const turn: StoredHelpTurn = {
        id: input.id,
        at: input.at,
        user: input.user,
        section: "chat",
        answer: { kind: "text", text: "Видео для ролика" },
        workshopDraftId: input.draftId,
      };
      if (!input.conversationId) {
        const turns = upsertHelpTurn([], turn);
        const { data: created, error: ins } = await db
          .from(TABLE as never)
          .insert({
            user_id: userId,
            title: wantedTitle || conversationTitle(turns),
            turns,
            is_default: false,
            is_active: false,
            updated_at: new Date().toISOString(),
          } as never)
          .select("id")
          .maybeSingle();
        const id = (created as { id?: string } | null)?.id;
        return !ins && id ? { ok: true, conversationId: id, created: true } : fail;
      }
      const { data: row, error } = await db
        .from(TABLE as never)
        .select("id,turns,title")
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .maybeSingle();
      if (error || !row) return fail;
      const owner = row as Pick<ConvRow, "id" | "turns" | "title">;
      const current = parseHelpTurns(owner.turns);
      const old = current.find((t) => t.id === input.id);
      if (old) return { ...fail, ok: old.workshopDraftId === input.draftId };
      const turns = upsertHelpTurn(current, turn);
      const { data: saved, error: writeError } = await db
        .from(TABLE as never)
        .update({ turns, title: owner.title || wantedTitle || conversationTitle(turns), updated_at: new Date().toISOString() } as never)
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .select("id")
        .maybeSingle();
      return !writeError && saved ? { ok: true, conversationId: owner.id, created: false } : fail;
    } catch {
      return fail;
    }
  });
}

/** Общий заголовок «Видео с подложкой» уточняем темой, свой заголовок пользователя не трогаем. */
function nextPodlozhkaTitle(current: string | null | undefined, wanted: string): string {
  const cur = (current ?? "").trim();
  if (!cur) return wanted;
  if (wanted && (cur === "Видео с подложкой" || cur === "Backing video") && wanted.startsWith(cur)) return wanted;
  return cur;
}

export type OkiPodlozhkaStateInput = {
  conversationId?: string | null | undefined;
  id: string;
  at: number;
  user: string;
  title?: string | undefined;
  answerText?: string | undefined;
  state: Record<string, unknown>;
};

/** Сохранить шаг чата «Видео с подложкой»: в открытом диалоге или в новом чате «Мои чаты». */
export function saveOkiPodlozhkaStateFor(userId: string, input: OkiPodlozhkaStateInput): Promise<OkiWorkshopTurnResult> {
  const fail: OkiWorkshopTurnResult = { ok: false, conversationId: input.conversationId ?? null, created: false };
  return withKeyLock(lockKey(userId), async () => {
    try {
      const db = await adminDb();
      const clean = parseHelpTurns([{
        id: input.id,
        at: input.at,
        user: input.user,
        section: "chat",
        ...(input.answerText ? { answer: { kind: "text", text: input.answerText } } : {}),
        podlozhkaState: input.state,
      }])[0];
      if (!clean?.podlozhkaState) return fail;
      const wantedTitle = (input.title ?? "").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
      const now = new Date().toISOString();
      if (!input.conversationId) {
        const turns = [clean];
        const { data: created, error: ins } = await db
          .from(TABLE as never)
          .insert({ user_id: userId, title: wantedTitle || conversationTitle(turns), turns, is_default: false, is_active: false, updated_at: now } as never)
          .select("id")
          .maybeSingle();
        const id = (created as { id?: string } | null)?.id;
        return !ins && id ? { ok: true, conversationId: id, created: true } : fail;
      }
      const { data: row, error } = await db
        .from(TABLE as never)
        .select("id,turns,title")
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .maybeSingle();
      if (error || !row) return fail;
      const owner = row as Pick<ConvRow, "id" | "turns" | "title">;
      const current = parseHelpTurns(owner.turns);
      const prev = current.find((t) => t.id === clean.id);
      const merged: StoredHelpTurn = {
        ...clean,
        ...(prev?.workshopDraftId ? { workshopDraftId: prev.workshopDraftId } : {}),
        ...(!clean.answer && prev?.answer ? { answer: prev.answer } : {}),
      };
      const turns = upsertHelpTurn(current, merged);
      const { data: saved, error: writeError } = await db
        .from(TABLE as never)
        .update({ turns, title: nextPodlozhkaTitle(owner.title, wantedTitle) || conversationTitle(turns), updated_at: now } as never)
        .eq("user_id", userId)
        .eq("id", input.conversationId)
        .select("id")
        .maybeSingle();
      return !writeError && saved ? { ok: true, conversationId: owner.id, created: false } : fail;
    } catch {
      return fail;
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
      helpTurns: withConversationTurns(help, active?.turns),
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
  let okiRows = rows.filter((r) => !isVideoChatTurns(r.turns));
  if (!okiRows.some((r) => r.is_default)) {
    const turns = await readHelpTurns(db, userId);
    // Частичный уникальный индекс (один основной на пользователя): при гонке дубль отсекается, это не ошибка.
    const { error: ins } = await db.from(TABLE as never).insert({
      user_id: userId,
      title: conversationTitle(turns),
      turns,
      is_default: true,
      is_active: !okiRows.some((r) => r.is_active),
    } as never);
    if (ins && !/duplicate|unique/i.test(ins.message ?? "")) throw new Error(ins.message);
    rows = (await listRows(db, userId)) ?? [];
    okiRows = rows.filter((r) => !isVideoChatTurns(r.turns));
  }
  if (!okiRows.some((r) => r.is_active)) {
    const fallback = okiRows.find((r) => r.is_default) ?? okiRows[0];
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
  const active = rows.find((r) => r.is_active && !isVideoChatTurns(r.turns)) ?? null;
  return {
    available: true,
    activeId: active?.id ?? null,
    items: rows.map((r) => {
      const isVideo = isVideoChatTurns(r.turns);
      return {
        id: r.id,
        title: (r.title ?? "").trim(),
        active: !isVideo && r.is_active,
        updatedAt: Date.parse(r.updated_at) || 0,
        ...(isVideo ? { kind: "video" as const } : {}),
        // Ещё не начатый чат (без сообщений): в «Мои чаты» его не показываем, данные не трогаем.
        ...(!isVideo && parseHelpTurns(r.turns).length === 0 ? { empty: true } : {}),
      };
    }),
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
  const turns = withConversationTurns(await readHelpTurns(db, userId), active.turns);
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
    if (isVideoChatTurns(target.turns)) return { ...toList(rows), opened: true };
    if (target.is_active) return { ...toList(rows), opened: true };
    await stashActive(db, userId, rows);
    await writeHelpTurns(db, userId, withConversationTurns(parseHelpTurns(target.turns), null));
    await setActive(db, userId, id);
    return { ...toList(await listRows(db, userId)), opened: true };
  } catch (e) {
    console.error("oki conversation open failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [], opened: false };
  }
}

/**
 * Переименовать свой диалог. Строка ищется и обновляется только по id И user_id.
 * Пустое название отклоняется; updated_at не трогаем, чтобы чат не прыгал по списку.
 */
export function renameOkiConversationFor(
  userId: string,
  id: string,
  rawTitle: string,
): Promise<OkiConversationsList & { renamed: boolean }> {
  return withKeyLock(lockKey(userId), () => renameOkiConversationNow(userId, id, rawTitle));
}

async function renameOkiConversationNow(
  userId: string,
  id: string,
  rawTitle: string,
): Promise<OkiConversationsList & { renamed: boolean }> {
  try {
    const db = await adminDb();
    const rows = await ensureRows(db, userId);
    if (rows === null) return { ...toList(null), renamed: false };
    const title = normalizeConversationTitle(rawTitle);
    if (!title) return { ...toList(rows), renamed: false };
    const target = rows.find((r) => r.id === id);
    if (!target) return { ...toList(rows), renamed: false };
    const { error } = await db
      .from(TABLE as never)
      .update({ title } as never)
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ...toList(await listRows(db, userId)), renamed: true };
  } catch (e) {
    console.error("oki conversation rename failed", e instanceof Error ? e.message : "error");
    return { available: false, activeId: null, items: [], renamed: false };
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
    if (isVideoChatTurns(target.turns)) {
      return { ...toList(await listRows(db, userId)), deleted: true };
    }
    const rest = rows.filter((r) => r.id !== id && !isVideoChatTurns(r.turns));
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
      await writeHelpTurns(db, userId, withConversationTurns(parseHelpTurns(next.turns), null));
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
    const active = rows.find((r) => r.is_active && !isVideoChatTurns(r.turns));
    if (!active) return;
    const owner = rows.find(
      (r) => !r.is_active && !isVideoChatTurns(r.turns) && parseHelpTurns(r.turns).some((t) => t.id === turn.id),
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
    const turns = withConversationTurns(help, active.turns);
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

export type SaveVideoStudioConversationResult = {
  ok: boolean;
  id: string | null;
  title: string;
};

export type LoadVideoStudioConversationResult = {
  ok: boolean;
  id: string;
  title: string;
  entries: VideoChatEntry[];
};

/**
 * Сохранить или обновить чат «Видео с нейросетями» в общем списке чатов (oki_conversations).
 * Не трогает is_active / is_default и onboarding_chats.help_turns, чтобы не мешать OKI-чатам.
 */
export function saveVideoStudioConversationFor(
  userId: string,
  input: { id?: string | null; entries: readonly VideoChatEntry[]; title?: string },
): Promise<SaveVideoStudioConversationResult> {
  return withKeyLock(lockKey(userId), async () => {
    const entries = parseVideoChatEntries(input.entries);
    if (entries.length === 0) return { ok: false, id: input.id ?? null, title: "" };
    const payload = buildVideoChatPayload(entries);
    const computedTitle = (input.title ?? "").trim().slice(0, TITLE_MAX) || videoChatTitle(entries);
    const now = new Date().toISOString();
    try {
      const db = await adminDb();
      if (input.id) {
        const { data: row, error } = await db
          .from(TABLE as never)
          .select("id, title, turns")
          .eq("user_id", userId)
          .eq("id", input.id)
          .maybeSingle();
        if (error) {
          if (missing(error)) return { ok: false, id: null, title: "" };
          throw new Error(error.message);
        }
        const existing = row as Pick<ConvRow, "id" | "title" | "turns"> | null;
        if (existing && isVideoChatTurns(existing.turns)) {
          const nextTitle = (existing.title ?? "").trim() || computedTitle;
          const { error: upd } = await db
            .from(TABLE as never)
            .update({ turns: payload, title: nextTitle, updated_at: now } as never)
            .eq("id", existing.id)
            .eq("user_id", userId);
          if (upd) throw new Error(upd.message);
          return { ok: true, id: existing.id, title: nextTitle };
        }
      }
      const { data: created, error: ins } = await db
        .from(TABLE as never)
        .insert({
          user_id: userId,
          title: computedTitle,
          turns: payload,
          is_default: false,
          is_active: false,
          updated_at: now,
        } as never)
        .select("id, title")
        .maybeSingle();
      if (ins) {
        if (missing(ins)) return { ok: false, id: null, title: "" };
        throw new Error(ins.message);
      }
      const row = created as { id?: string; title?: string } | null;
      return row?.id
        ? { ok: true, id: row.id, title: (row.title ?? computedTitle).trim() }
        : { ok: false, id: null, title: "" };
    } catch (e) {
      console.error("video studio conversation save failed", e instanceof Error ? e.message : "error");
      return { ok: false, id: input.id ?? null, title: "" };
    }
  });
}

/** Загрузить сохранённый чат «Видео с нейросетями» по id (только свой). */
export function loadVideoStudioConversationFor(
  userId: string,
  id: string,
): Promise<LoadVideoStudioConversationResult> {
  return withKeyLock(lockKey(userId), async () => {
    try {
      const db = await adminDb();
      const { data: row, error } = await db
        .from(TABLE as never)
        .select("id, title, turns")
        .eq("user_id", userId)
        .eq("id", id)
        .maybeSingle();
      if (error) {
        if (missing(error)) return { ok: false, id, title: "", entries: [] };
        throw new Error(error.message);
      }
      const found = row as Pick<ConvRow, "id" | "title" | "turns"> | null;
      if (!found || !isVideoChatTurns(found.turns)) {
        return { ok: false, id, title: "", entries: [] };
      }
      return {
        ok: true,
        id: found.id,
        title: (found.title ?? "").trim(),
        entries: parseVideoChatEntries(found.turns),
      };
    } catch (e) {
      console.error("video studio conversation load failed", e instanceof Error ? e.message : "error");
      return { ok: false, id, title: "", entries: [] };
    }
  });
}
