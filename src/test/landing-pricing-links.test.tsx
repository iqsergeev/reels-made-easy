import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", async () => {
  const actual =
    await vi.importActual<typeof import("@tanstack/react-router")>("@tanstack/react-router");
  const React = await import("react");
  return {
    ...actual,
    Link: ({
      to,
      children,
      ...rest
    }: { to: string; children?: React.ReactNode } & Record<string, unknown>) =>
      React.createElement("a", { href: to, ...(rest as object) }, children),
  };
});
import { cleanup, render } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { Site } from "@/components/landing/site/Site";
import { ProductPage } from "@/components/landing/site/ProductPage";
import { siteCopy } from "@/components/landing/site/copy";
import { CONTENT } from "@/lib/landing-content";
import { PRODUCT_FAQ } from "@/lib/guides-content";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("ссылки на страницу цен", () => {
  for (const lang of ["ru", "en"] as const) {
    it(`шапка и подвал ведут на /credits-pricing (${lang})`, () => {
      const { container } = render(
        <LangProvider initialLang={lang} initialSource="saved">
          <Site>
            <main />
          </Site>
        </LangProvider>,
      );
      const label = lang === "ru" ? "Цены" : "Pricing";
      for (const sel of ["header nav", ".navmobile", "footer"]) {
        const link = container.querySelector(`${sel} a[href="/credits-pricing"]`);
        expect(link?.textContent).toBe(label);
      }
    });

    it(`страница видео с нейросетями ведёт на цены (${lang})`, () => {
      const { container } = render(
        <LangProvider initialLang={lang} initialSource="saved">
          <ProductPage id="neural" />
        </LangProvider>,
      );
      expect(container.querySelectorAll('main a[href="/credits-pricing"]').length).toBe(2);
    });
  }

  it("убраны устаревшие формулировки про оплату", () => {
    const text = JSON.stringify([
      CONTENT.ru.faq,
      CONTENT.en.faq,
      CONTENT.ru.freeAfter,
      CONTENT.en.freeAfter,
      PRODUCT_FAQ,
    ]);
    expect(text).not.toMatch(/пока не открыт|not open yet|available at launch/);
    const ru = siteCopy.ru.faq.find(([q]) => q === "Где посмотреть стоимость генерации?");
    expect(ru?.[1]).toContain("Цены");
    expect(ru?.[1]).not.toMatch(/Студи|тариф/);
  });
});
