/** 1.479: удаление диалога OKI - только своего; активный и основной переходят к оставшимся. */
import { beforeAll, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = { onboarding_chats: [], oki_conversations: [], workshop_drafts: [] };
let seq = 0;

class Q {
  private filters: [string, unknown][] = [];
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private payload: Row = {};
  private single = false;
  constructor(private table: string) {}
  select() {
    return this;
  }
  insert(p: Row) {
    this.op = "insert";
    this.payload = p;
    return this;
  }
  update(p: Row) {
    this.op = "update";
    this.payload = p;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  upsert(p: Row) {
    this.op = "upsert";
    this.payload = p;
    return this;
  }
  eq(k: string, v: unknown) {
    this.filters.push([k, v]);
    return this;
  }
  order() {
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }
  then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) {
    return new Promise((resolve) => setTimeout(resolve, 0)).then(() => this.run()).then(ok, bad);
  }
  private run() {
    const rows = tables[this.table]!;
    const hit = (r: Row) => this.filters.every(([k, v]) => r[k] === v);
    if (this.op === "insert") {
      const row: Row = { id: "c" + ++seq, updated_at: new Date(1e12 + seq).toISOString(), ...this.payload };
      if (this.table === "oki_conversations" && row["is_default"] && rows.some((r) => r["user_id"] === row["user_id"] && r["is_default"]))
        return { data: null, error: { message: "duplicate key value violates unique constraint" } };
      rows.push(row);
      return { data: this.single ? row : [row], error: null };
    }
    if (this.op === "update") {
      // SQL UPDATE RETURNING возвращает строки, совпавшие с WHERE до изменения версии.
      const found = rows.filter(hit);
      found.forEach((r) => Object.assign(r, this.payload));
      return { data: this.single ? (found[0] ?? null) : found, error: null };
    }
    if (this.op === "delete") {
      const gone = rows.filter(hit);
      tables[this.table] = rows.filter((r) => !hit(r));
      return { data: gone, error: null };
    }
    if (this.op === "upsert") {
      const cur = rows.find((r) => r["user_id"] === this.payload["user_id"]);
      if (cur) Object.assign(cur, this.payload);
      else rows.push({ ...this.payload });
      return { data: null, error: null };
    }
    const found = rows.filter(hit).sort((a, b) => String(b["updated_at"] ?? "").localeCompare(String(a["updated_at"] ?? "")));
    return { data: this.single ? (found[0] ?? null) : found, error: null };
  }
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => new Q(t) },
}));

import {
  createOkiConversationFor,
  deleteOkiConversationFor,
  listOkiConversationsFor,
  loadOkiHistoryFor,
  openOkiConversationFor,
  saveOkiWorkshopTurnFor,
  saveOkiWorkshopTurnWithChatFor,
  listOkiConversationsFor as listChatsForPodlozhka,
  saveOkiAnalysisTurnFor,
  syncActiveConversation,
} from "@/lib/oki-conversations.server";

beforeAll(async () => {
  await import("@/integrations/supabase/client.server");
});

const turn = (id: string, at: number) => ({ id, at, user: "вопрос " + id, answer: { kind: "text", text: "ответ" } });
const help = (u: string) => (tables["onboarding_chats"]!.find((r) => r["user_id"] === u)?.["help_turns"] ?? []) as { id: string }[];

async function setup(u: string) {
  tables["onboarding_chats"]!.push({ user_id: u, help_turns: [turn(u + "-old", 1000)] });
  const first = await listOkiConversationsFor(u);
  const oldId = first.items[0]!.id;
  await createOkiConversationFor(u);
  tables["onboarding_chats"]!.find((r) => r["user_id"] === u)!["help_turns"] = [turn(u + "-new", 2000)];
  const list = await listOkiConversationsFor(u);
  const newId = list.items.find((i) => i.active)!.id;
  return { oldId, newId };
}

describe("удаление диалога OKI", () => {
  it("чужой диалог не удаляется", async () => {
    const a = await setup("ua");
    await setup("ub");
    const res = await deleteOkiConversationFor("ub", a.oldId);
    expect(res.deleted).toBe(false);
    expect((await listOkiConversationsFor("ua")).items).toHaveLength(2);
  });

  it("удалили неактивный основной - основным становится оставшийся, переписка не задваивается", async () => {
    const { oldId, newId } = await setup("uc");
    const res = await deleteOkiConversationFor("uc", oldId);
    expect(res.deleted).toBe(true);
    expect(res.items.map((i) => i.id)).toEqual([newId]);
    const again = await listOkiConversationsFor("uc");
    expect(again.items).toHaveLength(1);
    expect(help("uc").map((t) => t.id)).toEqual(["uc-new"]);
  });

  it("удалили активный - активным становится другой, его ходы встают в ленту", async () => {
    const { oldId, newId } = await setup("ud");
    const res = await deleteOkiConversationFor("ud", newId);
    expect(res.deleted).toBe(true);
    expect(res.activeId).toBe(oldId);
    expect(help("ud").map((t) => t.id)).toEqual(["ud-old"]);
  });

  it("удалили последний - лента пустая, появляется пустой основной диалог", async () => {
    const { oldId, newId } = await setup("ue");
    await deleteOkiConversationFor("ue", newId);
    const res = await deleteOkiConversationFor("ue", oldId);
    expect(res.deleted).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(help("ue")).toEqual([]);
    void openOkiConversationFor;
  });
});

describe("ролик в истории конкретного диалога", () => {
  const draftId = "2eb2b0d1-1b62-4f96-81b7-33337bc706ee";
  const media = (conversationId: string) => ({
    conversationId, draftId, id: "media-1", at: 3000, user: "Тестовое видео",
  });
  const putDraft = (userId: string, id = draftId) => tables["workshop_drafts"]!.push({ user_id: userId, id });
  const pointers = (turns: unknown[]) => turns.filter(t => (t as { workshopDraftId?: string }).workshopDraftId);
  const ownVideo = expect.objectContaining({ id: "media-1", workshopDraftId: draftId });

  it("сохраняет только указатель и не теряет его при следующем сообщении, смене и возврате", async () => {
    const { oldId, newId } = await setup("video-owner");
    putDraft("video-owner");
    const payload = media(newId);
    expect(await saveOkiWorkshopTurnFor("video-owner", payload)).toBe(true);
    expect(await saveOkiWorkshopTurnFor("video-owner", payload)).toBe(true);
    expect(pointers((await loadOkiHistoryFor("video-owner", newId)).helpTurns)).toEqual([ownVideo]);
    expect(pointers(help("video-owner"))).toEqual([]);

    const next = turn("next", 4000) as import("@/lib/chat-help-turns").StoredHelpTurn;
    tables["onboarding_chats"]!.find(r => r["user_id"] === "video-owner")!["help_turns"] = [next];
    await syncActiveConversation("video-owner", next);
    const reloaded = await loadOkiHistoryFor("video-owner");
    expect(pointers(reloaded.helpTurns)).toEqual([ownVideo]);
    expect(JSON.stringify(reloaded)).not.toMatch(/https?:|storage/);
    await openOkiConversationFor("video-owner", oldId);
    expect(pointers((await loadOkiHistoryFor("video-owner")).helpTurns)).toEqual([]);
    expect(pointers((await loadOkiHistoryFor("video-owner", newId)).helpTurns)).toEqual([ownVideo]);
    await openOkiConversationFor("video-owner", newId);
    expect(pointers(help("video-owner"))).toEqual([]);
    expect(pointers((await loadOkiHistoryFor("video-owner")).helpTurns)).toEqual([ownVideo]);
  });

  it("не записывает чужую заготовку или в чужой диалог", async () => {
    const caller = await setup("caller");
    const other = await setup("other");
    const otherDraft = "8bebed7d-be9d-4c12-abff-267d8e3370be";
    putDraft("other", otherDraft);
    expect(await saveOkiWorkshopTurnFor("caller", { ...media(caller.newId), draftId: otherDraft })).toBe(false);
    expect(await saveOkiWorkshopTurnFor("other", { ...media(caller.newId), draftId: otherDraft })).toBe(false);
    expect((await loadOkiHistoryFor("caller", other.newId)).helpTurns).toEqual([]);
  });

  it("поздняя запись остаётся в исходном диалоге, после его удаления нет подмены активным", async () => {
    const { oldId, newId } = await setup("changing");
    const draftId = "fd223eff-8555-4433-9aed-16f025c4a2ed";
    putDraft("changing", draftId);
    const payload = { ...media(newId), draftId };
    await openOkiConversationFor("changing", oldId);
    expect(await saveOkiWorkshopTurnFor("changing", payload)).toBe(true);
    expect(pointers((await loadOkiHistoryFor("changing")).helpTurns)).toEqual([]);
    expect(pointers((await loadOkiHistoryFor("changing", newId)).helpTurns)).toHaveLength(1);
    expect((await deleteOkiConversationFor("changing", newId)).deleted).toBe(true);
    expect(await saveOkiWorkshopTurnFor("changing", payload)).toBe(false);
    expect((await loadOkiHistoryFor("changing", newId)).helpTurns).toEqual([]);
    expect((await loadOkiHistoryFor("changing", oldId)).helpTurns.length).toBeGreaterThan(0);
  });
});

describe("чат «Видео с подложкой» в «Мои чаты»", () => {
  const draftId = "5f0c6a3e-2b7d-4a51-9a0e-6b1f0c2d9e11";
  it("без открытого чата создаёт чат с заголовком и ролик открывается из списка", async () => {
    await setup("podl");
    tables["workshop_drafts"]!.push({ user_id: "podl", id: draftId });
    const res = await saveOkiWorkshopTurnWithChatFor("podl", {
      conversationId: null, draftId, id: "overlay-funnel-1-5f0c6a3e", at: 5000,
      user: "Видео с подложкой · юбилей компании", title: "Видео с подложкой · юбилей компании",
    });
    expect(res.ok).toBe(true);
    expect(res.created).toBe(true);
    const list = await listChatsForPodlozhka("podl");
    expect(list.items.find((i) => i.id === res.conversationId)?.title).toBe("Видео с подложкой · юбилей компании");
    const history = await loadOkiHistoryFor("podl", res.conversationId!);
    expect(history.helpTurns).toEqual([expect.objectContaining({ workshopDraftId: draftId })]);
  });
  it("в открытом чате привязывает ролик к нему, без дубля", async () => {
    const { newId } = await setup("podl2");
    tables["workshop_drafts"]!.push({ user_id: "podl2", id: draftId });
    const before = (await listChatsForPodlozhka("podl2")).items.length;
    const res = await saveOkiWorkshopTurnWithChatFor("podl2", {
      conversationId: newId, draftId, id: "media-2", at: 6000, user: "Видео с подложкой", title: "Видео с подложкой",
    });
    expect(res).toEqual({ ok: true, conversationId: newId, created: false });
    expect((await listChatsForPodlozhka("podl2")).items.length).toBe(before);
  });
});

describe("разбор в истории выбранного диалога", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const analyzedAt = new Date(now.getTime() - 3_600_000).toISOString();
  function analysisFixture(userId: string) {
    const db = { from: (name: string) => new Q(name) };
    const callModel = vi.fn();
    const deps = {
      now: () => now,
      access: async () => "ok",
      callModel,
    } as unknown as import("@/lib/account-analysis.server").AnalysisDeps;
    tables["profiles"] = [];
    tables["social_accounts"] = [
      { user_id: userId, platform: "instagram", zernio_account_id: "A", username: "first" },
      { user_id: userId, platform: "instagram", zernio_account_id: "B", username: "chosen" },
      { user_id: "foreign", platform: "instagram", zernio_account_id: "C", username: "other" },
    ];
    tables["account_analyses"] = [
      { user_id: "foreign", account_key: "instagram:B", status: "completed", brand_profile: "PRIVATE", analyzed_at: analyzedAt },
      { user_id: userId, account_key: "instagram:A", status: "completed", brand_profile: "OTHER", analyzed_at: analyzedAt },
      { user_id: userId, account_key: "instagram:B", status: "completed", brand_profile: "3. Что заходит\nНовый кадр [вредная ссылка](cabinet:studio)",
        analyzed_at: analyzedAt, stats: { reels: 7 } },
    ];
    const run = (conversationId: string, accountId = "B", version = analyzedAt) =>
      saveOkiAnalysisTurnFor(db as never, userId, deps, {
        conversationId, id: "analysis-" + now.getTime() + "-abc123", analyzedAt: version, lang: "ru", accountId,
      });
    const read = async (id?: string) =>
      (await loadOkiHistoryFor(userId, id)).helpTurns.filter(t => t.analysisAccountId);
    return { run, read, deps, callModel };
  }

  it("два запроса дают один проверенный снимок; F5, следующий вопрос и возврат не теряют и не переносят его", async () => {
    const uid = "qa-history";
    const { oldId, newId } = await setup(uid);
    const f = analysisFixture(uid);
    const [a, b] = await Promise.all([f.run(newId), f.run(newId)]);
    expect(a).toMatchObject({ ok: true, text: expect.stringContaining("Разбор @chosen") });
    expect(b).toEqual(a);
    expect(await f.read()).toEqual([expect.objectContaining({
      analysisAccountId: "B", user: "Разбери @chosen",
      answer: { kind: "text", cta: "product_reel", text: expect.stringContaining("Новый кадр") },
    })]);
    expect(JSON.stringify(await f.read())).not.toMatch(/PRIVATE|OTHER|cabinet:|вредная ссылка/);
    const next = turn("next", now.getTime() + 1) as import("@/lib/chat-help-turns").StoredHelpTurn;
    tables["onboarding_chats"]!.find(r => r["user_id"] === uid)!["help_turns"] = [next];
    await syncActiveConversation(uid, next);
    const snapshot = await f.read(newId);
    expect(snapshot).toHaveLength(1);
    await openOkiConversationFor(uid, oldId);
    expect(await f.read()).toEqual([]);
    await openOkiConversationFor(uid, newId);
    expect(await f.read()).toEqual(snapshot);
    expect(help(uid)).toEqual([next]);
    expect(f.callModel).not.toHaveBeenCalled();
  });

  it("отказывает чужому чату, Instagram, иной версии, неподходящему статусу и закрытой подписке", async () => {
    const { newId } = await setup("qa-reject");
    const foreign = await setup("qa-foreign");
    const f = analysisFixture("qa-reject");
    expect(await f.run(foreign.newId)).toEqual({ ok: false });
    expect(await f.run(newId, "C")).toEqual({ ok: false });
    expect(await f.run(newId, "B", now.toISOString())).toEqual({ ok: false });
    tables["account_analyses"]![2]!["status"] = "running";
    expect(await f.run(newId)).toEqual({ ok: false });
    tables["account_analyses"]![2]!["status"] = "completed";
    f.deps.access = async () => "subscription";
    expect(await f.run(newId)).toEqual({ ok: false });
    expect(await f.read()).toEqual([]);
    expect(f.callModel).not.toHaveBeenCalled();
  });

  it("новая версия ленты в другом процессе не перезаписывается устаревшей записью", async () => {
    const uid = "qa-revision";
    const { newId } = await setup(uid);
    const f = analysisFixture(uid);
    const row = tables["oki_conversations"]!.find(r => r["id"] === newId)!;
    const concurrent = [turn("other-process", now.getTime())];
    f.deps.access = async () => {
      Object.assign(row, { updated_at: now.toISOString(), turns: concurrent });
      return "ok";
    };
    expect(await f.run(newId)).toEqual({ ok: false });
    expect(row["turns"]).toEqual(concurrent);
  });

  it("одновременное переключение не меняет адресата, смена аккаунта не перезаписывает старый ход, удаление не заменяет цель", async () => {
    const uid = "qa-race";
    const { oldId, newId } = await setup(uid);
    const f = analysisFixture(uid);
    const [, res] = await Promise.all([openOkiConversationFor(uid, oldId), f.run(newId)]);
    expect(res.ok).toBe(true);
    expect(await f.read()).toEqual([]);
    expect(await f.run(newId, "A")).toEqual({ ok: false });
    expect(await f.read(newId)).toHaveLength(1);
    expect((await deleteOkiConversationFor(uid, newId)).deleted).toBe(true);
    expect(await f.run(newId)).toEqual({ ok: false });
    expect(await f.read()).toEqual([]);
    expect(f.callModel).not.toHaveBeenCalled();
  });
});
