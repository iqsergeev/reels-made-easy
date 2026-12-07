import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth", () => ({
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

import { CabinetSettings } from "@/components/cabinet/CabinetSettings";
import { LangProvider } from "@/lib/i18n";
import { CURRENT_VERSION } from "@/lib/changelog";
import { ACCOUNT_SETTINGS_SECTIONS, settingsAnchor } from "@/lib/profile-sections";

function wrap(node: React.ReactNode, lang: "ru" | "en" = "ru") {
  return render(
    <LangProvider initialLang={lang} initialSource="saved">
      {node}
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("Account settings (Аккаунт)", () => {
  it("has a support block with a Telegram link opening in a new tab, after documents", () => {
    wrap(<CabinetSettings />);
    const heading = screen.getByRole("heading", { name: "Есть вопросы? Пиши в поддержку" });
    const link = screen.getByRole("link", { name: /Написать в Telegram/ });
    expect(link).toHaveAttribute("href", "https://t.me/trygrowing_support");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toMatch(/noopener/);
    expect(screen.getAllByText("@trygrowing_support").length).toBeGreaterThan(0);
    const docs = screen.getByRole("heading", { name: "Документы" });
    expect(docs.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.textContent).not.toMatch(/[—–]/);
  });

  it("holds language, email, password and documents with the privacy policy", () => {
    const onBack = vi.fn();
    wrap(<CabinetSettings onBack={onBack} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Настройки");
    for (const s of ACCOUNT_SETTINGS_SECTIONS) {
      expect(document.getElementById(settingsAnchor(s))).not.toBeNull();
    }
    expect(screen.getByText("Язык / Language")).toBeInTheDocument();
    expect(screen.getByLabelText("Делать без спроса")).toBeInTheDocument();
    expect(screen.getByTestId("oki-act-without-asking")).not.toBeChecked();
    expect(screen.getByText("Почта для входа")).toBeInTheDocument();
    expect(screen.getByText("Документы")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Политика конфиденциальности/ })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: /Публичная оферта/ })).toHaveAttribute(
      "href",
      "/oferta",
    );
    fireEvent.click(screen.getByRole("button", { name: /Назад/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("opens on the password section from the reset email", () => {
    wrap(<CabinetSettings passwordReset />);
    expect(screen.getByText(/Ты пришёл по ссылке из письма/)).toBeInTheDocument();
  });

  it("renders in English", () => {
    wrap(<CabinetSettings />, "en");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Settings");
    expect(screen.getByRole("link", { name: /Privacy policy/ })).toBeInTheDocument();
  });

  it("shows the current version under support and opens the update history", () => {
    wrap(<CabinetSettings />);
    const support = screen.getByRole("heading", { name: "Есть вопросы? Пиши в поддержку" });
    const version = screen.getByRole("button", { name: /Открыть историю обновлений/ });
    expect(support.compareDocumentPosition(version) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(version.textContent).toMatch(/18 ноября 2026|\d+ \S+ 2026/);
    fireEvent.click(version);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("История обновлений");
    const versions = screen.getAllByRole("heading", { name: /Версия 1\.\d+/ });
    expect(versions[0]).toHaveTextContent(`Версия ${CURRENT_VERSION.version}`);
    expect(versions.length).toBeGreaterThan(10);
    expect(screen.getByText(/музыку из каталога Instagram/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Настройки$/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Настройки");
  });

  it("opens the update history immediately when asked from the account menu", () => {
    wrap(<CabinetSettings openChangelog />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("История обновлений");
  });

  it("scrolls to the top when the update history opens from the version row", () => {
    const spy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    wrap(<CabinetSettings />);
    fireEvent.click(screen.getByRole("button", { name: /Открыть историю обновлений/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("История обновлений");
    expect(spy).toHaveBeenCalledWith({ top: 0 });
    spy.mockRestore();
  });

  it("renders the update history in English", () => {
    wrap(<CabinetSettings />, "en");
    fireEvent.click(screen.getByRole("button", { name: /Open the update history/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Update history");
    expect(screen.getByText(/pick a track from the Instagram catalog/)).toBeInTheDocument();
  });

  it("exposes password-manager attributes on the change-password form", async () => {
    wrap(<CabinetSettings />);
    const current = await screen.findByLabelText("Текущий пароль");
    expect(current).toHaveAttribute("name", "current-password");
    expect(current).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByLabelText("Новый пароль")).toHaveAttribute("name", "new-password");
    expect(screen.getByLabelText("Новый пароль")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Повтори новый пароль")).toHaveAttribute("name", "new-password-confirm");
    expect(screen.getByLabelText("Повтори новый пароль")).toHaveAttribute("autocomplete", "new-password");
    const email = await waitFor(() => {
      const input = document.getElementById("account-username") as HTMLInputElement | null;
      expect(input).not.toBeNull();
      return input!;
    });
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(email.value).toBe("a@b.c");
    expect(email.closest("form")).toHaveAttribute("method", "post");
    expect(screen.getByRole("button", { name: "Сменить пароль" })).toHaveAttribute("type", "submit");
  });
});

describe("offer and privacy policy inside the cabinet live only in Аккаунт → Документы", () => {
  it("no cabinet screen links to /oferta or /privacy except account settings and the profile menu (Поддержка → Документы)", () => {
    const root = join(__dirname, "..");
    const files: string[] = [join(root, "routes/_authenticated/cabinet.tsx")];
    const dir = join(root, "components/cabinet");
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isFile() && /\.tsx?$/.test(name)) files.push(path);
    }
    const offenders = files
      .map((f) => relative(root, f).replaceAll("\\", "/"))
      .filter((f) => f !== "components/cabinet/AccountSettings.tsx" && f !== "components/cabinet/ProfileMenu.tsx")
      .filter((f) => /["'`]\/(oferta|privacy)["'`]/.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});
