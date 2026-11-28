import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CalendarReelCard } from "@/components/cabinet/CalendarReelCard";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { reelCaption } from "@/lib/hook-text";
import { LangProvider } from "@/lib/i18n";

const nowMs = new Date("2026-11-16T12:00:00+03:00").getTime();
const hook = "Клиенту не нужна твоя консультация — ему нужно решение";
const caption = `${hook}\n\nНапиши «ГАЙД» в комментариях\n\nДополнительный абзац, чтобы подпись не уместилась в три строки и появилась ссылка «Показать полностью».\n\nЕщё одна строка про оффер, чтобы после снятия хука текст всё ещё был длинным.`;

function item(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    hook,
    caption,
    codeWord: "ГАЙД",
    reward: "прайс-лист",
    lang: "ru",
    kind: "regular",
    scheduledFor: "2026-11-16T18:00:00+03:00",
    publishStatus: "none",
    url: "",
    downloadUrl: "",
    ...over,
  };
}

function renderCard(props: Partial<ComponentProps<typeof CalendarReelCard>> = {}) {
  const onSave = props.onSave ?? vi.fn(async ({ caption, codeWord, reward, id }) => ({
    ok: true as const,
    caption,
    codeWord,
    reward,
    id,
  }));
  const onSaved = props.onSaved ?? vi.fn();
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CalendarReelCard
        item={item()}
        nowMs={nowMs}
        timeControl="18:00"
        captionPersistable
        onSave={onSave}
        onSaved={onSaved}
        {...props}
      />
    </LangProvider>,
  );
  return { onSave, onSaved };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CalendarReelCard", () => {
  it("shows a clamped caption and a code-word chip, and does not repeat the on-video hook", () => {
    renderCard();
    expect(screen.queryByText(hook)).toBeNull();
    expect(screen.getByText("Описание")).toBeInTheDocument();
    expect(screen.getByText("Показать полностью")).toBeInTheDocument();
    expect(screen.getByText("ГАЙД")).toBeInTheDocument();
    expect(screen.getByText("прайс-лист")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
  });

  it("always shows the code word, or «без кодового слова»", () => {
    renderCard({ item: item({ codeWord: "", reward: "", caption: "Напиши «ГАЙД» в комментариях" }) });
    expect(screen.getByText("без кодового слова")).toBeInTheDocument();
    expect(screen.queryByText("прайс-лист")).toBeNull();
  });

  it("opens an editor on card click and saves caption and code word", async () => {
    const { onSave, onSaved } = renderCard();
    fireEvent.click(screen.getByText("Описание"));
    expect(screen.getByRole("button", { name: "Сохранить" })).toBeInTheDocument();
    const captionField = screen.getByRole("textbox", { name: "Описание" });
    const wordField = screen.getByRole("textbox", { name: "Кодовое слово" });
    const rewardField = screen.getByRole("textbox", { name: "Что получит подписчик" });
    fireEvent.change(captionField, { target: { value: "Новое описание поста" } });
    fireEvent.change(wordField, { target: { value: "урок" } });
    fireEvent.change(rewardField, { target: { value: "чек-лист" } });
    expect((wordField as HTMLInputElement).value).toBe("УРОК");
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith({
        id: "11111111-1111-1111-1111-111111111111",
        caption: "Новое описание поста",
        codeWord: "УРОК",
        reward: "чек-лист",
      });
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it.each([
    {
      name: "scheduled",
      over: { publishStatus: "scheduled" as const, scheduledFor: "2026-11-16T18:00:00+03:00" },
      time: "18:00",
      why: /уже стоит в очереди Instagram/,
    },
    {
      name: "published",
      over: { publishStatus: "published" as const },
      time: "18:00",
      why: /уже опубликован/,
    },
    {
      name: "past",
      over: { publishStatus: "none" as const, scheduledFor: "2026-11-16T09:00:00+03:00" },
      time: "09:00",
      why: /Время публикации уже прошло/,
    },
  ])("keeps $name reels read-only and explains why", ({ over, time, why }) => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard
          item={item(over)}
          nowMs={nowMs}
          timeControl={time}
          captionPersistable
          onSave={vi.fn()}
        />
      </LangProvider>,
    );
    fireEvent.click(screen.getByText("Описание"));
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();
    expect(screen.getByText(why)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Описание" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Кодовое слово" })).toBeDisabled();
  });

  it("lets the user change the code word before migration, but not a custom caption", async () => {
    const onSave = vi.fn(async ({ caption, codeWord }) => ({
      ok: true as const,
      caption: reelCaption(hook, codeWord),
      codeWord,
      captionSaved: false as const,
    }));
    renderCard({ captionPersistable: false, onSave });
    fireEvent.click(screen.getByText("Описание"));
    expect(screen.getByText(/Своё описание скоро можно будет сохранить/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Описание" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Кодовое слово" })).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Кодовое слово" }), { target: { value: "урок" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
  });

  it("shows a type chip: Охватный, С заголовками or Экспертный", () => {
    const { unmount } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard item={item({ kind: "reach" })} nowMs={nowMs} timeControl="09:00" onSave={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByText("Охватный")).toBeInTheDocument();
    unmount();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard item={item({ kind: "expert" })} nowMs={nowMs} timeControl="13:00" onSave={vi.fn()} />
      </LangProvider>,
    );
    expect(screen.getByText("Экспертный")).toBeInTheDocument();
  });

  it("defaults the fixture to the ordinary type chip", () => {
    renderCard();
    expect(screen.getByText("С заголовками")).toBeInTheDocument();
  });

  it("puts a play button on the thumbnail and opens the same player as before", () => {
    renderCard({ item: item({ url: "https://example.test/r.mp4" }) });
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Смотреть" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("replaces «Смотреть» with «Опубликовать» and lists connected networks, all checked", async () => {
    const onPublish = vi.fn(async () => ({ ok: true as const }));
    renderCard({
      item: item({
        url: "https://example.test/r.mp4",
        batchId: "22222222-2222-2222-2222-222222222222",
        scheduledFor: "2026-11-18T18:00:00+03:00",
      }),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish,
    });
    expect(screen.getByRole("button", { name: "Смотреть" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать" }));
    expect(screen.getByText("Куда опубликовать")).toBeInTheDocument();
    expect(screen.getByText("@alex.sergeev_live")).toBeInTheDocument();
    expect(screen.getByText("@avatarsergeev")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать сейчас" }));
    await waitFor(() => {
      expect(onPublish).toHaveBeenCalledWith({
        id: "11111111-1111-1111-1111-111111111111",
        batchId: "22222222-2222-2222-2222-222222222222",
        platforms: ["instagram", "tiktok"],
        mode: "now",
      });
    });
  });

  it("shows per-platform status with a post link, a scheduled time, an error and retry", async () => {
    const onPublish = vi.fn(async () => ({ ok: true as const }));
    renderCard({
      item: item({
        batchId: "22222222-2222-2222-2222-222222222222",
        scheduledFor: "2026-11-18T09:00:00+03:00",
        publishStatus: "scheduled",
        publications: [
          {
            platform: "instagram",
            status: "published",
            postUrl: "https://www.instagram.com/reel/abc",
            scheduledFor: "2026-11-18T06:00:00+03:00",
          },
          {
            platform: "tiktok",
            status: "failed",
            error: "Видео слишком короткое",
            scheduledFor: "2026-11-18T06:00:00+03:00",
          },
        ],
      }),
      nowMs: Date.parse("2026-11-17T12:00:00+03:00"),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish,
    });
    expect(screen.getByRole("link", { name: /Вышло/ })).toHaveAttribute("href", "https://www.instagram.com/reel/abc");
    expect(screen.getByText("Видео слишком короткое", { exact: false })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() => {
      expect(onPublish).toHaveBeenCalledWith({
        id: "11111111-1111-1111-1111-111111111111",
        batchId: "22222222-2222-2222-2222-222222222222",
        platforms: ["tiktok"],
        mode: "now",
      });
    });
    expect(screen.getByRole("button", { name: "Опубликовать" })).toBeInTheDocument();
  });

  it("shows a scheduled status chip with the time, without a leading colon or the date", () => {
    renderCard({
      item: item({
        batchId: "22222222-2222-2222-2222-222222222222",
        scheduledFor: "2026-11-18T09:00:00+03:00",
        publishStatus: "scheduled",
        publications: [
          {
            platform: "instagram",
            status: "scheduled",
            scheduledFor: "2026-11-18T09:00:00+03:00",
          },
          {
            platform: "tiktok",
            status: "scheduled",
            scheduledFor: "2026-11-18T09:00:00+03:00",
          },
        ],
      }),
      nowMs: Date.parse("2026-11-17T12:00:00+03:00"),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish: vi.fn(async () => ({ ok: true as const })),
    });
    expect(screen.getAllByText("Запланировано · 09:00")).toHaveLength(2);
    expect(screen.queryByText(/:Запланировано/)).toBeNull();
    expect(screen.queryByText(/Запланировано на /)).toBeNull();
    expect(screen.queryByText(/18 нояб/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Запланировано" })).toBeNull();
  });

  it("shows a human-readable Russian error instead of a raw Zernio 401", () => {
    renderCard({
      item: item({
        batchId: "22222222-2222-2222-2222-222222222222",
        publications: [
          {
            platform: "instagram",
            status: "failed",
            error: "Zernio /posts 401: Invalid, revoked or expired API key.",
          },
          {
            platform: "tiktok",
            status: "failed",
            error: "key",
          },
        ],
      }),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish: vi.fn(async () => ({ ok: true as const })),
    });
    expect(screen.getAllByText("Нет связи с сервисом публикации, мы уже чиним", { exact: false })).toHaveLength(2);
    expect(screen.queryByText(/Zernio \/posts 401/)).toBeNull();
  });

  it("disables the publish button after every connected network is published", () => {
    renderCard({
      item: item({
        batchId: "22222222-2222-2222-2222-222222222222",
        publishStatus: "published",
        publications: [
          { platform: "instagram", status: "published", postUrl: "https://www.instagram.com/reel/abc" },
          { platform: "tiktok", status: "published", postUrl: "https://www.tiktok.com/@x/video/1" },
        ],
      }),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish: vi.fn(async () => ({ ok: true as const })),
    });
    expect(screen.queryByRole("button", { name: "Опубликовать" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Опубликовано" })).toBeNull();
    expect(screen.getAllByText("Вышло").length).toBeGreaterThan(0);
  });

  it("still lets you publish to a connected network that was not used yet", () => {
    renderCard({
      item: item({
        batchId: "22222222-2222-2222-2222-222222222222",
        publishStatus: "published",
        publications: [{ platform: "instagram", status: "published", postUrl: "https://www.instagram.com/reel/abc" }],
      }),
      connected: { instagram: { username: "alex.sergeev_live" }, tiktok: { username: "avatarsergeev" } },
      onPublish: vi.fn(async () => ({ ok: true as const })),
    });
    expect(screen.getByRole("button", { name: "Опубликовать" })).toBeEnabled();
    expect(screen.getByText("Вышло")).toBeInTheDocument();
  });

});

  it("renders a 9:16 tile that opens the reel and its actions", () => {
    renderCard({
      layout: "tile",
      item: item({ hook, url: "https://x/reel.mp4", downloadUrl: "https://x/reel.dl.mp4" }),
      onPublish: vi.fn(),
    });
    const tile = screen.getByRole("button", { name: /Смотреть/ });
    expect(tile.className).toMatch(/aspect-\[9\/16\]/);
    expect(tile.className).toMatch(/rounded-xl/);
    fireEvent.click(tile);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Сохранить/ })).toBeInTheDocument();
  });

  it("marks a scenario reel tile with «Сценарный» and a simple one without it", () => {
    renderCard({ layout: "tile", item: item({ hook, url: "https://x/reel.mp4", style: "scenario" }) });
    expect(screen.getByText("Сценарный")).toBeInTheDocument();
    cleanup();
    renderCard({ layout: "tile", item: item({ hook, url: "https://x/reel.mp4" }) });
    expect(screen.queryByText("Сценарный")).not.toBeInTheDocument();
  });
