import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => ({}) }));
vi.mock("@/lib/reach-section.functions", () => ({
  getReachStudio: vi.fn(),
  createReachBatches: vi.fn(),
  startReachTemplateUpload: vi.fn(),
  finishReachTemplateUpload: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/resumable-upload", () => ({ createVideoUpload: vi.fn() }));

import { ReachReadyTile } from "@/components/cabinet/ReachStudio";
import { LangProvider } from "@/lib/i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

const item: CabinetCalendarItem = {
  id: "o1",
  hook: "на каком языке говорит этот мужчина?",
  caption: "",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "reach",
  scheduledFor: "2026-11-17T15:00:00Z",
  publishStatus: "none",
  url: "https://storage.example/reel-1.mp4?token=x",
  downloadUrl: "https://storage.example/reel-1.mp4?token=x&download=",
};

afterEach(cleanup);

function renderTile() {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ReachReadyTile item={item} />
    </LangProvider>,
  );
}

describe("ReachReadyTile", () => {
  it("shows the first frame source without native controls, so nothing covers the badge", () => {
    const { container } = renderTile();
    const video = container.querySelector("video")!;
    expect(video).toBeTruthy();
    expect(video.hasAttribute("controls")).toBe(false);
    expect(video.getAttribute("src")).toBe(`${item.url}#t=0.1`);
    // Кадр снимается скрытым видео: показывающее ничего не качает, пока кадра нет (а не чёрный прямоугольник).
    expect(video.getAttribute("preload")).toBe("none");
    expect(screen.getByText("Охватный")).toBeInTheDocument();
  });

  it("opens a full player on tap", () => {
    renderTile();
    fireEvent.click(screen.getByRole("button", { name: /Смотреть/ }));
    const dialog = screen.getByRole("dialog");
    const player = dialog.querySelector("video")!;
    expect(player).toBeTruthy();
    expect(player.hasAttribute("controls")).toBe(true);
    expect(player.autoplay).toBe(true);
  });
});
