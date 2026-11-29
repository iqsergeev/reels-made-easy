import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChatVideoCard } from "@/components/cabinet/ChatVideoFlow";
import { LangProvider } from "@/lib/i18n";
import type { ChatVideo } from "@/lib/chat-videos.functions";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const video: ChatVideo = {
  id: "0766519b-37de-4ed9-885e-2fada0d4a331",
  batchId: "a6451b26-8210-411e-b204-52b842736297",
  hook: "Красивый ремонт может отвлечь от важного",
  caption: "",
  url: "https://example.test/view.mp4?token=a",
  downloadUrl: "https://example.test/view.mp4?token=a&download=",
  publishStatus: "none",
  scheduledFor: "2026-11-29T15:00:00Z",
};

function renderCard(onToggle = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ChatVideoCard video={video} selected={false} onToggle={onToggle} />
    </LangProvider>,
  );
  return onToggle;
}

describe("ChatVideoCard", () => {
  it("shows the real video with a visible watch button, not only text", () => {
    const { container } = render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ChatVideoCard video={video} selected={false} onToggle={() => {}} />
      </LangProvider>,
    );
    expect(container.querySelector("video")).not.toBeNull();
    expect(screen.getByTestId("chat-video-watch")).toHaveAccessibleName(/Смотреть: Красивый ремонт/);
    expect(screen.getByText("Уже в расписании")).toBeInTheDocument();
  });

  it("opens the player on tap", () => {
    renderCard();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByTestId("chat-video-watch"));
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("video")).not.toBeNull();
  });

  it("has «Выбрать» and a «Сохранить» link that downloads an mp4 with a readable name", () => {
    const onToggle = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Выбрать" }));
    expect(onToggle).toHaveBeenCalled();
    const link = screen.getByRole("link", { name: /Сохранить/ });
    const href = new URL(link.getAttribute("href")!);
    expect(href.searchParams.get("token")).toBe("a");
    expect(href.searchParams.get("download")).toBe("reel-krasivyy-remont-mozhet-otvlech-ot-vazhno.mp4");
    expect(link).toHaveAttribute("download", "reel-krasivyy-remont-mozhet-otvlech-ot-vazhno.mp4");
    expect(link).not.toHaveAttribute("target");
  });
});
