import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PublishTargetsDialog } from "@/components/cabinet/PublishTargetsDialog";
import { SocialNetworksCard } from "@/components/cabinet/SocialNetworksCard";
import { LangProvider } from "@/lib/i18n";
import type { ConnectedNetworks } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicSearchResult } from "@/lib/instagram-music";

const both: ConnectedNetworks = {
  instagram: { username: "alex.sergeev_live" },
  tiktok: { username: "avatarsergeev" },
};

const trending: MusicSearchResult = {
  ok: true,
  tracks: [
    { audioId: "111", title: "Summer Nights", artist: "The Example Band", durationMs: 182000, previewUrl: "https://cdn/x.mp4", instagramUrl: null },
    { audioId: "222", title: "Winter", artist: "Band Two", durationMs: null, previewUrl: null, instagramUrl: null },
    {
      audioId: "333",
      title: "No Preview",
      artist: "Band Three",
      durationMs: 1000,
      previewUrl: null,
      instagramUrl: "https://www.instagram.com/reels/audio/333/",
    },
  ],
};

function api(result: MusicSearchResult = trending) {
  return {
    search: vi.fn(async (_q: string) => result),
    reconnectFacebook: vi.fn(),
  } satisfies InstagramMusicApi;
}

function renderDialog(over: Partial<Parameters<typeof PublishTargetsDialog>[0]> = {}, connected = both) {
  const onConfirm = over.onConfirm ?? vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <PublishTargetsDialog open onOpenChange={vi.fn()} connected={connected} mode="now" onConfirm={onConfirm} {...over} />
    </LangProvider>,
  );
  return { onConfirm };
}

afterEach(() => cleanup());

describe("Музыка в окне «Опубликовать»", () => {
  it("по умолчанию без музыки и ничего не грузит", () => {
    const music = api();
    const { onConfirm } = renderDialog({ music });
    expect(screen.getByRole("region", { name: "Музыка" })).toBeInTheDocument();
    expect(screen.getByTestId("music-value")).toHaveTextContent("Без музыки");
    expect(music.search).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram", "tiktok"]);
  });

  it("показывает тренды, ищет по запросу и отдаёт выбранный трек с публикацией", async () => {
    const music = api();
    const { onConfirm } = renderDialog({ music });
    fireEvent.click(screen.getByRole("button", { name: "Добавить музыку" }));
    expect(await screen.findByText("Summer Nights")).toBeInTheDocument();
    expect(music.search).toHaveBeenCalledWith("");
    expect(screen.getByText("В тренде")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Слушать «Summer Nights»" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Превью «Winter» недоступно" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Послушать «No Preview» в Instagram" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/reels/audio/333/",
    );

    fireEvent.change(screen.getByRole("textbox", { name: "Поиск трека" }), { target: { value: "summer" } });
    fireEvent.click(screen.getByRole("button", { name: "Найти" }));
    await waitFor(() => expect(music.search).toHaveBeenLastCalledWith("summer"));
    expect(await screen.findByText("Найдено")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Выбрать: Summer Nights - The Example Band" }));
    expect(screen.getByTestId("music-value")).toHaveTextContent("Summer Nights - The Example Band");
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    expect(onConfirm).toHaveBeenCalledWith(["instagram", "tiktok"], {
      audioId: "111",
      title: "Summer Nights",
      artist: "The Example Band",
      keepVideoSound: true,
    });
  });

  it("при входе через Instagram просит переподключить через Facebook", async () => {
    const music = api({ ok: false, error: "facebook_login" });
    renderDialog({ music });
    fireEvent.click(screen.getByRole("button", { name: "Добавить музыку" }));
    expect(await screen.findByText(/подключён через вход Instagram/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Переподключить через Facebook" }));
    expect(music.reconnectFacebook).toHaveBeenCalled();
  });

  it("показывает переподключение после ответа публикации music_login", () => {
    renderDialog({ music: api(), musicNeedFacebook: true });
    expect(screen.getByRole("button", { name: "Переподключить через Facebook" })).toBeInTheDocument();
  });

  it("прячет музыку, когда Instagram не выбран, и без api", () => {
    renderDialog({ music: api() });
    fireEvent.click(screen.getByRole("checkbox", { name: /Instagram/ }));
    expect(screen.queryByRole("region", { name: "Музыка" })).not.toBeInTheDocument();
    cleanup();
    renderDialog();
    expect(screen.queryByRole("region", { name: "Музыка" })).not.toBeInTheDocument();
  });
});

describe("«Соцсети»: музыка Instagram по пробе каталога", () => {
  function renderCard(musicAccess: "available" | "needs_facebook" | null) {
    const onReconnectFacebook = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SocialNetworksCard
          accounts={{
            instagram: { username: "alex.sergeev_live", onDisconnect: vi.fn(), musicAccess, onReconnectFacebook },
            tiktok: { username: "" },
          }}
        />
      </LangProvider>,
    );
    return onReconnectFacebook;
  }

  it("каталог просит Facebook - вход через Instagram и ссылка переподключения", () => {
    const onReconnect = renderCard("needs_facebook");
    expect(screen.getByTestId("instagram-music-access")).toHaveTextContent("Вход через Instagram");
    fireEvent.click(screen.getByRole("button", { name: "Переподключить через Facebook" }));
    expect(onReconnect).toHaveBeenCalled();
  });

  it("каталог ответил 200 - «Музыка доступна», без ссылки", () => {
    renderCard("available");
    expect(screen.getByTestId("instagram-music-access")).toHaveTextContent("Музыка из каталога Instagram доступна");
    expect(screen.queryByRole("button", { name: "Переподключить через Facebook" })).not.toBeInTheDocument();
  });

  it("проба не удалась - ничего не показываем", () => {
    renderCard(null);
    expect(screen.queryByTestId("instagram-music-access")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Переподключить через Facebook" })).not.toBeInTheDocument();
  });
});
