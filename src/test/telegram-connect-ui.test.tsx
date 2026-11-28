import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import type { TelegramStatus } from "@/lib/telegram.functions";

const { getStatus, createLink, unlink } = vi.hoisted(() => ({
  getStatus: vi.fn<() => Promise<TelegramStatus>>(),
  createLink: vi.fn(),
  unlink: vi.fn(),
}));
vi.mock("@/lib/telegram.functions", () => ({
  getTelegramStatus: getStatus,
  createTelegramLink: createLink,
  unlinkTelegram: unlink,
}));

import {
  TelegramChatStrip,
  TelegramMenuStatus,
  TG_STRIP_HIDDEN_KEY,
} from "@/components/cabinet/TelegramConnect";
import {
  chatHasAnswer,
  setChatAnswered,
  setTelegramStatus,
} from "@/components/cabinet/telegram-status";
import { ONB_START } from "@/lib/onboarding-chat";

const T = ru.telegram;
const off: TelegramStatus = {
  available: true,
  linked: false,
  username: null,
  blocked: false,
  bot: "x_reels_bot",
};
const on: TelegramStatus = {
  available: true,
  linked: true,
  username: "iq",
  blocked: false,
  bot: "x_reels_bot",
};

const wrap = (ui: React.ReactNode) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      {ui}
    </LangProvider>,
  );

beforeEach(() => {
  setChatAnswered(false);
  setTelegramStatus(null);
  window.localStorage.removeItem(TG_STRIP_HIDDEN_KEY);
  getStatus.mockReset();
  createLink.mockReset();
  unlink.mockReset();
});
afterEach(cleanup);

describe("Telegram в чате и меню", () => {
  it("полоска не показывается при первом входе и появляется после первого ответа, точка в меню есть всегда", async () => {
    getStatus.mockResolvedValue(off);
    wrap(
      <>
        <TelegramChatStrip />
        <TelegramMenuStatus />
      </>,
    );
    expect(await screen.findByTestId("telegram-menu-status")).toBeTruthy();
    expect(screen.queryByTestId("telegram-strip")).toBeNull();
    act(() => setChatAnswered(true));
    expect(await screen.findByTestId("telegram-strip")).toBeTruthy();
  });

  it("первый ответ: есть ответ о себе, итоги или пройденная распаковка", () => {
    expect(chatHasAnswer(ONB_START)).toBe(false);
    expect(chatHasAnswer({ ...ONB_START, answers: { focus: "  " } })).toBe(false);
    expect(chatHasAnswer({ ...ONB_START, answers: { focus: "Я тренер" } })).toBe(true);
    expect(chatHasAnswer({ ...ONB_START, completedAt: "x" })).toBe(true);
  });

  it("без токена на сервере ничего не рисует", async () => {
    getStatus.mockResolvedValue({ available: false });
    wrap(
      <>
        <TelegramChatStrip />
        <TelegramMenuStatus />
      </>,
    );
    await waitFor(() => expect(getStatus).toHaveBeenCalled());
    expect(screen.queryByTestId("telegram-strip")).toBeNull();
    expect(screen.queryByTestId("telegram-menu-status")).toBeNull();
  });

  it("не подключён: полоска с кнопкой и серая точка в меню, полоску можно скрыть", async () => {
    getStatus.mockResolvedValue(off);
    wrap(
      <>
        <TelegramChatStrip ready />
        <TelegramMenuStatus />
      </>,
    );
    expect(await screen.findByRole("button", { name: T.connect })).toBeTruthy();
    const icon = screen.getByTestId("telegram-menu-status");
    expect(icon.getAttribute("data-linked")).toBe("false");
    expect(icon.getAttribute("aria-label")).toBe(T.menuOff);
    fireEvent.click(screen.getByRole("button", { name: T.hide }));
    expect(screen.queryByTestId("telegram-strip")).toBeNull();
    expect(screen.getByTestId("telegram-menu-status")).toBeTruthy();
  });

  it("поп-ап: подключение открывает ссылку t.me с кодом", async () => {
    getStatus.mockResolvedValue(off);
    createLink.mockResolvedValue({ ok: true, url: "https://t.me/x_reels_bot?start=abc" });
    const win = { close: vi.fn(), location: { href: "" } };
    const open = vi.spyOn(window, "open").mockReturnValue(win as unknown as Window);
    wrap(<TelegramMenuStatus />);
    fireEvent.click(await screen.findByTestId("telegram-menu-status"));
    const dialog = await screen.findByTestId("telegram-dialog");
    expect(dialog.textContent).toContain("@x_reels_bot");
    expect(screen.getByTestId("telegram-dialog-status").textContent).toBe(T.statusOff);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.connect }));
    });
    expect(open).toHaveBeenCalled();
    expect(win.location.href).toBe("https://t.me/x_reels_bot?start=abc");
    expect(screen.getByRole("link", { name: T.openLink }).getAttribute("href")).toBe(
      "https://t.me/x_reels_bot?start=abc",
    );
    open.mockRestore();
  });

  it("подключён: зелёная точка, «Отключить» спрашивает подтверждение", async () => {
    getStatus.mockResolvedValue(on);
    unlink.mockResolvedValue({ ok: true });
    wrap(
      <>
        <TelegramChatStrip ready />
        <TelegramMenuStatus />
      </>,
    );
    const icon = await screen.findByTestId("telegram-menu-status");
    await waitFor(() => expect(icon.getAttribute("data-linked")).toBe("true"));
    expect(screen.queryByTestId("telegram-strip")).toBeNull();
    fireEvent.click(icon);
    expect((await screen.findByTestId("telegram-dialog-status")).textContent).toContain(T.statusOn);
    fireEvent.click(screen.getByRole("button", { name: T.disconnect }));
    expect(unlink).not.toHaveBeenCalled();
    expect(screen.getByTestId("telegram-confirm").textContent).toContain(T.confirm);
    getStatus.mockResolvedValue(off);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.confirmYes }));
    });
    expect(unlink).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByTestId("telegram-dialog-status").textContent).toBe(T.statusOff),
    );
  });
});
