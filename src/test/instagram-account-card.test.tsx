import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { InstagramAccountCard } from "@/components/cabinet/InstagramAccountCard";
import { LangProvider } from "@/lib/i18n";

function renderCard(
  props: Partial<ComponentProps<typeof InstagramAccountCard>> = {},
) {
  const onConnect = vi.fn();
  const onDisconnect = vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <InstagramAccountCard
        autopostActive={false}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
        {...props}
      />
    </LangProvider>,
  );
  return { onConnect, onDisconnect };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("InstagramAccountCard", () => {
  it("without a subscription shows the price hint and no connect button", () => {
    renderCard({ autopostActive: false, username: "" });
    expect(screen.getByText("Не подключён")).toBeInTheDocument();
    expect(
      screen.getByText("Автопубликация входит в подписку 1 590 ₽ · один аккаунт Instagram"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Подключить Instagram" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Отключить Instagram" })).toBeNull();
  });

  it("with a subscription offers connect when no account is linked", () => {
    renderCard({ autopostActive: true, username: "" });
    expect(screen.getByRole("button", { name: "Подключить Instagram" })).toBeInTheDocument();
    expect(screen.getByText(/профессиональный аккаунт Instagram/)).toBeInTheDocument();
    expect(screen.getByText("Подключите Instagram, чтобы автопубликация заработала")).toBeInTheDocument();
    expect(screen.queryByText(/1 590 ₽/)).toBeNull();
  });

  it("with a subscription shows when the plan ends", () => {
    renderCard({ autopostActive: true, username: "coffee.spb", subscriptionExpiresAt: "2099-12-16T09:00:00.000Z" });
    expect(screen.getByText("Тариф действует до 16 декабря 2099 г.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Продлить" })).toBeNull();
  });

  it("shows the connected handle and a disconnect button", () => {
    renderCard({ autopostActive: true, username: "coffee.spb" });
    expect(screen.getByText("@coffee.spb")).toBeInTheDocument();
    expect(screen.getByText("Подключён")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Отключить Instagram" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Подключить Instagram" })).toBeNull();
  });

  it("shows a connect error", () => {
    renderCard({ autopostActive: true, username: "", error: "connect" });
    expect(screen.getByRole("alert")).toHaveTextContent("Не получилось открыть Instagram");
  });
});
