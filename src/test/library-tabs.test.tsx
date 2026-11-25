import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { SECTIONS } from "@/components/cabinet/CabinetNav";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/calendar-caption.functions", () => ({ saveCalendarReelCaption: vi.fn() }));

const now = new Date("2026-11-16T12:00:00+03:00");

const item = (id: string, scheduledFor: string, hook: string): CabinetCalendarItem => ({
  id,
  hook,
  caption: "Описание",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  publishStatus: "none",
  scheduledFor,
  url: "",
  downloadUrl: "",
});

afterEach(() => {
  cleanup();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

describe("«Библиотека»", () => {
  it("называется «Библиотека» в меню (ru и en)", () => {
    expect(SECTIONS.map((s) => s.key)).toEqual(["chat", "reels", "library", "stats", "profile"]);
    expect(ru.nav.library).toBe("Библиотека");
    expect(en.nav.library).toBe("Library");
  });

  it("без переключателя: «Библиотека» - готовые ролики и кнопка «Архив», «Календарь» - только календарь", () => {
    const items = [
      item("a", "2026-11-17T10:00:00+03:00", "Старый хук"),
      item("b", "2026-11-18T10:00:00+03:00", "Новый хук"),
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Библиотека");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByRole("button", { name: /Архив/ })).toBeInTheDocument();
    expect(screen.getByText("2 ролика")).toBeInTheDocument();
    expect(screen.queryByLabelText("Предыдущий месяц")).toBeNull();
    cleanup();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar tab="calendar" items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Календарь");
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /Архив/ })).toBeNull();
    expect(screen.getByRole("button", { name: ru.calendar.prevMonth })).toBeInTheDocument();
    expect(screen.queryByText(/по Москве/)).toBeNull();
  });

  it("пустые «Готовые ролики» зовут собрать ролики", () => {
    const onCreate = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          items={[]}
          autopostActive={false}
          onOpenProfile={() => {}}
          onCreate={onCreate}
          now={now}
        />
      </LangProvider>,
    );
    expect(screen.getByText(ru.library.readyEmpty)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.calendar.emptyAction }));
    expect(onCreate).toHaveBeenCalled();
  });

  it("убирает опубликованные ролики из готовых и показывает их только в «Архиве»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          items={[
            { ...item("open", "2026-11-18T10:00:00+03:00", "Свободный"), caption: "Ждёт публикации" },
            {
              ...item("out", "2026-11-17T10:00:00+03:00", "Уже вышел"),
              caption: "Вышел в Instagram",
              publishStatus: "published",
              publications: [
                {
                  platform: "instagram",
                  status: "published",
                  publishedAt: "2026-11-17T10:05:00+03:00",
                  postUrl: "https://www.instagram.com/reel/abc",
                },
              ],
            },
          ]}
          autopostActive={false}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );
    expect(screen.getByText("1 ролик")).toBeInTheDocument();
    expect(screen.getByText("Ждёт публикации")).toBeInTheDocument();
    expect(screen.queryByText("Вышел в Instagram")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Архив/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ru.library.archive);
    expect(screen.getByRole("button", { name: "Библиотека" })).toBeInTheDocument();
    expect(screen.getByText("Вышел в Instagram")).toBeInTheDocument();
    expect(screen.queryByText("Ждёт публикации")).toBeNull();
    expect(screen.getByText(ru.library.archiveCount(1))).toBeInTheDocument();
  });

  it("пустой архив объясняет, что опубликованных роликов пока нет", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={[]} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Архив/ }));
    expect(screen.getByText(ru.library.archiveEmpty)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ru.calendar.emptyAction })).toBeNull();
  });
});
