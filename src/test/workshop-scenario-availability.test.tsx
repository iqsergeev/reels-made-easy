import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const requests = vi.hoisted(() => ({
  status: vi.fn(),
  save: vi.fn(async (_input: unknown) => ({ ok: true })),
  make: vi.fn(),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/scenario-samples.functions", () => ({
  getWorkshopScenario: requests.status,
  setWorkshopScenario: requests.save,
  makeScenarioDrafts: requests.make,
  regenerateScenarioDraft: vi.fn(),
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  listWorkshopDrafts: vi.fn(async () => ({ ok: true, drafts: [] })),
  addWorkshopDrafts: vi.fn(),
  buildWorkshopDrafts: vi.fn(),
  deleteWorkshopDraft: vi.fn(),
  updateWorkshopDraft: vi.fn(),
  fillWorkshopDrafts: vi.fn(),
}));
vi.mock("@/lib/hook-preview.functions", () => ({
  generateHookPreview: vi.fn(),
  saveCodeWord: vi.fn(),
}));

import { WorkshopDrafts } from "@/components/cabinet/WorkshopDrafts";
import { LangProvider } from "@/lib/i18n";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.clearAllMocks();
});

const noMemory = { available: false, enabled: false, unpacked: false };
function enter(guided = false) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts backings={[]} selected={[]} brief={EMPTY_BRIEF} activeBatches={0}
        onQueued={() => {}} onOpenUnpack={() => {}} {...(guided ? { authorAccounts: [] } : {})} />
    </LangProvider>,
  );
}

describe("сценарные ролики на подложках", () => {
  it("не зовёт пройти базу знаний о тебе и не предлагает собрать сценарии, когда нет образцов", async () => {
    requests.status.mockResolvedValue({ ...noMemory, samplesOk: false });
    window.localStorage.setItem("xreels:scenario-unbound", "1");
    enter();
    fireEvent.click(screen.getByTestId("workshop-hook-mode-scenario"));
    await waitFor(() => {
      expect(screen.getByTestId("workshop-scenario-unpack")).toHaveTextContent("Сценарные пока нельзя собрать");
    });
    expect(screen.queryByTestId("workshop-open-unpack")).not.toBeInTheDocument();
    expect(screen.queryByTestId("workshop-assemble-unbound")).not.toBeInTheDocument();
    expect(requests.make).not.toHaveBeenCalled();
    expect(requests.save).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId("workshop-scenario-lock-dialog"), { key: "Escape" });
    expect(screen.getByTestId("workshop-text-style")).toHaveAttribute("data-mode", "simple");
  });

  it("в новом сценарном режиме без аккаунта доступны готовые тексты даже без образцов", async () => {
    requests.status.mockResolvedValue({ ...noMemory, samplesOk: false });
    enter(true);
    const mode = screen.getByTestId("workshop-hook-mode-scenario");
    await waitFor(() => expect(mode).not.toBeDisabled());
    fireEvent.click(mode);
    expect(screen.getByTestId("workshop-text-style")).toHaveAttribute("data-mode", "scenario");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem("xreels:scenario-unbound")).toBeNull();
    expect(requests.save).not.toHaveBeenCalled();
    expect(requests.make).not.toHaveBeenCalled();
  });

  it("при сбое проверки не обещает готовность сценарного режима", async () => {
    requests.status.mockRejectedValue(new Error("synthetic outage"));
    enter();
    fireEvent.click(screen.getByTestId("workshop-hook-mode-scenario"));
    await waitFor(() => {
      expect(screen.getByTestId("workshop-scenario-unpack")).toHaveTextContent("Сценарные пока нельзя собрать");
    });
    expect(screen.queryByTestId("workshop-assemble-unbound")).not.toBeInTheDocument();
    expect(requests.make).not.toHaveBeenCalled();
  });
});
