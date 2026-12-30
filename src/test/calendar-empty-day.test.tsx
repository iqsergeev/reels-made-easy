import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })),
  createGeneration: vi.fn(),
  setGeneratedHidden: vi.fn(),
  scheduleGeneratedContent: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
  createServerFn: () => ({
    middleware: function () {
      return this;
    },
    inputValidator: function () {
      return this;
    },
    handler: (fn: unknown) => fn,
  }),
}));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));
vi.mock("@/lib/calendar-reel.functions", () => ({
  rescheduleCalendarReel: vi.fn(),
  unscheduleCalendarReel: vi.fn(),
  deleteCalendarReel: vi.fn(),
}));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import { LangProvider } from "@/lib/i18n";

// 16 Nov 2026, 10:00 MSK. One reel on 17 Nov 09:00 MSK.
const now = new Date("2026-11-16T07:00:00.000Z");
const items = [
  {
    id: "1",
    hook: "Хук",
    kind: "regular" as const,
    caption: "Хук",
    codeWord: "",
    reward: "",
    lang: "ru" as const,
    scheduledFor: "2026-11-17T06:00:00.000Z",
    publishStatus: "draft",
    url: "",
    downloadUrl: "",
  },
];

function renderCalendar() {
  const onAddReels = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopostCalendar
        tab="calendar"
        items={items}
        autopostActive={false}
        onOpenProfile={() => undefined}
        onCreate={() => undefined}
        onAddReels={onAddReels}
        now={now}
      />
    </LangProvider>,
  );
  return onAddReels;
}

/** Ячейка «Всего» в сетке «Выходы по дням» медиаплана. */
const day = (n: number) =>
  screen
    .getAllByRole("button")
    .find((b) => new RegExp(`, ${n} [^:]+: `).test(b.getAttribute("aria-label") ?? ""))!;

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

describe("AutopostCalendar empty day", () => {
  it("offers «Добавить ролики» on an empty future day and opens the add dialog", () => {
    const onAddReels = renderCalendar();
    fireEvent.click(day(20));
    expect(screen.getByText("В этот день роликов нет.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Добавить ролики" }));
    expect(onAddReels).not.toHaveBeenCalled();
    expect(screen.getByTestId("mediaplan-add-dialog")).toBeInTheDocument();
  });

  it("offers it on an empty today too", () => {
    renderCalendar();
    fireEvent.click(day(16));
    expect(screen.getByRole("button", { name: "Добавить ролики" })).toBeInTheDocument();
  });

  it("shows nothing new on a past empty day", () => {
    renderCalendar();
    // 10 ноября - прошлая неделя: листаем сетку назад.
    fireEvent.click(screen.getAllByRole("button", { name: "Неделя назад" })[0]!);
    fireEvent.click(day(10));
    expect(screen.getByText("В этот день роликов нет.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Добавить ролики" })).toBeNull();
  });

  it("does not show it on a day with reels", () => {
    renderCalendar();
    fireEvent.click(day(17));
    expect(screen.queryByRole("button", { name: "Добавить ролики" })).toBeNull();
  });
});
