import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReachBacking } from "@/lib/reach-section.functions";

const api = vi.hoisted(() => ({ add: vi.fn(), story: vi.fn(), build: vi.fn(), update: vi.fn(), hookSource: vi.fn() }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/workshop-drafts.functions", () => ({
  addWorkshopDrafts: api.add,
  buildWorkshopDrafts: api.build,
  saveNativeWorkshopReview: api.update,
}));
vi.mock("@/lib/scenario-samples.functions", () => ({ makeScenarioDrafts: api.story }));
vi.mock("@/lib/hook-preview.functions", () => ({ generateHookPreview: api.hookSource }));
vi.mock("@/lib/use-backing-poster", () => ({ sendBackingPoster: vi.fn(), useBackingPosterSaver: () => undefined }));

import { NativeBackingWizard } from "@/components/cabinet/NativeBackingWizard";
import { CabinetMobilePrimaryNav } from "@/components/cabinet/CabinetMobilePrimaryNav";
import { LangProvider } from "@/lib/i18n";
import type { WorkshopDraft } from "@/lib/workshop-drafts";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error TS7016: worker JS module without typings.
import { plateDrawStyle } from "../../worker/hook-position.mjs";

const clips: ReachBacking[] = [
  { path: "qa-owner/a.mp4", url: "/fixture/a.mp4", name: "Видео А", size: 20, contentType: "video/mp4" },
  { path: "qa-owner/b.mp4", url: "/fixture/b.mp4", name: "Видео Б", size: 20, contentType: "video/mp4" },
];
const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const row = (
  clip: ReachBacking,
  i: number,
  hookText: string,
  caption: string,
  style: "simple" | "scenario" = "simple",
  extra: Partial<WorkshopDraft> = {},
): WorkshopDraft => ({
  id: ids[i]!,
  path: clip.path,
  name: clip.name,
  size: clip.size,
  contentType: clip.contentType,
  hookText,
  caption,
  style,
  nativeReview: true,
  status: "draft",
  failed: false,
  autofillPending: false,
  batchId: null,
  builtAt: null,
  createdAt: "2026-12-17T10:00:00Z",
  codeWord: "",
  reward: "",
  textStyle: { background: "dark", align: "center" },
  ...extra,
});
const accounts = [
  { id: "clay", username: "qa_clay", platform: "instagram" as const },
  { id: "estate", username: "qa_estate", platform: "instagram" as const },
];

function start(
  selected: ReachBacking[] = clips,
  count?: number,
  verifiedDrafts?: WorkshopDraft[],
  withDock = false,
  extra?: { onOpenMediaplan?: () => void; onOpenLibrary?: () => void },
) {
  const onMade = vi.fn();
  const onSaved = vi.fn();
  const onQueued = vi.fn();
  const content = (which = accounts, active = true) => (
    <LangProvider initialLang="ru" initialSource="saved">
      <main>
        <NativeBackingWizard
          ownerId="qa-owner"
          active={active}
          accounts={which}
          backings={clips}
          savedDrafts={verifiedDrafts}
          selected={selected}
          slot={<button type="button">Выбрать видео</button>}
          demoRemaining={count}
          onMade={onMade}
          onSaved={onSaved}
          onQueued={onQueued}
          onOpenMediaplan={extra?.onOpenMediaplan}
          onOpenLibrary={extra?.onOpenLibrary}
        />
      </main>
      {withDock && <CabinetMobilePrimaryNav current="production" onOpen={() => {}} />}
    </LangProvider>
  );
  const page = render(content());
  return {
    onMade,
    onSaved,
    onQueued,
    unmount: page.unmount,
    accounts: (which: typeof accounts) => page.rerender(content(which)),
    active: (active: boolean) => page.rerender(content(accounts, active)),
  };
}

const next = () => fireEvent.click(screen.getByTestId("native-backing-next"));
const pick = (index: number) => fireEvent.click(screen.getByTestId(`native-backing-clip-${index}`));
const choices = () => within(screen.getByRole("group", { name: "Варианты хука" })).getAllByRole("radio");

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.resetAllMocks();
});

describe("native video backing wizard", () => {
  it("docks only the current primary action above mobile navigation, then restores inline on desktop", async () => {
    api.hookSource.mockResolvedValue({
      hooks: ["Хук 1 из памяти", "Хук 2 из памяти", "Хук 3 из памяти", "Хук 4 из памяти", "Хук 5 из памяти", "Хук 6 из памяти"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    const desktop = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal("matchMedia", () => desktop);
    try {
      const flow = start(clips, undefined, undefined, true);
      const dock = screen.getByTestId("mobile-production-action-dock");
      const nav = screen.getByTestId("cabinet-mobile-primary-nav");
      const primary = () => screen.getByTestId("native-backing-next");
      expect(dock.nextElementSibling).toBe(nav);
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Выбрать хуки");
      next();
      expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Проверить перед сборкой");

      api.add.mockImplementation(async ({ data }) => ({
        ok: true,
        createdIds: ids,
        drafts: data.items.map((it: { hookText: string; caption: string }, i: number) => row(clips[i]!, i, it.hookText, it.caption)),
      }));
      next();
      expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
      expect(dock).toContainElement(primary());
      expect(primary()).toHaveTextContent("Собрать Reels");
      expect(api.build).not.toHaveBeenCalled();

      act(() => {
        desktop.matches = true;
        desktop.dispatchEvent(new Event("change"));
      });
      expect(dock).toBeEmptyDOMElement();
      expect(screen.getByTestId("native-backing-step-3")).toContainElement(primary());
      act(() => {
        desktop.matches = false;
        desktop.dispatchEvent(new Event("change"));
      });
      expect(dock).toContainElement(primary());
      flow.active(false);
      expect(dock).toBeEmptyDOMElement();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses Knowledge base about you by default for hooks, captions, and clip adaptation, and shows retry on error", async () => {
    api.hookSource.mockRejectedValueOnce(new Error("network"));
    start();
    next();
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
    // Error is shown with a retry button (no silent swallowing)
    const err = await screen.findByTestId("native-backing-bank-error");
    expect(err).toHaveTextContent(/Повторить генерацию/);

    // Retry succeeds with Knowledge base about you AI hooks
    api.hookSource.mockResolvedValueOnce({
      hooks: ["Память: хук 1", "Память: хук 2", "Память: хук 3", "Память: хук 4", "Память: хук 5", "Память: хук 6"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    fireEvent.click(within(err).getByRole("button", { name: /Повторить генерацию/ }));
    await waitFor(() => expect(screen.queryByTestId("native-backing-bank-error")).toBeNull());
    expect(api.hookSource).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ accountId: null, lang: "ru" }),
    });
    expect(screen.getAllByTestId("hook-copy")[0]).toHaveTextContent("Память: хук 1");
    expect(screen.getByText(/с учётом «Базы знаний о тебе»/)).toBeVisible();

    // Adapt clip also uses Knowledge base about you (no manualScenario: true)
    api.hookSource.mockResolvedValueOnce({
      hooks: ["Кадр: хук А", "Кадр: хук Б", "Кадр: хук В"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    fireEvent.click(screen.getByText("Подобрать по кадру"));
    fireEvent.change(screen.getByLabelText("Что в кадре и для кого ролик?"), { target: { value: "Кофе с утра" } });
    fireEvent.click(screen.getByRole("button", { name: "Обновить три хука" }));
    await waitFor(() => expect(screen.getAllByTestId("hook-copy")[0]).toHaveTextContent("Кадр: хук А"));
    const adaptCall = api.hookSource.mock.calls.at(-1)?.[0]?.data;
    expect(adaptCall).toMatchObject({ accountId: null, product: "Кофе с утра" });
    expect(adaptCall).not.toHaveProperty("manualScenario");

    // Step 2 -> Step 3 sends captionBrief with accountId: null (Knowledge base about you) and explicit dark textStyle
    api.add.mockImplementation(async ({ data }) => ({
      ok: true,
      createdIds: ids,
      drafts: data.items.map((it: { hookText: string; caption: string; textStyle?: unknown }, i: number) =>
        row(clips[i]!, i, it.hookText, "AI описание из памяти #рилс", "simple", {
          textStyle: it.textStyle as WorkshopDraft["textStyle"],
        }),
      ),
    }));
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    const addData = api.add.mock.calls[0]?.[0]?.data;
    expect(addData.captionBrief).toEqual({ accountId: null, lang: "ru", niche: null });
    expect(addData.items[0].textStyle).toEqual({ background: "dark", align: "center" });
  });

  it("supports back navigation 3 -> 2 and 2 -> 1 without losing mode/edits and without duplicating drafts", async () => {
    api.hookSource.mockResolvedValue({
      hooks: ["Хук А1", "Хук А2", "Хук А3", "Хук Б1", "Хук Б2", "Хук Б3"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    start();
    next();
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();

    // Switch to Scenario mode -> heading changes to «Выбери сценарий»
    fireEvent.click(screen.getByTestId("native-backing-mode-scenario"));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Выбери сценарий");
    // No em-dash anywhere on step 2
    expect(screen.getByTestId("native-backing-step-2").textContent).not.toContain("—");

    // Step 2 -> Step 1 preserves Scenario mode!
    fireEvent.click(screen.getByTestId("native-backing-back-to-step-1"));
    expect(screen.getByTestId("native-backing-step-1")).toBeVisible();
    expect(screen.getByTestId("native-backing-next")).toHaveTextContent("Выбрать сценарий");
    // Returning 1 -> 2 stays in Scenario mode without refetching
    next();
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Выбери сценарий");
    expect(api.hookSource).toHaveBeenCalledTimes(1);

    // Switch back to Hooks mode -> heading is «Выбери хуки»
    fireEvent.click(screen.getByTestId("native-backing-mode-simple"));
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Выбери хуки");

    // Step 2 -> Step 3 creates drafts once
    api.add.mockImplementation(async ({ data }) => ({
      ok: true,
      createdIds: ids,
      drafts: data.items.map((it: { hookText: string; caption: string; textStyle?: WorkshopDraft["textStyle"] }, i: number) =>
        row(clips[i]!, i, it.hookText, it.caption, "simple", {
          updatedAt: "2026-12-17T10:01:00.000Z",
          textStyle: it.textStyle,
        }),
      ),
    }));
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(api.add).toHaveBeenCalledTimes(1);

    // Edit hook on Step 3, then go Back 3 -> 2 (saves edits & preserves batch)
    fireEvent.change(screen.getByLabelText(/Текст на видео/), { target: { value: "Мой правленый хук" } });
    api.update.mockResolvedValueOnce({
      ok: true,
      draft: row(clips[0]!, 0, "Мой правленый хук", "Подпись", "simple", { updatedAt: "2026-12-17T10:02:00.000Z" }),
    });
    fireEvent.click(screen.getByTestId("native-backing-back-to-step-2"));
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId("hook-copy")[0]).toHaveTextContent("Мой правленый хук");

    // Change plate style to Light («Светлая») on Step 2 and go 2 -> 3 again:
    // MUST update existing draft in place via saveNativeWorkshopReview, NOT call addWorkshopDrafts again!
    fireEvent.click(screen.getByText("Плашка и положение текста"));
    fireEvent.click(within(screen.getByTestId("native-backing-bg-picker")).getByRole("button", { name: "Светлая" }));
    api.update.mockResolvedValueOnce({
      ok: true,
      draft: row(clips[0]!, 0, "Мой правленый хук", "Подпись", "simple", {
        updatedAt: "2026-12-17T10:03:00.000Z",
        textStyle: { background: "solid", align: "center" },
      }),
    });
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(api.add).toHaveBeenCalledTimes(1); // ZERO duplicate drafts!
    expect(api.update).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        id: ids[0],
        textStyle: { background: "solid", align: "center" },
      }),
    });
  });

  it("synchronizes PodlozhkaPreview dark/light plate with worker plateDrawStyle and shows post-build Mediaplan CTA", async () => {
    api.hookSource.mockResolvedValue({
      hooks: ["Тёмная плашка", "Хук 2", "Хук 3"],
      source: "ai",
      hasMemory: true,
      hasAccountAnalysis: false,
    });
    const onOpenMediaplan = vi.fn();
    const onOpenLibrary = vi.fn();
    start([clips[0]!], undefined, undefined, false, { onOpenMediaplan, onOpenLibrary });
    next();
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();

    // Default plate in wizard is "dark" -> white text on dark plate, matching worker plateDrawStyle("dark")
    const hookEl = screen.getByTestId("podlozhka-preview-hook");
    expect(hookEl.getAttribute("data-text-bg")).toBe("dark");
    expect(hookEl.getAttribute("data-text-color")).toBe("#ffffff");
    expect(plateDrawStyle("dark")).toMatchObject({ box: 0, text: 255, boxAlpha: 0.72 });

    // Switch to "solid" -> black text on white plate, matching worker plateDrawStyle("solid")
    fireEvent.click(screen.getByText("Плашка и положение текста"));
    fireEvent.click(within(screen.getByTestId("native-backing-bg-picker")).getByRole("button", { name: "Светлая" }));
    expect(screen.getByTestId("podlozhka-preview-hook").getAttribute("data-text-bg")).toBe("solid");
    expect(screen.getByTestId("podlozhka-preview-hook").getAttribute("data-text-color")).toBe("#111111");
    expect(plateDrawStyle("solid")).toMatchObject({ box: 255, text: 0x11, boxAlpha: 1 });

    // Proceed to step 3 and build -> quick Mediaplan & My content actions appear
    api.add.mockResolvedValueOnce({
      ok: true,
      createdIds: [ids[0]],
      drafts: [row(clips[0]!, 0, "Тёмная плашка", "Готовое описание #рилс")],
    });
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    // No legacy "park review" clutter
    expect(screen.queryByText(/Отложить правки/)).toBeNull();

    api.build.mockResolvedValueOnce({ ok: true, built: 1, drafts: [] });
    next();
    const builtActions = await screen.findByTestId("native-backing-built-actions");
    expect(builtActions).toBeVisible();
    fireEvent.click(screen.getByTestId("native-open-mediaplan"));
    expect(onOpenMediaplan).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("native-open-library"));
    expect(onOpenLibrary).toHaveBeenCalledTimes(1);
  });

  it("shows clear explanation on step 1 when blocked by unsaved journal edits and restores after F5", async () => {
    const saved = [row(clips[0]!, 0, "Исходный хук", "Исходное описание", "simple", { updatedAt: "2026-12-17T10:00:00.000Z" })];
    api.hookSource.mockResolvedValue({ hooks: ["Хук 1", "Хук 2", "Хук 3"], source: "ai", hasMemory: true, hasAccountAnalysis: false });
    api.add.mockResolvedValueOnce({ ok: true, createdIds: [ids[0]], drafts: saved });
    const first = start([clips[0]!], undefined, saved);
    next();
    expect(await screen.findByTestId("native-backing-step-2")).toBeVisible();
    next();
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();

    fireEvent.change(screen.getByLabelText(/Текст на видео/), { target: { value: "Несохранённая правка" } });
    // Simulate F5 reload
    first.unmount();
    start([clips[0]!], undefined, saved);

    // Step 1 CTA is disabled with an explicit explanation and return button
    expect(screen.getByTestId("native-backing-next")).toBeDisabled();
    const hint = screen.getByTestId("native-backing-blocked-hint");
    expect(hint).toHaveTextContent(/несохранённые правки/i);
    expect(screen.queryByText(/Отложить правки/)).toBeNull();

    // Clicking "Вернуться к проверке" restores exact edit
    fireEvent.click(within(hint).getByRole("button", { name: "Вернуться к проверке" }));
    expect(await screen.findByTestId("native-backing-step-3")).toBeVisible();
    expect(screen.getByLabelText(/Текст на видео/)).toHaveValue("Несохранённая правка");
  });
});
