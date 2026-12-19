import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyContentHeader } from "@/components/cabinet/MyContentTabs";
import { CREDIT_PRODUCTION_KINDS, NEURAL_EDITOR_ENABLED, PRODUCTION_KINDS, ProductionCreditsDialog, ProductionKindsGrid, isProductionKindOpen } from "@/components/cabinet/ProductionStart";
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

  it("без «Полного доступа» держит Картинки, Видео с нейросетями и Карусели визуально открытыми и зовёт окно о кредитах", () => {
    const onPick = vi.fn();
    const onRequireCredits = vi.fn();
    const grid = (legacyAccess: boolean) => (
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionKindsGrid onPick={onPick} onRequireCredits={onRequireCredits} waiting={2} legacyAccess={legacyAccess} />
      </LangProvider>
    );
    const { rerender } = render(grid(false));
    expect(screen.getByText("Что создаём?")).toBeInTheDocument();
    const ids = Array.from(document.querySelectorAll("[data-testid^=production-kind-]"))
      .map((el) => el.getAttribute("data-testid"))
      .filter((id) => id !== "production-kind-waiting");
    expect(ids).toEqual(PRODUCTION_KINDS.map((k) => "production-kind-" + k));
    for (const kind of CREDIT_PRODUCTION_KINDS) {
      const button = screen.getByTestId("production-kind-" + kind);
      expect(button).not.toHaveAttribute("data-locked");
      expect(button).toHaveAttribute("data-credit-gated", "true");
      expect(button).not.toHaveTextContent("Чуть позже");
      fireEvent.click(button);
      expect(onRequireCredits).toHaveBeenLastCalledWith(kind);
    }
    expect(onRequireCredits).toHaveBeenCalledTimes(CREDIT_PRODUCTION_KINDS.length);
    for (const kind of ["teleprompter", "expert"] as const) {
      const button = screen.getByTestId("production-kind-" + kind);
      expect(button).toHaveAttribute("data-locked", "true");
      expect(button).toHaveTextContent("Чуть позже");
      fireEvent.click(button);
    }
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("production-kind-backing"));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("backing");
    onPick.mockClear();
    onRequireCredits.mockClear();
    rerender(grid(true));
    for (const kind of ["teleprompter", "images", "neural", "carousels"] as const) {
      const button = screen.getByTestId("production-kind-" + kind);
      expect(button).not.toHaveAttribute("data-locked");
      expect(button).not.toHaveAttribute("data-credit-gated");
      fireEvent.click(button);
      expect(onPick).toHaveBeenLastCalledWith(kind);
    }
    expect(onRequireCredits).not.toHaveBeenCalled();
    expect(screen.getByTestId("production-kind-expert")).toHaveAttribute("data-locked", "true");
    expect(screen.getByTestId("production-kind-waiting")).toHaveTextContent("Ждут проверки: 2");
    expect(isProductionKindOpen("images")).toBe(false);
    expect(isProductionKindOpen("neural", true)).toBe(NEURAL_EDITOR_ENABLED);
  });

  it("у подтверждённого «Базового» открывает подложки и Яппинг, а кредитные форматы ведут в окно о кредитах", () => {
    const onPick = vi.fn();
    const onRequireCredits = vi.fn();
    render(<LangProvider initialLang="ru" initialSource="saved">
      <ProductionKindsGrid onPick={onPick} onRequireCredits={onRequireCredits} legacyAccess={false} yapingAccess />
    </LangProvider>);
    const tile = screen.getByTestId("production-kind-teleprompter");
    expect(tile).toHaveTextContent("Яппинг");
    expect(tile).not.toHaveAttribute("data-locked");
    fireEvent.click(tile);
    expect(onPick).toHaveBeenCalledExactlyOnceWith("teleprompter");
    for (const kind of CREDIT_PRODUCTION_KINDS) {
      const btn = screen.getByTestId("production-kind-" + kind);
      expect(btn).not.toHaveAttribute("data-locked");
      expect(btn).toHaveAttribute("data-credit-gated", "true");
      expect(btn).not.toHaveTextContent("Чуть позже");
      fireEvent.click(btn);
      expect(onRequireCredits).toHaveBeenLastCalledWith(kind);
    }
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("production-kind-expert")).toHaveAttribute("data-locked", "true");
  });

  it("окно «Нужны кредиты» объясняет про подписку «Полный доступ» и ведёт к оформлению", () => {
    const onOpenChange = vi.fn();
    const onSubscribe = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ProductionCreditsDialog open onOpenChange={onOpenChange} onSubscribe={onSubscribe} />
      </LangProvider>,
    );
    const dialog = screen.getByTestId("production-credits-paywall");
    expect(dialog).toHaveTextContent("Нужны кредиты");
    expect(dialog).toHaveTextContent("Для этого формата нужны кредиты - они доступны в подписке «Полный доступ».");
    expect(dialog).not.toHaveTextContent(/тариф|—|kie/i);
    fireEvent.click(screen.getByTestId("production-credits-subscribe"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onSubscribe).toHaveBeenCalledTimes(1);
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
      expect(tile.getAttribute("aria-description")).toBe(kind === "teleprompter" ? ru.subscriptionPage.launch.yapingDescription : ru.myContent.kinds[kind].body);
      expect(tile.innerHTML).not.toMatch(/lg:order-|lg:aspect-square|lg:bg-\[#171717\]/);
      const art = tile.querySelector("[data-lineart-kind] svg");
      expect(art?.classList.contains("lg:w-24")).toBe(true);
      expect(art?.classList.contains("lg:h-16")).toBe(true);
      expect(tile.firstElementChild?.textContent).toContain(kind === "teleprompter" ? ru.subscriptionPage.launch.yaping : ru.myContent.kinds[kind].title);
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
    expect(cab).toContain('(kind === "backing" || isEditorKind(kind)) && isProductionKindOpen(kind, legacyProductionAccess, yapingAccess)');
    expect(cab).toContain('screen === "start" && isEditorKind(productionView)');
    expect(cab).toContain('onBrand={loaded && screen !== "onboard" ? () => openProduction() : undefined}');
  });
});
