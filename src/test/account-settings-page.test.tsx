import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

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

import { CabinetSettings } from "@/components/cabinet/CabinetSettings";
import { LangProvider } from "@/lib/i18n";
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
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Аккаунт");
    for (const s of ACCOUNT_SETTINGS_SECTIONS) {
      expect(document.getElementById(settingsAnchor(s))).not.toBeNull();
    }
    expect(screen.getByText("Язык / Language")).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: /Профиль/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("opens on the password section from the reset email", () => {
    wrap(<CabinetSettings passwordReset />);
    expect(screen.getByText(/Ты пришёл по ссылке из письма/)).toBeInTheDocument();
  });

  it("renders in English", () => {
    wrap(<CabinetSettings />, "en");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Account");
    expect(screen.getByRole("link", { name: /Privacy policy/ })).toBeInTheDocument();
  });
});

describe("offer and privacy policy inside the cabinet live only in Аккаунт → Документы", () => {
  it("no cabinet screen links to /oferta or /privacy except account settings", () => {
    const root = join(__dirname, "..");
    const files: string[] = [join(root, "routes/_authenticated/cabinet.tsx")];
    const dir = join(root, "components/cabinet");
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isFile() && /\.tsx?$/.test(name)) files.push(path);
    }
    const offenders = files
      .map((f) => relative(root, f).replaceAll("\\", "/"))
      .filter((f) => f !== "components/cabinet/AccountSettings.tsx")
      .filter((f) => /["'`]\/(oferta|privacy)["'`]/.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });
});
