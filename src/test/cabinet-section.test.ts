import { describe, expect, it } from "vitest";
import { ADMIN_AGENTS_PATH, cabinetSectionSearch, isLegacyNicheSectionParam, isMovedAdminSection, isRemovedSection, isSubscriptionSectionParam, parseCabinetSection, subscriptionBlockUrl, unpackSectionUrl, wantsSubscriptionBlock } from "@/lib/cabinet-section";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";

describe("parseCabinetSection", () => {
  it("reads cabinet sections and ignores unknown values", () => {
    // Старый ?section=subscription открывает «Оплату и подписку».
    expect(parseCabinetSection("?section=subscription")).toBe("billing");
    expect(parseCabinetSection("section=subscription&payment=success")).toBe("billing");
    expect(parseCabinetSection("?section=billing")).toBe("billing");
    expect(parseCabinetSection("?studio=reach")).toBeNull();
    // С 1.169 главный экран - «Цех», а «Чат» - отдельный раздел со своим адресом.
    expect(parseCabinetSection("?section=chat")).toBe("chat");
    // «Цех» тоже пишется в адрес (?section=studio), чтобы обновление страницы вернуло его.
    expect(parseCabinetSection("?section=studio")).toBe("studio");
    expect(cabinetSectionSearch("?studio=reach", "studio")).toBe("?studio=reach&section=production");
    expect(parseCabinetSection("?section=referral")).toBe("referral");
    expect(parseCabinetSection("?section=stats")).toBe("stats");
    // «Ниша» и старое «Направление» открывают «Распаковку».
    expect(parseCabinetSection("?section=direction")).toBe("analysis");
    expect(parseCabinetSection("?section=niche")).toBe("analysis");
    expect(parseCabinetSection("?section=memory")).toBe("analysis");
    expect(isLegacyNicheSectionParam("?section=direction")).toBe(true);
    expect(isLegacyNicheSectionParam("?section=niche")).toBe(true);
    expect(isLegacyNicheSectionParam("?section=unpack")).toBe(true);
    expect(unpackSectionUrl("/cabinet", "?section=niche&x=1")).toBe("/cabinet?section=analysis&x=1");
    expect(parseCabinetSection("?section=keywords")).toBe("keywords");
    // Раздела «Социальные сети» нет: старый адрес открывает вкладку Zernio.
    expect(parseCabinetSection("?section=socials")).toBe("zernio");
    expect(parseCabinetSection("?section=zernio")).toBe("zernio");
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
    expect(cabinetSectionSearch("", "zernio")).toBe("?section=zernio");
    expect(cabinetSectionSearch("?payment=success", "zernio")).toBe(
      "?payment=success&section=zernio",
    );
    expect(cabinetSectionSearch("?section=subscription&studio=reach", null)).toBe("?studio=reach");
    expect(cabinetSectionSearch("?section=subscription", null)).toBe("");
    expect(cabinetSectionSearch("?section=subscription", "referral")).toBe("?section=referral");
    expect(cabinetSectionSearch("?section=mediaplan", "stats")).toBe("?section=stats");
  });
});

describe("старый адрес «Подписка»", () => {
  it("распознаёт ?section=subscription и якорь и собирает канонический адрес", () => {
    expect(isSubscriptionSectionParam("?section=subscription")).toBe(true);
    expect(isSubscriptionSectionParam("?section=subscription&payment=success")).toBe(true);
    expect(isSubscriptionSectionParam("?section=socials")).toBe(false);
    expect(wantsSubscriptionBlock("?section=subscription")).toBe(true);
    expect(wantsSubscriptionBlock("?payment=success&section=subscription")).toBe(true);
    expect(wantsSubscriptionBlock("?section=socials", `#${SUBSCRIPTION_ANCHOR}`)).toBe(true);
    expect(wantsSubscriptionBlock("", `#${SUBSCRIPTION_ANCHOR}`)).toBe(true);
    expect(wantsSubscriptionBlock("?section=socials")).toBe(false);
    expect(wantsSubscriptionBlock("?section=chat", "#other")).toBe(false);
    expect(wantsSubscriptionBlock("?section=billing")).toBe(true);
    expect(subscriptionBlockUrl("/cabinet", "?section=subscription&payment=success")).toBe(
      "/cabinet?section=billing&payment=success",
    );
    expect(subscriptionBlockUrl("/cabinet", "")).toBe("/cabinet?section=billing");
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
