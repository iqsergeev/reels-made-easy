import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WorkshopProductSwitcher } from "@/components/cabinet/WorkshopProducts";
import { LangProvider } from "@/lib/i18n";
import { cabinetDict } from "@/lib/cabinet-i18n";
import { WORKSHOP_PRODUCTS, isWorkshopProductActive } from "@/lib/workshop-products";

const toastMock = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toastMock(...a) }));

afterEach(() => {
  cleanup();
  toastMock.mockReset();
});

const wrap = (node: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("workshop products row", () => {
  it("title «Цех» and 5 chips in order, no section subtitle, no «Все продукты»", () => {
    wrap(<WorkshopProductSwitcher value="backing" />);
    expect(screen.getByRole("heading", { name: "Производство" })).toBeTruthy();
    expect(screen.queryByTestId("workshop-section-name")).toBeNull();
    const ids = screen.getAllByRole("button").map((b) => b.getAttribute("data-testid"));
    expect(ids).toEqual(WORKSHOP_PRODUCTS.map((p) => `workshop-chip-${p}`));
    expect(ids).toEqual([
      "workshop-chip-backing",
      "workshop-chip-expert",
      "workshop-chip-cuts",
      "workshop-chip-neural",
      "workshop-chip-carousels",
    ]);
    expect(screen.getByTestId("workshop-chip-backing").textContent).toContain("С подложкой");
    // «Тренды» ушли из «Производства» в отдельный пункт меню «В тренде» (1.437).
    expect(screen.queryByTestId("workshop-chip-trend")).toBeNull();
    expect(screen.getByTestId("workshop-chip-neural").textContent).toContain("Видео");
    expect(screen.getByTestId("workshop-chip-carousels").textContent).toContain("Карусели");
    expect(screen.getByTestId("workshop-chip-backing").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByText(/Все продукты|Изменить профиль|Возможности xReels|Видео с подложкой/)).toBeNull();
  });

  it("only «С подложкой» is open, the others are locked and show a hint", () => {
    expect(WORKSHOP_PRODUCTS.filter(isWorkshopProductActive)).toEqual(["backing"]);
    wrap(<WorkshopProductSwitcher value="backing" />);
    for (const p of ["expert", "cuts", "neural", "carousels"]) {
      const b = screen.getByTestId(`workshop-chip-${p}`);
      expect(b.getAttribute("aria-disabled")).toBe("true");
      expect(b.getAttribute("data-locked")).toBe("true");
      fireEvent.click(b);
    }
    expect(toastMock).toHaveBeenCalledTimes(4);
    expect(toastMock).toHaveBeenCalledWith("Этот формат скоро откроется", expect.anything());
    fireEvent.click(screen.getByTestId("workshop-chip-backing"));
    expect(toastMock).toHaveBeenCalledTimes(4);
  });

  it("keeps the «Ждут проверки» badge on the open chip", () => {
    wrap(<WorkshopProductSwitcher value="backing" waiting={{ backing: 3 }} />);
    expect(screen.getByTestId("workshop-product-waiting-backing").textContent).toBe("Ждут проверки: 3");
  });

  it("copy: short dash only, no «ниша», no third-party names", () => {
    for (const lang of ["ru", "en"] as const) {
      const text = JSON.stringify(cabinetDict(lang).workshopProducts);
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toMatch(/ниш|zernio|openai|gpt|sora|veo|kling|runway/i);
    }
  });
});
