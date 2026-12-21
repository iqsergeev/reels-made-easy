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

type Mocked = { [K in keyof PodlozhkaApi]-?: ReturnType<typeof vi.fn> };
function mockApi(): Mocked {
  return {
    start: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setMode: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setHook: vi.fn(async () => ({ ok: true })),
    setCaption: vi.fn(),
    build: vi.fn(async () => ({ ok: true })),
    resolveUrl: vi.fn(async () => null),
    saveTurn: vi.fn(async () => ({ ok: true })),
    playback: vi.fn(async (): Promise<WorkshopPlayback> => ({ state: "pending" })),
    planToMediaPlan: vi.fn(async () => ({ ok: true as const, scheduledFor: "2026-12-20T07:00:00.000Z" })),
  };
}

afterEach(cleanup);

describe("OKI chat: video -> hooks -> preview -> build on one project", () => {
  it("creates the shared draft, switches mode on it and builds the same id", async () => {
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
    fireEvent.change(screen.getByTestId("oki-scenario-caption"), { target: { value: "Вот короткая история о том, как начать утро." } });

    await waitFor(() => expect((screen.getByTestId("oki-podlozhka-build") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("oki-podlozhka-build"));
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-done")).toBeTruthy());
    expect(api.build.mock.calls[0]![0].id).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("shows only the finished video after the server confirms the exact draft", async () => {
    const api = mockApi();
    let finish!: (value: WorkshopPlayback) => void;
    api.playback.mockImplementationOnce(() => new Promise<WorkshopPlayback>((resolve) => { finish = resolve; }));
    render(<OkiPodlozhkaFlow video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }} request="" api={api as unknown as PodlozhkaApi} />);
    const build = await screen.findByTestId("oki-podlozhka-build") as HTMLButtonElement;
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
    const build = await screen.findByTestId("oki-podlozhka-build") as HTMLButtonElement;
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

  it("stays in chat (no Production jump) and no build button if the old result cannot be opened", async () => {
    const api = mockApi();
    const open = vi.fn();
    api.playback.mockResolvedValueOnce({ state: "failed" });
    render(<OkiRestoredPodlozhka draftId={id} api={api as unknown as PodlozhkaApi} onOpenWorkshop={open} />);
    expect(await screen.findByText(/Не удалось открыть ролик/)).toBeTruthy();
    expect(screen.queryByTestId("oki-podlozhka-open-workshop")).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByTestId("oki-podlozhka-build")).toBeNull();
    expect(api.start).not.toHaveBeenCalled();
    expect(api.build).not.toHaveBeenCalled();
  });

  it("does not render a new video unless the pointer was saved in the selected chat", async () => {
    const api = mockApi();
    const onPersist = vi.fn(async () => false);
    render(<OkiPodlozhkaFlow video={{ name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" }} request="" api={api as unknown as PodlozhkaApi} onPersist={onPersist} />);
    const build = await screen.findByTestId("oki-podlozhka-build");
    await waitFor(() => expect(build).toBeEnabled());
    fireEvent.click(build);
    expect(await screen.findByTestId("oki-podlozhka-error")).toBeTruthy();
    expect(onPersist).toHaveBeenCalledExactlyOnceWith(id);
    expect(api.build).not.toHaveBeenCalled();
  });
});

describe("first story Reel with a manual caption", () => {
  const draftId = "11111111-1111-4111-8111-111111111111";
  const video = { name: "test.mp4", url: "storage://chat-attachments/u1/chat/a.mp4" };

  it("requires a real caption, then persists the selected hook and caption before a single render", async () => {
    const api = mockApi();
    const onPersist = vi.fn(async () => true);
    render(<OkiPodlozhkaFlow video={video} request="сценарный ролик про завтрак" api={api as unknown as PodlozhkaApi} onPersist={onPersist} />);
    const build = await screen.findByTestId("oki-podlozhka-build");
    const caption = screen.getByRole("textbox", { name: "Описание ролика (обязательно)" });
    await waitFor(() => expect(build).toBeEnabled());
    fireEvent.click(build);
    expect(screen.getByRole("alert")).toHaveTextContent("Добавь описание");
    expect(caption).toHaveFocus();
    expect(api.build).not.toHaveBeenCalled();
    expect(onPersist).not.toHaveBeenCalled();

    const hook = screen.getByTestId("oki-podlozhka-hook-1");
    const chosen = hook.textContent ?? "";
    let saveEarlierHook!: (result: { ok: boolean }) => void;
    api.setHook.mockImplementationOnce(() => new Promise(resolve => { saveEarlierHook = resolve; }));
    fireEvent.click(hook);
    await waitFor(() => expect(api.setHook).toHaveBeenCalledTimes(1));
    fireEvent.change(caption, { target: { value: "Что изменилось, когда я перенёс завтрак на час раньше." } });
    fireEvent.click(build);
    fireEvent.click(build);
    expect(api.setMode).not.toHaveBeenCalled();
    expect(api.build).not.toHaveBeenCalled();
    expect(onPersist).not.toHaveBeenCalled();
    await act(async () => saveEarlierHook({ ok: true }));
    await waitFor(() => expect(api.build).toHaveBeenCalledExactlyOnceWith({
      id: draftId, lang: "ru", approvedScenario: {
        hookText: chosen,
        caption: "Что изменилось, когда я перенёс завтрак на час раньше.",
      },
    }));
    expect(onPersist).toHaveBeenCalledExactlyOnceWith(draftId);
    expect(api.setMode).toHaveBeenCalledExactlyOnceWith({
      id: draftId, style: "scenario", hookText: chosen, caption: "Что изменилось, когда я перенёс завтрак на час раньше.",
    });
    expect(api.setMode.mock.invocationCallOrder[0]).toBeLessThan(onPersist.mock.invocationCallOrder[0]!);
    expect(onPersist.mock.invocationCallOrder[0]).toBeLessThan(api.build.mock.invocationCallOrder[0]!);
  });

  it("keeps the caption on a failed save, allows correcting it, and does not enqueue a failed draft", async () => {
    const api = mockApi();
    api.setMode.mockResolvedValueOnce({ ok: false, error: "Не удалось сохранить описание." });
    render(<OkiPodlozhkaFlow video={video} request="сценарный ролик" api={api as unknown as PodlozhkaApi} />);
    const caption = screen.getByRole("textbox", { name: "Описание ролика (обязательно)" });
    fireEvent.change(caption, { target: { value: "Черновик описания." } });
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-build")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-podlozhka-build"));
    expect(await screen.findByText("Не удалось сохранить описание.")).toBeVisible();
    expect(caption).toHaveValue("Черновик описания.");
    expect(api.build).not.toHaveBeenCalled();
    fireEvent.change(caption, { target: { value: "Исправленное описание." } });
    fireEvent.click(screen.getByTestId("oki-podlozhka-build"));
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    expect(api.setMode).toHaveBeenLastCalledWith(expect.objectContaining({ caption: "Исправленное описание." }));
  });

  it("keeps a simple first clip free of caption requirements", async () => {
    const api = mockApi();
    render(<OkiPodlozhkaFlow video={video} request="ролик про завтрак" api={api as unknown as PodlozhkaApi} />);
    expect(screen.queryByTestId("oki-scenario-caption")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-build")).toBeEnabled());
    fireEvent.click(screen.getByTestId("oki-podlozhka-build"));
    await waitFor(() => expect(api.build).toHaveBeenCalledTimes(1));
    expect(api.setMode.mock.calls[0]?.[0]).not.toHaveProperty("caption");
  });
});
