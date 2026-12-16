import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DailyScriptsPanel } from "@/components/cabinet/DailyScriptsPanel";
import { Teleprompter } from "@/components/cabinet/Teleprompter";
import {
  dailyScriptSources,
  getDailyScriptFeed,
  setDailyScriptSettings,
} from "@/lib/daily-script-feed.functions";
import type { DailyFeed } from "@/lib/daily-script-feed";
import { libraryDayKey, shiftLibraryDayKey } from "@/lib/library-groups";
vi.mock("@/lib/daily-script-feed.functions", () => ({
  dailyScriptSources: vi.fn(),
  getDailyScriptFeed: vi.fn(),
  setDailyScriptSettings: vi.fn(),
}));
const empty: DailyFeed = { settings: null, availability: "ready", days: [] };
const date = libraryDayKey(Date.now());
const card = {
  title: "Помол",
  hook: "Что меняет помол?",
  script: "Что меняет помол?\nПопробуй средний.",
};
const filled: DailyFeed = { ...empty, days: [{ day: date, scripts: [card] }] };
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
async function show() {
  render(<DailyScriptsPanel />);
  const select = await screen.findByRole("combobox", { name: "Источник подборки" });
  expect(select).toHaveValue("author");
  return (value: string) => fireEvent.change(select, { target: { value } });
}
function showSettings() {
  screen.getByTestId("daily-text-settings").setAttribute("open", "");
}
describe("Производство / Тексты на каждый день", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });
  beforeEach(() => {
    vi.mocked(dailyScriptSources).mockResolvedValue([
      { id: "a", username: "first" },
      { id: "b", username: "second" },
    ]);
    vi.mocked(getDailyScriptFeed).mockResolvedValue(empty);
    vi.mocked(setDailyScriptSettings).mockResolvedValue(true);
  });
  it("ручной суфлёр не монтирует настройки или сетевые операции", () => {
    render(<Teleprompter />);
    expect(screen.getByTestId("speech-editor")).toBeVisible();
    expect(dailyScriptSources).not.toHaveBeenCalled();
    expect(getDailyScriptFeed).not.toHaveBeenCalled();
  });
  it("показывает пустой день, а количество и темы включает только явным сохранением", async () => {
    await show();
    await screen.findByText("На сегодня готовых текстов пока нет.");
    expect(screen.queryByTestId("daily-archive")).toBeNull();
    expect(setDailyScriptSettings).not.toHaveBeenCalled();
    expect(getDailyScriptFeed).toHaveBeenCalledExactlyOnceWith({ data: { accountId: null } });
    showSettings();
    const save = screen.getByRole("button", { name: "Сохранить настройки" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Готовить тексты каждый день" }));
    const count = screen.getByRole("combobox", { name: "Текстов в день" });
    expect(
      within(count)
        .getAllByRole("option")
        .map((el) => el.getAttribute("value")),
    ).toEqual(["", "1", "2", "3"]);
    fireEvent.change(count, { target: { value: "2" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Часовой пояс" }), {
      target: { value: "Asia/Tbilisi" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Свои темы" }), {
      target: { value: "https://example.test" },
    });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Свои темы" }), {
      target: { value: "Как выбрать кофе\nЗаваривание дома" },
    });
    expect(setDailyScriptSettings).not.toHaveBeenCalled();
    fireEvent.click(save);
    await screen.findByText("Настройки сохранены");
    expect(setDailyScriptSettings).toHaveBeenCalledExactlyOnceWith({
      data: {
        accountId: null,
        enabled: true,
        count: 2,
        timeZone: "Asia/Tbilisi",
        lang: "ru",
        topics: ["Как выбрать кофе", "Заваривание дома"],
        sourceMode: "memory",
      },
    });
    expect(screen.getByText("Новости пока не подключены")).toBeVisible();
  });
  it("не подменяет источник поздним ответом, помечает дату и сразу открывает точный текст", async () => {
    let late!: (value: DailyFeed) => void;
    vi.mocked(getDailyScriptFeed).mockImplementation((request) => {
      const accountId = (request as { data?: { accountId?: string | null } } | undefined)?.data
        ?.accountId;
      return accountId === "a"
        ? new Promise((resolve) => {
            late = resolve;
          })
        : Promise.resolve(accountId === "b" ? filled : empty);
    });
    const choose = await show();
    choose("ig:a");
    await waitFor(() =>
      expect(getDailyScriptFeed).toHaveBeenCalledWith({ data: { accountId: "a" } }),
    );
    choose("ig:b");
    await screen.findByText("Помол");
    expect(screen.getByTestId("daily-today").querySelector("time")).toHaveAttribute(
      "datetime",
      date,
    );
    await act(async () =>
      late({
        ...filled,
        days: [{ day: date, scripts: [{ ...card, title: "Поздний чужой текст" }] }],
      }),
    );
    expect(screen.queryByText("Поздний чужой текст")).toBeNull();
    expect(screen.getByTestId("daily-today")).toHaveTextContent("Разбор @second");
    click(/Помол/);
    expect(await screen.findByTestId("speech-current")).toHaveTextContent("Что меняет помол?");
    expect(setDailyScriptSettings).not.toHaveBeenCalled();
  });
  it("показывает прошлые тексты в архиве, отделив их от сегодняшних", async () => {
    vi.mocked(getDailyScriptFeed).mockResolvedValue({
      ...filled,
      days: [{ day: shiftLibraryDayKey(date, -1), scripts: [card] }],
    });
    await show();
    await screen.findByText("На сегодня готовых текстов пока нет.");
    expect(screen.getByTestId("daily-today")).not.toHaveTextContent("Помол");
    expect(screen.getByTestId("daily-archive")).toHaveTextContent("Помол");
  });
  it("позволяет отключить на паузе, не показывает успех при отказе", async () => {
    vi.mocked(getDailyScriptFeed).mockResolvedValue({
      ...empty,
      availability: "paused",
      settings: {
        count: 3,
        enabled: true,
        timeZone: "UTC",
        lang: "ru",
        topics: [],
        sourceMode: "memory",
      },
    });
    vi.mocked(setDailyScriptSettings).mockResolvedValue(false);
    const choose = await show();
    choose("ig:b");
    await screen.findByTestId("daily-text-settings");
    showSettings();
    fireEvent.click(screen.getByRole("checkbox"));
    click("Отключить подборку");
    await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
    expect(setDailyScriptSettings).toHaveBeenCalledExactlyOnceWith({
      data: { accountId: "b", enabled: false },
    });
    expect(screen.queryByText("Настройки сохранены")).toBeNull();
  });
});
