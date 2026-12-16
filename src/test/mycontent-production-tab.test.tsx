import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyContentHeader } from "@/components/cabinet/MyContentTabs";
import { NEURAL_EDITOR_ENABLED, PRODUCTION_KINDS, ProductionKindsGrid, isProductionKindOpen } from "@/components/cabinet/ProductionStart";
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

  it("шапка (1.438): пилюли «Производство | Готовый контент», фильтры только в готовом контенте", () => {
    const onPick = vi.fn();
    const { rerender } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContentHeader active="production" onPick={onPick} readyCount={8} />
      </LangProvider>,
    );
    expect(screen.getAllByRole("tab").map((el) => el.textContent)).toEqual(["Производство", "Готовый контент8"]);
    expect(screen.getByTestId("content-tab-production").getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByTestId("content-filters")).toBeNull();
    fireEvent.click(screen.getByTestId("content-tab-ready"));
    expect(onPick).toHaveBeenCalledWith("all");
    rerender(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContentHeader active="carousels" activeFilter="carousels" onPick={onPick} counts={{ all: 3 }} />
      </LangProvider>,
    );
    const filters = screen.getByTestId("content-filters");
    expect(Array.from(filters.querySelectorAll("[role=tab]")).map((el) => el.textContent)).toEqual(["Все3", "Видео", "Картинки", "Карусели", "Скрытые"]);
    expect(screen.getByTestId("content-tab-carousels").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("content-tab-production"));
    expect(onPick).toHaveBeenCalledWith("production");
  });

  it("«Что создаём?»: шесть видов, телесуфлёр открыт, «Экспертное видео» под замком", () => {
    const onPick = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={onPick} waiting={2} />
      </LangProvider>,
    );
    expect(screen.getByText("Что создаём?")).toBeTruthy();
    expect(screen.getByText("Выбери вид - откроется редактор.")).toBeTruthy();
    const ids = Array.from(document.querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"))
      .filter((id) => id !== "production-kind-waiting");
    expect(ids).toEqual(PRODUCTION_KINDS.map((k) => "production-kind-" + k));
    for (const k of ["expert"] as const) {
      expect(screen.getByTestId("production-kind-" + k).getAttribute("data-locked")).toBe("true");
      fireEvent.click(screen.getByTestId("production-kind-" + k));
    }
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("production-kind-teleprompter"));
    expect(onPick).toHaveBeenCalledWith("teleprompter");
    onPick.mockClear();
    // «Видео с нейросетями» открыто с 1.443.
    fireEvent.click(screen.getByTestId("production-kind-neural"));
    expect(onPick).toHaveBeenCalledWith("neural");
    onPick.mockClear();
    fireEvent.click(screen.getByTestId("production-kind-backing"));
    expect(onPick).toHaveBeenCalledWith("backing");
    fireEvent.click(screen.getByTestId("production-kind-images"));
    expect(onPick).toHaveBeenCalledWith("images");
    // «Карусели» открыты с 1.441: дизайнерская карусель.
    fireEvent.click(screen.getByTestId("production-kind-carousels"));
    expect(onPick).toHaveBeenCalledWith("carousels");
    expect(screen.getByTestId("production-kind-waiting").textContent).toBe("Ждут проверки: 2");
    expect(isProductionKindOpen("images")).toBe(true);
    // «Видео с нейросетями» открыто (1.443)
    expect(isProductionKindOpen("neural")).toBe(NEURAL_EDITOR_ENABLED);
    expect(NEURAL_EDITOR_ENABLED).toBe(true);
  });

  it("у всех шести плиток одинаковая ширина на телефоне, название перед иллюстрацией на всех экранах", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} />
      </LangProvider>,
    );
    const grid = screen.getByTestId("production-kinds-grid");
    expect(grid.classList.contains("grid-cols-2")).toBe(true);
    expect(grid.classList.contains("xl:grid-cols-6")).toBe(true);
    for (const kind of PRODUCTION_KINDS) {
      const tile = screen.getByTestId("production-kind-" + kind);
      expect(tile.parentElement?.className).not.toContain("col-span");
      expect(tile.getAttribute("aria-description")).toBe(ru.myContent.kinds[kind].body);
      expect(tile.innerHTML).not.toMatch(/lg:order-|lg:aspect-square|lg:bg-\[#171717\]/);
      const art = tile.querySelector("[data-lineart-kind] svg");
      expect(art?.classList.contains("lg:w-24")).toBe(true);
      expect(art?.classList.contains("lg:h-16")).toBe(true);
      expect(tile.firstElementChild?.textContent).toContain(ru.myContent.kinds[kind].title);
      expect(tile.lastElementChild?.querySelector("[data-lineart-kind]")?.getAttribute("data-lineart-kind")).toBe(kind);
    }
  });

  it("палитра одинакова на телефоне и компьютере, нейросети и экспертное видео нейтральны", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={vi.fn()} />
      </LangProvider>,
    );
    for (const [kind, accent] of [["teleprompter", "text-cyan-700"], ["neural", "text-brand"], ["expert", "text-muted-foreground"], ["backing", "text-sky-700"], ["images", "text-emerald-700"], ["carousels", "text-rose-700"]] as const) {
      const art = screen.getByTestId("production-kind-" + kind).querySelector("[data-lineart-kind]");
      expect(art?.classList.contains(accent)).toBe(true);
      expect(art?.className).not.toMatch(/(?:max-)?lg:text-/);
      expect(art?.className).not.toMatch(/text-(?:violet|purple|amber|yellow)-/);
    }
  });

  it("группа меню называется «Мой контент»", () => {
    expect(ru.nav.production).toBe("Мой контент");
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

  it("клик по «Мой контент» всегда открывает сетку видов, подложки - только по карточке (1.439)", () => {
    const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const open = cab.slice(cab.indexOf("const openProduction = () => {"), cab.indexOf("const pickContentTab"));
    expect(open).toContain('setProductionView("grid")');
    // не openSection: с готовой партией он вёл на экран «done», где сетки нет
    expect(open).toContain('go("start")');
    expect(open).not.toContain('openSection("start")');
    expect(cab).not.toContain("sessionStorage.getItem(PRODUCTION_VIEW_KEY");
    expect(cab).toContain('useState<"grid" | "backing" | EditorKind>("grid")');
    expect(cab).toContain('if (kind === "backing" || isEditorKind(kind))');
    expect(cab).toContain('screen === "start" && isEditorKind(productionView)');
    expect(cab).toContain('onBrand={loaded && screen !== "onboard" ? () => openProduction() : undefined}');
  });
});
