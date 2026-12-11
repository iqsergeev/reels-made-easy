import { describe, expect, it } from "vitest";
import { cabinetDocumentTitle } from "@/lib/cabinet-tab-title";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

describe("cabinetDocumentTitle", () => {
  it("ставит название раздела и xReels для вкладок кабинета", () => {
    expect(cabinetDocumentTitle(ru, "start")).toBe("Цех - xReels");
    expect(cabinetDocumentTitle(ru, "calendar", "ready")).toBe("Мой контент - xReels");
    expect(cabinetDocumentTitle(ru, "calendar", "archive")).toBe("Мой контент - xReels");
    expect(cabinetDocumentTitle(ru, "calendar", "calendar")).toBe("Медиаплан - xReels");
    expect(cabinetDocumentTitle(ru, "niche")).toBe("Полная распаковка - xReels");
    expect(cabinetDocumentTitle(ru, "chat")).toBe("Чат - xReels");
    expect(cabinetDocumentTitle(en, "start")).toBe("Workshop - xReels");
    expect(cabinetDocumentTitle(en, "calendar", "calendar")).toMatch(/xReels/);
    expect(cabinetDocumentTitle(ru, "start")).not.toMatch(/[—–]/);
  });
});
