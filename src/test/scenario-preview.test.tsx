import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const HOOK =
  "Клиентка 2 года платила маркетологу по 80 ТЫСЯЧ в месяц. Заявок не было ни одной (а когда попросила доступы к рекламе - выяснилось, что кабинета вообще не существует):";
const CAPTION = "Лид.\n\n1️⃣ а\n2️⃣ б\n3️⃣ в\n4️⃣ г\n5️⃣ д\n\nКто прав: она или он?\n\n❤️ Подпишись, здесь истории\n\n#эксперт #клиенты";

const { generate, scenario, save, queue } = vi.hoisted(() => ({
  generate: vi.fn(async () => ({ hooks: ["Первый хук", "Второй хук"], codeWord: "ГАЙД", source: "ai" as const })),
  scenario: vi.fn(async () => ({
    ok: true as const,
    handle: "",
    items: [
      { hook: HOOK, caption: CAPTION },
      { hook: HOOK.replace("Клиентка", "Ученица"), caption: CAPTION },
    ],
  })),
  save: vi.fn(async () => ({ ok: true })),
  queue: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: generate, saveCodeWord: save }));
vi.mock("@/lib/scenario-reels.functions", () => ({ generateScenarioPreview: scenario }));
vi.mock("@/lib/reel-batches.functions", () => ({ createReelBatch: queue }));
vi.mock("@/lib/production-video-memory.functions", () => ({ prepareVideoMemory: vi.fn() }));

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

function renderPreview(styles: boolean, onQueued = vi.fn()) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <HookPreview
        clips={clips}
        brief={{ ...EMPTY_BRIEF, niche: "blog", codeWord: "ГАЙД", codeWordMode: "single" }}
        onCodeWord={() => undefined}
        onQueued={onQueued}
        onBack={() => undefined}
        styles={styles}
      />
    </LangProvider>,
  );
  return { onQueued };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("«Простые / Сценарные ролики» on the assembly step", () => {
  it("defaults to simple reels with the code word picker", async () => {
    renderPreview(true);
    expect(screen.getByRole("radio", { name: /Простые ролики/ })).toHaveAttribute("aria-checked", "true");
    await waitFor(() => expect(screen.getAllByText("Первый хук").length).toBeGreaterThan(0));
    expect(screen.getByText("Без кодового слова")).toBeTruthy();
    expect(scenario).not.toHaveBeenCalled();
  });

  it("scenario reels: story hooks, no code word, built with style scenario", async () => {
    const { onQueued } = renderPreview(true);
    fireEvent.click(screen.getByRole("radio", { name: /Сценарные ролики/ }));
    await waitFor(() => expect(scenario).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getAllByText(HOOK).length).toBeGreaterThan(0));
    expect(screen.queryByText("Без кодового слова")).toBeNull();
    expect(screen.queryByText("Одно на все")).toBeNull();
    expect(screen.queryByText(/ГАЙД/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /собрать 2/i }));
    await waitFor(() => expect(onQueued).toHaveBeenCalled());
    const call = queue.mock.calls[0] as unknown as [{ data: { style: string; assets: Record<string, unknown>[] } }];
    expect(call[0].data.style).toBe("scenario");
    expect(call[0].data.assets[0]).toMatchObject({ hookText: HOOK, scenarioCaption: CAPTION });
    for (const asset of call[0].data.assets) expect(asset).not.toHaveProperty("codeWord");
  });

  it("the new-user funnel has no style choice", async () => {
    renderPreview(false);
    expect(screen.queryByRole("radio", { name: /Сценарные ролики/ })).toBeNull();
  });
});
