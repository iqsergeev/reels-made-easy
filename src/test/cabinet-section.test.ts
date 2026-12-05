import { describe, expect, it } from "vitest";
import { cabinetSectionSearch, parseCabinetSection } from "@/lib/cabinet-section";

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
    expect(parseCabinetSection("?section=profile")).toBe("profile");
    expect(parseCabinetSection("")).toBeNull();
    // «Работа агентов»: старый ?section=agent и новый ?section=agents ведут в один раздел.
    expect(parseCabinetSection("?section=agent")).toBe("agent");
    expect(parseCabinetSection("?section=agents")).toBe("agent");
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
