import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { ModulesSection } from "@/components/cabinet/ModulesList";
import { parseZernioMock } from "@/lib/zernio-mock";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function renderAt(search: string) {
  window.history.replaceState(null, "", `/cabinet${search}`);
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ModulesSection />
    </LangProvider>,
  );
}

describe("макет модуля Zernio (?mock=zernio-<состояние>)", () => {
  it("разбирает параметр", () => {
    expect(parseZernioMock("?section=modules&mock=zernio-connected")).toBe("connected");
    expect(parseZernioMock("?mock=zernio-waiting")).toBe("waiting");
    expect(parseZernioMock("?mock=zernio-unknown")).toBeNull();
    expect(parseZernioMock("?section=modules")).toBeNull();
  });

  it("без параметра и без кабинета - боевая карточка «Не подключено» (не «Скоро»)", async () => {
    renderAt("?section=modules");
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByTestId("module-soon-zernio")).toBeNull();
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Не подключено");
    expect(screen.getByTestId("zernio-connect-account")).toBeInTheDocument();
  });

  it("не подключено: статус «Не подключено» и кнопка «Подключить аккаунт»", async () => {
    renderAt("?section=modules&mock=zernio-off");
    expect(await screen.findByTestId("zernio-status")).toHaveTextContent("Не подключено");
    expect(screen.getByTestId("zernio-connect-account")).toHaveTextContent("Подключить аккаунт");
  });

  it("подключено: список аккаунтов, активный с галочкой, «Добавить аккаунт», «Отключить», без «Подключить»", async () => {
    renderAt("?section=modules&mock=zernio-connected");
    expect(await screen.findByTestId("zernio-status")).toHaveTextContent("Подключено");
    const rows = screen.getAllByTestId("zernio-account-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("data-active", "true");
    expect(screen.getByTestId("zernio-add-account")).toHaveTextContent("Добавить аккаунт");
    expect(screen.getAllByTestId("zernio-disconnect")).toHaveLength(2);
    expect(screen.queryByTestId("zernio-connect-account")).toBeNull();
  });

  it("отключение всех аккаунтов возвращает «Не подключено»", async () => {
    renderAt("?section=modules&mock=zernio-connected");
    await screen.findByTestId("zernio-accounts");
    for (const b of screen.getAllByTestId("zernio-disconnect")) fireEvent.click(b);
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Не подключено");
    expect(screen.getByTestId("zernio-connect-account")).toBeInTheDocument();
  });

  it("поток: выбор соцсети -> вход в новом окне -> «Продолжить» -> ожидание", async () => {
    renderAt("?section=modules&mock=zernio-picker");
    const picker = await screen.findByTestId("zernio-step-picker");
    for (const p of ["instagram", "tiktok", "facebook", "youtube"])
      expect(within(picker).getByTestId(`zernio-platform-${p}`)).toBeInTheDocument();
    expect(within(picker).getByTestId("zernio-platform-youtube")).toBeDisabled();
    expect(within(picker).getByTestId("zernio-platform-badge-youtube")).toHaveTextContent("Скоро");
    fireEvent.click(within(picker).getByTestId("zernio-platform-tiktok"));
    const explain = await screen.findByTestId("zernio-step-explain");
    expect(explain).toHaveTextContent("откроется в новом окне");
    fireEvent.click(within(explain).getByTestId("zernio-continue"));
    expect(await screen.findByTestId("zernio-step-waiting")).toHaveTextContent(
      "Ждём подтверждения…",
    );
  });

  it("успех: «Аккаунт подключён», «Готово» закрывает окно и остаётся «Подключено»", async () => {
    renderAt("?section=modules&mock=zernio-success");
    expect(await screen.findByTestId("zernio-step-success")).toHaveTextContent("Аккаунт подключён");
    fireEvent.click(screen.getByTestId("zernio-success-done"));
    expect(screen.queryByTestId("zernio-step-success")).toBeNull();
    expect(screen.getByTestId("zernio-status")).toHaveTextContent("Подключено");
  });

  it("тексты без длинного тире", async () => {
    renderAt("?section=modules&mock=zernio-connected");
    await screen.findByTestId("zernio-accounts");
    expect(document.body.textContent).not.toContain("—");
  });
});
