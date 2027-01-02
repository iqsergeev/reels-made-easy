import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { isLowCreditsText } from "@/lib/credit-topup-detect";
import { parseInstagramEmbed } from "@/lib/instagram-public-embed";
import { prepareBackingFile, splitBackingFile } from "@/lib/backing-trim";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OverlayPreviewDialog } from "@/components/cabinet/OverlayPreviewDialog";

afterEach(cleanup);

describe("1.743", () => {
  it("detects messages about low credits without reacting to ordinary text", () => {
    for (const t of [
      "Кредиты на этот месяц закончились.",
      "Недостаточно кредитов для запуска.",
      "Кредитов не хватает: нужно 20.",
      "Осталось 5 кредитов.",
      "У тебя мало кредитов.",
      "Пополни баланс.",
      "Not enough credits",
    ]) expect(isLowCreditsText(t), t).toBe(true);
    for (const t of ["Вот твои 3 подложки.", "Запустить разбор за 20 кредитов?", "Осталось 200 кредитов."])
      expect(isLowCreditsText(t), t).toBe(false);
  });

  it("reads public embedded Instagram profile data only for the requested account", () => {
    const inner = JSON.stringify({
      context: {
        username: "demo.user",
        full_name: "Демо",
        followers_count: 12,
        posts_count: 1,
        graphql_media: [{ shortcode_media: { is_video: true, edge_media_to_caption: { edges: [{ node: { text: "Спорт" } }] } } }],
      },
    });
    const html = '<script>{"contextJSON":' + JSON.stringify(inner) + "}</script>";
    const p = parseInstagramEmbed(html, "demo.user");
    expect(p?.title).toBe("Демо (@demo.user)");
    expect(p?.description).toContain("Подписчиков: 12");
    expect(p?.description).toContain("Спорт");
    expect(parseInstagramEmbed(html, "other")).toBeNull();
    expect(parseInstagramEmbed('<div class="Embed EmbedIsBroken"></div>', "demo.user")).toBeNull();
  });

  it("keeps a long uploaded background as one original file", async () => {
    const file = new File([readFileSync(join(__dirname, "fixtures", "backing-60s.mp4"))], "long.mp4", { type: "video/mp4" });
    const prepared = await prepareBackingFile(file);
    expect(prepared.file).toBe(file);
    expect(prepared.trimmed).toBe(false);
    expect(prepared.durationSec).toBeCloseTo(60, 0);
    const parts = await splitBackingFile(file, { maxParts: 2 });
    expect(parts.files).toEqual([file]);
    expect((await splitBackingFile(file, { maxParts: 0 })).files).toEqual([]);
  });

  it("opens a playable background preview and closes it", () => {
    const close = vi.fn();
    render(<OverlayPreviewDialog title="video.mp4" videoUrl="blob:video" duration={19.2} onClose={close} />);
    const video = screen.getByTestId("overlay-preview-video");
    expect(video).toHaveAttribute("src", "blob:video");
    expect(video).toHaveAttribute("controls");
    fireEvent.keyDown(screen.getByTestId("overlay-preview-dialog"), { key: "Escape" });
    expect(close).toHaveBeenCalled();
  });

  it("refreshes an expired background link", async () => {
    const refresh = vi.fn(async () => "blob:fresh");
    render(<OverlayPreviewDialog title="video.mp4" videoUrl="blob:old" onClose={() => {}} onRefresh={refresh} />);
    fireEvent.error(screen.getByTestId("overlay-preview-video"));
    await vi.waitFor(() => expect(screen.getByTestId("overlay-preview-video")).toHaveAttribute("src", "blob:fresh"));
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
