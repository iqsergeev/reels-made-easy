import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WorkshopProductGrid, WorkshopProductSwitcher } from "@/components/cabinet/WorkshopProducts";
import { LangProvider } from "@/lib/i18n";
import { cabinetDict } from "@/lib/cabinet-i18n";
import {
  WORKSHOP_PRODUCTS,
  WORKSHOP_PRODUCT_KEY,
  readWorkshopProduct,
  saveWorkshopProduct,
} from "@/lib/workshop-products";

const toastMock = vi.fn();
vi.mock("sonner", () => ({ toast: (...a: unknown[]) => toastMock(...a) }));

afterEach(() => {
  cleanup();
  toastMock.mockReset();
  localStorage.clear();
});

const wrap = (node: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("workshop products", () => {
  it("lists 5 products in order, only «Видео с подложкой» opens", () => {
    const onOpen = vi.fn();
    wrap(<WorkshopProductGrid onOpen={onOpen} />);
    const ids = screen.getAllByRole("button").map((b) => b.getAttribute("data-testid"));
    expect(ids).toEqual(WORKSHOP_PRODUCTS.map((p) => `workshop-product-${p}`));
    expect(screen.getByTestId("workshop-product-backing").textContent).toContain("Видео с подложкой");
    fireEvent.click(screen.getByTestId("workshop-product-backing"));
    expect(onOpen).toHaveBeenCalledWith("backing");
    for (const p of ["expert", "cuts", "trend", "neural"]) {
      const b = screen.getByTestId(`workshop-product-${p}`);
      expect(b.getAttribute("aria-disabled")).toBe("true");
      expect(b.textContent).toContain("Скоро");
      fireEvent.click(b);
    }
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(toastMock).toHaveBeenCalledWith("Этот формат скоро откроется", expect.anything());
  });

  it("switcher: «Все продукты» and locked chips", () => {
    const onAll = vi.fn();
    const onChange = vi.fn();
    wrap(<WorkshopProductSwitcher value="backing" onChange={onChange} onAll={onAll} />);
    fireEvent.click(screen.getByTestId("workshop-all-products"));
    expect(onAll).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("workshop-chip-expert"));
    expect(onChange).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalled();
    expect(screen.getByTestId("workshop-chip-backing").getAttribute("aria-pressed")).toBe("true");
  });

  it("remembers the last product, «Все продукты» returns to the grid", () => {
    expect(readWorkshopProduct()).toBeNull();
    saveWorkshopProduct("backing");
    expect(readWorkshopProduct()).toBe("backing");
    saveWorkshopProduct(null);
    expect(readWorkshopProduct()).toBeNull();
    localStorage.setItem(WORKSHOP_PRODUCT_KEY, "expert");
    expect(readWorkshopProduct()).toBeNull();
  });

  it("copy: short dash only, no «ниша», no third-party names", () => {
    for (const lang of ["ru", "en"] as const) {
      const text = JSON.stringify(cabinetDict(lang).workshopProducts);
      expect(text).not.toMatch(/[—–]/);
      expect(text).not.toMatch(/ниш|zernio|openai|gpt|sora|veo|kling|runway/i);
    }
  });
});
