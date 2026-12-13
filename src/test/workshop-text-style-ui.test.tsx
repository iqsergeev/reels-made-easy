import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
const api = vi.hoisted(() => ({
  listWorkshopDrafts: vi.fn(),
  addWorkshopDrafts: vi.fn(),
  buildWorkshopDrafts: vi.fn(),
  deleteWorkshopDraft: vi.fn(),
  updateWorkshopDraft: vi.fn(),
  fillWorkshopDrafts: vi.fn(),
  generateHookPreview: vi.fn(),
  getWorkshopScenario: vi.fn(async () => ({ available: false, enabled: false })),
  setWorkshopScenario: vi.fn(async () => ({ ok: true })),
  makeScenarioDrafts: vi.fn(),
  regenerateScenarioDraft: vi.fn(),
}));
vi.mock("@/lib/scenario-samples.functions", () => ({
  getWorkshopScenario: api.getWorkshopScenario,
  setWorkshopScenario: api.setWorkshopScenario,
  makeScenarioDrafts: api.makeScenarioDrafts,
  regenerateScenarioDraft: api.regenerateScenarioDraft,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  listWorkshopDrafts: api.listWorkshopDrafts,
  addWorkshopDrafts: api.addWorkshopDrafts,
  buildWorkshopDrafts: api.buildWorkshopDrafts,
  deleteWorkshopDraft: api.deleteWorkshopDraft,
  updateWorkshopDraft: api.updateWorkshopDraft,
  fillWorkshopDrafts: api.fillWorkshopDrafts,
}));
vi.mock("@/lib/hook-preview.functions", () => ({
  generateHookPreview: api.generateHookPreview,
  saveCodeWord: vi.fn(),
}));
vi.mock("@/lib/use-backing-poster", () => ({
  useBackingPosterSaver: () => undefined,
  sendBackingPoster: vi.fn(),
}));

import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";
import type { WorkshopDraft } from "@/lib/workshop-drafts";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  api.getWorkshopScenario.mockImplementation(async () => ({ available: false, enabled: false }));
});

const d = (p: Partial<WorkshopDraft> = {}): WorkshopDraft => ({
  id: "11111111-1111-4111-8111-111111111111",
  path: "u/a.mp4",
  name: "a.mp4",
  size: 10,
  contentType: "video/mp4",
  hookText: "Три ошибки в рилсах",
  caption: "",
  codeWord: "ГАЙД",
  reward: "чек-лист",
  status: "draft",
  batchId: null,
  failed: false,
  builtAt: null,
  createdAt: "2026-11-30T00:00:00.000Z",
  autofillPending: false,
  ...p,
});

const backing = {
  path: "u/a.mp4",
  name: "a.mp4",
  size: 10,
  contentType: "video/mp4",
  url: "https://x/a.mp4",
  posterUrl: "https://x/a.jpg",
};

function wrap(
  onQueued = vi.fn(),
  onOpenLibrary = vi.fn(),
  autoBuild?: { enabled: boolean; locked: boolean; onOpen: () => void },
  selected: (typeof backing)[] = [],
  onMade = vi.fn(),
  extra: Partial<React.ComponentProps<typeof WorkshopDrafts>> = {},
) {
  void onOpenLibrary;
  void autoBuild;
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts
        backings={[backing]}
        brief={{ ...EMPTY_BRIEF, codeWord: "ГАЙД", codeWordMode: "single" }}
        activeBatches={0}
        onQueued={onQueued}
        selected={selected}
        onMade={onMade}
        backingsSlot={<div data-testid="slot">подложки</div>}
        {...extra}
      />
    </LangProvider>,
  );
}

/** «Черновики» (1.297) - кнопка в шаге 1, список открывается в панели. */
async function openDrafts() {
  const button = await screen.findByTestId("workshop-drafts-open");
  if (!screen.queryByTestId("workshop-drafts-sheet")) fireEvent.click(button);
  await screen.findByTestId("workshop-drafts-sheet");
}

describe("WorkshopDrafts: вид текста (фон и выравнивание)", () => {
  it("simple: preview follows the picks at once; the choice goes to addWorkshopDrafts; today's look sends nothing", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({
      hooks: ["Хук один", "Хук два", "Хук три"],
      codeWord: "ГАЙД",
      source: "ai",
    });
    api.addWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "Хук один" })] });
    api.fillWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "Хук один" })] });
    wrap(vi.fn(), vi.fn(), undefined, [backing]);
    const hook = await screen.findByTestId("workshop-live-preview-hook");
    expect(hook.getAttribute("data-text-bg")).toBe("solid");
    expect(hook.getAttribute("data-text-align")).toBe("center");
    fireEvent.click(screen.getByRole("radio", { name: "Полупрозрачная плашка" }));
    fireEvent.click(screen.getByRole("radio", { name: "Справа" }));
    const picked = screen.getByTestId("workshop-live-preview-hook");
    expect(picked.getAttribute("data-text-bg")).toBe("semi");
    expect(picked.getAttribute("data-text-align")).toBe("right");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await screen.findByTestId("workshop-hook-variants");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalled());
    const item = api.addWorkshopDrafts.mock.calls[0]![0].data.items[0];
    expect(item.textStyle).toEqual({ background: "semi", align: "right", position: "center" });
  });

  it("simple: back to today's look - only the explicit position is sent (1.436)", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({
      hooks: ["Хук один", "Хук два", "Хук три"],
      codeWord: "ГАЙД",
      source: "ai",
    });
    api.addWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "Хук один" })] });
    api.fillWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d({ hookText: "Хук один" })] });
    wrap(vi.fn(), vi.fn(), undefined, [backing]);
    await screen.findByTestId("workshop-live-preview-hook");
    fireEvent.click(screen.getByRole("radio", { name: "Без фона" }));
    fireEvent.click(screen.getByRole("radio", { name: "Плотная плашка" }));
    fireEvent.click(screen.getByTestId("workshop-make"));
    await screen.findByTestId("workshop-hook-variants");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalled());
    expect(api.addWorkshopDrafts.mock.calls[0]![0].data.items[0].textStyle).toEqual({
      background: "solid",
      align: "center",
      position: "center",
    });
  });

  it("scenario: own choice (left is today's look), overlay follows, makeScenarioDrafts gets textStyle", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.getWorkshopScenario.mockImplementation(async () => ({
      available: true,
      enabled: true,
      unpacked: true,
    }));
    const story = d({
      style: "scenario",
      hookText: "Абзац один.\n\nАбзац два.\n\nАбзац три…",
      caption: "ЗАГОЛОВОК",
      codeWord: "",
      reward: "",
    });
    api.makeScenarioDrafts.mockResolvedValue({ ok: true, drafts: [story] });
    wrap(vi.fn(), vi.fn(), undefined, [backing]);
    const toggle = await screen.findByTestId("workshop-hook-mode-scenario");
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("radio", { name: "Слева" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "По центру" }));
    fireEvent.click(screen.getByRole("radio", { name: "Без фона" }));
    const overlay = screen.getByTestId("workshop-scenario-overlay");
    expect(overlay.getAttribute("data-overlay-align")).toBe("center");
    expect(overlay.getAttribute("data-text-bg")).toBe("none");
    fireEvent.click(screen.getByTestId("workshop-make"));
    await waitFor(() => expect(api.makeScenarioDrafts).toHaveBeenCalled());
    expect(api.makeScenarioDrafts.mock.calls[0]![0].data.textStyle).toEqual({
      background: "none",
      align: "center",
    });
  });
});
