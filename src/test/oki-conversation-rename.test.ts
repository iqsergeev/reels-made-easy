/** Переименование диалога OKI: только свой, сохраняется в БД, пустое отклоняется, длина ограничена. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const tables: { onboarding_chats: Row[]; oki_conversations: Row[]; [k: string]: Row[] } = { onboarding_chats: [], oki_conversations: [] };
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
      const row: Row = { id: "c" + ++seq, updated_at: new Date(1e12 + seq * 1000).toISOString(), ...this.payload };
      rows.push(row);
      return { data: this.single ? row : [row], error: null };
    }
    if (this.op === "update") {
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
  listOkiConversationsFor,
  normalizeConversationTitle,
  RENAME_TITLE_MAX,
  renameOkiConversationFor,
  syncActiveConversation,
} from "@/lib/oki-conversations.server";

beforeEach(() => {
  tables.onboarding_chats = [];
  tables.oki_conversations = [];
  seq = 0;
});

describe("переименование диалога OKI на сервере", () => {
  it("меняет название своего чата, сохраняет после перезагрузки и не затирается новым сообщением", async () => {
    const initial = await listOkiConversationsFor("user-1");
    const chatId = initial.items[0]!.id;
    const beforeUpdatedAt = initial.items[0]!.updatedAt;

    const renamed = await renameOkiConversationFor("user-1", chatId, "  Идеи для   яппинга  ");
    expect(renamed.renamed).toBe(true);
    expect(renamed.items[0]!.title).toBe("Идеи для яппинга");
    expect(renamed.items[0]!.updatedAt).toBe(beforeUpdatedAt);

    // Имитация перезагрузки страницы: повторное чтение из базы
    const reloaded = await listOkiConversationsFor("user-1");
    expect(reloaded.items[0]!.title).toBe("Идеи для яппинга");

    // Новое сообщение в чате не затирает пользовательское название
    tables.onboarding_chats.push({
      user_id: "user-1",
      help_turns: [{ id: "t1", at: Date.now(), section: "chat", user: "Новое сообщение", answer: { kind: "text", text: "Ок" } }],
    });
    await syncActiveConversation("user-1", {
      id: "t1",
      at: Date.now(),
      section: "chat",
      user: "Новое сообщение",
      answer: { kind: "text", text: "Ок" },
    });
    const afterMsg = await listOkiConversationsFor("user-1");
    expect(afterMsg.items[0]!.title).toBe("Идеи для яппинга");
  });

  it("отклоняет пустое название и название из одних пробелов", async () => {
    const initial = await listOkiConversationsFor("user-1");
    const chatId = initial.items[0]!.id;
    await renameOkiConversationFor("user-1", chatId, "Моё название");

    const r1 = await renameOkiConversationFor("user-1", chatId, "");
    const r2 = await renameOkiConversationFor("user-1", chatId, "   \t\n  ");
    expect(r1.renamed).toBe(false);
    expect(r2.renamed).toBe(false);

    const after = await listOkiConversationsFor("user-1");
    expect(after.items[0]!.title).toBe("Моё название");
  });

  it("ограничивает длину названия до RENAME_TITLE_MAX символов", async () => {
    const longTitle = "А".repeat(120);
    expect(normalizeConversationTitle(longTitle)).toHaveLength(RENAME_TITLE_MAX);

    const initial = await listOkiConversationsFor("user-1");
    const chatId = initial.items[0]!.id;
    const res = await renameOkiConversationFor("user-1", chatId, longTitle);
    expect(res.renamed).toBe(true);
    expect(res.items[0]!.title).toHaveLength(RENAME_TITLE_MAX);
  });

  it("не позволяет переименовать чужой чат", async () => {
    const ownerList = await listOkiConversationsFor("owner-1");
    const ownerChatId = ownerList.items[0]!.id;
    await renameOkiConversationFor("owner-1", ownerChatId, "Личный чат владельца");

    const intruderAttempt = await renameOkiConversationFor("intruder-2", ownerChatId, "Чужое название");
    expect(intruderAttempt.renamed).toBe(false);

    const ownerAfter = await listOkiConversationsFor("owner-1");
    expect(ownerAfter.items[0]!.title).toBe("Личный чат владельца");
  });
});
