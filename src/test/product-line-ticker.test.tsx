import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductLineTicker } from "@/components/landing/ProductLineTicker";
import { PRODUCT_LINE } from "@/lib/product-line";

describe("product line ticker", () => {
  it("lists the full xReels product line from the shared config", () => {
    render(<ProductLineTicker lang="ru" />);
    const ticker = screen.getByTestId("product-line-ticker");
    for (const item of PRODUCT_LINE) expect(ticker.textContent).toContain(item.ru);
    expect(ticker.textContent).toContain("OKI - контент-ассистент");
    expect(ticker.textContent).not.toContain("Кодовое слово");
    expect(ticker.textContent).not.toMatch(/продюсер|—/);
  });

  it("has two identical halves so the loop has no jump", () => {
    const { container } = render(<ProductLineTicker lang="en" />);
    const halves = container.querySelectorAll(".product-ticker-half");
    expect(halves).toHaveLength(2);
    expect(halves[0]!.textContent).toBe(halves[1]!.textContent);
    expect(halves[1]!.getAttribute("aria-hidden")).toBe("true");
  });

  it("marks only items the UI keeps under «Скоро»", () => {
    expect(PRODUCT_LINE.filter((i) => i.soon).map((i) => i.id)).toEqual(["expert", "cuts", "trend", "neural", "carousels"]);
  });

  it("stops and scrolls inside itself when motion is reduced", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.product-ticker \{ overflow-x: auto; \}/);
    const index = readFileSync("src/routes/index.tsx", "utf8");
    expect(index).toContain("<ProductLineTicker");
  });
});
