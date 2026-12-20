import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StatsPaywall } from "@/components/cabinet/StatsPaywall";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("StatsPaywall - кнопка «Оформить подписку»", () => {
  it("нажатие вызывает открытие окна подписки, заголовок без противоречия", () => {
    const onSubscribe = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StatsPaywall onSubscribe={onSubscribe}>
          <div>превью</div>
        </StatsPaywall>
      </LangProvider>,
    );
    const card = screen.getByTestId("stats-paywall-card");
    expect(card.textContent).toContain("Статистика доступна по подписке");
    expect(card.textContent).not.toContain("в полном доступе");
    expect(card.innerHTML).not.toMatch(/тариф|Цех|[\u2013\u2014]/);
    fireEvent.click(screen.getByTestId("stats-paywall-subscribe"));
    expect(onSubscribe).toHaveBeenCalledTimes(1);
  });

  it("окно подписки в кабинете показывается поверх любого раздела, включая статистику", () => {
    const src = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(src).toContain("<StatsPaywall onSubscribe={openSubscriptionOverlay}>");
    expect(src).not.toMatch(/billingOverlay && screen === "chat"/);
    expect(src).toMatch(/\{billingOverlay && \(\s*<div[\s\S]{0,600}data-testid="billing-overlay"/);
  });

  it("английский заголовок исправлен", () => {
    const en = readFileSync("src/lib/cabinet-i18n/en.ts", "utf8");
    expect(en).toContain('paywallTitle: "Statistics is available with a subscription"');
    expect(en).not.toContain("in full access");
  });
});
