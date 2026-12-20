import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { PriceTag } from "@/components/cabinet/PriceTag";
import { PromoBanner } from "@/components/cabinet/PromoBanner";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wrap = (ui: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{ui}</LangProvider>);

describe("цена с скидкой", () => {
  it("зачёркнутая цена вдвое выше, текущая крупно, бейдж и срок", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00+03:00"));
    wrap(<PriceTag price="1 690 ₽" suffix="в месяц" />);
    expect(screen.getByTestId("price-old").textContent).toBe("3\u00a0380\u00a0₽");
    expect(screen.getByTestId("price-now").textContent).toBe("1\u00a0690\u00a0₽");
    expect(screen.getByTestId("discount-badge").textContent).toBe("скидка 50%");
    expect(screen.getByTestId("price-note").textContent).toBe("Цена действует в декабре");
    expect(screen.getByTestId("price-tag").textContent).not.toMatch(/—/);
  });

  it("после 31.12.2026 23:59 МСК зачёркивание, бейдж и баннер прячутся", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-01T00:05:00+03:00"));
    wrap(
      <>
        <PriceTag price="1 690 ₽" />
        <PromoBanner onGet={() => undefined} />
      </>,
    );
    expect(screen.queryByTestId("price-old")).toBeNull();
    expect(screen.queryByTestId("discount-badge")).toBeNull();
    expect(screen.queryByTestId("promo-banner")).toBeNull();
    expect(screen.getByTestId("price-now").textContent).toBe("1\u00a0690\u00a0₽");
  });

  it("баннер: заголовок, срок и кнопка ведут к оплате", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00+03:00"));
    const onGet = vi.fn();
    wrap(<PromoBanner onGet={onGet} />);
    const b = screen.getByTestId("promo-banner");
    expect(b.textContent).toContain("Скидка 50% на подписку xReels");
    expect(b.textContent).toContain("Цена действует в декабре");
    fireEvent.click(screen.getByTestId("promo-banner-button"));
    expect(onGet).toHaveBeenCalled();
    expect(b.textContent).not.toMatch(/—|chatplace/i);
  });
});

describe("английская версия", () => {
  it("бейдж, срок и цена в долларах", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T12:00:00+03:00"));
    render(
      <LangProvider initialLang="en" initialSource="saved">
        <PriceTag price="$19.40" suffix="a month" />
      </LangProvider>,
    );
    expect(screen.getByTestId("price-old").textContent).toBe("$38.80");
    expect(screen.getByTestId("discount-badge").textContent).toBe("50% off");
    expect(screen.getByTestId("price-note").textContent).toBe("Price valid in December");
  });
});
