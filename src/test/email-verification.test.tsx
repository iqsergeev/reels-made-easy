import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const srv = vi.hoisted(() => ({
  status: "unverified" as "verified" | "unverified" | "unavailable",
  confirm: vi.fn(async () => ({ status: "verified" as const })),
  request: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/oki-voice.functions", () => ({
  getOkiVoiceStatus: vi.fn(async () => ({ available: false })),
  getOkiVoicePrefs: vi.fn(async () => ({ voiceId: "pNInz6obpgDQGcFmaJgB" })),
  saveOkiVoicePrefs: vi.fn(),
  transcribeOkiSpeech: vi.fn(),
}));
vi.mock("@/lib/email-verification.functions", () => ({
  getEmailStatus: vi.fn(async () => ({ status: srv.status })),
  confirmEmailVerification: srv.confirm,
  requestEmailVerification: srv.request,
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  accountInfo: vi.fn(async () => ({ email: "a@b.c", newEmail: null, identities: [{ provider: "email" }], provider: "email" })),
  currentEmail: vi.fn(async () => "a@b.c"),
  changePassword: vi.fn(),
  sendPasswordReset: vi.fn(),
  saveLocale: vi.fn(),
  savedLocale: vi.fn(async () => null),
  requestPasswordReset: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/oki-act.functions", () => ({
  getOkiActWithoutAsking: vi.fn(async () => ({ enabled: false })),
  setOkiActWithoutAsking: vi.fn(async () => ({ ok: true })),
}));

import { CabinetSettings } from "@/components/cabinet/CabinetSettings";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { LangProvider } from "@/lib/i18n";
import { canResend, emailStatus, hashEmailToken, isEmailToken, newEmailToken, verifyReturnUrl } from "@/lib/email-verification";
import { requestPasswordReset } from "@/lib/auth";

const wrap = (node: React.ReactNode) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );

afterEach(() => {
  cleanup();
  srv.confirm.mockClear();
  srv.request.mockClear();
});

describe("email verification helpers", () => {
  it("makes one-time tokens and stores only their hash", () => {
    const a = newEmailToken();
    expect(isEmailToken(a)).toBe(true);
    expect(newEmailToken()).not.toBe(a);
    expect(hashEmailToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashEmailToken(a)).not.toContain(a);
    expect(verifyReturnUrl("https://xreels.one/", a)).toBe(`https://xreels.one/cabinet?settings=email&verify=${a}`);
  });
  it("is verified only for the email that was confirmed", () => {
    expect(emailStatus({ email_verified_at: "2026-11-17T00:00:00Z", email_verified_for: "a@b.c" }, "A@B.c")).toBe("verified");
    expect(emailStatus({ email_verified_at: "2026-11-17T00:00:00Z", email_verified_for: "old@b.c" }, "a@b.c")).toBe("unverified");
    expect(emailStatus(null, "a@b.c")).toBe("unverified");
  });
  it("limits resends to one a minute and five an hour", () => {
    const now = Date.UTC(2026, 10, 17, 12);
    expect(canResend([], now)).toBe("ok");
    expect(canResend([new Date(now - 30_000).toISOString()], now)).toBe("too_soon");
    const five = [2, 10, 20, 30, 40].map((m) => new Date(now - m * 60_000).toISOString());
    expect(canResend(five, now)).toBe("too_many");
  });
  it("migration 0024 keeps tokens server-only and follows 0023", () => {
    const sql = readFileSync("drizzle/migrations/0024_email_verification.sql", "utf8");
    expect(sql).toMatch(/token_hash text NOT NULL UNIQUE/);
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(sql).toMatch(/REVOKE ALL ON public\.email_verification_tokens FROM anon, authenticated/);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS email_verified_at timestamptz/);
    const j = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string; when: number }[] };
    const i = j.entries.findIndex((e) => e.tag === "0024_email_verification");
    expect(j.entries[i - 1]!.tag).toBe("0023_referrals");
    expect(j.entries[i]!.when).toBeGreaterThan(j.entries[i - 1]!.when);
  });
});

describe("Аккаунт: почта", () => {
  it("shows «Не подтверждена» and «Подтвердить», no self-service email change", async () => {
    srv.status = "unverified";
    wrap(<CabinetSettings />);
    expect(await screen.findByText("Не подтверждена")).toBeInTheDocument();
    expect(screen.queryByText("Сменить почту")).toBeNull();
    expect(screen.queryByLabelText("Новая почта")).toBeNull();
    const support = screen.getByText(/Сменить почту можно через поддержку/);
    expect(support.querySelector("a")).toHaveAttribute("href", "https://t.me/trygrowing_support");
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить" }));
    expect(await screen.findByText(/Отправили письмо на a@b\.c/)).toBeInTheDocument();
    expect(srv.request).toHaveBeenCalledWith({ data: { origin: window.location.origin } });
  });

  it("confirms the token from the email link and shows «Подтверждена»", async () => {
    srv.status = "verified";
    const token = "A".repeat(43);
    wrap(<CabinetSettings verifyToken={token} />);
    expect(await screen.findByText("Подтверждена")).toBeInTheDocument();
    expect(screen.getByText("Готово - почта подтверждена.")).toBeInTheDocument();
    expect(srv.confirm).toHaveBeenCalledWith({ data: { token } });
    expect(screen.queryByRole("button", { name: "Подтвердить" })).toBeNull();
  });

  it("hides the status block until migration 0024 is applied", async () => {
    srv.status = "unavailable";
    wrap(<CabinetSettings />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText("Не подтверждена")).toBeNull();
    expect(screen.getByText(/Сменить почту можно через поддержку/)).toBeInTheDocument();
  });
});

describe("«Забыл пароль?»", () => {
  it("asks for the email and confirms without revealing whether the account exists", async () => {
    wrap(<ForgotPasswordForm />);
    expect(screen.getByRole("heading", { name: "Сброс пароля" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("you@example.com"), { target: { value: "x@y.zz" } });
    fireEvent.click(screen.getByRole("button", { name: "Прислать ссылку" }));
    expect(await screen.findByText(/Если аккаунт с почтой x@y\.zz есть/)).toBeInTheDocument();
    expect(requestPasswordReset).toHaveBeenCalledWith("x@y.zz", "ru");
    expect(screen.getByRole("link", { name: "Вернуться ко входу" })).toHaveAttribute("href", "/login");
  });
});
