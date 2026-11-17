import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { LangProvider } from "@/lib/i18n";
import type { ConnectedNetworks } from "@/lib/publish-targets";

const both: ConnectedNetworks = {
  instagram: { username: "alex.sergeev_live" },
  tiktok: { username: "avatarsergeev" },
};

function renderDialog(
  over: Partial<Parameters<typeof PublishTargetsDialog>[0]> = {},
  connected: ConnectedNetworks = both,
) {
  const onConfirm = over.onConfirm ?? vi.fn();
  const onOpenChange = over.onOpenChange ?? vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishTargetsDialog
        open
        onOpenChange={onOpenChange}
        connected={connected}
        mode="schedule"
        onConfirm={onConfirm}
        {...over}
      />
    </LangProvider>,
  );
  return { onConfirm };
}

afterEach(() => cleanup());

describe("PublishTargetsDialog", () => {
  it("checks every connected network by default and confirms the selection", () => {
    const { onConfirm } = renderDialog();
    expect(screen.getByText("Куда опубликовать")).toBeInTheDocument();
    expect(screen.getByText("@alex.sergeev_live")).toBeInTheDocument();
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать по расписанию" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram", "tiktok"]);
  });

  it("disables a disconnected network and hints to connect it in Profile", () => {
    renderDialog({}, { instagram: { username: "coffee.spb" }, tiktok: null });
    expect(screen.getByText("@coffee.spb")).toBeInTheDocument();
    expect(screen.getByText("Подключи аккаунт в «Профиле»")).toBeInTheDocument();
    const tiktok = screen.getByRole("checkbox", { name: /TikTok/ });
    expect(tiktok).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать по расписанию" }));
  });

  it("does not publish when the last connected network is unchecked", () => {
    const { onConfirm } = renderDialog({}, { instagram: { username: "coffee.spb" }, tiktok: null });
    fireEvent.click(screen.getByRole("checkbox", { name: /Instagram/ }));
    expect(screen.getByRole("button", { name: "Опубликовать по расписанию" })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("does not check a network that is already published and says so", () => {
    const { onConfirm } = renderDialog({
      publications: [{ platform: "instagram", status: "published", postUrl: "https://www.instagram.com/reel/abc" }],
    });
    expect(screen.getByText(/Уже опубликовано/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Instagram/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /TikTok/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать по расписанию" }));
    expect(onConfirm).toHaveBeenCalledWith(["tiktok"]);
  });
});
