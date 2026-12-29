import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("@/lib/credits.functions", () => ({ getMyCredits: vi.fn(async () => ({ ok: false })) }));

import { CreditsBalanceView } from "@/components/cabinet/CreditsBalance";
import { LangProvider } from "@/lib/i18n";
import { creditsMinPrices, formatMinCredits } from "@/lib/credits-min-prices";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";

afterEach(cleanup);

const credits = { balance: 1875, allowance: 2500, periodEnd: "2027-01-11T10:00:00.000Z" };

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

describe("«ИИ-лимит» в меню", () => {
  it("row shows this user's remaining credits and a bar", () => {
    wrap(<CreditsBalanceView credits={credits} open={false} onOpenChange={() => {}} onOpenSubscription={() => {}} />);
    const row = screen.getByTestId("credits-row");
    expect(row).toHaveTextContent("ИИ-лимит");
    expect(screen.getByTestId("credits-row-value")).toHaveTextContent("1 875");
    expect(screen.getAllByTestId("credits-bar-fill")[0]).toHaveStyle({ width: "75%" });
  });

  it("window: balance of the month, percent, coverage and a subscription button that charges nothing", () => {
    const onSub = vi.fn();
    const onOpen = vi.fn();
    const catalog = buildPublicCreditsPricingCatalog({ activeProviders: ["kie"], fxRate: 90 });
    const mins = creditsMinPrices(catalog);
    const cheapestImage = Math.min(...catalog.categories.find((c) => c.id === "image")!.items.map((i) => i.creditsPerUnit));
    expect(mins.image).toBe(cheapestImage);
    wrap(<CreditsBalanceView credits={credits} minPrices={mins} open onOpenChange={onOpen} onOpenSubscription={onSub} />);
    const dlg = screen.getByTestId("credits-dialog");
    expect(within(dlg).getByText("Баланс кредитов")).toBeInTheDocument();
    expect(within(dlg).getByTestId("credits-balance")).toHaveTextContent("1 875");
    expect(dlg).toHaveTextContent("из 2 500 кредитов");
    expect(within(dlg).getByTestId("credits-used")).toHaveTextContent("Израсходовано 25%");
    for (const id of ["image", "video", "avatar", "oki"] as const) {
      expect(mins[id]).toBeGreaterThan(0);
      expect(within(dlg).getByTestId(`credits-price-${id}`)).toHaveTextContent(formatMinCredits(mins[id]!, "ru"));
    }
    expect(formatMinCredits(1, "ru")).toBe("от 1 кредита");
    expect(formatMinCredits(6, "ru")).toBe("от 6 кредитов");
    expect(within(dlg).getByTestId("credits-pricing-note")).toHaveTextContent("Точная цена видна на кнопке перед запуском генерации");
    const text = dlg.textContent ?? "";
    expect(text).not.toMatch(/за штуку|Kie\.ai|Zernio/i);
    expect(text).not.toMatch(/[—–]/);
    expect(text).not.toMatch(/тариф|Вы |вас/i);
    fireEvent.click(within(dlg).getByTestId("credits-cta"));
    expect(onSub).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(false);
  });

  it("clicks inside do not bubble to the drawer except the subscription button", () => {
    const parent = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <div onClick={parent}>
          <CreditsBalanceView credits={credits} open={false} onOpenChange={() => {}} onOpenSubscription={() => {}} />
        </div>
      </LangProvider>,
    );
    fireEvent.click(screen.getByTestId("credits-row"));
    expect(parent).not.toHaveBeenCalled();
  });
});
