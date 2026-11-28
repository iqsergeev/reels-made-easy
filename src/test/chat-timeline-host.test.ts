import { readFileSync } from "node:fs";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { ChatVideoFlow } from "@/components/cabinet/ChatVideoFlow";
import { isTimelineHost } from "@/components/cabinet/chat-video-timeline-ctx";

describe("chat: ChatVideoFlow stays the only child of the chat", () => {
  it("is a timeline host only as a single element, not inside a list", () => {
    const el = createElement(ChatVideoFlow as never, {} as never);
    expect(isTimelineHost(el)).toBe(true);
    expect(isTimelineHost([false, el] as never)).toBe(false);
  });

  it("cabinet passes nothing else next to ChatVideoFlow (cards go through notice)", () => {
    const src = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const open = src.indexOf("<OnboardingChat");
    const flow = src.indexOf("<ChatVideoFlow", open);
    const between = src.slice(
      src.indexOf(">\n", src.indexOf("onOpenCalendarDay={openCalendarDay}", open)) + 1,
      flow,
    );
    expect(between.trim()).toBe("");
  });
});
