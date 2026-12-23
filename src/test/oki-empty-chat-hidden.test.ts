import { describe, expect, it } from "vitest";
import { visibleChats } from "@/components/cabinet/OkiChatList";

describe("пустой чат не в «Мои чаты»", () => {
  it("скрывает чаты без сообщений и дубли, видео-чаты оставляет", () => {
    const list = visibleChats([
      { id: "a", title: "", active: true, updatedAt: 3, empty: true },
      { id: "b", title: "Про рилс", active: false, updatedAt: 2 },
      { id: "b", title: "Про рилс", active: false, updatedAt: 2 },
      { id: "v", title: "Видео с подложкой", active: false, updatedAt: 1, kind: "video" },
    ]);
    expect(list.map((x) => x.id)).toEqual(["b", "v"]);
  });
});
