import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SubscribeBar } from "@/components/cabinet/SubscribeBar";
import { TAB_BAR_HEIGHT_PX } from "@/components/cabinet/CabinetNav";
import { LangProvider } from "@/lib/i18n";

function renderBar() {
  const onSubscribe = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SubscribeBar onSubscribe={onSubscribe} />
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
    const button = screen.getByRole("button", { name: /Посмотреть подписку/ });
    expect(button.textContent).toContain("Посмотреть подписку");
    expect(button.textContent?.replaceAll("\u00A0", " ")).toContain("1 690 ₽/мес");
    expect(button.querySelector("svg")).not.toBeNull();
    expect(button.className).toMatch(/whitespace-normal/);
    expect(button.className).toMatch(/min-w-0/);
    expect(button.className).toMatch(/max-w-full/);
    expect(button.className).toMatch(/w-full/);
    button.click();
    expect(onSubscribe).toHaveBeenCalledOnce();
  });

  it("is a plain block, never sticky or floating over content", () => {
    renderBar();
    const region = screen.getByRole("region");
    const wrap = region.parentElement!;
    expect(wrap).toHaveAttribute("data-placement", "docked");
    expect(wrap.className).not.toMatch(/sticky|fixed|bottom-/);
    expect(region.className).toMatch(/rounded-xl/);
    expect(TAB_BAR_HEIGHT_PX).toBe(61);
  });
});

describe("useTextInputFocused helpers", () => {
  it("treats only editable text fields as keyboard fields", async () => {
    const { isTextEntry } = await import("@/lib/use-input-focus");
    const input = document.createElement("input");
    expect(isTextEntry(input)).toBe(true);
    input.readOnly = true;
    expect(isTextEntry(input)).toBe(false);
    const box = document.createElement("input");
    box.type = "checkbox";
    expect(isTextEntry(box)).toBe(false);
    expect(isTextEntry(document.createElement("textarea"))).toBe(true);
    expect(isTextEntry(document.createElement("button"))).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});
