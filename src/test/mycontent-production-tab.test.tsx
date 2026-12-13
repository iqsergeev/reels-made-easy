import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyContentHeader } from "@/components/cabinet/MyContentTabs";
import { LangProvider } from "@/lib/i18n";
import {
  cabinetSectionSearch,
  isLegacyStudioSectionParam,
  parseCabinetSection,
  productionSectionUrl,
} from "@/lib/cabinet-section";
import { resolveChatSectionId } from "@/lib/cabinet-chat-links";
import { cabinetDocumentTitle } from "@/lib/cabinet-tab-title";
import { ru } from "@/lib/cabinet-i18n/ru";
import { WORKSHOP_PRODUCTS } from "@/lib/workshop-products";

afterEach(cleanup);

describe("«Цех» → вкладка «Производство» в «Моём контенте» (1.437)", () => {
  it("старые адреса «Цеха» открывают вкладку «Производство», адрес становится ?section=production", () => {
    for (const old of ["?section=studio", "?section=workshop", "?section=ceh", "?section=production"]) {
      expect(parseCabinetSection(old)).toBe("studio");
    }
    expect(isLegacyStudioSectionParam("?section=studio")).toBe(true);
    expect(isLegacyStudioSectionParam("?section=workshop&day=2026-12-13")).toBe(true);
    expect(isLegacyStudioSectionParam("?section=production")).toBe(false);
    expect(productionSectionUrl("/cabinet", "?section=studio&studio=cuts")).toBe("/cabinet?section=production&studio=cuts");
    expect(cabinetSectionSearch("", "studio")).toBe("?section=production");
  });

  it("«В тренде» - отдельный раздел ?section=trends", () => {
    expect(parseCabinetSection("?section=trends")).toBe("trends");
    expect(parseCabinetSection("?section=trend")).toBe("trends");
    expect(cabinetSectionSearch("", "trends")).toBe("?section=trends");
    expect(WORKSHOP_PRODUCTS).not.toContain("trend" as never);
  });

  it("ссылки OKI на «Цех» и «Производство» ведут во вкладку", () => {
    expect(resolveChatSectionId("studio")).toBe("studio");
    expect(resolveChatSectionId("production")).toBe("studio");
    expect(resolveChatSectionId("workshop")).toBe("studio");
    expect(resolveChatSectionId("trends")).toBe("trends");
  });

  it("заголовок вкладки браузера: «Мой контент», не «Цех»", () => {
    expect(cabinetDocumentTitle(ru, "start")).toBe("Мой контент - xReels");
    expect(cabinetDocumentTitle(ru, "trends")).toBe("В тренде - xReels");
  });

  it("шапка: первая вкладка «Производство», рядом Все / Картинки / Карусели / Видео / Скрытые", () => {
    const onPick = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContentHeader active="production" onPick={onPick} />
      </LangProvider>,
    );
    const tabs = screen.getAllByRole("tab").map((el) => el.textContent);
    expect(tabs).toEqual(["Производство", "Все", "Картинки", "Карусели", "Видео", "Скрытые"]);
    expect(screen.getByTestId("content-tab-production").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("content-tab-carousels"));
    expect(onPick).toHaveBeenCalledWith("carousels");
  });

  it("в меню нет пункта «Цех»: «Мой контент» и отдельный «В тренде», «Модули» на месте", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const menu = cab.slice(cab.indexOf("const sidebarItems: SidebarItem[]"), cab.indexOf("const navItems"));
    expect(menu).not.toContain("t.nav.reels");
    expect(menu).toContain("label: t.nav.library");
    expect(menu).toContain("label: t.nav.trends");
    expect(menu).toContain("label: t.nav.modules");
    expect(ru.nav.trends).toBe("В тренде");
  });
});
