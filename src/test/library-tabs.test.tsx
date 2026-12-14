import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AutopostCalendar } from "@/components/cabinet/AutopostCalendar";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { SECTIONS } from "@/components/cabinet/CabinetNav";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: false })), createGeneration: vi.fn(), setGeneratedHidden: vi.fn() }));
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

/** Список генераций «Моего контента» загрузился: заглушка ушла, сетка роликов на месте. */
const settled = () => waitFor(() => expect(screen.queryByTestId("content-grid-skeleton")).toBeNull());

afterEach(() => {
  cleanup();
  window.history.replaceState({ calendarDay: null }, "", window.location.pathname);
});

describe("«Библиотека»", () => {
  it("называется «Библиотека» в меню (ru и en)", () => {
    expect(SECTIONS.map((s) => s.key)).toEqual(["chat", "reels", "library", "stats"]);
    expect(ru.nav.library).toBe("Мой контент");
    expect(en.nav.library).toBe("My content");
  });

  it("«Библиотека» - сетка с фильтрами, «Медиаплан» - план по площадкам и дням", async () => {
    const items = [
      item("a", "2026-11-17T10:00:00+03:00", "Старый хук"),
      item("b", "2026-11-18T10:00:00+03:00", "Новый хук"),
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    await settled();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Мой контент");
    expect(within(screen.getByTestId("content-filters")).getAllByRole("tab").map((f) => f.textContent)).toEqual(["Все2", "Видео2", "Картинки", "Карусели", "Скрытые"]);
    expect(within(screen.getByTestId("content-pills")).getAllByRole("tab").map((f) => f.textContent)).toEqual(["Производство", "Готовый контент2"]);
    const filters = within(screen.getByTestId("library-filters")).getAllByRole("tab");
    expect(filters.map((f) => f.textContent)).toEqual(["Все2", "В плане2", "Вышли0"]);
    expect(within(screen.getByTestId("library-grid")).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Новый хук")).toBeInTheDocument();
    expect(screen.getAllByText("В плане на 17 нояб.")[0]).toHaveAttribute("title", "В плане на вт, 17 нояб., 10:00");
    expect(screen.queryByRole("button", { name: /Архив/ })).toBeNull();
    cleanup();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar tab="calendar" items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    await settled();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Медиаплан");
    const tabs = within(screen.getByTestId("mediaplan-tabs")).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Все2 в плане", "Instagram0 в плане", "TikTok0 в плане"]);
    expect(screen.getByTestId("mediaplan-next")).toHaveTextContent("Завтра, вт, 17 нояб., 10:00 МСК");
    expect(screen.getByTestId("mediaplan-next")).toHaveTextContent("через 22 ч");
    expect(screen.getByTestId("mediaplan-week")).toHaveTextContent("Всего");
    expect(screen.queryByRole("button", { name: /Архив/ })).toBeNull();
  });

  it("«Библиотека» - витрина: без аккаунтов и автопилота, ролик без слота - «Ещё не в плане»", async () => {
    const items = [item("a", "2026-11-17T10:00:00+03:00", "С датой"), item("b", "", "Без слота")];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          items={items}
          autopostActive
          username="me"
          accounts={[{ platform: "instagram", username: "me" }]}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );
    await settled();
    expect(screen.queryByText("@me")).toBeNull();
    expect(screen.queryByText(/Автопилот/)).toBeNull();
    const filters = within(screen.getByTestId("library-filters")).getAllByRole("tab");
    expect(filters.map((f) => f.textContent)).toEqual(["Все2", "В плане1", "Ещё не в плане1", "Вышли0"]);
    expect(screen.getAllByText("Ещё не в плане").length).toBeGreaterThan(1);
    fireEvent.click(screen.getByTestId("library-open-mediaplan"));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Медиаплан");
    // В медиаплане - только ролики со слотом.
    const tabs = within(screen.getByTestId("mediaplan-tabs")).getAllByRole("tab");
    expect(tabs[0]?.textContent).toBe("Все1 в плане");
  });

  it("пустой «Мой контент» без плашек «Пока нет подтверждённых роликов» и «Тут пока пусто»", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          items={[]}
          autopostActive={false}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );
    expect(await screen.findByTestId("my-content")).toBeInTheDocument();
    expect(screen.queryByTestId("library-empty")).toBeNull();
    expect(screen.queryByText(/Пока нет подтверждённых роликов/)).toBeNull();
    expect(screen.queryByRole("button", { name: ru.calendar.emptyAction })).toBeNull();
    for (const tab of [ru.myContent.filters.images, ru.myContent.filters.carousels]) {
      fireEvent.click(screen.getByRole("tab", { name: new RegExp(tab) }));
      expect(screen.queryByTestId("content-empty")).toBeNull();
      expect(screen.queryByText(/Тут пока пусто/)).toBeNull();
    }
    // В «Скрытых» подсказка «Скрытого контента нет.» остаётся.
    fireEvent.click(screen.getByRole("tab", { name: new RegExp(ru.myContent.filters.hidden) }));
    expect(await screen.findByText(ru.myContent.emptyHidden)).toBeInTheDocument();
  });

it("новый человек: в «Готовом контенте» есть короткая заглушка и кнопка в «Производство»", async () => {
    const onOpenProduction = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={[]} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} onOpenProduction={onOpenProduction} now={now} />
      </LangProvider>,
    );
    const box = await screen.findByTestId("content-ready-empty");
    expect(box).toHaveTextContent("Тут появится твой готовый контент. Создай первый ролик во вкладке «Производство».");
    expect(box.textContent).not.toMatch(/—|тариф/i);
    fireEvent.click(within(box).getByRole("button", { name: "Перейти в «Производство»" }));
    expect(onOpenProduction).toHaveBeenCalledTimes(1);
    // В «Картинках» и «Скрытых» заглушки «Готового контента» нет.
    fireEvent.click(screen.getByRole("tab", { name: new RegExp(ru.myContent.filters.images) }));
    expect(screen.queryByTestId("content-ready-empty")).toBeNull();
  });

  it("есть готовые ролики - заглушки нет", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={[item("a", "2026-11-17T10:00:00+03:00", "Хук")]} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    expect(await screen.findByTestId("my-content")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId("content-ready-empty")).toBeNull();
  });

  it("вышедшие ролики - в фильтре «Вышли», с датой выхода; старый адрес архива открывает этот фильтр", async () => {
    const items: CabinetCalendarItem[] = [
      { ...item("open", "2026-11-18T10:00:00+03:00", "Свободный"), caption: "Ждёт публикации" },
      {
        ...item("out", "2026-11-14T10:00:00+03:00", "Уже вышел"),
        caption: "Вышел в Instagram",
        publishStatus: "published",
        publications: [
          {
            platform: "instagram",
            status: "published",
            publishedAt: "2026-11-14T10:05:00+03:00",
            postUrl: "https://www.instagram.com/reel/abc",
          },
        ],
      },
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    await settled();
    fireEvent.click(screen.getByRole("tab", { name: /Вышли/ }));
    const grid = screen.getByTestId("library-grid");
    expect(within(grid).getAllByRole("listitem")).toHaveLength(1);
    expect(grid).toHaveTextContent("Уже вышел");
    expect(grid).toHaveTextContent("Вышел 14 нояб.");
    expect(grid).not.toHaveTextContent("Свободный");
    cleanup();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar tab="archive" items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    await settled();
    expect(screen.getByRole("tab", { name: /Вышли/ })).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByTestId("library-grid")).getAllByRole("listitem")).toHaveLength(1);
  });

  it("нажатие на ролик открывает панель с плеером, датой и действиями", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          items={[{ ...item("a", "2026-11-17T10:00:00+03:00", "Хук панели"), url: "https://example.test/a.mp4", downloadUrl: "https://example.test/a.mp4?dl" }]}
          autopostActive={false}
          onOpenProfile={() => {}}
          onCreate={() => {}}
          onDeleteReel={async () => ({ ok: true })}
          now={now}
        />
      </LangProvider>,
    );
    await settled();
    fireEvent.click(within(screen.getByTestId("library-grid")).getByRole("button"));
    const panel = screen.getByTestId("library-panel");
    expect(panel).toHaveTextContent("Хук панели");
    expect(panel).toHaveTextContent("В плане на вт, 17 нояб., 10:00");
    expect(within(panel).getByRole("link", { name: /Сохранить/ })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Удалить/ })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: /Открыть в медиаплане/ }));
    expect(window.location.search).toBe("?day=2026-11-17");
  });

  it("пустая «Библиотека» у нового пользователя зовёт собрать ролики, в медиаплане - пустые сетки", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar tab="calendar" items={[]} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={now} />
      </LangProvider>,
    );
    expect(screen.getByTestId("mediaplan-empty")).toHaveTextContent("Медиаплан пока пустой");
    expect(screen.getByTestId("mediaplan-next")).toHaveTextContent("Пока ничего не запланировано");
    expect(screen.getByTestId("mediaplan-list")).toHaveTextContent("В плане пока пусто");
    expect(screen.getByTestId("mediaplan-feed")).toHaveTextContent("Здесь появится превью твоей ленты");
  });

  it("карточка «Вышло» открывает статистику и подчёркивает слово «Статистике»", () => {
    const onOpenStats = vi.fn();
    const items: CabinetCalendarItem[] = [
      {
        ...item("out", "2026-11-14T10:00:00+03:00", "Уже вышел"),
        publishStatus: "published",
        publications: [{ platform: "instagram", status: "published", publishedAt: "2026-11-14T10:01:00+03:00" }],
      },
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar
          tab="calendar"
          items={items}
          autopostActive={false}
          onOpenProfile={() => {}}
          onOpenStats={onOpenStats}
          onCreate={() => {}}
          now={now}
        />
      </LangProvider>,
    );
    const card = screen.getByRole("button", { name: "Открыть статистику" });
    expect(card).toHaveAttribute("data-testid", "mediaplan-published");
    expect(card).toHaveClass("cursor-pointer");
    expect(card).toHaveTextContent("Просмотры смотри в «Статистике»");
    expect(within(card).getByText("«Статистике»").tagName).toBe("SPAN");
    expect(within(card).getByText("«Статистике»")).toHaveClass("underline");
    fireEvent.click(card);
    expect(onOpenStats).toHaveBeenCalledTimes(1);
  });

  it("ролики идут от новых к старым и собраны по дням: Сегодня, Вчера, дата и дата с годом", async () => {
    const nowLocal = new Date("2026-12-05T12:00:00+03:00");
    const items: CabinetCalendarItem[] = [
      { ...item("t-new", "2026-12-10T10:00:00+03:00", "Сегодня новый"), createdAt: "2026-12-05T15:00:00+03:00" },
      { ...item("t-old", "2026-12-11T10:00:00+03:00", "Сегодня старый"), createdAt: "2026-12-05T09:00:00+03:00" },
      { ...item("y", "2026-12-09T10:00:00+03:00", "Вчерашний"), createdAt: "2026-12-04T15:00:00+03:00" },
      { ...item("d", "2026-12-08T10:00:00+03:00", "Третье декабря"), createdAt: "2026-12-03T15:00:00+03:00" },
      { ...item("old-year", "2025-12-20T10:00:00+03:00", "Прошлый год"), createdAt: "2025-12-04T15:00:00+03:00" },
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={nowLocal} />
      </LangProvider>,
    );
    await settled();
    const grid = screen.getByTestId("library-grid");
    const headings = within(grid).getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Сегодня", "Вчера", "3 декабря", "4 декабря 2025"]);
    const hooks = within(grid)
      .getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(hooks[0]).toContain("Сегодня новый");
    expect(hooks[1]).toContain("Сегодня старый");
    expect(hooks[2]).toContain("Вчерашний");
    const groups = screen.getAllByTestId("library-day-group");
    expect(groups).toHaveLength(4);
    expect(groups.map((g) => g.getAttribute("data-day-key"))).toEqual([
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
      "2025-12-04",
    ]);
    cleanup();
    render(
      <LangProvider initialLang="en" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={nowLocal} />
      </LangProvider>,
    );
    await settled();
    expect(
      within(screen.getByTestId("library-grid"))
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(["Today", "Yesterday", "December 3", "December 4, 2025"]);
  });

  it("«Показать ещё» догружает ролики того же дня без второго заголовка", async () => {
    const nowLocal = new Date("2026-12-05T12:00:00+03:00");
    const items: CabinetCalendarItem[] = [
      ...Array.from({ length: 25 }, (_, i) => {
        const hour = 15 - Math.floor(i / 2);
        const minute = i % 2 === 0 ? "00" : "30";
        return {
          ...item(`t${i}`, "2026-12-10T10:00:00+03:00", `Сегодня ${i}`),
          createdAt: `2026-12-05T${String(hour).padStart(2, "0")}:${minute}:00+03:00`,
        };
      }),
      { ...item("y", "2026-12-09T10:00:00+03:00", "Вчерашний"), createdAt: "2026-12-04T15:00:00+03:00" },
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AutopostCalendar items={items} autopostActive={false} onOpenProfile={() => {}} onCreate={() => {}} now={nowLocal} />
      </LangProvider>,
    );
    await settled();
    const before = screen.getAllByTestId("library-day-group");
    expect(before.map((g) => within(g).getByRole("heading", { level: 2 }).textContent)).toEqual(["Сегодня"]);
    expect(within(screen.getByTestId("library-grid")).getAllByRole("listitem")).toHaveLength(24);
    fireEvent.click(screen.getByRole("button", { name: "Показать ещё" }));
    const after = screen.getAllByTestId("library-day-group");
    expect(after.map((g) => within(g).getByRole("heading", { level: 2 }).textContent)).toEqual(["Сегодня", "Вчера"]);
    expect(after.filter((g) => within(g).getByRole("heading", { level: 2 }).textContent === "Сегодня")).toHaveLength(1);
    expect(within(after[0]!).getAllByRole("listitem")).toHaveLength(25);
    expect(within(screen.getByTestId("library-grid")).getAllByRole("listitem")).toHaveLength(26);
  });

});
