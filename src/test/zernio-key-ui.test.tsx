import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { SettingsModulesBlock, ZernioSection } from "@/components/cabinet/ModulesList";
import {
  ZernioModuleLiveContext,
  type ZernioKeyUi,
  type ZernioModuleLive,
} from "@/lib/zernio-module-live";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function make(key: Partial<ZernioKeyUi> & { status: ZernioKeyUi["status"] }, card = false) {
  const keyUi: ZernioKeyUi = {
    mask: null,
    save: vi.fn(async () => ({ ok: true as const })),
    remove: vi.fn(async () => true),
    ...key,
  };
  const live: ZernioModuleLive = {
    key: keyUi,
    accounts: [],
    connect: vi.fn(async () => ({ ok: true as const })),
    disconnect: vi.fn(async () => ({ ok: true as const })),
    refresh: vi.fn(async () => undefined),
    locked: {},
    onUpgrade: vi.fn(),
    returned: null,
    returnError: null,
    busy: false,
  };
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ZernioModuleLiveContext.Provider value={live}>
        {card ? <SettingsModulesBlock /> : <ZernioSection />}
      </ZernioModuleLiveContext.Provider>
    </LangProvider>,
  );
  return { live, keyUi };
}

describe("ключ Zernio в модуле", () => {
  it("без ключа: поле, ссылка «Где взять ключ», подключение недоступно с подсказкой", () => {
    make({ status: "none" });
    expect(screen.getByTestId("zernio-key-input")).toBeTruthy();
    const link = screen.getByTestId("zernio-key-where") as HTMLAnchorElement;
    expect(link.href).toContain("zernio.com");
    const connect = screen.getByTestId("zernio-connect-account") as HTMLButtonElement;
    expect(connect.disabled).toBe(true);
    expect(screen.getByTestId("zernio-key-need-hint")).toBeTruthy();
  });

  it("сохранение: ключ уходит в save, ошибка проверки показывается, поле не светит ключ в тексте", async () => {
    const save = vi.fn(async () => ({ ok: false as const, error: "Zernio не принял этот ключ." }));
    make({ status: "none", save });
    const input = screen.getByTestId("zernio-key-input") as HTMLInputElement;
    expect(input.type).toBe("password");
    fireEvent.change(input, { target: { value: "sk_bad" } });
    fireEvent.click(screen.getByTestId("zernio-key-save"));
    await waitFor(() => expect(screen.getByTestId("zernio-key-error").textContent).toContain("не принял"));
    expect(save).toHaveBeenCalledWith("sk_bad");
  });

  it("с ключом: видна только маска, подключение доступно, можно заменить и удалить с подтверждением", async () => {
    const { keyUi } = make({ status: "set", mask: "sk_••••a1b2" });
    expect(screen.getByTestId("zernio-key-mask").textContent).toContain("sk_••••a1b2");
    expect(screen.queryByTestId("zernio-key-input")).toBeNull();
    expect((screen.getByTestId("zernio-connect-account") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("zernio-key-replace"));
    expect(screen.getByTestId("zernio-key-input")).toBeTruthy();
    fireEvent.click(screen.getByText("Отмена"));
    fireEvent.click(screen.getByTestId("zernio-key-remove"));
    expect(keyUi.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("zernio-key-remove-yes"));
    await waitFor(() => expect(keyUi.remove).toHaveBeenCalledTimes(1));
  });

  it("владелец: блока ключа нет, подключение доступно", () => {
    make({ status: "owner" });
    expect(screen.queryByTestId("zernio-key-block")).toBeNull();
    expect((screen.getByTestId("zernio-connect-account") as HTMLButtonElement).disabled).toBe(false);
  });

  it("карточка в «Модулях» без ключа: «Нужен ключ»", () => {
    make({ status: "none" }, true);
    expect(screen.getByTestId("zernio-status").textContent).toContain("Нужен ключ");
  });
});
