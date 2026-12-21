import { describe, expect, it } from "vitest";
import { okiActPerformText, okiActSelfText, parseOkiActChoice, type OkiActKind } from "@/lib/oki-act";
import { splitChatSectionLinks, stripCabinetNavLinks } from "@/lib/cabinet-chat-links";
import { appGuideRu } from "@/lib/cabinet-help";

const KINDS = ["hooks", "collect", "publish", "unpack", "generic"] as OkiActKind[];
const NAV = /cabinet:|Открой|Зайди|Загляни|Контент-завод|Медиаплан|Мой контент|\bopen the\b|Workshop|Media plan/i;

describe("OKI не уводит из чата на другие страницы", () => {
  it("«Сделай ты» не отправляет в Контент-завод и другие разделы", () => {
    expect(parseOkiActChoice("Сделай ты")).toBe("oki");
    for (const k of KINDS) for (const l of ["ru", "en"] as const) {
      expect(okiActPerformText(k, l)).not.toMatch(NAV);
      expect(okiActSelfText(k, l)).not.toMatch(NAV);
      expect(okiActPerformText(k, l)).not.toMatch(/—/);
    }
    expect(okiActPerformText("collect", "ru")).toMatch(/прямо здесь, в чате/);
  });
  it("ссылки на разделы рендерятся текстом, кроме подписки", () => {
    const parts = splitChatSectionLinks("Открой [Контент-завод](cabinet:studio) и [Медиаплан](cabinet:mediaplan), оплата - [Подписка](cabinet:subscription).");
    expect(parts.filter((p) => p.type === "link").map((p) => p.type === "link" && p.id)).toEqual(["subscription"]);
    expect(stripCabinetNavLinks("в [Мой контент](cabinet:content)")).toBe("в Мой контент");
  });
  it("в промпте OKI есть жёсткое правило не уводить на другие страницы", () => {
    const g = appGuideRu();
    expect(g).toMatch(/никогда не отправляй пользователя на другие страницы/); expect(g).not.toMatch(/Направляя в раздел/);
  });
});
