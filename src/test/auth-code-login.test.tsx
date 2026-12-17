import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => nav.navigate,
}));
vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (v: boolean) => void }) => (
    <input type="checkbox" checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} />
  ),
}));
vi.mock("@/lib/auth", () => ({
  AUTH_READY: true,
  hasSession: vi.fn(async () => false),
  requestEmailCode: vi.fn(async () => ({ ok: true })),
  verifyEmailCode: vi.fn(async () => ({ ok: true })),
  verifyEmailLinkHash: vi.fn(async () => ({ ok: true })),
  validateEmail: (email: string) =>
    !email.trim()
      ? "Введи почту"
      : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
        ? undefined
        : "Похоже, в адресе почты опечатка",
}));

import { AuthForm } from "@/components/auth/AuthForm";
import { LangProvider } from "@/lib/i18n";
import * as authLib from "@/lib/auth";
import * as credentials from "@/lib/credentials";

function wrap(node: React.ReactNode) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      {node}
    </LangProvider>,
  );
}

const emailInput = () => screen.getByLabelText("Почта") as HTMLInputElement;
const codeInput = () => screen.getByLabelText("Код из письма") as HTMLInputElement;

async function toCodeStep(mode: "signin" | "signup" = "signin") {
  wrap(<AuthForm mode={mode} />);
  fireEvent.change(emailInput(), { target: { value: "user@example.com" } });
  if (mode === "signup") fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Получить код" }));
  await screen.findByLabelText("Код из письма");
}

beforeEach(() => {
  vi.mocked(authLib.requestEmailCode).mockClear();
  vi.mocked(authLib.verifyEmailCode).mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("login: step 1, email only", () => {
  it("shows only the email field and «Получить код» - no password, no «Забыл пароль?»", () => {
    wrap(<AuthForm mode="signin" />);
    expect(emailInput()).toHaveAttribute("type", "email");
    expect(emailInput()).toHaveAttribute("autocomplete", "email");
    expect(screen.queryByLabelText("Пароль")).toBeNull();
    expect(document.querySelector("input[type='password']")).toBeNull();
    expect(screen.queryByRole("link", { name: "Забыл пароль?" })).toBeNull();
    expect(screen.getByRole("button", { name: "Получить код" })).toHaveAttribute("type", "submit");
    expect(screen.getByRole("link", { name: "Зарегистрироваться" })).toHaveAttribute("href", "/register");
    expect(document.querySelector("form")?.getAttribute("action")).toBeNull();
  });

  it("does not send the code for a bad email", () => {
    wrap(<AuthForm mode="signin" />);
    fireEvent.change(emailInput(), { target: { value: "bad@" } });
    fireEvent.click(screen.getByRole("button", { name: "Получить код" }));
    expect(screen.getByText("Похоже, в адресе почты опечатка")).toBeInTheDocument();
    expect(authLib.requestEmailCode).not.toHaveBeenCalled();
  });

  it("register needs the consent checkbox before the code is sent", async () => {
    wrap(<AuthForm mode="signup" />);
    fireEvent.change(emailInput(), { target: { value: "user@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Получить код" }));
    expect(screen.getByText("Подтверди согласие с условиями и обработкой данных")).toBeInTheDocument();
    expect(authLib.requestEmailCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Получить код" }));
    await screen.findByLabelText("Код из письма");
    expect(authLib.requestEmailCode).toHaveBeenCalledWith("user@example.com", "ru");
  });

  it("shows a server error and stays on the email step", async () => {
    vi.mocked(authLib.requestEmailCode).mockResolvedValueOnce({
      ok: false,
      message: "Слишком много попыток, попробуй через минуту",
    });
    wrap(<AuthForm mode="signin" />);
    fireEvent.change(emailInput(), { target: { value: "user@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Получить код" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Слишком много попыток");
    expect(screen.queryByLabelText("Код из письма")).toBeNull();
  });
});

describe("login: step 2, the code", () => {
  it("has a numeric one-time-code field", async () => {
    await toCodeStep();
    const code = codeInput();
    expect(code).toHaveAttribute("autocomplete", "one-time-code");
    expect(code).toHaveAttribute("inputmode", "numeric");
    expect(code).toHaveAttribute("name", "code");
    expect(screen.getByText(/user@example\.com/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Войти" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Изменить почту" })).toBeInTheDocument();
  });

  it("keeps only digits and at most eight of them", async () => {
    await toCodeStep();
    fireEvent.change(codeInput(), { target: { value: "12a 3456 78 9" } });
    expect(codeInput().value).toBe("12345678");
  });

  it("refuses an incomplete code without calling the server", async () => {
    await toCodeStep();
    fireEvent.change(codeInput(), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
    expect(screen.getByText("Введи все цифры из письма")).toBeInTheDocument();
    expect(authLib.verifyEmailCode).not.toHaveBeenCalled();
  });

  it("a right code opens the cabinet with a full navigation", async () => {
    const leave = vi.spyOn(credentials, "leaveToCabinet").mockImplementation(() => {});
    await toCodeStep();
    fireEvent.change(codeInput(), { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
    await waitFor(() => expect(leave).toHaveBeenCalledWith());
    expect(authLib.verifyEmailCode).toHaveBeenCalledWith("user@example.com", "12345678", "ru");
    expect(screen.getByRole("button", { name: "Секунду…" })).toBeDisabled();
    leave.mockRestore();
  });

  it("a wrong code shows the error and does not leave the page", async () => {
    const leave = vi.spyOn(credentials, "leaveToCabinet").mockImplementation(() => {});
    vi.mocked(authLib.verifyEmailCode).mockResolvedValueOnce({
      ok: false,
      message: "Код не подошёл или устарел. Проверь цифры или запроси новый код.",
    });
    await toCodeStep();
    fireEvent.change(codeInput(), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Код не подошёл или устарел");
    expect(leave).not.toHaveBeenCalled();
    leave.mockRestore();
  });

  it("«Изменить почту» goes back to the email step", async () => {
    await toCodeStep();
    fireEvent.click(screen.getByRole("button", { name: "Изменить почту" }));
    expect(emailInput().value).toBe("user@example.com");
    expect(screen.queryByLabelText("Код из письма")).toBeNull();
  });

  it("the resend button waits 60 seconds, then sends a new code", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    await toCodeStep();
    const resend = () => screen.getByRole("button", { name: /Отправить код ещё раз/ });
    expect(resend()).toBeDisabled();
    expect(resend()).toHaveTextContent("через 60 с");
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(resend()).toBeDisabled();
    expect(resend()).toHaveTextContent("через 30 с");
    await act(async () => {
      vi.advanceTimersByTime(31_000);
    });
    expect(resend()).toBeEnabled();
    expect(resend()).toHaveTextContent("Отправить код ещё раз");
    await act(async () => {
      fireEvent.click(resend());
    });
    expect(authLib.requestEmailCode).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Отправили новый код")).toBeInTheDocument();
    expect(resend()).toBeDisabled();
  });
});

describe("login: ссылка из письма устарела", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("?link=expired - подсказка про новый код, форма почты на месте", () => {
    window.history.replaceState(null, "", "/login?link=expired");
    wrap(<AuthForm mode="signin" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Ссылка из письма устарела или уже использована");
    expect(emailInput()).toBeTruthy();
  });

  it("ошибка в хэше адреса - та же подсказка", () => {
    window.history.replaceState(null, "", "/login#error=access_denied&error_code=otp_expired");
    wrap(<AuthForm mode="signin" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Ссылка из письма устарела");
  });

  it("обычный вход - без подсказки", () => {
    wrap(<AuthForm mode="signin" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ссылка с кодом /auth/verify", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("код из ссылки проверяется сам, из адреса убирается, потом переход в кабинет", async () => {
    window.history.replaceState(null, "", "/auth/verify?code=12345678&email=user%40example.com");
    const leave = vi.spyOn(credentials, "leaveToCabinet").mockImplementation(() => {});
    wrap(<AuthForm mode="signin" verifyLink />);
    await waitFor(() => expect(authLib.verifyEmailCode).toHaveBeenCalledWith("user@example.com", "12345678", "ru"));
    expect(window.location.search).toBe("");
    expect(window.location.pathname).toBe("/auth/verify");
    await waitFor(() => expect(leave).toHaveBeenCalled());
    leave.mockRestore();
  });

  it("код не подошёл - обычная форма с почтой и понятным текстом, код не остаётся в поле", async () => {
    vi.mocked(authLib.verifyEmailCode).mockResolvedValueOnce({ ok: false, message: "x" });
    window.history.replaceState(null, "", "/auth/verify?code=12345678&email=user%40example.com");
    wrap(<AuthForm mode="signin" verifyLink />);
    await screen.findByText(/Код из ссылки не подошёл/);
    expect(emailInput().value).toBe("user@example.com");
    expect(window.location.search).toBe("");
  });

  it("без параметров - обычная форма, проверка не запускается", () => {
    window.history.replaceState(null, "", "/auth/verify");
    wrap(<AuthForm mode="signin" verifyLink />);
    expect(authLib.verifyEmailCode).not.toHaveBeenCalled();
    expect(emailInput()).toBeTruthy();
  });

  it("ручной ввод кода работает как раньше", async () => {
    const leave = vi.spyOn(credentials, "leaveToCabinet").mockImplementation(() => {});
    await toCodeStep();
    fireEvent.change(codeInput(), { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));
    await waitFor(() => expect(authLib.verifyEmailCode).toHaveBeenCalledWith("user@example.com", "12345678", "ru"));
    await waitFor(() => expect(leave).toHaveBeenCalled());
    leave.mockRestore();
  });
});

describe("canonical email link confirmation", () => {
  const hash = "ab".repeat(28);
  it("scrubs the fragment on load and waits for a deliberate confirmation before verification", async () => {
    const leave = vi.spyOn(credentials, "leaveToCabinet").mockImplementation(() => undefined as never);
    window.history.replaceState(null, "", "/auth/verify#token_hash=" + hash);
    vi.mocked(authLib.verifyEmailLinkHash).mockClear();
    try {
      wrap(<AuthForm mode="signin" verifyLink />);
      const confirm = screen.getByRole("button", { name: "Подтвердить вход" });
      expect(window.location.hash).toBe("");
      expect(authLib.verifyEmailLinkHash).not.toHaveBeenCalled();
      expect(authLib.verifyEmailCode).not.toHaveBeenCalled();
      expect(document.body.textContent).not.toContain(hash);
      fireEvent.click(confirm);
      await waitFor(() => expect(leave).toHaveBeenCalledOnce());
      expect(authLib.verifyEmailLinkHash).toHaveBeenCalledExactlyOnceWith(hash, "ru");
    } finally {
      leave.mockRestore();
      window.history.replaceState(null, "", "/");
    }
  });

  it("does not accept a token hash in the query, or a redirect in the fragment", () => {
    vi.mocked(authLib.verifyEmailLinkHash).mockClear();
    window.history.replaceState(null, "", "/auth/verify?token_hash=" + hash + "#token_hash=" + hash + "&redirect_to=https://example.com");
    try {
      wrap(<AuthForm mode="signin" verifyLink />);
      expect(screen.queryByRole("button", { name: "Подтвердить вход" })).toBeNull();
      expect(authLib.verifyEmailLinkHash).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("");
      expect(window.location.search).toBe("");
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });
});
