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
  select() { return this; }
  insert(p: Row) { this.op = "insert"; this.payload = p; return this; }
  update(p: Row) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  upsert(p: Row) { this.op = "upsert"; this.payload = p; return this; }
  eq(k: string, v: unknown) { this.filters.push([k, v]); return this; }
  order() { return this; }
  maybeSingle() { this.single = true; return this; }
  then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) {
    return new Promise((resolve) => setTimeout(resolve, 0)).then(() => this.run()).then(ok, bad);
  }
  private run() {
    const rows = tables[this.table]!;
    const hit = (r: Row) => this.filters.every(([k, v]) => r[k] === v);
    if (this.op === "insert") {
      const row: Row = { id: "v" + ++seq, updated_at: new Date(1e12 + seq * 1000).toISOString(), ...this.payload };
      if (this.table === "oki_conversations" && row["is_default"] && rows.some((r) => r["user_id"] === row["user_id"] && r["is_default"]))
        return { data: null, error: { message: "duplicate key value violates unique constraint" } };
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
  deleteOkiConversationFor,
  listOkiConversationsFor,
  loadVideoStudioConversationFor,
  saveVideoStudioConversationFor,
} from "@/lib/oki-conversations.server";
import { videoChatTitle, type VideoChatEntry } from "@/lib/video-chat-turns";

beforeAll(async () => {
  await import("@/integrations/supabase/client.server");
});

const makeEntry = (over: Partial<VideoChatEntry> = {}): VideoChatEntry => ({
  id: "e1",
  user: "Утренняя кофейня, пар над чашкой, медленный наезд камеры, 9:16",
  reply: "Видео на 6 с, 9:16. Проверь карточку и нажми «Создать».",
  prompt: "Morning cafe, steam rising from a cup, slow push-in",
  settings: { model: "seedance-2-fast", duration: 6, aspect: "9:16", quality: "720p", sound: true },
  refs: {},
  state: "draft",
  ...over,
});

describe("сохранение чатов «Видео с нейросетями» в общем списке чатов", () => {
  it("обрезает название видео-чата по первому запросу до 45 символов", () => {
    const title = videoChatTitle([{ user: "Утренняя кофейня, пар над чашкой, медленный наезд камеры, 9:16" }]);
    expect(title.length).toBeLessThanOrEqual(45);
    expect(title.endsWith("…")).toBe(true);
  });

  it("создаёт, обновляет, открывает и удаляет видео-чат, не ломая OKI-чаты", async () => {
    const userId = "user-video-1";
    tables["onboarding_chats"]!.push({
      user_id: userId,
      help_turns: [{ id: "oki-1", at: 1000, user: "Обычный вопрос OKI", answer: { kind: "text", text: "Ответ OKI" } }],
    });

    // Сначала инициализируем обычный OKI-чат
    const initial = await listOkiConversationsFor(userId);
    expect(initial.items).toHaveLength(1);
    const okiId = initial.items[0]!.id;

    // Создаём видео-чат на первом запросе
    const created = await saveVideoStudioConversationFor(userId, {
      entries: [makeEntry()],
    });
    expect(created.ok).toBe(true);
    expect(created.id).toBeTruthy();
    expect(created.title.length).toBeLessThanOrEqual(45);

    // Видео-чат появился в общем списке с kind: "video" и active: false
    const listed = await listOkiConversationsFor(userId);
    expect(listed.items).toHaveLength(2);
    const videoItem = listed.items.find((i) => i.id === created.id);
    expect(videoItem?.kind).toBe("video");
    expect(videoItem?.active).toBe(false);
    expect(listed.activeId).toBe(okiId);

    // Продолжаем тот же видео-чат: добавляем результат генерации и второй промпт
    const updated = await saveVideoStudioConversationFor(userId, {
      id: created.id,
      entries: [
        makeEntry({
          state: "sent",
          itemId: "gen-1",
          status: "ready",
          videoUrl: "https://cdn.example.com/video-1.mp4",
        }),
        makeEntry({
          id: "e2",
          user: "А теперь сделай вечерний свет и дождь за окном",
          reply: "Видео на 8 с, 9:16. Проверь карточку и нажми «Создать».",
          prompt: "Evening cafe with rain on the window",
          settings: { model: "seedance-2-fast", duration: 8, aspect: "9:16", quality: "720p", sound: true },
        }),
      ],
    });
    expect(updated.ok).toBe(true);
    expect(updated.id).toBe(created.id);

    // Повторное открытие возвращает полную историю и ссылку на видео
    const loaded = await loadVideoStudioConversationFor(userId, created.id!);
    expect(loaded.ok).toBe(true);
    expect(loaded.entries).toHaveLength(2);
    expect(loaded.entries[0]?.videoUrl).toBe("https://cdn.example.com/video-1.mp4");
    expect(loaded.entries[0]?.status).toBe("ready");
    expect(loaded.entries[1]?.user).toContain("вечерний свет");

    // Чужой пользователь не может открыть видео-чат
    const foreign = await loadVideoStudioConversationFor("other-user", created.id!);
    expect(foreign.ok).toBe(false);

    // Удаление видео-чата не трогает OKI-чат и help_turns
    const afterDelete = await deleteOkiConversationFor(userId, created.id!);
    expect(afterDelete.deleted).toBe(true);
    expect(afterDelete.items.map((i) => i.id)).toEqual([okiId]);
    const help = tables["onboarding_chats"]!.find((r) => r["user_id"] === userId)!["help_turns"] as { id: string }[];
    expect(help.map((t) => t.id)).toEqual(["oki-1"]);
  });

  it("удаление последнего OKI-чата не удаляет сохранённые видео-чаты", async () => {
    const userId = "user-video-2";
    const initial = await listOkiConversationsFor(userId);
    const okiId = initial.items[0]!.id;
    const video = await saveVideoStudioConversationFor(userId, { entries: [makeEntry({ id: "ev1" })] });
    expect(video.ok).toBe(true);

    const res = await deleteOkiConversationFor(userId, okiId);
    expect(res.deleted).toBe(true);
    expect(res.items.some((i) => i.id === video.id && i.kind === "video")).toBe(true);
    expect(res.items.some((i) => i.kind !== "video" && i.active)).toBe(true);
  });
});
