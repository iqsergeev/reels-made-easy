import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OkiPodlozhkaFlow, type PodlozhkaApi } from "@/components/cabinet/OkiPodlozhkaFlow";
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

type Mocked = { [K in keyof PodlozhkaApi]: ReturnType<typeof vi.fn> };
function mockApi(): Mocked {
  return {
    start: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setMode: vi.fn(async (d) => ({ ok: true as const, draft: row(d.style, d.hookText) })),
    setHook: vi.fn(async () => ({ ok: true })),
    build: vi.fn(async () => ({ ok: true })),
    resolveUrl: vi.fn(async () => null),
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
    expect(api.setHook).toHaveBeenCalled();

    await waitFor(() => expect((screen.getByTestId("oki-podlozhka-build") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("oki-podlozhka-build"));
    await waitFor(() => expect(screen.getByTestId("oki-podlozhka-done")).toBeTruthy());
    expect(api.build.mock.calls[0]![0].id).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("shows an error and does not build without a stored video", async () => {
    const api = mockApi();
    render(<OkiPodlozhkaFlow video={{ name: "a.mp4", url: null }} request="" api={api as unknown as PodlozhkaApi} />);
    expect(await screen.findByTestId("oki-podlozhka-error")).toBeTruthy();
    expect(api.start).not.toHaveBeenCalled();
  });
});
