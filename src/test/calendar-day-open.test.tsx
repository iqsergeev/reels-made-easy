import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/posting-slots.functions", () => ({ savePostingSlots: vi.fn() }));
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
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
    expect(screen.queryByText("Хук про Челентано")).toBeNull();
    expect(screen.getByRole("button", { name: "16, 2 ролика" })).toHaveClass("min-h-[58px]");

    fireEvent.click(screen.getByRole("button", { name: "16, 2 ролика" }));

    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    expect(screen.queryByText("Хук про Челентано")).toBeNull();
    expect(screen.queryByText("Хук из галереи")).toBeNull();
    expect(screen.getByText("Охватный")).toBeInTheDocument();
    expect(screen.getByText("С заголовками")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Смотреть/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Скачать/ })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Удалить/ })).toHaveLength(2);
    // Сетка месяца уходит с экрана дня.
    expect(screen.queryByRole("button", { name: "Предыдущий месяц" })).toBeNull();
    expect(window.location.search).toBe("?day=2026-11-16");
  });

  it("closes the day on Back and on the browser back button", () => {
    renderCalendar();
    fireEvent.click(screen.getByRole("button", { name: "16, 1 ролик" }));
    expect(window.location.search).toBe("?day=2026-11-16");
    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.getByRole("button", { name: "Предыдущий месяц" })).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: "16, 1 ролик" }));
    expect(screen.getByRole("button", { name: "Назад" })).toBeInTheDocument();
    act(() => {
      window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    expect(screen.getByRole("button", { name: "Предыдущий месяц" })).toBeInTheDocument();
  });

  it("shows «Добавить ролики» on an empty future day", () => {
    const onAddReels = renderCalendar();
    fireEvent.click(screen.getByRole("button", { name: "20" }));
    expect(screen.getByText("В этот день роликов нет.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Добавить ролики" }));
    expect(onAddReels).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe("?day=2026-11-20");
  });
});
