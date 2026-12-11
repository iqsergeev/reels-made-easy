import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { CalendarReelKind } from "@/lib/calendar-reel-kind";
import { LangProvider } from "@/lib/i18n";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

const now = new Date("2026-11-16T12:00:00+03:00");

function item(over: Partial<CabinetCalendarItem> & { kind: CalendarReelKind; scheduledFor: string }): CabinetCalendarItem {
  return {
    id: over.id ?? `id-${over.scheduledFor}`,
    hook: over.hook ?? "Хук ролика",
    caption: over.caption ?? "Описание ролика",
    codeWord: over.codeWord ?? "",
    reward: over.reward ?? "",
    lang: "ru",
    publishStatus: over.publishStatus ?? "none",
    url: "",
    downloadUrl: "",
    ...over,
  };
}

function renderCal(items: CabinetCalendarItem[]) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <AutopostCalendar
        tab="calendar"
        items={items}
        autopostActive
        username="demo"
        onOpenProfile={() => {}}
        onCreate={() => {}}
        now={now}
      />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

describe("calendar reel types", () => {
  it("shows a type chip on each reel in the media plan list and counts them by day", () => {
    renderCal([
      item({ kind: "reach", scheduledFor: "2026-11-16T13:00:00+03:00", hook: "Охватный хук" }),
      item({ kind: "regular", scheduledFor: "2026-11-16T18:00:00+03:00", hook: "Хук на видео клиента" }),
      item({ kind: "expert", scheduledFor: "2026-11-17T09:00:00+03:00", hook: "Экспертный хук" }),
    ]);
    const list = screen.getByTestId("mediaplan-list");
    expect(list).toHaveTextContent("Сегодня, пн, 16 нояб.");
    expect(list).toHaveTextContent("Завтра, вт, 17 нояб.");
    const cardOf = (time: string) => within(list).getByText(new RegExp(`^${time}`)).closest(".flex.cursor-pointer");
    expect(cardOf("13:00")).toHaveTextContent("Охватный");
    expect(cardOf("18:00")).toHaveTextContent("С заголовками");
    expect(cardOf("09:00")).toHaveTextContent("Экспертный");
    expect(screen.getAllByRole("button", { name: "пн, 16 нояб.: 2 выхода" })[0]).toBeInTheDocument();
    expect(screen.getByTestId("mediaplan-planned")).toHaveTextContent("3 выхода");
  });

  it("puts a type chip on each reel card in the day list", () => {
    renderCal([
      item({ kind: "reach", scheduledFor: "2026-11-16T09:00:00+03:00", hook: "Охватный хук" }),
      item({ kind: "regular", scheduledFor: "2026-11-16T13:00:00+03:00", hook: "Хук на видео клиента" }),
      item({ kind: "expert", scheduledFor: "2026-11-16T18:00:00+03:00", hook: "Экспертный хук" }),
    ]);
    fireEvent.click(screen.getAllByRole("button", { name: "пн, 16 нояб.: 3 выхода" })[0]!);
    const chips = screen.getAllByText(/^(Охватный|С заголовками|Экспертный)$/);
    // На экране дня легенда сетки скрыта: остаются только чипы на карточках.
    expect(chips).toHaveLength(3);
    const cardOf = (time: string) => screen.getByText(time).closest(".flex.cursor-pointer");
    expect(cardOf("09:00")).toHaveTextContent("Охватный");
    expect(cardOf("13:00")).toHaveTextContent("С заголовками");
    expect(cardOf("18:00")).toHaveTextContent("Экспертный");
  });
});
