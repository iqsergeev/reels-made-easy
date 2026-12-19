import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CalendarReelCard } from "@/components/cabinet/CalendarReelCard";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import {
  buildAiCoverPrompt,
  buildDefaultCoverPrompt,
  nextCoverPath,
  parseCoverDataUrl,
} from "@/lib/reel-cover";
import { createVideoPost } from "@/lib/zernio.server";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OUTPUT_ID = "22222222-2222-4222-8222-222222222222";

function makeFakeBytes(header: number[], total = 300): string {
  const bytes = new Uint8Array(total);
  header.forEach((b, i) => {
    bytes[i] = b;
  });
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

describe("reel-cover pure utilities", () => {
  it("parses valid JPEG, PNG, and WebP data URLs and rejects forged/invalid ones", () => {
    const jpg = parseCoverDataUrl(`data:image/jpeg;base64,${makeFakeBytes([0xff, 0xd8, 0xff, 0xe0])}`);
    expect(jpg).not.toBeNull();
    expect(jpg?.ext).toBe("jpg");
    expect(jpg?.contentType).toBe("image/jpeg");

    const png = parseCoverDataUrl(
      `data:image/png;base64,${makeFakeBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])}`,
    );
    expect(png?.ext).toBe("png");
    expect(png?.contentType).toBe("image/png");

    const webp = parseCoverDataUrl(
      `data:image/webp;base64,${makeFakeBytes([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])}`,
    );
    expect(webp?.ext).toBe("webp");
    expect(webp?.contentType).toBe("image/webp");

    // Forged magic bytes
    expect(parseCoverDataUrl(`data:image/jpeg;base64,${makeFakeBytes([0x00, 0x01, 0x02, 0x03])}`)).toBeNull();
    // Disallowed MIME
    expect(parseCoverDataUrl(`data:image/svg+xml;base64,${makeFakeBytes([0x3c, 0x73, 0x76, 0x67])}`)).toBeNull();
  });

  it("builds versioned cover paths and prompts", () => {
    expect(nextCoverPath(USER_ID, OUTPUT_ID, "jpg", 1700000000000)).toBe(
      `${USER_ID}/${OUTPUT_ID}-cover-1700000000000.jpg`,
    );
    expect(nextCoverPath("bad-id", OUTPUT_ID, "jpg")).toBeNull();

    const prompt = buildDefaultCoverPrompt("Смотри https://example.com #рилс", "Как не потерять клиентов");
    expect(prompt).toContain("Как не потерять клиентов");
    expect(prompt).not.toContain("https://");

    const aiPrompt = buildAiCoverPrompt("Контрастный портрет в машине ночью");
    expect(aiPrompt).toContain("Vertical 9:16");
    expect(aiPrompt).toContain("Контрастный портрет в машине ночью");
  });
});

describe("createVideoPost coverUrl pass-through", () => {
  it("passes coverUrl into mediaItems, Instagram instagramThumbnail, and TikTok videoCoverImageUrl", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          post: {
            _id: "post_123",
            status: "scheduled",
            scheduledFor: "2026-12-19T06:00:00Z",
            platforms: [
              { platform: "instagram", status: "scheduled", accountId: "ig_1" },
              { platform: "tiktok", status: "scheduled", accountId: "tt_1" },
            ],
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } },
      ),
    );

    const coverUrl = "https://cdn.example.com/reel-covers/custom-cover.jpg";
    await createVideoPost("test-key", {
      accounts: [
        { id: "ig_1", platform: "instagram" },
        { id: "tt_1", platform: "tiktok" },
      ],
      videoUrl: "https://cdn.example.com/video.mp4",
      coverUrl,
      caption: "Тестовый ролик",
      scheduledFor: "2026-12-19T06:00:00Z",
      idempotencyKey: "idem-cover-1",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body ?? "{}")) as {
      mediaItems: Array<{ type: string; url: string; thumbnail?: string; instagramThumbnail?: string }>;
      platforms: Array<{ platform: string; platformSpecificData?: Record<string, unknown> }>;
    };

    expect(body.mediaItems[0]?.thumbnail).toBe(coverUrl);
    expect(body.mediaItems[0]?.instagramThumbnail).toBe(coverUrl);
    const ig = body.platforms.find((p) => p.platform === "instagram");
    const tt = body.platforms.find((p) => p.platform === "tiktok");
    expect(ig?.platformSpecificData?.["instagramThumbnail"]).toBe(coverUrl);
    expect(tt?.platformSpecificData?.["videoCoverImageUrl"]).toBe(coverUrl);
  });
});

describe("CalendarReelCard cover UI & non-cropped preview", () => {
  const nowMs = new Date("2026-12-19T08:15:00+03:00").getTime();

  function makeItem(over: Partial<CabinetCalendarItem> = {}): CabinetCalendarItem {
    return {
      id: OUTPUT_ID,
      hook: "Я сказал команде что премии будут меньше",
      caption: "Я сказал команде что премии будут меньше.\nГлавный бухгалтер при всех назвал меня сумасшедшим.",
      codeWord: "",
      reward: "",
      lang: "ru",
      kind: "regular",
      style: "scenario",
      scheduledFor: "2026-12-19T09:00:00+03:00",
      publishStatus: "scheduled",
      url: "https://cdn.example.com/sample.mp4",
      downloadUrl: "https://cdn.example.com/sample.mp4",
      publications: [
        {
          platform: "instagram",
          status: "scheduled",
          scheduledFor: "2026-12-19T09:00:00+03:00",
          zernioPostId: "zp1",
          postUrl: null,
          error: null,
        },
      ],
      ...over,
    };
  }

  it("opens cover dialog, generates AI cover, displays cover badge, and removes cover", async () => {
    const onCoverChanged = vi.fn();
    const coverGenerateFn = vi.fn(async () => ({
      ok: true as const,
      coverUrl: "https://cdn.example.com/generated-cover.jpg",
    }));
    const coverRemoveFn = vi.fn(async () => ({ ok: true as const }));

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CalendarReelCard
          item={makeItem()}
          nowMs={nowMs}
          timeControl="09:00"
          onSave={vi.fn(async ({ caption, codeWord, reward }) => ({ ok: true as const, caption, codeWord, reward }))}
          onCoverChanged={onCoverChanged}
          coverGenerateFn={coverGenerateFn}
          coverRemoveFn={coverRemoveFn}
        />
      </LangProvider>,
    );

    // Caption under preview before custom cover
    expect(screen.getByText("Превью 9:16")).toBeTruthy();

    // Open cover dialog
    fireEvent.click(screen.getByTestId("calendar-cover-button"));
    expect(screen.getByText("Обложка поста")).toBeTruthy();

    // No third-party provider names anywhere in dialog
    const dialogText = document.body.textContent ?? "";
    expect(dialogText).not.toMatch(/kie\.ai|nano banana|zernio/i);

    // Switch to AI generation tab
    fireEvent.click(screen.getByRole("tab", { name: "Сгенерировать с ИИ" }));
    const textarea = screen.getByLabelText("Опиши обложку") as HTMLTextAreaElement;
    expect(textarea.value).toContain("Я сказал команде");

    // Generate cover
    fireEvent.click(screen.getByRole("button", { name: "Сгенерировать с ИИ" }));
    await waitFor(() => {
      expect(coverGenerateFn).toHaveBeenCalledWith({
        outputId: OUTPUT_ID,
        prompt: textarea.value.trim(),
      });
    });

    await waitFor(() => {
      expect(onCoverChanged).toHaveBeenCalledWith(OUTPUT_ID, "https://cdn.example.com/generated-cover.jpg");
      expect(screen.getByTestId("calendar-cover-image")).toBeTruthy();
      expect(screen.getByTestId("calendar-cover-badge")).toBeTruthy();
    });

    // Remove cover
    fireEvent.click(screen.getByRole("button", { name: "Убрать обложку" }));
    await waitFor(() => {
      expect(coverRemoveFn).toHaveBeenCalledWith({ outputId: OUTPUT_ID });
      expect(onCoverChanged).toHaveBeenCalledWith(OUTPUT_ID, "");
    });
  });
});
