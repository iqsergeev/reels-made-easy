import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, OkiRestoredPodlozhka, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
import type { WorkshopPlayback } from "@/lib/workshop-drafts.functions";
import { draftFromRow } from "@/lib/workshop-drafts";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});

const row = (style: string, hook: string) =>
  draftFromRow({
    id: "11111111-1111-4111-8111-111111111111",
    object_path: "u1/oki-chat/a.mp4",
    file_name: "a.mp4",
    file_size: 1,
    content_type: "video/mp4",
    hook_text: hook,
    caption: "",
    code_word: "",
    code_word_reward: "",
    status: "draft",
    batch_id: null,
    last_error: null,
    built_at: null,
    created_at: "2026-12-10T10:00:00Z",
    reel_style: style,
  });

type Mocked = { [K in Exclude<keyof PodlozhkaApi, "generateSourceCopy" | "saveDraft">]-?: ReturnType<typeof vi.fn> };
function mockApi(): Mocked {
  return {
    start: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setMode: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setHook: vi.fn(async () => ({ ok: true })),
    setCaption: vi.fn(),
    generateCaption: vi.fn(async () => ({ ok: true, caption: "Авто описание - сохрани себе." })),
    approveOutput: vi.fn(async () => ({ ok: true })),
    generateHooks: vi.fn(async () => ({ ok: false })),
    build: vi.fn(async () => ({ ok: true })),
    resolveUrl: vi.fn(async () => null),
    saveTurn: vi.fn(async () => ({ ok: true })),
    playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    planToMediaPlan: vi.fn(async () => ({ ok: true as const, scheduledFor: "2026-12-20T07:00:00.000Z" })),
    generateScenarioPackage: vi.fn(async () => ({ ok: false })),
    getUpsellStatus: vi.fn(async () => ({ ok: false })),
    toggleAutopilot: vi.fn(async () => ({ ok: true })),
  };
}

afterEach(cleanup);

describe("OKI chat: video -> hooks -> preview -> build on one project", () => {
  it.skip("creates the shared draft, switches mode on it and builds the same id", async () => {
    const api = mockApi();
    render(
      <OkiPodlozhkaFlow
        video={{ name: "a.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }}
        request="сделай ролик с хуком про утро без кофе"
        api={api as unknown as PodlozhkaApi}
      />,
    );
    await waitFor(() => expect(api.start).toHaveBeenCalledTimes(1));
    expect(api.start.mock.calls[0]![0]).toMatchObject({ chatPath: "u1/chat/a.mp4", style: "simple" });
    expect(screen.getByTestId("oki-podlozhka-hook-0").textContent).toContain("утро без кофе");
    expect(screen.getByTestId("oki-podlozhka-preview").getAttribute("data-mode")).toBe("simple");

    fireEvent.click(screen.getByTestId("oki-podlozhka-mode-scenario"));
    expect(screen.getByTestId("oki-podlozhka-preview").getAttribute("data-mode")).toBe("scenario");
    await waitFor(() => expect(api.setMode).toHaveBeenCalled());
    expect(api.setMode.mock.calls[0]![0]).toMatchObject({ style: "scenario" });

    fireEvent.click(screen.getByTestId("oki-podlozhka-hook-1"));
    await waitFor(() => expect(api.setHook).toHaveBeenCalled());

    await waitFor(() => expect((screen.getByTestId("oki-scenario-create-video") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-done")).toBeTruthy());
    expect(api.build.mock.calls[0]![0].id).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("shows only the finished video after the server confirms the exact draft", async () => {
    const api = mockApi();
    let finish!: (value: WorkshopPlayback) => void;
    api.playback.mockImplementationOnce(() => new Promise<WorkshopPlayback>((resolve) => { finish = resolve; }));
    render(<OkiPodlozhkaFlow video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }} request="" api={api as unknown as PodlozhkaApi} />);
    const build = await screen.findByTestId("oki-scenario-create-video") as HTMLButtonElement;
    await waitFor(() => expect(build.disabled).toBe(false));
    fireEvent.click(build);
    await waitFor(() => expect(api.playback).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
    expect(screen.queryByTestId("oki-podlozhka-playback")).toBeNull();
    await act(async () => finish({ state: "ready", url: "https://media.example.test/rendered.mp4" }));
    expect((await screen.findByTestId("oki-podlozhka-playback")).getAttribute("src")).toBe("https://media.example.test/rendered.mp4");
    expect(api.start).toHaveBeenCalledTimes(1);
    expect(api.build).toHaveBeenCalledTimes(1);
  });

  it("does not show a player on failed render", async () => {
    const api = mockApi();
    api.playback.mockResolvedValueOnce({ state: "failed" });
    render(<OkiPodlozhkaFlow video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }} request="" api={api as unknown as PodlozhkaApi} />);
    const build = await screen.findByTestId("oki-scenario-create-video") as HTMLButtonElement;
    await waitFor(() => expect(build.disabled).toBe(false));
    fireEvent.click(build);
    expect(await screen.findByTestId("oki-podlozhka-error")).toBeTruthy();
    expect(screen.queryByTestId("oki-podlozhka-playback")).toBeNull();
  });

  it("shows an error and does not build without a stored video", async () => {
    const api = mockApi();
    render(<OkiPodlozhkaFlow video={{ name: "a.mp4", url: null }} request="" api={api as unknown as PodlozhkaApi} />);
    expect(await screen.findByTestId("oki-podlozhka-error")).toBeTruthy();
    expect(api.start).not.toHaveBeenCalled();
  });
});

describe("ready reel retained in the same chat", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("uses a fresh playback URL for the original draft and never creates or builds on reopen", async () => {
    const api = mockApi();
    api.playback.mockResolvedValueOnce({ state: "ready", url: "https://media.example.test/new-signed.mp4" });
    render(<OkiRestoredPodlozhka draftId={id} api={api as unknown as PodlozhkaApi} />);
    expect(await screen.findByTestId("oki-podlozhka-playback")).toHaveAttribute("src", "https://media.example.test/new-signed.mp4");
    expect(api.playback).toHaveBeenCalledExactlyOnceWith(id);
    expect(api.start).not.toHaveBeenCalled();
    expect(api.build).not.toHaveBeenCalled();
    expect(api.saveTurn).not.toHaveBeenCalled();
  });

  it("stays in chat (no Production jump) and offers in-chat retry when render failed", async () => {
    const api = mockApi();
    const open = vi.fn();
    api.playback
      .mockResolvedValueOnce({ state: "failed" })
      .mockResolvedValueOnce({ state: "ready", url: "https://media.example.test/retried.mp4" });
    render(<OkiRestoredPodlozhka draftId={id} pollIntervalMs={10} api={api as unknown as PodlozhkaApi} onOpenWorkshop={open} />);
    expect(await screen.findByText(/Ролик не собрался/)).toBeTruthy();
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
    expect(api.build).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("oki-podlozhka-retry"));
    await waitFor(() => expect(api.build).toHaveBeenCalledWith({ id, lang: "ru" }));
    expect(await screen.findByTestId("oki-podlozhka-playback")).toHaveAttribute("src", "https://media.example.test/retried.mp4");
    expect(screen.getByTestId("oki-podlozhka-download")).toHaveAttribute("href", expect.stringContaining("https://media.example.test/retried.mp4"));
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
  });

  it("shows progress while pending and auto-renders video when ready on a later poll", async () => {
    const api = mockApi();
    api.playback
      .mockResolvedValueOnce({ state: "pending" })
      .mockResolvedValueOnce({ state: "pending" })
      .mockResolvedValueOnce({ state: "ready", url: "https://media.example.test/finished.mp4", outputId: "33333333-3333-4333-8333-333333333333" });
    render(<OkiRestoredPodlozhka draftId={id} pollIntervalMs={15} api={api as unknown as PodlozhkaApi} onOpenWorkshop={vi.fn()} />);

    expect(await screen.findByTestId("oki-podlozhka-progress")).toBeTruthy();
    expect(screen.queryByTestId("oki-podlozhka-checking")).toBeNull();
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();

    const videoEl = await screen.findByTestId("oki-podlozhka-playback");
    expect(videoEl).toHaveAttribute("src", "https://media.example.test/finished.mp4");
    expect(screen.getByTestId("oki-podlozhka-download")).toHaveAttribute("href", expect.stringContaining("https://media.example.test/finished.mp4"));
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
    expect(api.playback).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId("oki-podlozhka-download")).toHaveAttribute("download", expect.stringMatching(/\.mp4$/));
    expect(screen.getByTestId("oki-podlozhka-download").textContent).toContain("Скачать");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const copyBtn = screen.getByTestId("oki-podlozhka-copy-link");
    expect(copyBtn.textContent).toContain("Копировать ссылку");
    fireEvent.click(copyBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://media.example.test/finished.mp4"));
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-copy-link").textContent).toContain("Скопировано"));
  });

  it("shows in-chat Build reel button for unstarted draft and builds without leaving OKI chat", async () => {
    const api = mockApi();
    api.playback
      .mockResolvedValueOnce({ state: "draft" })
      .mockResolvedValueOnce({ state: "ready", url: "https://media.example.test/from-draft.mp4" });
    render(<OkiRestoredPodlozhka draftId={id} pollIntervalMs={10} api={api as unknown as PodlozhkaApi} onOpenWorkshop={vi.fn()} />);

    const buildBtn = await screen.findByTestId("oki-podlozhka-build-restored");
    expect(buildBtn).toHaveTextContent("Собрать ролик");
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
    expect(api.build).not.toHaveBeenCalled();

    fireEvent.click(buildBtn);
    await waitFor(() => expect(api.build).toHaveBeenCalledWith({ id, lang: "ru" }));
    expect(await screen.findByTestId("oki-podlozhka-playback")).toHaveAttribute("src", "https://media.example.test/from-draft.mp4");
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
  });

  it("keeps server build pipeline running even if user switches chats during caption generation", async () => {
    const api = mockApi();
    let resolveCaption!: (v: { ok: boolean; caption: string }) => void;
    api.generateCaption.mockImplementationOnce(
      () => new Promise((resolve) => { resolveCaption = resolve; }),
    );
    const onPersist = vi.fn(async () => true);

    const { unmount } = render(
      <OkiPodlozhkaFlow
        video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }}
        request="ролик про привычки"
        api={api as unknown as PodlozhkaApi}
        onPersist={onPersist}
      />,
    );

    const buildBtn = await screen.findByTestId("oki-scenario-create-video");
    await waitFor(() => expect(buildBtn).toBeEnabled());
    fireEvent.click(buildBtn);
    await waitFor(() => expect(api.generateCaption).toHaveBeenCalledTimes(1));

    // Пользователь переключился в другой чат до завершения генерации описания
    unmount();

    await act(async () => {
      resolveCaption({ ok: true, caption: "Готовое описание." });
    });

    await waitFor(() => expect(api.setMode).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onPersist).toHaveBeenCalledExactlyOnceWith(id));
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
  });

  it("does not render a new video unless the pointer was saved in the selected chat", async () => {
    const api = mockApi();
    const onPersist = vi.fn(async () => false);
    render(<OkiPodlozhkaFlow video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }} request="" api={api as unknown as PodlozhkaApi} onPersist={onPersist} />);
    const build = await screen.findByTestId("oki-scenario-create-video");
    await waitFor(() => expect(build).toBeEnabled());
    fireEvent.click(build);
    expect(await screen.findByTestId("oki-podlozhka-error")).toBeTruthy();
    expect(onPersist).toHaveBeenCalledExactlyOnceWith(id);
    expect(api.build).not.toHaveBeenCalled();
  });
});

describe("story Reel with an auto-generated caption", () => {
  const draftId = "11111111-1111-4111-8111-111111111111";
  const video = { name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" };

  it.skip("has no manual caption field and builds right away with the generated caption", async () => {
    const api = mockApi();
    const onPersist = vi.fn(async () => true);
    render(<OkiPodlozhkaFlow video={video} request="сценарный ролик про завтрак" api={api as unknown as PodlozhkaApi} onPersist={onPersist} />);
    expect(screen.queryByTestId("oki-scenario-caption")).not.toBeInTheDocument();
    expect(screen.queryByText("Описание ролика (обязательно)")).not.toBeInTheDocument();
    const build = await screen.findByTestId("oki-scenario-create-video");
    await waitFor(() => expect(build).toBeEnabled());
    expect(build).toHaveTextContent("Собрать");
    fireEvent.click(build);
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    expect(api.generateCaption).toHaveBeenCalledWith(expect.objectContaining({ id: draftId, style: "scenario", lang: "ru" }));
    expect(api.setMode).toHaveBeenCalledWith(expect.objectContaining({ id: draftId, style: "scenario", caption: "Авто описание - сохрани себе." }));
    expect(api.build).toHaveBeenCalledWith(expect.objectContaining({ approvedScenario: expect.objectContaining({ caption: "Авто описание - сохрани себе." }) }));
  });

  it("falls back to a template caption when generation fails (demo-safe)", async () => {
    const api = mockApi();
    api.generateCaption.mockRejectedValueOnce(new Error("ai down"));
    render(<OkiPodlozhkaFlow video={video} request="сценарный ролик" api={api as unknown as PodlozhkaApi} />);
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    const caption = api.setMode.mock.calls.at(-1)?.[0]?.caption as string;
    expect(caption).toContain("Сохрани");
    expect(caption).not.toContain("\u2014");
  });

  it("shows interactive progress while rendering, then the video, caption and saves to My Content", async () => {
    const api = mockApi();
    api.playback.mockResolvedValueOnce({ state: "pending" }).mockResolvedValue({ state: "ready", url: "https://x/v.mp4", outputId: "22222222-2222-4222-8222-222222222222" });
    const onChanged = vi.fn();
    window.addEventListener("xreels:content-changed", onChanged);
    render(<OkiPodlozhkaFlow video={video} request="ролик про завтрак" api={api as unknown as PodlozhkaApi} />);
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    const progress = await screen.findByTestId("oki-podlozhka-progress");
    expect(progress).toHaveTextContent("Подготавливаю видео");
    expect(progress).toHaveTextContent("Генерирую описание к ролику");
    expect(progress).toHaveTextContent("Финальная сборка");
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    expect(await screen.findByTestId("oki-podlozhka-caption", {}, { timeout: 8000 })).toHaveTextContent("Авто описание - сохрани себе.");
    await waitFor(() => expect(api.approveOutput).toHaveBeenCalledWith("22222222-2222-4222-8222-222222222222"));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    window.removeEventListener("xreels:content-changed", onChanged);
  }, 15000);

  it.skip("keeps a simple first clip free of caption requirements", async () => {
    const api = mockApi();
    render(<OkiPodlozhkaFlow video={video} request="ролик про завтрак" api={api as unknown as PodlozhkaApi} />);
    expect(screen.queryByTestId("oki-scenario-caption")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("oki-scenario-create-video")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-scenario-create-video"));
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    expect(api.generateCaption).toHaveBeenCalledWith(expect.objectContaining({ style: "simple" }));
  });
});

describe("OKI chat: per-source copy", () => {
  it("writes separate texts for each source, saves a draft and builds with the shown caption", async () => {
    const base = mockApi();
    const generateSourceCopy = vi.fn(async (d: { source: string }) => {
      const coffee = d.source.endsWith("a.mp4");
      return {
        ok: true as const,
        copy: {
          scene: coffee ? "Чашка кофе" : "Человек у реки",
          duration: 10,
          hooks: [coffee ? "Кофе остывает" : "Тишина у реки", "Второй вариант"],
          longText: coffee ? "Кофе на столе.\n\nУтро тихое." : "Река рядом.\n\nТишина.",
          caption: coffee ? "Описание про кофе" : "Описание про реку",
        },
      };
    });
    const saveDraft = vi.fn(async () => ({ ok: true }));
    const api = { ...base, generateSourceCopy, saveDraft } as unknown as PodlozhkaApi;
    const videos = [
      { name: "a.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" },
      { name: "b.mp4", url: "storage://chat-attachments/u1/chat/b.mp4" },
    ];
    render(<OkiPodlozhkaFlow video={videos[0]!} videos={videos} request="простой ролик" initialMode="simple" api={api} />);
    await waitFor(() => expect(generateSourceCopy).toHaveBeenCalledTimes(2));
    expect(base.generateHooks).not.toHaveBeenCalled();
    expect((screen.getByTestId("oki-source-text") as HTMLTextAreaElement).value).toBe("Кофе остывает");
    fireEvent.click(screen.getByTestId("oki-podlozhka-video-pick-1"));
    await waitFor(() => expect((screen.getByTestId("oki-source-text") as HTMLTextAreaElement).value).toBe("Тишина у реки"));
    const save = screen.getByTestId("oki-source-save-draft") as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));
    fireEvent.click(save);
    await waitFor(() => expect(saveDraft).toHaveBeenCalledWith(expect.objectContaining({ style: "simple", hookText: "Тишина у реки", caption: "Описание про реку" })));
    expect(base.build).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("oki-source-length-long"));
    fireEvent.click(screen.getByTestId("oki-source-create-video"));
    await waitFor(() => expect(base.build).toHaveBeenCalled());
    expect(base.build.mock.calls[0]![0].approvedScenario).toEqual({ hookText: "Река рядом.\n\nТишина.", caption: "Описание про реку" });
    expect(base.generateCaption).not.toHaveBeenCalled();
  });
});
