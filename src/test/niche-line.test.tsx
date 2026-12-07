import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { GalleryHooksStep } from "@/components/cabinet/GalleryHooksStep";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("GalleryHooksStep", () => {
  it("does not repeat the direction when hideNiche", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <GalleryHooksStep hideNiche nicheLabel="Недвижимость" hasNiche selected={[]} onOpenNiche={vi.fn()} onApply={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.queryByText(/Хуки напишем под твоё направление/)).toBeNull();
    expect(screen.queryByText("Изменить профиль")).toBeNull();
  });
});
