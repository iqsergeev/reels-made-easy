import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SocialNetworksCard } from "@/components/cabinet/SocialNetworksCard";
import { LangProvider } from "@/lib/i18n";
import { SOCIAL_NETWORKS } from "@/lib/social-networks";
import { ru } from "@/lib/cabinet-i18n/ru";
import { profileAnchor } from "@/lib/profile-sections";

function renderCard(accounts: ComponentProps<typeof SocialNetworksCard>["accounts"] = {
  instagram: { username: "", onConnect: vi.fn(), onDisconnect: vi.fn(), connectEnabled: false },
  tiktok: { username: "" },
}) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SocialNetworksCard accounts={accounts} />
    </LangProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("SocialNetworksCard", () => {
  it("is driven by the platform config and keeps one row per network", () => {
    expect(SOCIAL_NETWORKS.map((n) => n.id)).toEqual(["instagram", "tiktok", "facebook"]);
    renderCard();
    expect(screen.getByRole("heading", { name: "Соцсети" })).toBeInTheDocument();
    const insta = document.getElementById(profileAnchor("instagram"))!;
    const tiktok = document.getElementById(profileAnchor("tiktok"))!;
    expect(insta).toBeTruthy();
    expect(tiktok).toBeTruthy();
    // Основная строка сети - компактная, без переноса; под ней может быть строка способа входа.
    expect(insta.querySelector(".flex-nowrap")).toBeTruthy();
    expect(tiktok.querySelector(".flex-nowrap")).toBeTruthy();
    expect(screen.getByText("Instagram")).toBeInTheDocument();
    expect(screen.getByText("TikTok")).toBeInTheDocument();
    expect(screen.getAllByText("Не подключён")).toHaveLength(3);
    expect(document.getElementById(profileAnchor("facebook"))).toBeTruthy();
    expect(screen.getByText("Facebook")).toBeInTheDocument();
    expect(screen.getByText(ru.socials.hint)).toBeInTheDocument();
    // Подсказка про музыку под Instagram видна всегда.
    expect(screen.getByTestId("instagram-music-hint")).toHaveTextContent(
      "Для музыки Instagram должен быть привязан к странице Facebook",
    );
  });

  it("without a subscription hides connect and does not show old long notes", () => {
    renderCard();
    expect(screen.queryByRole("button", { name: "Подключить Instagram" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Отключить Instagram" })).toBeNull();
    expect(screen.queryByText(/Автопубликация идёт в этот аккаунт/)).toBeNull();
    expect(screen.queryByText(/Автопубликация в TikTok пока не работает/)).toBeNull();
  });

  it("with a subscription offers a compact connect action on Instagram only", () => {
    const onConnect = vi.fn();
    renderCard({
      instagram: { username: "", onConnect, onDisconnect: vi.fn(), connectEnabled: true },
      tiktok: { username: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Подключить Instagram" }));
    expect(onConnect).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Подключить Instagram" })).toHaveTextContent("Подключить");
    expect(screen.queryByRole("button", { name: /TikTok/ })).toBeNull();
  });

  it("shows connected handles, a status chip and disconnect only after confirming", () => {
    const onDisconnect = vi.fn();
    renderCard({
      instagram: { username: "alex.sergeev_live", onConnect: vi.fn(), onDisconnect, connectEnabled: true },
      tiktok: { username: "avatarsergeev" },
    });
    expect(screen.getByText("@alex.sergeev_live")).toBeInTheDocument();
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    expect(screen.getAllByText("Подключён")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Отключить Instagram" }));
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Отключить Instagram?");
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
    expect(onDisconnect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Отключить Instagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Отключить" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    // TikTok без onDisconnect - кнопки нет.
    expect(screen.queryByRole("button", { name: /Отключить TikTok/ })).toBeNull();
  });

  it("shows a Facebook Page by name with connect and disconnect", () => {
    const onConnect = vi.fn();
    const onDisconnect = vi.fn();
    renderCard({
      instagram: { username: "" },
      tiktok: { username: "" },
      facebook: { username: "", onConnect, onDisconnect, connectEnabled: true },
    });
    fireEvent.click(screen.getByRole("button", { name: "Подключить Facebook" }));
    expect(onConnect).toHaveBeenCalledTimes(1);
    cleanup();
    renderCard({
      instagram: { username: "" },
      tiktok: { username: "" },
      facebook: { username: "Кофейня на Мойке", onConnect, onDisconnect, connectEnabled: true },
    });
    expect(screen.getByText("Кофейня на Мойке")).toBeInTheDocument();
    expect(screen.queryByText("@Кофейня на Мойке")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Отключить Facebook" }));
    fireEvent.click(screen.getByRole("button", { name: "Отключить" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });

  it("shows a connect error, or the exact text when there is one", () => {
    renderCard({
      instagram: { username: "", onConnect: vi.fn(), onDisconnect: vi.fn(), connectEnabled: true, error: "connect" },
      tiktok: { username: "" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Не получилось подключить Instagram");
    cleanup();
    renderCard({
      instagram: {
        username: "",
        onConnect: vi.fn(),
        connectEnabled: true,
        error: "connect",
        errorText: ru.socials.connectErrors.duplicate("Instagram"),
      },
      tiktok: { username: "" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Этот Instagram уже подключён");
  });
});
