import { describe, expect, it } from "vitest";
import { cabinetBackAction, cabinetDepth, nextCabinetState, peekReturnOkiChat, rememberReturnOkiChat } from "@/lib/cabinet-back";

describe("cabinet back button", () => {
  it("goes to chat without cabinet history", () => {
    expect(cabinetBackAction(null)).toBe("chat");
    expect(cabinetBackAction({ screen: "stats" })).toBe("chat");
  });
  it("goes back through cabinet history", () => {
    const a = nextCabinetState(null, { screen: "calendar" });
    const b = nextCabinetState(a, { screen: "stats" });
    expect(cabinetDepth(b)).toBe(2);
    expect(cabinetBackAction(a)).toBe("history");
  });
  it("remembers the chat to return to", () => {
    rememberReturnOkiChat("abc");
    expect(peekReturnOkiChat()).toBe("abc");
    window.dispatchEvent(new Event("xreels:oki-conversation"));
    expect(peekReturnOkiChat()).toBeNull();
  });
});

import { withCabinetDepth } from "@/lib/cabinet-back";
describe("cabinet history depth inside sections", () => {
  it("push of a calendar day deepens history", () => {
    const s = withCabinetDepth({ cabDepth: 1, screen: "calendar" }, { calendarDay: "2026-12-24" }, "push");
    expect(cabinetDepth(s)).toBe(2);
    expect(cabinetBackAction(s)).toBe("history");
  });
  it("first screen after direct link + modules subscreen goes back, not to chat", () => {
    const s = withCabinetDepth(null, null, "push");
    expect(cabinetBackAction(s)).toBe("history");
  });
  it("replace keeps depth", () => {
    expect(cabinetDepth(withCabinetDepth({ cabDepth: 3 }, {}, "replace"))).toBe(3);
    expect(withCabinetDepth(null, { a: 1 }, "replace")).toEqual({ a: 1 });
  });
});
