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

import { CabinetSettingsSheet } from "@/components/cabinet/CabinetSettingsSheet";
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

describe("CabinetSettingsSheet layout", () => {
  it("puts theme under language, shrinks the version label, and keeps Sign out in the account card on top", () => {
    wrap();
    const language = screen.getByRole("heading", { name: "Язык / Language" });
    const theme = screen.getByRole("radiogroup", { name: "Тема" });
    const email = screen.getByText("Почта для входа");
    const versionText = screen.getByTestId("settings-version-text");
    const versionRow = screen.getByRole("button", { name: /Открыть историю обновлений/ });
    const signOut = screen.getByTestId("settings-sign-out");

    follows(language, theme);
    follows(theme, email);
    follows(email, versionRow);
    follows(signOut, language);

    expect(signOut).toHaveTextContent("Выйти");
    expect(versionText).toHaveClass("text-[11px]");
    expect(versionText).not.toHaveClass("text-[15px]");
    expect(versionRow).toHaveClass("p-4");

  });
});

describe("CabinetSettingsSheet as a modal", () => {
  it("is one scrolling page: account and the rest, no modes, no subscription button, no side menu", () => {
    wrap();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("sm:rounded-3xl");
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByRole("heading", { name: "Учётная запись" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Режимы" })).toBeNull();
    expect(screen.queryByTestId("profile-autopilot-music")).toBeNull();
    expect(screen.queryByRole("button", { name: "Подписка" })).toBeNull();
  });
});
