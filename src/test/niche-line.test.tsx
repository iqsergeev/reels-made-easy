import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NicheLine, GalleryHooksStep } from "@/components/cabinet/GalleryHooksStep";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("NicheLine", () => {
  it("shows the direction and «Изменить направление»", () => {
    const onOpen = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <NicheLine nicheLabel="Недвижимость · Риелтор" hasNiche onOpenNiche={onOpen} />
      </LangProvider>,
    );
    expect(screen.getByTestId("niche-line").textContent).toContain("твоё направление: Недвижимость · Риелтор");
    expect(screen.getByTestId("niche-line").textContent).not.toMatch(/ниш/i);
    fireEvent.click(screen.getByRole("button", { name: "Изменить направление" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("GalleryHooksStep does not repeat the direction when hideNiche", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GalleryHooksStep hideNiche nicheLabel="Недвижимость" hasNiche selected={[]} onOpenNiche={vi.fn()} onApply={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.queryByText(/Хуки напишем под твоё направление/)).toBeNull();
  });
});
