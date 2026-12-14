import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({
  currentEmail: vi.fn(async () => "a@b.c"),
  signOut: vi.fn(),
  accountInfo: vi.fn(async () => ({
    email: "a@b.c",
    newEmail: null,
    identities: [{ provider: "email" }],
    provider: "email",
  })),
  changeEmail: vi.fn(),
  changePassword: vi.fn(),
  sendPasswordReset: vi.fn(),
  saveLocale: vi.fn(),
  savedLocale: vi.fn(async () => null),
}));

vi.mock("@/lib/oki-act.functions", () => ({
  getOkiActWithoutAsking: vi.fn(async () => ({ enabled: false })),
  setOkiActWithoutAsking: vi.fn(async () => ({ ok: true })),
}));

const tgStatus = vi.fn(async () => ({ available: false }) as unknown);
vi.mock("@/lib/telegram.functions", () => ({
  getTelegramStatus: () => tgStatus(),
  createTelegramLink: vi.fn(),
  unlinkTelegram: vi.fn(),
}));

import { CabinetSettingsSheet } from "@/components/cabinet/CabinetSettingsSheet";
import { setTelegramStatus } from "@/components/cabinet/telegram-status";
import { LangProvider } from "@/lib/i18n";

function wrap() {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CabinetSettingsSheet open onClose={() => {}} />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function follows(earlier: Node, later: Node) {
  expect(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

describe("CabinetSettingsSheet", () => {
  it("has account, email, theme and language, in that order (no password block), in a centered modal", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSettingsSheet open onClose={() => {}} onSubscription={() => {}} plan="demo" />
      </LangProvider>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("sm:rounded-3xl");
    expect(screen.queryByRole("navigation")).toBeNull();
    const account = screen.getByRole("heading", { name: "Учётная запись" });
    const email = screen.getByText("Почта для входа");
    expect(screen.queryByRole("heading", { name: "Пароль" })).toBeNull();
    const theme = screen.getByRole("radiogroup", { name: "Тема" });
    follows(account, email);
    follows(email, theme);
    follows(theme, screen.getByRole("heading", { name: "Язык / Language" }));
    expect(screen.getByTestId("settings-sign-out")).toHaveTextContent("Выйти");
    expect(screen.getByTestId("settings-subscription")).toHaveTextContent("Подписка");
    // всё остальное переехало: документы, поддержка, версия - в меню профиля
    expect(screen.queryByRole("heading", { name: "Документы" })).toBeNull();
    expect(screen.queryByText(/Есть вопросы/)).toBeNull();
    expect(screen.queryByRole("button", { name: /История обновлений|историю обновлений/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Режимы" })).toBeNull();
    expect(screen.queryByTestId("settings-socials-summary")).toBeNull();
  });

  it("показывает переключатель «Делать без спроса» после языка", async () => {
    wrap();
    const toggle = await screen.findByTestId("oki-act-without-asking");
    follows(screen.getByRole("heading", { name: "Язык / Language" }), toggle);
  });

  it("1.479: нет «Голоса OKI» и «Что OKI помнит обо мне», есть карточка Telegram", async () => {
    wrap();
    expect(screen.queryByTestId("settings-oki-voice")).toBeNull();
    expect(screen.queryByText("Голос OKI")).toBeNull();
    expect(screen.queryByText("Что OKI помнит обо мне")).toBeNull();
    expect(screen.getByTestId("settings-telegram")).toBeTruthy();
    expect(screen.getByTestId("settings-telegram-connect")).toHaveTextContent("Подключить Telegram");
  });

  it("1.479: Telegram подключён - «Подключён @username» и «Отключить»", async () => {
    setTelegramStatus({ available: true, linked: true, username: "alex_demo", blocked: false, bot: "x_reels_bot" });
    wrap();
    expect(await screen.findByText("Подключён @alex_demo")).toBeTruthy();
    expect(screen.getByTestId("settings-telegram-disconnect")).toHaveTextContent("Отключить");
    setTelegramStatus(null);
  });
});
