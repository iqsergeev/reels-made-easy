import { describe, expect, it, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { openTarget, saveChatScroll } from "@/lib/chat-scroll";

const src = readFileSync("src/components/cabinet/AssistantChat.tsx", "utf8");

describe("чат OKI открывается у последних сообщений", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("openTarget - конец ленты и держим низ, даже если раньше человек уходил вверх", () => {
    saveChatScroll("default", 1500);
    expect(openTarget({ scrollHeight: 3000, clientHeight: 800 })).toEqual({ top: 2200, stick: true });
    expect(openTarget({ scrollHeight: 500, clientHeight: 800 })).toEqual({ top: 0, stick: true });
  });

  it("при открытии чат не берёт сохранённую позицию и встаёт вниз", () => {
    expect(src).toContain("const target = openTarget(el);");
    expect(src).not.toContain("readChatScroll(chatKeyRef.current)");
    expect(src).toMatch(/stickToEndRef\.current = target\.stick;/);
  });

  it("поздняя подгрузка держит низ, а ручная прокрутка вверх отпускает", () => {
    expect(src).toMatch(/new ResizeObserver\(pin\)/);
    expect(src).toMatch(/if \(!stickToEndRef\.current \|\| turnsRef\.current === 0\) return;/);
    expect(src).toMatch(/top < lastScrollTopRef\.current - 2 && distance\(\) > 24\) stickToEndRef\.current = false/);
  });

  it("пустой стартовый экран остаётся наверху", () => {
    expect(src).toMatch(/if \(turns\.length === 0 && !unpack\.active\) \{\s*el\.scrollTop = 0;/);
  });
});
