import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { calendarReelDotClass, type CalendarReelKind } from "@/lib/calendar-reel-kind";
import { LangProvider } from "@/lib/i18n";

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
  it("colors month-grid dots by type and shows a legend including expert", () => {
    renderCal([
      item({ kind: "reach", scheduledFor: "2026-11-16T09:00:00+03:00", hook: "Охватный хук" }),
      item({ kind: "regular", scheduledFor: "2026-11-16T13:00:00+03:00", hook: "Хук на видео клиента" }),
      item({ kind: "expert", scheduledFor: "2026-11-16T18:00:00+03:00", hook: "Экспертный хук" }),
    ]);

    const legend = screen.getByRole("list", { name: "Тип ролика" });
    expect(legend).toHaveTextContent("Охватный");
    expect(legend).toHaveTextContent("С заголовками");
    expect(legend).toHaveTextContent("Экспертный");
    expect(legend).toHaveTextContent("Нарезка");
    expect(legend.querySelectorAll("li")).toHaveLength(4);

    const day = screen.getByRole("button", { name: "16, 3 ролика" });
    const dots = day.querySelectorAll("span.rounded-full");
    // first span is the day number circle; the three dots follow
    const mark = [...dots].filter((el) => el.className.includes("size-[5px]"));
    expect(mark).toHaveLength(3);
    expect(mark[0]?.className).toContain(calendarReelDotClass("reach").split(" ")[0] ?? "reach");
    expect(mark[0]?.className).toContain("--reel-reach");
    expect(mark[1]?.className).toContain("--reel-regular");
    expect(mark[2]?.className).toContain("--reel-expert");
  });

  it("puts a type chip on each reel card in the day list", () => {
    renderCal([
      item({ kind: "reach", scheduledFor: "2026-11-16T09:00:00+03:00", hook: "Охватный хук" }),
      item({ kind: "regular", scheduledFor: "2026-11-16T13:00:00+03:00", hook: "Хук на видео клиента" }),
      item({ kind: "expert", scheduledFor: "2026-11-16T18:00:00+03:00", hook: "Экспертный хук" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "16, 3 ролика" }));
    const chips = screen.getAllByText(/^(Охватный|С заголовками|Экспертный)$/);
    // На экране дня легенда сетки скрыта: остаются только чипы на карточках.
    expect(chips).toHaveLength(3);
    const cardOf = (time: string) => screen.getByText(time).closest(".flex.cursor-pointer");
    expect(cardOf("09:00")).toHaveTextContent("Охватный");
    expect(cardOf("13:00")).toHaveTextContent("С заголовками");
    expect(cardOf("18:00")).toHaveTextContent("Экспертный");
  });
});
