import { describe, expect, it } from "vitest";
import { ADMIN_AGENTS_PATH, cabinetSectionSearch, isMovedAdminSection, isRemovedSection, parseCabinetSection } from "@/lib/cabinet-section";

describe("parseCabinetSection", () => {
  it("reads ?section=subscription and ignores unknown values", () => {
    expect(parseCabinetSection("?section=subscription")).toBe("subscription");
    expect(parseCabinetSection("section=subscription&payment=success")).toBe("subscription");
    expect(parseCabinetSection("?studio=reach")).toBeNull();
    // С 1.169 главный экран - «Цех», а «Чат» - отдельный раздел со своим адресом.
    expect(parseCabinetSection("?section=chat")).toBe("chat");
    expect(parseCabinetSection("?section=referral")).toBe("referral");
    expect(parseCabinetSection("?section=stats")).toBe("stats");
    // «Направление» стало «Нишей»: старый адрес остаётся рабочим.
    expect(parseCabinetSection("?section=direction")).toBe("niche");
    expect(parseCabinetSection("?section=niche")).toBe("niche");
    expect(parseCabinetSection("?section=keywords")).toBe("keywords");
    expect(parseCabinetSection("?section=socials")).toBe("socials");
    // «Режимы» убраны (1.186): такого раздела нет, ссылка открывает «Цех».
    expect(parseCabinetSection("?section=profile")).toBeNull();
    expect(parseCabinetSection("?section=modes")).toBeNull();
    expect(parseCabinetSection("")).toBeNull();
    // «Работа агентов» переехала в админ-панель: старый ?section=agent / agents кабинет распознаёт и уводит на /admin.
    expect(parseCabinetSection("?section=agent")).toBe("agent");
    expect(parseCabinetSection("?section=agents")).toBe("agent");
    expect(isMovedAdminSection("agent")).toBe(true);
    expect(isMovedAdminSection("chat")).toBe(false);
    expect(ADMIN_AGENTS_PATH).toBe("/admin?tab=agents");
  });
});

describe("cabinetSectionSearch", () => {
  it("adds, keeps and removes the section without dropping other params", () => {
    expect(cabinetSectionSearch("", "subscription")).toBe("?section=subscription");
    expect(cabinetSectionSearch("?payment=success", "subscription")).toBe(
      "?payment=success&section=subscription",
    );
    expect(cabinetSectionSearch("?section=subscription&studio=reach", null)).toBe("?studio=reach");
    expect(cabinetSectionSearch("?section=subscription", null)).toBe("");
    expect(cabinetSectionSearch("?section=subscription", "referral")).toBe("?section=referral");
    expect(cabinetSectionSearch("?section=mediaplan", "stats")).toBe("?section=stats");
  });
});

describe("убранный раздел «Режимы»", () => {
  it("старые ссылки ?section=profile и ?section=modes распознаются и уводят в «Цех»", () => {
    expect(isRemovedSection("?section=profile")).toBe(true);
    expect(isRemovedSection("?section=modes&payment=success")).toBe(true);
    expect(isRemovedSection("?section=direction")).toBe(false);
    expect(isRemovedSection("")).toBe(false);
    // Параметр убирается из адреса, остальные остаются.
    expect(cabinetSectionSearch("?section=profile&payment=success", null)).toBe("?payment=success");
  });
});
