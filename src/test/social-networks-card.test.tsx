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
    expect(SOCIAL_NETWORKS.map((n) => n.id)).toEqual(["instagram", "tiktok"]);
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
    expect(screen.getAllByText("Не подключён")).toHaveLength(2);
    expect(screen.getByText(ru.socials.hint)).toBeInTheDocument();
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

  it("shows connected handles, a status chip and disconnect on Instagram", () => {
    const onDisconnect = vi.fn();
    renderCard({
      instagram: { username: "alex.sergeev_live", onConnect: vi.fn(), onDisconnect, connectEnabled: true },
      tiktok: { username: "avatarsergeev" },
    });
    expect(screen.getByText("@alex.sergeev_live")).toBeInTheDocument();
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    expect(screen.getAllByText("Подключён")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Отключить Instagram" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Отключить TikTok/ })).toBeNull();
  });

  it("shows a connect error", () => {
    renderCard({
      instagram: { username: "", onConnect: vi.fn(), onDisconnect: vi.fn(), connectEnabled: true, error: "connect" },
      tiktok: { username: "" },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Не получилось открыть Instagram");
  });
});
