import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
}));
vi.mock("@/components/ui/checkbox", () => ({ Checkbox: () => <input type="checkbox" /> }));
vi.mock("@/lib/auth", () => ({
  AUTH_READY: true,
  hasSession: vi.fn(async () => false),
  signIn: vi.fn(),
  signUp: vi.fn(),
  validate: vi.fn(() => ({})),
}));

import { AuthForm } from "@/components/auth/AuthForm";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

describe("login screen", () => {
  it("has «Забыл пароль?» leading to /forgot-password on sign in only", () => {
    const { unmount } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AuthForm mode="signin" />
      </LangProvider>,
    );
    expect(screen.getByRole("link", { name: "Забыл пароль?" })).toHaveAttribute("href", "/forgot-password");
    unmount();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <AuthForm mode="signup" />
      </LangProvider>,
    );
    expect(screen.queryByRole("link", { name: "Забыл пароль?" })).toBeNull();
  });
});
