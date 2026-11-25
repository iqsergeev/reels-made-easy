import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SocialNetworksCard } from "@/components/cabinet/SocialNetworksCard";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { PublishAccessContext } from "@/components/cabinet/publish-access-context";
import { LangProvider } from "@/lib/i18n";
import type { MultiAccountsUi } from "@/lib/social-networks";
import type { SocialAccountItem } from "@/lib/social-accounts";

const acc = (
  id: string,
  platform: "instagram" | "tiktok",
  primary: boolean,
  autopilot = true,
): SocialAccountItem => ({
  id,
  platform,
  username: id,
  autopilot,
  primary,
  connectedAt: "2026-11-20T00:00:00Z",
});

const accounts = [
  acc("shop.one", "instagram", true),
  acc("shop.two", "instagram", false),
  acc("shop.three", "instagram", false, false),
  acc("tt.main", "tiktok", true),
];

function renderCard(multi: Partial<MultiAccountsUi> = {}) {
  const ui: MultiAccountsUi = {
    accounts,
    canAddMore: true,
    onConnectMore: vi.fn(),
    onDisconnectAccount: vi.fn(),
    onToggleAutopilot: vi.fn(),
    ...multi,
  };
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <SocialNetworksCard
        accounts={{ instagram: { username: "shop.one" }, tiktok: { username: "tt.main" } }}
        multi={ui}
      />
    </LangProvider>,
  );
  return ui;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("несколько аккаунтов в «Соцсетях»", () => {
  it("показывает число аккаунтов без лимита и «Подключить ещё» с подпиской", () => {
    const ui = renderCard();
    expect(screen.getByTestId("accounts-count-instagram")).toHaveTextContent("3 аккаунта");
    expect(screen.getByTestId("accounts-count-instagram").textContent).not.toMatch(/\//);
    expect(screen.getByTestId("accounts-count-tiktok")).toHaveTextContent("1 аккаунт");
    fireEvent.click(screen.getByTestId("connect-more-instagram"));
    expect(ui.onConnectMore).toHaveBeenCalledWith("instagram");
    fireEvent.click(screen.getByTestId("connect-more-tiktok"));
    expect(ui.onConnectMore).toHaveBeenCalledWith("tiktok");
    expect(screen.getByText("@shop.two")).toBeInTheDocument();
    expect(screen.getByText(/основной/)).toBeInTheDocument();
  });

  it("отключение и автопилот - по каждому аккаунту", () => {
    const ui = renderCard();
    const row = screen.getByTestId("account-shop.three");
    const toggle = within(row).getByRole("switch");
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(ui.onToggleAutopilot).toHaveBeenCalledWith("shop.three", true);
    fireEvent.click(within(row).getByRole("button", { name: "Отключить @shop.three" }));
    fireEvent.click(screen.getByRole("button", { name: "Отключить" }));
    expect(ui.onDisconnectAccount).toHaveBeenCalledWith("instagram", "shop.three");
  });

  it("без подписки «Подключить ещё» нет, есть переход к тарифу", () => {
    const onUpgrade = vi.fn();
    renderCard({ canAddMore: false, onUpgrade, accounts: [acc("solo", "instagram", true)] });
    expect(screen.queryByTestId("connect-more-instagram")).toBeNull();
    expect(
      screen.getByText(/Несколько аккаунтов Instagram и TikTok - по подписке/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Оформить подписку" }));
    expect(onUpgrade).toHaveBeenCalled();
  });
});

describe("«Опубликовать» с несколькими аккаунтами", () => {
  it("выбор по аккаунтам и передача id", () => {
    const onConfirm = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <PublishAccessContext.Provider
          value={{ enforced: false, accounts: {}, socialAccounts: accounts }}
        >
          <PublishTargetsDialog
            open
            onOpenChange={vi.fn()}
            connected={{ instagram: { username: "shop.one" }, tiktok: { username: "tt.main" } }}
            mode="now"
            onConfirm={onConfirm}
            publications={[{ platform: "instagram", status: "published", accountId: "shop.two" }]}
          />
        </PublishAccessContext.Provider>
      </LangProvider>,
    );
    expect(screen.getAllByTestId("publish-account-instagram")).toHaveLength(3);
    expect(screen.getByRole("checkbox", { name: /@shop.two/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /@shop.three/ }));
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram", "tiktok"], undefined, undefined, [
      "shop.one",
      "tt.main",
    ]);
  });
});
