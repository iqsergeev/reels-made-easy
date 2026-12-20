import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("стеклянная шапка кабинета", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const sidebar = readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8");
  const header = readFileSync("src/components/cabinet/OkiChatHeader.tsx", "utf8");
  const status = readFileSync("src/components/cabinet/SubscriptionStatus.tsx", "utf8");

  it("держит монохромное стекло с обводкой и без цветных акцентов", () => {
    expect(css).toContain("--glass-fill:");
    expect(css).toContain("--glass-border:");
    expect(css).toContain(".cabinet-glass");
    expect(css).toContain("backdrop-filter: blur(var(--glass-blur))");
    expect(css).not.toMatch(/--glass-[^:]+:\s*#[0-9a-fA-F]*[1-9a-fA-F][0-9a-fA-F]{4,}/);
  });

  it("делает верхнюю шапку прозрачной, кнопку меню круглой, статус - стеклянной плашкой", () => {
    expect(sidebar).toContain("bg-transparent");
    expect(sidebar).toContain("cabinet-glass cabinet-glass-circle");
    expect(sidebar).toContain('data-testid="header-brand-pill"');
    expect(sidebar).not.toContain("bg-background/90");
    expect(header).toContain("cabinet-glass cabinet-glass-pill");
    expect(header).toContain('data-testid="oki-chat-subscription"');
    expect(status).toContain("cabinet-glass cabinet-glass-pill");
  });

  it("делает пузыри чата и поле ввода стеклянными", () => {
    expect(css).toContain(".chat-bot-bubble");
    expect(css).toContain(".chat-user-bubble");
    expect(css).toMatch(/\.chat-bot-bubble \{[\s\S]*?border: 1px solid var\(--glass-border\)/);
    expect(css).toMatch(/\.chat-capsule \{[\s\S]*?backdrop-filter: blur\(var\(--glass-blur\)\)/);
    expect(css).toContain("--chat-bg: #0a0a0a");
  });

  it("сохраняет синий круг с белым плюсом у кнопки «Новый чат»", () => {
    expect(css).toContain("--side-accent: #2f80ff;");
    expect(css).toContain("--side-accent: #1a73e8;");
    expect(sidebar).toContain('bg-[var(--side-accent)] text-white');
  });
});
