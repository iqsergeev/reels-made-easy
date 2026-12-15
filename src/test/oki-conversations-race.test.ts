/**
 * «Новый чат» дважды подряд (двойной клик, кнопка в чате и в боковом меню одновременно) не создаёт два пустых диалога:
 * в списке «Твои чаты» не должно быть дублей. Сервер - с маленькой подменой базы, где каждый запрос уходит в отдельный тик.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = { onboarding_chats: [], oki_conversations: [] };
let seq = 0;

class Q {
  private filters: [string, unknown][] = [];
  private op: "select" | "insert" | "update" | "upsert" = "select";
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
      return { data: rows.filter(hit), error: null };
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
  listOkiConversationsFor,
  openOkiConversationFor,
} from "@/lib/oki-conversations.server";

beforeAll(async () => {
  // Первый динамический импорт подменённой базы - до параллельных запросов.
  await import("@/integrations/supabase/client.server");
});

const turn = (id: string, at: number) => ({ id, at, user: "вопрос " + id, answer: { kind: "text", text: "ответ" } });

function reset(userId: string) {
  tables["onboarding_chats"] = [{ user_id: userId, help_turns: [turn("t1", 1000)] }];
  tables["oki_conversations"] = [];
}

describe("«Новый чат»: один новый диалог, без дублей", () => {
  it("два одновременных «Новый чат» дают один пустой диалог", async () => {
    reset("u1");
    await listOkiConversationsFor("u1");
    const [a, b] = await Promise.all([createOkiConversationFor("u1"), createOkiConversationFor("u1")]);
    const list = await listOkiConversationsFor("u1");
    expect(list.items).toHaveLength(2);
    expect(list.items.filter((i) => i.active)).toHaveLength(1);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    expect(new Set(list.items.map((i) => i.id)).size).toBe(list.items.length);
  });

  it("пять одновременных «Новый чат» тоже дают один новый диалог", async () => {
    reset("u2");
    await Promise.all(Array.from({ length: 5 }, () => createOkiConversationFor("u2")));
    const list = await listOkiConversationsFor("u2");
    expect(list.items).toHaveLength(2);
    expect(list.items.filter((i) => i.active)).toHaveLength(1);
  });

  it("«Новый чат» и открытие старого одновременно: активный диалог один", async () => {
    reset("u3");
    const first = await listOkiConversationsFor("u3");
    const oldId = first.items[0]!.id;
    await createOkiConversationFor("u3");
    await Promise.all([openOkiConversationFor("u3", oldId), createOkiConversationFor("u3")]);
    const list = await listOkiConversationsFor("u3");
    expect(list.items.filter((i) => i.active)).toHaveLength(1);
    expect(new Set(list.items.map((i) => i.id)).size).toBe(list.items.length);
  });

  it("открытие старого чата оставляет порядок и даты диалогов на месте", async () => {
    reset("order");
    await listOkiConversationsFor("order");
    const before = await createOkiConversationFor("order");
    const old = before.items[1]!;
    const after = await openOkiConversationFor("order", old.id);
    expect(after.opened).toBe(true);
    expect(after.activeId).toBe(old.id);
    expect(after.items.map(({ id, updatedAt }) => ({ id, updatedAt }))).toEqual(
      before.items.map(({ id, updatedAt }) => ({ id, updatedAt })),
    );
    expect((await listOkiConversationsFor("order")).items).toEqual(after.items);
  });

  it("чужие пользователи друг друга не ждут и не мешают", async () => {
    reset("u4");
    tables["onboarding_chats"]!.push({ user_id: "u5", help_turns: [turn("x1", 1000)] });
    await Promise.all([listOkiConversationsFor("u4"), listOkiConversationsFor("u5")]);
    await Promise.all([createOkiConversationFor("u4"), createOkiConversationFor("u5")]);
    const mine = tables["oki_conversations"]!.filter((r) => r["user_id"] === "u4");
    const other = tables["oki_conversations"]!.filter((r) => r["user_id"] === "u5");
    expect(mine).toHaveLength(2);
    expect(other).toHaveLength(2);
  });
});
