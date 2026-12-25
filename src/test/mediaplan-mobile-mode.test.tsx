import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MediaPlan } from "@/components/cabinet/MediaPlan";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const nowMs = new Date("2026-12-28T08:00:00+03:00").getTime();
const today = "2026-12-28";

const reel = (id: string, scheduledFor: string, hook: string): CabinetCalendarItem => ({
  id,
  hook,
  kind: "regular",
  caption: hook,
  codeWord: "",
  reward: "",
  lang: "ru",
  scheduledFor,
  publishStatus: "draft",
  url: "",
  downloadUrl: "",
});

const items = [
  reel("a", "2026-12-28T09:00:00+03:00", "Утренний ролик"),
  reel("b", "2026-12-30T13:00:00+03:00", "Ролик в среду"),
];

function mount(onOpenDay = vi.fn(), onCreate = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MediaPlan
        items={items}
        nowMs={nowMs}
        today={today}
        connected={["instagram", "tiktok"]}
        handles={{ instagram: "alex.sergeev_live" }}
        views={null}
        slotsText="Слоты: 09:00, 13:00 и 18:00 по Москве"
        slots={["09:00", "13:00", "18:00"]}
        reelCard={(it) => (
          <div key={it.id} data-testid="desktop-list-card">
            {it.hook}
          </div>
        )}
        onOpenDay={onOpenDay}
        onCreate={onCreate}
      />
    </LangProvider>,
  );
  return { onOpenDay, onCreate };
}

afterEach(() => cleanup());

describe("Мобильный Медиаплан 1.655: переключатель «По дням | Списком»", () => {
  it("по умолчанию «По дням»: карточки выбранного дня и свободные слоты, без дубля ленты «В плане по дням»", () => {
    const { onOpenDay } = mount();
    const mobile = screen.getByTestId("mediaplan-mobile-week");
    const mode = within(mobile).getByTestId("mediaplan-mobile-mode");
    expect(within(mode).getByRole("tab", { name: "По дням" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(mobile).getAllByText("Утренний ролик").length).toBeGreaterThan(0);
    expect(within(mobile).queryByTestId("mediaplan-mobile-list")).toBeNull();

    // Свободные слоты сегодня: 13:00 и 18:00 (09:00 занят)
    const free = within(mobile).getAllByTestId("mediaplan-mobile-free-slot");
    expect(free.map((el) => el.textContent)).toEqual([
      expect.stringContaining("13:00"),
      expect.stringContaining("18:00"),
    ]);
    fireEvent.click(within(free[0]!).getByRole("button", { name: /Поставить ролик/ }));
    expect(onOpenDay).toHaveBeenCalledWith("2026-12-28");

    // Нет подписи «Превью 9:16» в мобильных карточках
    expect(within(mobile).queryByText("Превью 9:16")).toBeNull();
  });

  it("«Списком» показывает компактную ленту всех запланированных постов по дням", () => {
    mount();
    const mobile = screen.getByTestId("mediaplan-mobile-week");
    fireEvent.click(within(mobile).getByRole("tab", { name: "Списком" }));
    const list = within(mobile).getByTestId("mediaplan-mobile-list");
    expect(within(list).getAllByText("Утренний ролик").length).toBeGreaterThan(0);
    expect(within(list).getAllByText("Ролик в среду").length).toBeGreaterThan(0);
    expect(within(mobile).queryByTestId("mediaplan-mobile-free-slot")).toBeNull();
    // Лента под доской на телефоне скрыта, на десктопе остаётся
    const desktopList = screen
      .getAllByTestId("desktop-list-card")[0]!
      .closest('[class~="md:block"]')!;
    expect(desktopList.className).toContain("hidden");
    expect(desktopList.className).toContain("md:block");
  });

  it("десктопная доска «Выходы по дням» с картинками сохранена", () => {
    mount();
    const week = screen.getByTestId("mediaplan-week");
    expect(within(week).getByRole("heading", { name: "Выходы по дням" })).toBeInTheDocument();
    const board =
      week.querySelector(".md\\:block.overflow-x-auto") ??
      week.querySelector("[class*='md:block']");
    expect(board).not.toBeNull();
    expect(board!.className).toContain("hidden");
    expect(board!.querySelector(".grid-cols-7")).not.toBeNull();
    expect(within(board as HTMLElement).getAllByText("Утренний ролик").length).toBeGreaterThan(0);
    // Мобильный блок скрыт на md+
    expect(screen.getByTestId("mediaplan-mobile-week").className).toContain("md:hidden");
    const src = readFileSync(
      join(__dirname, "..", "components", "cabinet", "MediaPlan.tsx"),
      "utf8",
    );
    expect(src).toContain("Десктоп: 7-колоночная недельная доска");
  });
});
