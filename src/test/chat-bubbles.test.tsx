import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "fs";
import { BotBubble, UserBubble } from "@/components/cabinet/OnboardingChat";

afterEach(cleanup);

describe("chat bubbles never break words in the middle", () => {
  it("the user row is full width so max-width resolves against the chat, not the bubble", () => {
    render(<UserBubble editLabel="">Тут?</UserBubble>);
    const bubble = screen.getByText("Тут?").parentElement!;
    const row = bubble.parentElement!;
    expect(row.getAttribute("data-role")).toBe("user");
    expect(row.className).toContain("w-full");
    expect(bubble.className).toContain("w-fit");
    expect(bubble.className).toContain("max-w-[80%]");
    expect(bubble.className).toContain("break-words");
    expect(bubble.className).not.toMatch(/break-all|wrap-anywhere|anywhere/);
  });

  it("the bot row is full width too", () => {
    render(<BotBubble>Ок</BotBubble>);
    const row = screen.getByText("Ок").parentElement!;
    expect(row.getAttribute("data-role")).toBe("bot");
    expect(row.className).toContain("w-full");
  });

  it("no chat component uses break-all or overflow-wrap:anywhere", () => {
    for (const f of ["src/components/cabinet/OnboardingChat.tsx", "src/components/cabinet/ChatVideoFlow.tsx"]) {
      expect(fs.readFileSync(f, "utf8"), f).not.toMatch(/break-all|wrap-anywhere|overflow-wrap:\s*anywhere/);
    }
  });
});
