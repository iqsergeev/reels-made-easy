import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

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
  requestPasswordReset: vi.fn(),
  recoverySessionReady: vi.fn(async () => true),
  setNewPassword: vi.fn(),
  currentEmail: vi.fn(async () => "user@example.com"),
}));

import { AuthForm } from "@/components/auth/AuthForm";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { LangProvider } from "@/lib/i18n";

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

function field(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement;
}

afterEach(cleanup);

describe("auth forms expose password-manager attributes", () => {
  it("signs in through a real form with username and current-password", () => {
    wrap(<AuthForm mode="signin" />);
    const form = field("Почта").closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/login");
    expect(form?.querySelector("[autocomplete='off']")).toBeNull();

    const email = field("Почта");
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("id", "auth-email");
    expect(email).toHaveAttribute("autocomplete", "username");

    const password = field("Пароль");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("name", "password");
    expect(password).toHaveAttribute("id", "auth-password");
    expect(password).toHaveAttribute("autocomplete", "current-password");

    expect(screen.getByRole("button", { name: "Войти" })).toHaveAttribute("type", "submit");
  });

  it("signs up with new-password on the password field", () => {
    wrap(<AuthForm mode="signup" />);
    const form = field("Почта").closest("form");
    expect(form).toHaveAttribute("action", "/register");
    expect(field("Почта")).toHaveAttribute("autocomplete", "username");
    expect(field("Почта")).toHaveAttribute("name", "email");
    expect(field("Пароль")).toHaveAttribute("name", "password");
    expect(field("Пароль")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByRole("button", { name: "Создать аккаунт" })).toHaveAttribute("type", "submit");
  });

  it("lets the browser fill the email on the forgot-password screen", () => {
    wrap(<ForgotPasswordForm />);
    const email = field("Почта");
    expect(email.closest("form")).toHaveAttribute("method", "post");
    expect(email.closest("form")).toHaveAttribute("action", "/forgot-password");
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("id", "forgot-email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(screen.getByRole("button", { name: "Прислать ссылку" })).toHaveAttribute("type", "submit");
  });

  it("sets a new password with username and new-password fields", async () => {
    wrap(<ResetPasswordForm />);
    const password = await screen.findByLabelText("Новый пароль");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("name", "password");
    expect(password).toHaveAttribute("id", "reset-password");
    expect(password).toHaveAttribute("autocomplete", "new-password");

    const confirm = field("Повтори пароль");
    expect(confirm).toHaveAttribute("name", "password-confirm");
    expect(confirm).toHaveAttribute("autocomplete", "new-password");

    const email = await waitFor(() => {
      const input = document.getElementById("reset-email") as HTMLInputElement | null;
      expect(input).not.toBeNull();
      return input!;
    });
    expect(email).toHaveAttribute("type", "email");
    expect(email).toHaveAttribute("name", "email");
    expect(email).toHaveAttribute("autocomplete", "username");
    expect(email.value).toBe("user@example.com");
    expect(email.closest("form")).toHaveAttribute("method", "post");
    expect(screen.getByRole("button", { name: "Сохранить и войти" })).toHaveAttribute("type", "submit");
  });
});
