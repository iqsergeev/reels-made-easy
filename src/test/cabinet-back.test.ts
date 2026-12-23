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
