import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: (fn: unknown) => fn };
});
vi.mock("@/lib/scenario-samples.functions", () => ({
  getWorkshopScenario: vi.fn(async () => ({ available: false, enabled: false })),
  setWorkshopScenario: vi.fn(),
  makeScenarioDrafts: vi.fn(),
  regenerateScenarioDraft: vi.fn(),
}));
const api = vi.hoisted(() => ({
  listWorkshopDrafts: vi.fn(async () => ({ ok: true, drafts: [] })),
  buildWorkshopDrafts: vi.fn(),
  addWorkshopDrafts: vi.fn(),
  generateHookPreview: vi.fn(),
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  listWorkshopDrafts: api.listWorkshopDrafts,
  addWorkshopDrafts: api.addWorkshopDrafts,
  buildWorkshopDrafts: api.buildWorkshopDrafts,
  deleteWorkshopDraft: vi.fn(),
  updateWorkshopDraft: vi.fn(),
  fillWorkshopDrafts: vi.fn(),
}));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: api.generateHookPreview, saveCodeWord: vi.fn() }));
vi.mock("@/lib/use-backing-poster", () => ({ useBackingPosterSaver: () => undefined, sendBackingPoster: vi.fn() }));

import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const backing = { path: "u/a.mp4", name: "a.mp4", size: 10, contentType: "video/mp4", url: "https://x/a.mp4", posterUrl: "https://x/a.jpg" };

function wrap(extra: Partial<React.ComponentProps<typeof WorkshopDrafts>> = {}) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts
        backings={[backing]}
        brief={{ ...EMPTY_BRIEF, codeWord: "ГАЙД", codeWordMode: "single" }}
        activeBatches={0}
        onQueued={vi.fn()}
        selected={[]}
        onMade={vi.fn()}
        backingsSlot={<div data-testid="slot">подложки</div>}
        useAllBackings={false}
        onUseAllBackings={vi.fn()}
        {...extra}
      />
    </LangProvider>,
  );
}

describe("тумблер «Делать все подложки на автопилоте»", () => {
  it("стоит в шаге 1 сразу под «Сделать со всеми подложками», с подсказкой", async () => {
    wrap({ onAutoBackings: vi.fn() });
    const step = await screen.findByTestId("workshop-step-1");
    const useAll = screen.getByTestId("workshop-use-all");
    const auto = screen.getByTestId("workshop-auto-backings");
    expect(step.contains(auto)).toBe(true);
    expect(useAll.compareDocumentPosition(auto) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ru.workshopFlow.autoBackings).toBe("Делать все подложки на автопилоте");
    expect(screen.getByText("Включено: все твои подложки идут в работу сами, отмечать их вручную не нужно")).toBeInTheDocument();
  });
  it("включение только вызывает onAutoBackings: сборка и генерация не стартуют", async () => {
    const onAuto = vi.fn();
    wrap({ onAutoBackings: onAuto });
    await screen.findByTestId("workshop-step-1");
    fireEvent.click(screen.getByRole("switch", { name: ru.workshopFlow.autoBackings }));
    expect(onAuto).toHaveBeenCalledWith(true);
    expect(api.buildWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.addWorkshopDrafts).not.toHaveBeenCalled();
    expect(api.generateHookPreview).not.toHaveBeenCalled();
  });
  it("пока включён - «Сделать со всеми подложками» закреплён включённым и недоступен", async () => {
    wrap({ onAutoBackings: vi.fn(), autoBackings: true, useAllBackings: true });
    await screen.findByTestId("workshop-step-1");
    const sw = screen.getByRole("switch", { name: ru.workshopFlow.useAllBackings });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(sw.hasAttribute("disabled")).toBe(true);
  });
  it("без обработчика тумблера нет", async () => {
    wrap();
    await screen.findByTestId("workshop-step-1");
    expect(screen.queryByTestId("workshop-auto-backings")).toBeNull();
  });
});
