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
) {
  return render(
    <LangProvider initialLang="ru" initialSource="saved">
      <WorkshopDrafts
        backings={[backing]}
        brief={{ ...EMPTY_BRIEF, codeWord: "ГАЙД", codeWordMode: "single" }}
        activeBatches={0}
        onQueued={onQueued}
        onOpenLibrary={onOpenLibrary}
        autoBuild={autoBuild}
        selected={selected}
        onMade={onMade}
        backingsSlot={<div data-testid="slot">подложки</div>}
      />
    </LangProvider>,
  );
}

describe("WorkshopDrafts", () => {
  it("shows a not-built draft with preview, editable fields and «Собрать ролик» that queues it", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: true,
      built: 1,
      drafts: [d({ status: "building", batchId: "b" })],
    });
    const onQueued = vi.fn();
    wrap(onQueued);
    expect(await screen.findByText("Ещё не собран")).toBeTruthy();
    expect((screen.getByLabelText("Текст на видео") as HTMLTextAreaElement).value).toBe(
      "Три ошибки в рилсах",
    );
    expect((screen.getByLabelText("Кодовое слово") as HTMLInputElement).value).toBe("ГАЙД");
    expect((screen.getByLabelText("Что получит подписчик") as HTMLInputElement).value).toBe(
      "чек-лист",
    );
    expect(screen.getByLabelText("Описание")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Превью заготовки/ })).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-build"));
    await waitFor(() => expect(api.buildWorkshopDrafts).toHaveBeenCalled());
    expect(api.buildWorkshopDrafts.mock.calls[0]![0].data.ids).toEqual([d().id]);
    await waitFor(() => expect(onQueued).toHaveBeenCalled());
    expect(await screen.findByText("Собирается")).toBeTruthy();
  });

  it("saves an edit on blur", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.updateWorkshopDraft.mockResolvedValue({ ok: true, draft: d({ hookText: "Новый" }) });
    wrap();
    const hook = await screen.findByLabelText("Текст на видео");
    fireEvent.change(hook, { target: { value: "Новый" } });
    fireEvent.blur(hook);
    await waitFor(() =>
      expect(api.updateWorkshopDraft).toHaveBeenCalledWith({
        data: { id: d().id, hookText: "Новый" },
      }),
    );
  });

  it("built drafts go to the library line, autobuild row links to settings", async () => {
    api.listWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [d({ status: "built", builtAt: new Date().toISOString() })],
    });
    const onOpenLibrary = vi.fn();
    const onOpen = vi.fn();
    wrap(vi.fn(), onOpenLibrary, { enabled: true, locked: false, onOpen });
    expect(await screen.findByText(/Собрано за сутки: 1/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-open-library"));
    expect(onOpenLibrary).toHaveBeenCalled();
    expect(screen.getByTestId("workshop-autobuild").textContent).toContain("Включена");
    fireEvent.click(screen.getByRole("button", { name: "Настроить" }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("step 2 makes drafts from the ticked backings, then fills keyword, offer and caption", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    api.generateHookPreview.mockResolvedValue({
      hooks: ["Сгенерированный хук"],
      codeWord: "ГАЙД",
      source: "ai",
    });
    api.addWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [
        d({ hookText: "Сгенерированный хук", codeWord: "", reward: "", autofillPending: true }),
      ],
    });
    api.fillWorkshopDrafts.mockResolvedValue({
      ok: true,
      drafts: [
        d({
          hookText: "Сгенерированный хук",
          codeWord: "ДОСТУП",
          reward: "чек-лист",
          caption: "Текст\n\nНапиши ДОСТУП в комментариях",
        }),
      ],
    });
    const onMade = vi.fn();
    wrap(vi.fn(), vi.fn(), undefined, [backing], onMade);
    expect(await screen.findByText(/Заготовок пока нет/)).toBeTruthy();
    expect(screen.getByTestId("slot")).toBeTruthy();
    expect(screen.getByTestId("workshop-step-3")).toBeTruthy();
    const make = screen.getByTestId("workshop-make");
    expect(make.textContent).toContain("Сделать заготовки автоматически (1)");
    fireEvent.click(make);
    await waitFor(() => expect(api.addWorkshopDrafts).toHaveBeenCalled());
    const item = api.addWorkshopDrafts.mock.calls[0]![0].data.items[0];
    expect(item).toMatchObject({ path: "u/a.mp4", hookText: "Сгенерированный хук", codeWord: "" });
    await waitFor(() => expect(api.fillWorkshopDrafts).toHaveBeenCalled());
    expect(await screen.findByDisplayValue("ДОСТУП")).toBeTruthy();
    expect(onMade).toHaveBeenCalled();
  });

  it("step 2 is disabled until a backing is ticked", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [] });
    wrap();
    expect(await screen.findByText(/Заготовок пока нет/)).toBeTruthy();
    expect((screen.getByTestId("workshop-make") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Отметь подложки галочкой в шаге 1")).toBeTruthy();
  });

  it("uses only the short dash in its copy", async () => {
    const { ru } = await import("@/lib/cabinet-i18n/ru");
    const text =
      JSON.stringify(ru.workshop) +
      Object.values(ru.workshop)
        .filter((v) => typeof v === "function")
        .map((f) => String((f as (n: number) => string)(2)))
        .join(" ");
    expect(text).not.toMatch(/[\u2013\u2014]|партия|OpenAI|GPT/i);
  });

  it("demo is over: shows the error and «Оформить подписку»", async () => {
    api.listWorkshopDrafts.mockResolvedValue({ ok: true, drafts: [d()] });
    api.buildWorkshopDrafts.mockResolvedValue({
      ok: false,
      error: "Демо закончилось",
      paymentRequired: true,
      built: 0,
      drafts: [d()],
    });
    const onOpenPlan = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <WorkshopDrafts
          backings={[backing]}
          brief={{ ...EMPTY_BRIEF }}
          activeBatches={0}
          onQueued={vi.fn()}
          onOpenLibrary={vi.fn()}
          onOpenPlan={onOpenPlan}
          selected={[]}
        />
      </LangProvider>,
    );
    fireEvent.click(await screen.findByTestId("workshop-build"));
    expect(await screen.findByText("Демо закончилось")).toBeTruthy();
    fireEvent.click(screen.getByTestId("workshop-open-plan"));
    expect(onOpenPlan).toHaveBeenCalled();
    expect(screen.getByText("Ещё не собран")).toBeTruthy();
  });
});
