import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { generate, save, queue, prepare } = vi.hoisted(() => ({
  generate: vi.fn(async () => ({ hooks: ["Первый хук", "Второй хук"], codeWord: "ГАЙД", source: "ai" as const })),
  save: vi.fn(async () => ({ ok: true })),
  queue: vi.fn(async () => ({ ok: true })),
  prepare: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/hook-preview.functions", () => ({
  generateHookPreview: generate,
  saveCodeWord: save,
}));
vi.mock("@/lib/reel-batches.functions", () => ({ createReelBatch: queue }));
vi.mock("@/lib/scenario-reels.functions", () => ({ generateScenarioPreview: vi.fn() }));

vi.mock("@/lib/production-video-memory.functions", () => ({ prepareVideoMemory: prepare }));

import { HookPreview } from "@/components/cabinet/HookPreview";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";
import { LangProvider } from "@/lib/i18n";

const clips = ["a", "b"].map((p) => ({
  path: `u/${p}.mp4`,
  name: `${p}.mp4`,
  size: 2048,
  contentType: "video/mp4",
  previewUrl: `https://example.test/${p}.mp4`,
}));

function renderPreview(codeWords: boolean, onCodeWord = vi.fn(), onQueued = vi.fn(),
  authorAccounts?: React.ComponentProps<typeof HookPreview>["authorAccounts"]) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <HookPreview
        clips={clips}
        brief={{
          ...EMPTY_BRIEF,
          niche: "blog",
          codeWord: "ГАЙД",
          codeWordMode: "single",
          codeWordReward: "чек-лист",
        }}
        onCodeWord={onCodeWord}
        onQueued={onQueued}
        onBack={() => undefined}
        codeWords={codeWords}
        {...(authorAccounts ? { authorAccounts } : {})}
        confirmLabel="Собрать видео"
      />
    </LangProvider>,
  );
  return { onCodeWord, onQueued };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("HookPreview in the new-user funnel", () => {
  it("shows no code words and builds without them", async () => {
    const { onCodeWord, onQueued } = renderPreview(false);
    await waitFor(() => expect(screen.getAllByText("Первый хук").length).toBeGreaterThan(0));
    expect(screen.queryAllByTestId("production-video-memory")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(
      /кодов|Что получит подписчик|В подписи к ролику|ГАЙД/i,
    );
    fireEvent.click(screen.getByRole("button", { name: /Собрать видео/ }));
    await waitFor(() => expect(onQueued).toHaveBeenCalled());
    const call = queue.mock.calls[0] as unknown as [
      { data: { assets: Record<string, unknown>[] } },
    ];
    for (const asset of call[0].data.assets) {
      expect(asset).not.toHaveProperty("codeWord");
      expect(asset).not.toHaveProperty("codeWordReward");
    }
    expect(save).not.toHaveBeenCalled();
    expect(onCodeWord).not.toHaveBeenCalled();
  });

  it("keeps code words in the cabinet", async () => {
    renderPreview(true);
    await waitFor(() => expect(screen.getAllByText("Первый хук").length).toBeGreaterThan(0));
    expect(screen.getByText("Кодовое слово")).toBeInTheDocument();
  });
  it("кабинетный ручной заголовок привязан к этой подложке и выбранной Памяти", async () => {
    prepare.mockResolvedValue({ ok: true, text: "Из разбора кофейни", headlines: ["Из разбора кофейни"] });
    renderPreview(true, vi.fn(), vi.fn(), [
      { id: "coffee", platform: "instagram", username: "coffee" },
      { id: "garden", platform: "instagram", username: "garden" },
    ]);
    await waitFor(() => expect(screen.getAllByText("Первый хук").length).toBeGreaterThan(0));
    const box = screen.getAllByTestId("production-video-memory")[0]!;
    fireEvent.click(box.querySelector("summary")!);
    const picker = within(box).getByTestId("production-author-account");
    fireEvent.change(picker, { target: { value: "coffee" } });
    fireEvent.click(within(box).getByTestId("production-video-memory-prepare"));
    await waitFor(() => expect((document.getElementById("hook-0") as HTMLTextAreaElement).value).toBe("Из разбора кофейни"));
    expect((document.getElementById("hook-1") as HTMLTextAreaElement).value).toBe("Второй хук");
    expect(queue).not.toHaveBeenCalled();
    fireEvent.change(picker, { target: { value: "garden" } });
    expect((document.getElementById("hook-0") as HTMLTextAreaElement).value).toBe("Первый хук");
  });

});
