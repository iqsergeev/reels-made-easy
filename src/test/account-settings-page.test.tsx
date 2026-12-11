import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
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
  })),
  currentEmail: vi.fn(async () => "a@b.c"),
  signOut: vi.fn(),
  changeEmail: vi.fn(),
  saveLocale: vi.fn(),
  savedLocale: vi.fn(async () => null),
}));

vi.mock("@/lib/oki-act.functions", () => ({
  getOkiActWithoutAsking: vi.fn(async () => ({ enabled: false })),
  setOkiActWithoutAsking: vi.fn(async () => ({ ok: true })),
}));

import { CabinetSettingsSheet } from "@/components/cabinet/CabinetSettingsSheet";
import { ProfileMenu } from "@/components/cabinet/ProfileMenu";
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

const Sheet = ({ openChangelog = false }: { openChangelog?: boolean }) => (
  <CabinetSettingsSheet open onClose={() => undefined} openChangelog={openChangelog} />
);

describe("Account settings (Мой аккаунт)", () => {
  it("holds account, email, theme, language and OKI; documents, support and version live in the profile menu", async () => {
    wrap(<Sheet />);
    expect(screen.getByRole("dialog", { name: "Мой аккаунт" })).toBeInTheDocument();
    for (const s of ACCOUNT_SETTINGS_SECTIONS) {
      if (s === "documents") continue;
      expect(document.getElementById(settingsAnchor(s))).not.toBeNull();
    }
    expect(screen.getByText("Язык / Language")).toBeInTheDocument();
    expect(screen.getByLabelText("Делать без спроса")).toBeInTheDocument();
    expect(screen.getByTestId("oki-act-without-asking")).not.toBeChecked();
    expect(screen.getByText("Почта для входа")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Документы" })).toBeNull();
    expect(screen.queryByText(/Есть вопросы/)).toBeNull();
  });

  it("shows the sign-in email once: in «Почта для входа», not again in the account card", async () => {
    wrap(<Sheet />);
    expect(await screen.findByText("a@b.c")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getAllByText("a@b.c")).toHaveLength(1);
    const card = screen.getByTestId("settings-account-card");
    expect(card.textContent).not.toContain("a@b.c");
  });

  it("renders in English", () => {
    wrap(<Sheet />, "en");
    expect(screen.getByRole("dialog", { name: "My account" })).toBeInTheDocument();
  });

  it("opens the update history immediately when asked from the profile menu (О программе)", () => {
    wrap(<Sheet openChangelog />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("История обновлений");
    const versions = screen.getAllByRole("heading", { name: /Версия 1\.\d+/ });
    expect(versions[0]).toHaveTextContent(`Версия ${CURRENT_VERSION.version}`);
  });

  it("has no password block: sign-in is by a code from the email", async () => {
    wrap(<Sheet />);
    expect(await screen.findByText("a@b.c")).toBeInTheDocument();
    expect(screen.queryByText("Пароль")).toBeNull();
    expect(screen.queryByText("Задать пароль")).toBeNull();
    expect(screen.queryByLabelText(/парол/i)).toBeNull();
    expect(document.querySelector("input[type='password']")).toBeNull();
    expect(document.getElementById("settings-password")).toBeNull();
  });

  it("the old separate settings page is gone: one settings window only", () => {
    const files = readdirSync(join(__dirname, "..", "components/cabinet"));
    expect(files).not.toContain("CabinetSettings.tsx");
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
