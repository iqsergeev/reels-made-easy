import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { TikTokAccountCard } from "@/components/cabinet/TikTokAccountCard";
import { LangProvider } from "@/lib/i18n";

function renderCard(props: Partial<ComponentProps<typeof TikTokAccountCard>> = {}) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <TikTokAccountCard username="" {...props} />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
});

describe("TikTokAccountCard", () => {
  it("shows not connected and no action buttons", () => {
    renderCard();
    expect(screen.getByText("TikTok-аккаунт")).toBeInTheDocument();
    expect(screen.getByText("Не подключён")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows the connected username and a read-only note", () => {
    renderCard({ username: "avatarsergeev" });
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    expect(screen.getByText("Подключён")).toBeInTheDocument();
    expect(
      screen.getByText("Этот аккаунт виден в профиле. Автопубликация в TikTok пока не работает."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
