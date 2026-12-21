import { describe, expect, it } from "vitest";
import { hasChatSectionLink, resolveChatSectionId, splitChatSectionLinks } from "./cabinet-chat-links";

describe("resolveChatSectionId", () => {
  it("accepts canonical ids and aliases", () => {
    expect(resolveChatSectionId("subscription")).toBe("subscription");
    expect(resolveChatSectionId("calendar")).toBe("mediaplan");
    expect(resolveChatSectionId("plan")).toBe("subscription");
    expect(resolveChatSectionId("invite")).toBe("referral");
    expect(resolveChatSectionId("direction")).toBe("unpack");
    expect(resolveChatSectionId("niche")).toBe("unpack");
    expect(resolveChatSectionId("unpack")).toBe("unpack");
    expect(resolveChatSectionId("keywords")).toBe("keywords");
    expect(resolveChatSectionId("nope")).toBeNull();
  });
});

describe("splitChatSectionLinks", () => {
  it("keeps plain text unchanged", () => {
    expect(splitChatSectionLinks("Просто ответ.")).toEqual([{ type: "text", value: "Просто ответ." }]);
    expect(hasChatSectionLink("Просто ответ.")).toBe(false);
  });

  it.skip("extracts cabinet links only for known sections (устарело: из чата никуда не уводим)", () => {
    const parts = splitChatSectionLinks(
      "Оформить можно в разделе [Подписка](cabinet:subscription), а расписание - в [Медиаплане](/cabinet?section=mediaplan).",
    );
    expect(parts).toEqual([
      { type: "text", value: "Оформить можно в разделе " },
      { type: "link", id: "subscription", label: "Подписка" },
      { type: "text", value: ", а расписание - в " },
      { type: "link", id: "mediaplan", label: "Медиаплане" },
      { type: "text", value: "." },
    ]);
    expect(hasChatSectionLink(parts.map((p) => (p.type === "text" ? p.value : `[${p.label}](cabinet:${p.id})`)).join(""))).toBe(true);
  });

  it("leaves unknown ids as plain text", () => {
    const raw = "Смотри [Секрет](cabinet:secret).";
    expect(splitChatSectionLinks(raw)).toEqual([{ type: "text", value: raw }]);
  });
});
