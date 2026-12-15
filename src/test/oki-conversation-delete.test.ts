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
      rows.filter(hit).forEach((r) => Object.assign(r, this.payload));
      const found = rows.filter(hit);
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
