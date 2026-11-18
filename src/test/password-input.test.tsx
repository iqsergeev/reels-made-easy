import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PasswordInput } from "@/components/ui/password-input";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";
import { authCopy } from "@/lib/auth-copy";

afterEach(() => cleanup());

describe("PasswordInput", () => {
  it("скрывает пароль по умолчанию и показывает по кнопке-глазу", () => {
    render(
      <label>
        Пароль
        <PasswordInput defaultValue="secret123" />
      </label>,
    );
    const input = screen.getByLabelText("Пароль") as HTMLInputElement;
    expect(input.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Показать пароль" }));
    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "Скрыть пароль" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Скрыть пароль" }));
    expect(input.type).toBe("password");
  });

  it("берёт подписи из словарей", () => {
    render(<PasswordInput showLabel={en.settings.showPassword} hideLabel={en.settings.hidePassword} />);
    expect(screen.getByRole("button", { name: "Show password" })).toBeInTheDocument();
    expect(ru.settings.showPassword).toBe("Показать пароль");
    expect(ru.settings.hidePassword).toBe("Скрыть пароль");
    expect(authCopy("ru").showPassword).toBe("Показать пароль");
    expect(authCopy("en").hidePassword).toBe("Hide password");
  });
});
