import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CONTENT_MODELS, MAX_PROMPT_CHARS, contentModel } from "@/lib/content-models";
import { buildKieTask } from "@/lib/kie-client.server";
import {
  downloadContentFile,
  type DownloadNavLike,
  inferDownloadMime,
  isIosStandalonePwa,
  parseContentDispositionFilename,
} from "@/lib/content-download-client";
import { saveVideoFile } from "@/lib/saved-video";

const createGenerationMock = vi.fn(async (_arg: unknown) => ({
  ok: true as const,
  items: [],
  item: null,
  stub: true,
}));

vi.mock("@/lib/content.functions", () => ({
  createGeneration: (arg: unknown) => createGenerationMock(arg),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

import { ContentGenerationPanel } from "@/components/cabinet/ContentGenerationPanel";

describe("content model prompt limits", () => {
  it("defines explicit safe promptMaxChars for every model up to MAX_PROMPT_CHARS", () => {
    expect(MAX_PROMPT_CHARS).toBe(32_000);
    for (const m of CONTENT_MODELS) {
      expect(m.promptMaxChars).toBeGreaterThanOrEqual(5_000);
      expect(m.promptMaxChars).toBeLessThanOrEqual(MAX_PROMPT_CHARS);
    }
    expect(contentModel("muse-video-2").promptMaxChars).toBe(32_000);
    expect(contentModel("happywan").promptMaxChars).toBe(20_000);
    expect(contentModel("happywan-prime").promptMaxChars).toBe(20_000);
    expect(contentModel("seedance-2-6").promptMaxChars).toBe(20_480);
    expect(contentModel("seedance-2-5").promptMaxChars).toBe(32_000);
    expect(contentModel("kling-avatar").promptMaxChars).toBe(5_000);
    expect(contentModel("gpt-image-2").promptMaxChars).toBe(10_000);
    expect(contentModel("nano-banana-2").promptMaxChars).toBe(20_000);
    expect(contentModel("google-omni-flash").promptMaxChars).toBe(10_000);
  });

  it("buildKieTask preserves long scene prompts (> 4000 chars) up to each model limit", () => {
    const longPrompt = "Сцена 1: девушка в студии. ".repeat(400).trim(); // ~10 800 chars
    expect(longPrompt.length).toBeGreaterThan(9_000);
    expect(longPrompt.length).toBeLessThan(20_000);

    const hw = buildKieTask({
      model: "happywan",
      prompt: longPrompt,
      aspect: "9:16",
      params: { duration: 6, quality: "720p", sound: true },
      refs: { firstFrame: ["https://example.com/img.png"] },
    });
    expect(hw.ok).toBe(true);
    if (hw.ok) {
      expect(hw.body.input["prompt"]).toBe(longPrompt);
    }

    const musePrompt = "Кадр: ".repeat(4500).trim(); // ~27 000 chars
    const muse = buildKieTask({
      model: "muse-video-2",
      prompt: musePrompt,
      aspect: "9:16",
      params: { duration: 6, quality: "720p" },
      refs: {},
    });
    expect(muse.ok).toBe(true);
    if (muse.ok) {
      expect((muse.body.input["prompt"] as string).length).toBe(musePrompt.length);
    }
  });
});

describe("ContentGenerationPanel prompt counter and overflow guard", () => {
  beforeEach(() => {
    createGenerationMock.mockClear();
  });

  it("shows monochrome counter, allows 10k prompt on HappyWan, and blocks when exceeding model limit", async () => {
    render(
      <ContentGenerationPanel
        onCreated={() => {}}
        onOpenChat={() => {}}
        galleryImages={[]}
      />,
    );

    const counter = screen.getByTestId("content-prompt-counter");
    expect(counter.textContent).toContain("0");
    // Default model is Muse Video 2.0 (32 000)
    expect(counter.textContent).toMatch(/32[\s\u00a0,]000/);

    // Switch model to HappyWan (20 000)
    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(await screen.findByText("HappyWan"));
    expect(screen.getByTestId("content-prompt-counter").textContent).toMatch(/20[\s\u00a0,]000/);

    const textarea = screen.getByTestId("content-prompt") as HTMLTextAreaElement;
    const submitBtn = screen.getByTestId("content-generate") as HTMLButtonElement;

    // 10 000 chars is allowed on HappyWan (limit 20 000)
    const okPrompt = "а".repeat(10_000);
    fireEvent.change(textarea, { target: { value: okPrompt } });
    expect(screen.queryByTestId("content-prompt-too-long")).toBeNull();
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    await waitFor(() => expect(createGenerationMock).toHaveBeenCalledTimes(1));
    expect((createGenerationMock.mock.calls[0]?.[0] as { data: { prompt: string } }).data.prompt.length).toBe(10_000);

    // 20 500 chars exceeds HappyWan limit (20 000) -> shows warning and blocks submit
    createGenerationMock.mockClear();
    const tooLongPrompt = "б".repeat(20_500);
    fireEvent.change(textarea, { target: { value: tooLongPrompt } });
    expect(screen.getByTestId("content-prompt-too-long")).toBeInTheDocument();
    expect(submitBtn.disabled).toBe(true);

    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(createGenerationMock).not.toHaveBeenCalled();
  });
});

describe("downloadContentFile (iOS PWA zero-navigation download)", () => {
  it("parses Content-Disposition filenames and infers MIME types", () => {
    expect(parseContentDispositionFilename('attachment; filename="xreels-image.png"')).toBe("xreels-image.png");
    expect(parseContentDispositionFilename("attachment; filename*=UTF-8''my%20video.mp4")).toBe("my video.mp4");
    expect(inferDownloadMime("photo.png", "image/png; charset=binary")).toBe("image/png");
    expect(inferDownloadMime("clip.mp4", "application/octet-stream")).toBe("video/mp4");
  });

  it("detects iOS standalone PWA via navigator.standalone or matchMedia", () => {
    const iphoneUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15";
    expect(isIosStandalonePwa({ userAgent: iphoneUa, standalone: true }, {})).toBe(true);
    expect(
      isIosStandalonePwa(
        { userAgent: iphoneUa, standalone: false },
        { matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }) },
      ),
    ).toBe(true);
    expect(
      isIosStandalonePwa(
        { userAgent: iphoneUa, standalone: false },
        { matchMedia: () => ({ matches: false }) },
      ),
    ).toBe(false);
    expect(
      isIosStandalonePwa(
        { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0, standalone: true },
        {},
      ),
    ).toBe(false);
  });

  it("uses navigator.share({ files }) on iOS standalone PWA without navigating", async () => {
    const share = vi.fn(async (_data: { files?: File[]; title?: string }) => {});
    const canShare = vi.fn(() => true);
    const createElementSpy = vi.spyOn(document, "createElement");
    const fetchFn = vi.fn(async () =>
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: {
          "content-type": "image/png",
          "content-disposition": 'attachment; filename="xreels-ref.png"',
        },
      }),
    );

    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=123" },
      {
        nav: {
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
          standalone: true,
          canShare,
          share,
        },
        win: {},
        doc: document,
        fetchFn: fetchFn as unknown as typeof fetch,
      },
    );

    expect(res).toEqual({ ok: true, mode: "shared" });
    expect(fetchFn).toHaveBeenCalledWith("/api/content/download?kind=gen&id=123", { credentials: "same-origin" });
    expect(share).toHaveBeenCalledTimes(1);
    const sharedFile = share.mock.calls[0]?.[0]?.files?.[0]!;
    expect(sharedFile.name).toBe("xreels-ref.png");
    expect(sharedFile.type).toBe("image/png");
    expect(createElementSpy).not.toHaveBeenCalledWith("a");
    createElementSpy.mockRestore();
  });

  it("silently returns cancelled on AbortError when user closes iOS Share Sheet", async () => {
    const abortErr = new Error("Share canceled");
    abortErr.name = "AbortError";
    const share = vi.fn(async () => {
      throw abortErr;
    });
    const fetchFn = vi.fn(async () => new Response("img", { status: 200, headers: { "content-type": "image/png" } }));

    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=123", filename: "test.png" },
      {
        nav: {
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
          standalone: true,
          canShare: () => true,
          share,
        },
        win: {},
        fetchFn: fetchFn as unknown as typeof fetch,
      },
    );

    expect(res).toEqual({ ok: true, mode: "cancelled" });
  });

  it("never falls back to anchor navigation on iOS standalone PWA when share is unavailable or fetch fails", async () => {
    const createElementSpy = vi.spyOn(document, "createElement");
    const fetchOk = vi.fn(async () => new Response("img", { status: 200, headers: { "content-type": "image/png" } }));

    const resNoShare = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=123", filename: "test.png" },
      {
        nav: {
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
          standalone: true,
        },
        win: {},
        doc: document,
        fetchFn: fetchOk as unknown as typeof fetch,
      },
    );
    expect(resNoShare).toEqual({ ok: false, error: "failed" });
    expect(createElementSpy).not.toHaveBeenCalledWith("a");

    const fetchFail = vi.fn(async () => new Response("err", { status: 500 }));
    const resFetchFail = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=123" },
      {
        nav: {
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
          standalone: true,
          share: vi.fn(),
        },
        win: {},
        doc: document,
        fetchFn: fetchFail as unknown as typeof fetch,
      },
    );
    expect(resFetchFail).toEqual({ ok: false, error: "failed" });
    expect(createElementSpy).not.toHaveBeenCalledWith("a");

    // saveVideoFile also refuses same-window navigation on iOS standalone PWA
    const saved = await saveVideoFile(
      { url: "/api/content/download?kind=reel&id=123", name: "reel.mp4" },
      {
        nav: {
          userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
          standalone: true,
        },
        doc: document,
      },
    );
    expect(saved).toBe("failed");

    createElementSpy.mockRestore();
  });

  const iphoneUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
  const videoResponse = () =>
    new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]), {
      status: 200,
      headers: {
        "content-type": "video/mp4",
        "content-disposition": 'attachment; filename="xreels-avrora.mp4"',
      },
    });

  it("iOS: shows «Сохранить» prompt instead of error when share fails with NotAllowedError after long download", async () => {
    document.getElementById("xreels-download-save-prompt")?.remove();
    const notAllowed = new Error("The request is not allowed by the user agent or the platform in the current context.");
    notAllowed.name = "NotAllowedError";
    const share = vi
      .fn<(data: { files?: File[]; title?: string }) => Promise<void>>()
      .mockRejectedValueOnce(notAllowed)
      .mockResolvedValueOnce(undefined);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const createElementSpy = vi.spyOn(document, "createElement");

    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=1154e921-5c3e-40bf-939f-31ed54461ea4" },
      {
        nav: { userAgent: iphoneUa, standalone: true, canShare: () => true, share },
        win: {},
        doc: document,
        fetchFn: vi.fn(async () => videoResponse()) as unknown as typeof fetch,
      },
    );

    expect(res).toEqual({ ok: true, mode: "prompt" });
    expect(share).toHaveBeenCalledTimes(1);
    const prompt = document.querySelector('[data-testid="download-save-prompt"]');
    expect(prompt).not.toBeNull();
    expect(prompt?.textContent).toContain("Видео готово");
    expect(prompt?.textContent).not.toContain("—");
    // Никакой навигации окна (защита от белого экрана в iOS PWA).
    expect(clickSpy).not.toHaveBeenCalled();

    // Повторное нажатие «Сохранить» открывает системное «Поделиться» с тем же файлом.
    fireEvent.click(screen.getByTestId("download-save-prompt-save"));
    expect(share).toHaveBeenCalledTimes(2);
    const saved = share.mock.calls[1]?.[0]?.files?.[0];
    expect(saved?.name).toBe("xreels-avrora.mp4");
    expect(saved?.type).toBe("video/mp4");
    expect(document.querySelector('[data-testid="download-save-prompt"]')).toBeNull();
    clickSpy.mockRestore();
    createElementSpy.mockRestore();
  });

  it("iOS Safari: skips share and shows prompt when user activation already expired", async () => {
    document.getElementById("xreels-download-save-prompt")?.remove();
    const share = vi.fn(async () => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=1154e921-5c3e-40bf-939f-31ed54461ea4" },
      {
        nav: {
          userAgent: iphoneUa,
          standalone: false,
          canShare: () => true,
          share,
          userActivation: { isActive: false },
        } as DownloadNavLike,
        win: { matchMedia: () => ({ matches: false }) },
        doc: document,
        fetchFn: vi.fn(async () => videoResponse()) as unknown as typeof fetch,
      },
    );

    expect(res).toEqual({ ok: true, mode: "prompt" });
    expect(share).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("download-save-prompt-close"));
    expect(document.querySelector('[data-testid="download-save-prompt"]')).toBeNull();
    clickSpy.mockRestore();
  });

  it("iOS: user closing the Share Sheet (AbortError) does not show the prompt", async () => {
    document.getElementById("xreels-download-save-prompt")?.remove();
    const abortErr = new Error("Share canceled");
    abortErr.name = "AbortError";
    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=1", filename: "clip.mp4" },
      {
        nav: { userAgent: iphoneUa, canShare: () => true, share: vi.fn(async () => { throw abortErr; }) },
        win: { matchMedia: () => ({ matches: false }) },
        doc: document,
        fetchFn: vi.fn(async () => videoResponse()) as unknown as typeof fetch,
      },
    );
    expect(res).toEqual({ ok: true, mode: "cancelled" });
    expect(document.querySelector('[data-testid="download-save-prompt"]')).toBeNull();
  });

  it("uses Blob URL + programmatic <a download> on desktop browsers and revokes the URL", async () => {
    const fetchFn = vi.fn(async () =>
      new Response("video-bytes", {
        status: 200,
        headers: {
          "content-type": "video/mp4",
          "content-disposition": 'attachment; filename="xreels-clip.mp4"',
        },
      }),
    );
    const createObjectURL = vi.fn(() => "blob:https://xreels.one/fake-id");
    const revokeObjectURL = vi.fn();
    let scheduledRevoke: (() => void) | null = null;
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const res = await downloadContentFile(
      { url: "/api/content/download?kind=gen&id=999" },
      {
        nav: { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", maxTouchPoints: 0 },
        win: {
          setTimeout: (cb) => {
            scheduledRevoke = cb;
            return 1;
          },
        },
        doc: document,
        fetchFn: fetchFn as unknown as typeof fetch,
        createObjectURL,
        revokeObjectURL,
      },
    );

    expect(res).toEqual({ ok: true, mode: "blob" });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(scheduledRevoke).not.toBeNull();
    scheduledRevoke!();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:https://xreels.one/fake-id");
    clickSpy.mockRestore();
  });
});
