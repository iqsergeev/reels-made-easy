import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { SettingsModulesBlock, ZernioSection } from "@/components/cabinet/ModulesList";
import {
  ZernioModuleLiveContext,
  buildZernioLiveAccounts,
  type ZernioLiveAccount,
  type ZernioModuleLive,
} from "@/lib/zernio-module-live";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

const IG: ZernioLiveAccount = {
  id: "ig1",
  platform: "instagram",
  username: "my.brand",
  primary: true,
};

function make(
  overrides: Partial<ZernioModuleLive> = {},
  accounts: ZernioLiveAccount[] = [],
  card = false,
) {
  let list = accounts;
  const live: ZernioModuleLive = {
    accounts: list,
    connect: vi.fn(async () => ({ ok: true as const })),
    disconnect: vi.fn(async () => ({ ok: true as const })),
    refresh: vi.fn(async () => undefined),
    locked: {},
    onUpgrade: vi.fn(),
    returned: null,
    returnError: null,
    busy: false,
    ...overrides,
  };
  const ui = (l: ZernioModuleLive) => (
    <LangProvider initialLang="ru" initialSource="saved">
      <ZernioModuleLiveContext.Provider value={l}>
        {card ? <SettingsModulesBlock /> : <ZernioSection />}
      </ZernioModuleLiveContext.Provider>
    </LangProvider>
  );
  const view = render(ui(live));
  return {
    live,
    setAccounts(next: ZernioLiveAccount[]) {
      list = next;
      view.rerender(ui({ ...live, accounts: list }));
    },
  };
}

describe("модуль Zernio в «Модулях» (боевой, для всех)", () => {
  it("список аккаунтов собирается из social_accounts и основных аккаунтов профиля", () => {
    const list = buildZernioLiveAccounts(
      [{ id: "ig1", platform: "instagram", username: "a", primary: true }],
      { instagram: { username: "a" }, tiktok: { username: "tt" }, facebook: { pageName: "Page" } },
    );
    expect(list.map((a) => `${a.platform}:${a.username}`).sort()).toEqual([
      "facebook:Page",
      "instagram:a",
      "tiktok:tt",
    ]);
    expect(list.find((a) => a.platform === "tiktok")?.id).toBe("legacy:tiktok");
  });

  it("нет аккаунтов: «Не подключено», кнопка «Подключить аккаунт», YouTube - «Скоро» без действий", () => {
    const { live } = make();
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Не подключено");
    fireEvent.click(screen.getByTestId("zernio-connect-account"));
    const yt = screen.getByTestId("zernio-platform-youtube");
    expect(yt).toBeDisabled();
    expect(screen.getByTestId("zernio-platform-badge-youtube")).toHaveTextContent("Скоро");
    fireEvent.click(yt);
    expect(live.connect).not.toHaveBeenCalled();
    expect(screen.queryByTestId("zernio-step-explain")).toBeNull();
  });

  it("есть аккаунт: «Подключено», строки без «макетных» данных", () => {
    make({}, [IG]);
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Подключено");
    expect(screen.getAllByTestId("zernio-account-row")).toHaveLength(1);
    expect(screen.getByText("@my.brand")).toBeInTheDocument();
    expect(screen.queryByText("@my.brand.tt")).toBeNull();
  });

  it("карточка в «Модулях»: кружки сетей, клик открывает вкладку (openTab), списка аккаунтов на карточке нет", () => {
    const openTab = vi.fn();
    make({ openTab }, [IG, { id: "t1", platform: "tiktok", username: "tt.me", primary: true }], true);
    const circles = screen.getByTestId("zernio-circles");
    expect(circles).toContainElement(screen.getByTestId("zernio-circle-instagram"));
    expect(circles).toContainElement(screen.getByTestId("zernio-circle-tiktok"));
    expect(screen.queryByTestId("zernio-account-row")).toBeNull();
    expect(screen.queryByText("@my.brand")).toBeNull();
    fireEvent.click(screen.getByTestId("zernio-open"));
    expect(openTab).toHaveBeenCalledTimes(1);
  });

  it("вкладка: полное имя аккаунта без обрезки, дата подключения, нет даты - пояснение, кнопка «Подключить дополнительный аккаунт»", () => {
    make({}, [
      { ...IG, username: "very.long.account.handle.for.checking", connectedAt: "2026-12-05T10:00:00Z" },
      { id: "t1", platform: "tiktok", username: "tt.me", primary: true },
    ]);
    expect(screen.getByTestId("zernio-tab")).toBeInTheDocument();
    expect(screen.getByText("@very.long.account.handle.for.checking")).not.toHaveClass("truncate");
    const dates = screen.getAllByTestId("zernio-account-date");
    expect(dates[0]).toHaveTextContent("Подключён: 5 декабря 2026");
    expect(dates[1]).toHaveTextContent("Дата подключения не указана");
    expect(screen.getByTestId("zernio-add-account")).toHaveTextContent("Подключить дополнительный аккаунт");
  });

  it("поток: выбор сети -> «Продолжить» запускает вход -> ждём -> новый аккаунт -> «Аккаунт подключён»", async () => {
    const { live, setAccounts } = make();
    fireEvent.click(screen.getByTestId("zernio-connect-account"));
    fireEvent.click(screen.getByTestId("zernio-platform-instagram"));
    fireEvent.click(screen.getByTestId("zernio-continue"));
    expect(live.connect).toHaveBeenCalledWith("instagram", false);
    expect(await screen.findByTestId("zernio-step-waiting")).toBeInTheDocument();
    act(() => setAccounts([IG]));
    expect(await screen.findByTestId("zernio-step-success")).toHaveTextContent("@my.brand");
    fireEvent.click(screen.getByTestId("zernio-success-done"));
    expect(screen.queryByTestId("zernio-step-success")).toBeNull();
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Подключено");
  });

  it("ожидание: раз в 3 секунды перечитывает аккаунты", async () => {
    vi.useFakeTimers();
    const { live } = make();
    fireEvent.click(screen.getByTestId("zernio-connect-account"));
    fireEvent.click(screen.getByTestId("zernio-platform-instagram"));
    fireEvent.click(screen.getByTestId("zernio-continue"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6500);
    });
    expect(live.refresh).toHaveBeenCalledTimes(2);
  });

  it("второй аккаунт той же сети: connect с another=true", async () => {
    const { live } = make({}, [IG]);
    fireEvent.click(screen.getByTestId("zernio-add-account"));
    fireEvent.click(screen.getByTestId("zernio-platform-instagram"));
    fireEvent.click(screen.getByTestId("zernio-continue"));
    expect(live.connect).toHaveBeenCalledWith("instagram", true);
  });

  it("ошибка входа возвращает на шаг «Вход» с текстом", async () => {
    const { live } = make({
      connect: vi.fn(async () => ({
        ok: false as const,
        error: "Ещё один аккаунт можно по подписке.",
      })),
    });
    fireEvent.click(screen.getByTestId("zernio-connect-account"));
    fireEvent.click(screen.getByTestId("zernio-platform-instagram"));
    fireEvent.click(screen.getByTestId("zernio-continue"));
    expect(await screen.findByTestId("zernio-flow-error")).toHaveTextContent("по подписке");
    expect(screen.getByTestId("zernio-step-explain")).toBeInTheDocument();
    expect(live.connect).toHaveBeenCalledTimes(1);
  });

  it("TikTok и Facebook без подписки ведут в оформление, вход не запускается", () => {
    const { live } = make({ locked: { tiktok: true, facebook: true } });
    fireEvent.click(screen.getByTestId("zernio-connect-account"));
    expect(screen.getByTestId("zernio-platform-badge-tiktok")).toHaveTextContent("По подписке");
    fireEvent.click(screen.getByTestId("zernio-platform-tiktok"));
    expect(live.onUpgrade).toHaveBeenCalledTimes(1);
    expect(live.connect).not.toHaveBeenCalled();
  });

  it("«Отключить»: сначала подтверждение, потом серверное отключение", async () => {
    const { live } = make({}, [IG]);
    fireEvent.click(screen.getByTestId("zernio-disconnect"));
    expect(live.disconnect).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId("zernio-disconnect-confirm"));
    await waitFor(() => expect(live.disconnect).toHaveBeenCalledWith(IG));
  });

  it("ошибка отключения показывается под списком", async () => {
    make(
      {
        disconnect: vi.fn(async () => ({
          ok: false as const,
          error: "Не получилось отключить Instagram.",
        })),
      },
      [IG],
    );
    fireEvent.click(screen.getByTestId("zernio-disconnect"));
    fireEvent.click(await screen.findByTestId("zernio-disconnect-confirm"));
    expect(await screen.findByTestId("zernio-list-error")).toHaveTextContent(
      "Не получилось отключить",
    );
  });

  it("возврат со входа (?ig=modules): успех открывает «Аккаунт подключён», ошибка - текст под карточкой", async () => {
    make({ returned: { platform: "tiktok", username: "tt.me", ok: true, token: {} } }, [
      { id: "t1", platform: "tiktok", username: "tt.me", primary: true },
    ]);
    expect(await screen.findByTestId("zernio-step-success")).toHaveTextContent("@tt.me");
    cleanup();
    make({
      returned: { platform: "instagram", username: "", ok: false, token: {} },
      returnError: "Подключение отменено.",
    });
    expect(await screen.findByTestId("zernio-list-error")).toHaveTextContent(
      "Подключение отменено",
    );
  });

  it("тексты без длинного тире", async () => {
    make({}, [IG]);
    fireEvent.click(screen.getByTestId("zernio-add-account"));
    expect(document.body.textContent).not.toContain("—");
  });
});

describe("кабинет: порядок объявлений для модуля Zernio", () => {
  it("zernioModuleLive объявлен после addonFor (иначе при подключённых аккаунтах кабинет падает с TDZ)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(src.indexOf("const zernioModuleLive")).toBeGreaterThan(src.indexOf("const addonFor ="));
    expect(src.indexOf("const zernioModuleLive")).toBeGreaterThan(src.indexOf("const addonState ="));
  });
});
