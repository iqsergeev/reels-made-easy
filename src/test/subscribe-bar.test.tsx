import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SubscribeBar } from "@/components/cabinet/SubscribeBar";
import { TAB_BAR_HEIGHT_PX } from "@/components/cabinet/CabinetNav";
import { LangProvider } from "@/lib/i18n";

function renderBar() {
  const onSubscribe = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SubscribeBar aboveTabBar onSubscribe={onSubscribe} />
    </LangProvider>,
  );
  return { onSubscribe };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("SubscribeBar", () => {
  it("shows the price inside the mobile button and stays shrinkable", () => {
    const { onSubscribe } = renderBar();
    const button = screen.getByRole("button", { name: /Оформить подписку/ });
    expect(button.textContent).toContain("Оформить подписку");
    expect(button.textContent?.replaceAll("\u00A0", " ")).toContain("1 590 ₽/мес");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.className).toMatch(/whitespace-normal/);
    expect(button.className).toMatch(/min-w-0/);
    expect(button.className).toMatch(/max-w-full/);
    expect(button.className).toMatch(/w-full/);
    button.click();
    expect(onSubscribe).toHaveBeenCalledOnce();
  });

  it("sits above the bottom bar on mobile and desktop without colliding with it", () => {
    renderBar();
    const region = screen.getByRole("region");
    const sticky = region.parentElement!;
    expect(sticky.className).toContain("bottom-[calc(4.5rem+env(safe-area-inset-bottom))]");
    expect(sticky.className).toContain("lg:bottom-20");
    expect(sticky.className).toContain("sticky");
    expect(region.className).toMatch(/rounded-xl/);
    expect(TAB_BAR_HEIGHT_PX).toBe(61);
  });
});
