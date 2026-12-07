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
  it("title «Возможности xReels» and 5 chips in order, no «Все продукты»", () => {
    wrap(<WorkshopProductSwitcher value="backing" />);
    expect(screen.getByRole("heading", { name: "Возможности xReels" })).toBeTruthy();
    const ids = screen.getAllByRole("button").map((b) => b.getAttribute("data-testid"));
    expect(ids).toEqual(WORKSHOP_PRODUCTS.map((p) => `workshop-chip-${p}`));
    expect(screen.getByTestId("workshop-chip-backing").textContent).toContain("Видео с подложкой");
    expect(screen.getByTestId("workshop-chip-backing").getAttribute("aria-current")).toBe("page");
    expect(screen.queryByText(/Все продукты|Изменить профиль/)).toBeNull();
  });

  it("only «Видео с подложкой» is open, the others are locked and show a hint", () => {
    expect(WORKSHOP_PRODUCTS.filter(isWorkshopProductActive)).toEqual(["backing"]);
    wrap(<WorkshopProductSwitcher value="backing" />);
    for (const p of ["expert", "cuts", "trend", "neural"]) {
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
