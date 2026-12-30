import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
  createServerFn: () => ({
    middleware: function () { return this; },
    inputValidator: function () { return this; },
    handler: (fn: unknown) => fn,
  }),
}));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

import { AutopostCalendar, scrollCabinetMainToTop } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";

const now = new Date("2026-11-16T07:00:00.000Z");

function item(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
  return {
    id: over.id ?? "1",
    hook: over.hook ?? "Хук про Челентано",
    kind: over.kind ?? "reach",
    caption: over.caption ?? "Описание ролика",
    codeWord: over.codeWord ?? "",
    reward: over.reward ?? "",
    lang: "ru",
    scheduledFor: over.scheduledFor ?? "2026-11-16T06:00:00.000Z",
    publishStatus: over.publishStatus ?? "draft",
    url: over.url ?? "https://example.test/watch.mp4",
    downloadUrl: over.downloadUrl ?? "https://example.test/watch.mp4?download",
  };
}

function renderCalendar(items: CabinetCalendarItem[] = [item()]) {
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
        onDeleteReel={async () => ({ ok: true })}
        now={now}
      />
    </LangProvider>,
  );
  return onAddReels;
}

/** Ячейка «Всего» в сетке «Выходы по дням» медиаплана: «пн, 16 нояб.: 2 выхода». */
const dayCell = (n: number) =>
  screen.getAllByRole("button").find((b) => new RegExp(`, ${n} [^:]+: `).test(b.getAttribute("aria-label") ?? ""))!;

function resetUrl() {
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
}

afterEach(() => {
  cleanup();
  resetUrl();
});

describe("AutopostCalendar day screen", () => {
  it("opens the day screen from a date tap, with that day's reels and actions", () => {
    renderCalendar([
      item(),
      item({
        id: "2",
        hook: "Хук из галереи",
        kind: "regular",
        scheduledFor: "2026-11-16T10:00:00.000Z",
        url: "",
        downloadUrl: "",
      }),
    ]);
    expect(dayCell(16)).toHaveAccessibleName("пн, 16 нояб.: 2 выхода");

    fireEvent.click(dayCell(16));

    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    const dayScreen = screen.getByTestId("mediaplan-day");
    expect(dayScreen).toBeInTheDocument();
    expect(dayScreen.className).not.toMatch(/max-w-\[420px\]/);
    // Пока кадр не загрузился, на превью видна заглушка с хуком, а не чёрный прямоугольник.
    expect(dayScreen.querySelector("[data-reel-fallback]")?.textContent).toContain("Хук про Челентано");
    expect(screen.queryByText("Хук из галереи")).toBeNull();
    expect(screen.getByText("Охватный")).toBeInTheDocument();
    expect(screen.getByText("С заголовками")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Смотреть/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Сохранить/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Удалить/ })).toHaveLength(2);
    // Медиаплан уходит с экрана дня.
    expect(screen.queryByTestId("mediaplan")).toBeNull();
    expect(window.location.search).toBe("?day=2026-11-16");
  });

  it("closes the day on Back and on the browser back button", () => {
    renderCalendar();
    fireEvent.click(dayCell(16));
    expect(window.location.search).toBe("?day=2026-11-16");
    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.getByTestId("mediaplan-tabs")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("opens a day from ?day= and keeps other search params", () => {
    window.history.replaceState({}, "", `${window.location.pathname}?studio=reach&day=2026-11-16`);
    renderCalendar();
    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    expect(screen.getByText("Охватный")).toBeInTheDocument();
    expect(new URLSearchParams(window.location.search).get("studio")).toBe("reach");
    expect(new URLSearchParams(window.location.search).get("day")).toBe("2026-11-16");
  });

  it("closes the day when the browser fires popstate", () => {
    renderCalendar();
    fireEvent.click(dayCell(16));
    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    act(() => {
      window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.getByTestId("mediaplan-tabs")).toBeInTheDocument();
  });

  it("shows «Добавить ролики» on an empty future day", () => {
    const onAddReels = renderCalendar();
    fireEvent.click(dayCell(20));
    expect(screen.getByText("В этот день роликов нет.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Добавить ролики" }));
    expect(onAddReels).not.toHaveBeenCalled();
    expect(screen.getByTestId("mediaplan-add-dialog")).toBeInTheDocument();
    expect(window.location.search).toBe("?day=2026-11-20");
  });

  it("scrolls the overflow parent to the top when the day screen opens", () => {
    const scroller = document.createElement("div");
    Object.defineProperty(scroller, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(scroller, "clientHeight", { value: 600, configurable: true });
    scroller.style.overflowY = "auto";
    const day = document.createElement("div");
    day.setAttribute("data-testid", "mediaplan-day");
    scroller.appendChild(day);
    document.body.appendChild(scroller);
    const scrollTo = vi.fn();
    scroller.scrollTo = scrollTo;
    scrollCabinetMainToTop();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    scroller.remove();
  });
});
