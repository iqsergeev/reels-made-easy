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

  it("sits flush on the bottom edge on mobile (no tab bar since 1.62), full width", () => {
    renderBar();
    const region = screen.getByRole("region");
    const sticky = region.parentElement!;
    expect(sticky.className).toContain("bottom-0");
    expect(sticky.className).toContain("pb-[env(safe-area-inset-bottom)]");
    expect(sticky.className).not.toMatch(/61px|68px/);
    expect(sticky.className).toMatch(/\bfixed\b/);
    expect(sticky.className).toMatch(/inset-x-0/);
    expect(sticky.className).toMatch(/lg:sticky/);
    expect(region.className).toMatch(/rounded-none/);
    expect(TAB_BAR_HEIGHT_PX).toBe(61);
  });
});
